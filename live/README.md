# Live Kim: GPU services

Three services on one RTX 5060 Ti (16 GB, Blackwell, compute capability 12.0 / sm_120):

| Service | Image | Address | What it does |
|---|---|---|---|
| `avatar` | `eluvo-avatar:blackwell` (built here) | `127.0.0.1:4040` (host network; the HTTP API listens on loopback only, WebRTC media on its own UDP ports) | Ditto photoreal talking head, TensorRT 10 |
| `kokoro` | `ghcr.io/remsky/kokoro-fastapi-gpu:v0.10.0-cu128` (pinned by digest) | `127.0.0.1:8880` | Text to speech (OpenAI `/v1/audio/speech`) |
| `whisper` | `ghcr.io/speaches-ai/speaches:latest-cuda` (pinned by digest) | `127.0.0.1:8002` | Speech to text (OpenAI `/v1/audio/transcriptions`), model `Systran/faster-whisper-small.en` |

This host has only the standalone `docker-compose` (v2.29); `docker compose` (the plugin) is not installed here, so the
commands below use `docker-compose`. On a machine with the plugin, `docker compose` takes the same arguments. The
project's start-up (`node tools/start.mjs --live`) uses whichever of the two is installed.

Logs: every service uses Docker's `json-file` driver capped at 2 x 5 MB. No conversation text is logged: Kokoro runs
with `API_LOG_LEVEL=ERROR` (its DEBUG and INFO lines quote each request's text); Whisper (speaches) and the avatar
service log no text at their default levels. Checked with made-up marker words (`docker logs … | grep -c <marker>`
is 0 for all three).

## Build (once)

```bash
ELUVO_FETCH_WHEELS=1 bash live/build-avatar.sh   # first time: fills the wheelhouse (~3.4 GB), then builds
bash live/build-avatar.sh            # later: ~4 min; stops if the wheelhouse is incomplete
bash ~/.cache/eluvo/avatar-service/scripts/download_models.sh live/models   # Ditto models, ~2.2 GB, once
```

`live/models` and `live/data` are gitignored (`live/models` is a symlink to `/mnt/games/eluvo-live-models` here,
because the NVMe drive that holds Docker's data is nearly full).

`build-avatar.sh` clones `stone-shi-org/avatar-service` at the pinned commit `bb7276f`, overlays `live/avatar-patch/`,
fills a wheelhouse and builds `eluvo-avatar:blackwell` (14.8 GB, shares its base layers with the Kokoro image).
Set `ELUVO_WHEELHOUSE` to reuse a wheelhouse (on this host: `/mnt/games/eluvo-live-wheelhouse`, 3.3 GB). The script
prints the wheelhouse it resolved, and stops if any file is missing or fails its hash, unless `ELUVO_FETCH_WHEELS=1`
(then it downloads them; the first-time setup above). It also applies the patch chain twice and stops if the second run
changes anything (every patch must be idempotent).

### Why the image differs from upstream

- Upstream uses CUDA 12.1 and TensorRT 8.6.1. TensorRT 8.6 cannot build or run engines for sm_120, so nothing
  upstream ships runs on an RTX 50-series card.
- Here: the Kokoro `v0.10.0-cu128` image is the base (Ubuntu 24.04, Python 3.12, PyTorch 2.8.0+cu128, CUDA 12.8),
  plus **TensorRT 10.13.3.9** (`tensorrt-cu12`) and `cuda-python 12.8.0`. Sharing Kokoro's base saves a second
  4 GB PyTorch download and about 9 GB of disk. Coupling: the avatar Dockerfile names Kokoro's exact digest; bump both
  together.
- Every TensorRT engine is built from Ditto's ONNX files on the first start (`avatar-patch/engines.py`), cached per
  GPU type and TensorRT version in `live/data/engines/`. The first start therefore takes about 10 minutes.
- The grid-sample 3D TensorRT plugin (used by Ditto's warp network) is compiled from source against TensorRT 10 with
  sm_120 added; nvcc 12.8 comes as `.deb`s and is removed again in the same layer.
- Ditto's `TRTWrapper` never loads that plugin (TensorRT 8.6 engines carried it). `avatar-patch/patch_ditto_trt10.py`
  makes Ditto load `/opt/trt10/libgrid_sample_3d_plugin.so` before any engine is deserialized.
- **No 5 s wait at the start of each call.** Upstream `avatar_service/server.py` (`offer()`, line 135) builds
  `RTCConfiguration(...) if svc.s.ice_servers else None`. With `AVATAR_ICE_SERVERS` empty it passes `None`, and aiortc
  then falls back to Google's STUN server (`stun:stun.l.google.com:19302`); aioice queries it from every IPv4 host
  address (12 here: LAN, Docker bridges, Tailscale…) and waits its full 5 s timeout for the ones that never answer.
  `avatar-patch/patch_ice_servers.py` (run by `build-avatar.sh` on the clone; safe to run twice, and it stops the
  build if upstream changed the line) makes it always pass a list:
  `cfg = RTCConfiguration([RTCIceServer(u) for u in svc.s.ice_servers])`. An empty list means no STUN: host
  candidates only, gathered at once, which a browser on the same LAN needs. A configured `AVATAR_ICE_SERVERS`
  (stage 2, a TURN server) is used exactly as before.
- **More head movement while speaking, and a speech speed.** `avatar-patch/patch_pose_gain.py` and
  `avatar-patch/patch_tts_speed.py` (same rules: run by `build-avatar.sh`, safe twice, stop the build if upstream
  changed). See "Head movement, gestures and speed" below.
- **No head jumps between sentences, or into and out of speaking.** `avatar-patch/patch_flush_pause.py`,
  `patch_stream_linger.py`, `patch_boundary_fade.py` and `patch_handover.py` (same rules, applied in that order;
  their tests are `avatar-patch/test_smooth_motion.py` and `test_handover.py`). See "Smooth boundaries" below.
  Measured with `live/avatar-probe.py timing` (client without STUN, so the server part is separate):
  `POST /v1/sessions/{id}/offer` **5.01 s before, 0.14 s after**; whole setup 5.08 s → 0.22 s; video 25.0 fps both
  times. The smoke test's own client still spends 5 s gathering on its side (it calls `RTCPeerConnection()` with
  Google's STUN); a browser given `ice_servers: []` does not.

### The network workaround (why there is a wheelhouse)

On this line a single HTTP connection to PyPI or `pypi.nvidia.com` gets 20-150 KB/s and stalls, and IPv6 to PyPI does
not work. A `pip install` inside `docker build` (TensorRT's libs wheel alone is 3.1 GB) therefore died again and again
and lost the whole step. So:

- `avatar-patch/fetch-wheels.sh` downloads everything the build needs on the host with `aria2c`: IPv4 only,
  16 connections per large file, 4 files at once, resumable, SHA-256 verified. The lists are
  `wheels-trt.txt` (TensorRT), `wheels-deps.txt` (every other wheel: resolved with `uv pip compile` against the Kokoro
  venv's installed versions, URLs and hashes from the PyPI JSON API) and `debs-cuda.txt` (nvcc 12.8).
- The build gets the wheelhouse as a named build context (`--build-context wheels=…`) and installs with
  `pip install --no-index --find-links /wheels`: no Python package and no `.deb` is downloaded during the build.
  Only GitHub (Ditto, TensorRT headers, the plugin source) is fetched during the build; GitHub is fast here.
- `pypi.nvidia.com` is on Akamai and the edge matters a lot: the edge the local resolver returned gave about
  200 KB/s over 16 connections, others gave 10-14 MB/s. `fetch-wheels.sh` resolves through `FETCH_DNS`
  (default `1.1.1.1`). When even that edge was slow, the last 1.8 GB were fetched by the host's `aria2c` run inside a
  throwaway `alpine` container with `--add-host pypi.nvidia.com:<fast edge IP>` (aria2c has no `--resolve`), which
  ran at 10-12 MB/s.
- `aria2c` writes at scattered offsets, so a partial file is sparse and its apparent size is not progress. A file is
  done only when its `.aria2` control file is gone and its SHA-256 matches. The progress line uses `du`.

## Start

```bash
export AVATAR_API_TOKEN=$(openssl rand -hex 24)    # keep it; the server needs the same value. Never commit it.
docker-compose -f live/docker-compose.live.yml up -d kokoro whisper
docker-compose -f live/docker-compose.live.yml up -d avatar      # needs live/models/avatars/kim.png
curl -s 127.0.0.1:4040/health                                     # wait for "status": "ready"
```

The compose file refuses to run without `AVATAR_API_TOKEN` (also for `down`; any value works there).
Whisper is published on `127.0.0.1:8002`, not 8001 as planned, because on this host 8001 is already taken by another
app's Whisper. Override with `WHISPER_PORT`. For the server, set:

```
OPENAI_BASE_URL=http://127.0.0.1:8002
WHISPER_MODEL=Systran/faster-whisper-small.en
AVATAR_API_TOKEN=<the same token>
```

The Whisper model is downloaded once into the `whisper-cache` volume:
`curl -X POST 127.0.0.1:8002/v1/models/Systran/faster-whisper-small.en` (about 50 s here). It stays loaded
(`WHISPER__TTL=-1`); the first transcription after a start takes about 30 s.

## Check

```bash
curl -s 127.0.0.1:8880/v1/audio/speech -H 'content-type: application/json' \
  -d '{"model":"kokoro","input":"Hello","voice":"am_michael","response_format":"wav"}' -o /tmp/hello.wav -w '%{http_code}\n'
curl -s 127.0.0.1:8002/v1/audio/transcriptions -F file=@/tmp/hello.wav -F model=Systran/faster-whisper-small.en
docker run --rm --network host --entrypoint python eluvo-avatar:blackwell /app/scripts/smoke_test.py \
  --base http://127.0.0.1:4040 --token "$AVATAR_API_TOKEN" --avatar kim
```

The smoke test reports `second_speaker_refused: false` at its default (short) utterance. That is a timing artifact of
the test, not a fault: it opens the second session only after `say`, and that connect takes about 5 s (STUN
gathering in the aiortc test client; the server part was another 5 s before the ICE patch), by which time the 2-3 s utterance has
ended and the speaker slot is free again. With an utterance that is still playing, a second session is refused.
Probe (two sessions; A says a long paragraph; B says something 1 s later):

```
$ docker run --rm --network host -e AVATAR_API_TOKEN -v "$PWD/live:/live:ro" --entrypoint python \
    eluvo-avatar:blackwell -I /live/avatar-probe.py busy
session A say -> 202 audio_ms 15798
session B say while A speaks -> 409 {'error': {'code': 'busy', 'message': 'another session is speaking; try again or fall back'}}
```

`live/avatar-probe.py` is a small aiortc client that connects like `smoke_test.py` but without client-side STUN.
Its other modes: `timing` (WebRTC setup time, split into client and server parts), `say "<text>"`, and `stop`
(three sentences, `/stop` once the first has started; prints the data-channel events without their text).

Emotion renders for choosing `AVATAR_EMO_MAP` (writes `live/data/emo/emo-0.png` … `emo-7.png` and `sheet.png`):

```bash
docker run --rm --network host --user "$(id -u):$(id -g)" -v "$PWD/live:/live" -e AVATAR_API_TOKEN \
  --entrypoint python eluvo-avatar:blackwell /live/emo-renders.py --out /live/data/emo
```

## Measuring motion

`live/avatar-patch/measure_motion.py` measures how much the guide's head and face move under different Ditto settings:
emotion class 0-7 and Ditto's own default emotion track, pose gain (`use_d_keys`), diffusion steps, voice, and
"unlocked" expression masks (the motion model also drives brows and cheeks; only the eyes stay on the blink plan).
One factor changes at a time against emo 4, 10 steps, gain 1.0, current masks, `bm_daniel`. It renders one fixed
sentence per variant (the audio comes from the running Kokoro and stays in memory) in a SEPARATE temporary container
with its own renderer (about 2.5 GB of VRAM); it never calls or changes `live-avatar-1`. The engines are read from
`live/data/engines` read-only; all output goes to `live/data/measure/` (gitignored). About 4 minutes for 22 variants.

```bash
mkdir -p live/data/measure
docker run --rm --name measure-motion --gpus all --network host \
  -v "$PWD/live/models:/models:ro" -v "$PWD/live/data:/data:ro" -v "$PWD/live/data/measure:/out" \
  -v "$PWD/live/avatar-patch/measure_motion.py:/measure_motion.py:ro" -e HOST_UID="$(id -u)" -e HOST_GID="$(id -g)" \
  --entrypoint python eluvo-avatar:blackwell /measure_motion.py          # --list, --only emo3,gain1.5, --max-seconds 6
```

Output: `results.md` / `results.json` (head pitch/yaw/roll sd and range in degrees, jitter, expression activity,
render fps), `<variant>/f25|f50|f75.png`, `<variant>/motion.npz` (raw and effective per-frame motion),
`clip.mp4` for the unlocked and gain-2.0 variants, `sheet-emo-current-masks.png`, `sheet-emo-unlocked.png`,
`sheet-emo-all.png`, `sheet-pose-gain.png`, `sheet-steps.png`, `sheet-voice.png` and `plot-pose.png`.
The pose is measured on the motion that is actually rendered (after Ditto's mix with the portrait, its masks and the
gain), not on the model's raw output, which neither the gain nor the masks change.

## Head movement, gestures and speed

Settings in `docker-compose.live.yml` (avatar service), chosen from "Measuring motion" above:

| Setting | Value | Upstream | What it does |
|---|---|---|---|
| `AVATAR_POSE_GAIN` | 1.5 | (none; 1.0) | Head pitch, yaw, roll and position while speaking x gain, relative to each turn's first frame (Ditto's `use_d_keys`, lips unchanged). Speaking streams only: the idle loop and the gestures keep their own amplitude, and the idle cache is not re-rendered for it. Clamped to 0.5..2.0; not a number gives 1.0 with one log line. |
| `AVATAR_GESTURE_SCALE` | 1.3 | 1.0 | Size of the gestures (nod, tilt, smile; and glance down, which is not rendered here, see `AVATAR_GESTURE_CLIPS`). 1.5 was tried first: the smile then parted the lips and showed the teeth tips, so 1.3, where the lips stay closed. |
| `AVATAR_LISTEN_GESTURE_MIN_S` / `MAX_S` | 3 / 7 | 6 / 15 | A random listening gesture every 3-7 s while Kim listens. |
| `AVATAR_IDLE_LOOP_SECONDS` | 20 | 8 | A longer idle loop (510 frames, played back and forth) repeats less visibly. |
| `AVATAR_GESTURE_ANCHORS` | 4 | 2 | Idle frames each gesture is rendered from: a gesture starts sooner and splices in more smoothly. |
| `AVATAR_GESTURE_CLIPS` | `nod,tilt,smile,think` | `nod,glance_down,tilt,smile` | Which gesture clips are rendered. `glance_down` read as a wince on the portrait it was measured on, the one used before Kim's (the eyes shut and the brow furrows), so it is left out. Listening then plays only nods. `think` (patch_handover.py) is the thinking look that `silent_thinking` (or `thinking`) shows; without it those states show the plain idle loop (the service skips clips it does not have, without an error). The running image must have every clip named here: an older image fails to start with `KeyError: 'think'`. |

Changing the gesture scale, the idle length or the anchors re-renders the idle loop and the 4 x 4 gesture clips at
the next start, cached in `live/data/idle/`: ready 40-50 s after the container starts here (about 6 s with the
cache). Frames of the result: `live/data/task-1.3-frames/` (at 1.5: `scale1.5/`).

Measured 2026-11-19 (one 7.5 s sentence through the patched `DittoRenderer.stream`, in a separate container,
the same seed): at gain 1.0 pitch / yaw / roll sd 1.42 / 1.32 / 0.35 degrees, range 6.2 / 5.9 / 1.4; at gain 1.5
sd 2.10 / 1.93 / 0.53, range 9.1 / 8.6 / 2.1 (x1.48, as `measure_motion.py` found). Render speed 34 fps both ways;
the WebRTC client still receives 25.0 fps idle, during gestures and while speaking (`smoke_test.py`).

**Smooth boundaries.** Upstream cut the video hard between the idle loop and speech, and between a reply's pieces
(diagnosis: `.superpowers/sdd/round1/jerk-diagnosis.md`). Three patches fix it:

- `patch_flush_pause.py`: when no sentence is waiting, the stream renders silence (the flush). Its first
  `AVATAR_PIECE_PAUSE_FRAMES` frames (default 6, 240 ms) are now shown as the sentence's closing pause, with silence
  on the audio track, instead of being skipped (that skip was a 13-14 px jump at almost every piece boundary).
  `utterance_end` still fires when the audio ends. A sentence keeps only 120 ms (160 ms or more since patch_handover.py) of Kokoro's ~0.4 s trailing silence,
  and one after a pause only 160 ms of its lead, so the voice stops for 0.38 s between sentences (0.94 s with
  round 1's 480 ms pause; 8 frames measured 0.46 s).
- `patch_stream_linger.py`: `AVATAR_STREAM_LINGER_S` (here 4.0; upstream 1.0) keeps one Ditto stream for a reply, so a
  piece that comes 1.4 s or more after the first no longer restarts the stream (an 18 px snap to the portrait's pose).
  A lingering stream renders nothing (0 % GPU, sampled every 100 ms). A piece joins the running stream only while something is
  still playing; otherwise (a new turn) the old stream ends at once and a fresh one starts, which is quicker. `/stop`
  now aborts the stream instead of first rendering everything queued: a new turn 0.2 s after `/stop` spoke after
  0.72 s instead of 6.5 s.
- `patch_boundary_fade.py`: each flush is just long enough that Ditto emits the whole pause at once (`flush_len`),
  and over the sentence's trailing silence plus the pause the head eases back to the stream's first pose (Ditto's
  `fade_type="d0"` on pitch, yaw, roll and position) while the lips close (`mouth_alpha`); no blink starts in the
  pause. The next piece eases out again over 12 frames. The video cross-fades 3 frames from the idle loop into speech
  (the kept lead silence, so the first word is not later) and 6 frames back. A queued piece that is not ready yet holds the pause's last frame for up to 400 ms
  instead of flashing the idle loop.

Measured with the diagnosis probe on the live service, cases (a)-(e) (largest eye step in px around each boundary;
normal speech p95 3.3-3.9 px, max 4.9-6.0): turn start 7.8-9.5 before, 3.9-4.1 after; piece boundary 13.8-17.7
before, 3.1-4.8 after; turn end 18.0-25.3 before, 2.9-4.6 after in (a)-(c), with 6.8 and 9.1 in (d)/(e) where the
tracker jumps between the two images of a dissolve (per-frame image change there is 3-4, below normal speech; in (e)
a blink is dissolving). A piece that comes after the first has finished playing enters from the idle loop with a
dissolve (5.7-6.0, before 9.1-12.1). Full table: `.superpowers/sdd/round1/task-jerk-fix-report.md`.
Round 2 (6-frame pause, same probe): turn start 3.2-4.4, piece boundary 2.6-3.3, turn end 4.1-4.9 in (a)-(c) and a
single dissolve frame of 7.3/9.9 in (d)/(e) (image change 3.1-3.3, the tracker again); a new turn during the pause
speaks after 0.70 s (0.97 s before). `AVATAR_STREAM_LINGER_S=1.0` was measured and not taken: a late piece then
starts a fresh stream, a 6.5 px boundary. A new stream instead ends every other session's idle lingering stream.

**Continuous hand-overs and the thinking look** (`patch_handover.py`, 2026-11-20). Round 2 still eased speech back to
the stream's own first pose, then dissolved into an idle frame up to 13-29 px away.
- The idle cache now keeps the head pose of every idle and gesture frame as rendered (`IdleLoops.VERSION` 3: the
  first start after the upgrade re-renders it, about a minute per guide).
- When a reply's speech stream starts, the director parks on the frame the video is about to reach (the idle
  loop's, past a blink, or the plateau of the thinking look, a tilt or a smile) and plays only a few nearby frames
  (all within 0.6 degrees) until speech shows. The stream starts from that pose and expression and eases into its
  own motion over 12 frames; in every pause and at its end it eases to the pose of the idle frame under the parked
  one, and the idle loop resumes from exactly that frame.
- A pending gesture turns the idle loop round when that reaches its splice frame sooner.
- The thinking look: `silent_thinking`, which the Node server already sends when a turn goes to the brain, plays the
  `think` clip (eyes up and to one side, brows up a little, the head turned 3.5 and tilted 2.5 degrees) after
  320 ms (a quicker reply shows nothing), held on its plateau. The first `/say` hands it over to speech (the parked
  frame); `/stop`, another state or 12 s ease it out.
- Fix round (2026-11-22): a clip asked for just before the look (the question tilt, `probe`) plays first and the
  look follows it; a park that no speech follows (the render failed or gave no frame) is released on the next frame,
  with the look; a piece shorter than the 12-frame entry ease ("Yes.") keeps easing its pose and look into the
  closing pause; a reply during a nod parks on the nod frame showing; the look's size follows
  `AVATAR_GESTURE_SCALE` (the numbers above are at 1.3).
- Trailing silence: only audio below -60 dBFS is cut, never less than 160 ms after the last voice (above -45 dBFS),
  with a 10 ms fade (round 2 cut at -34 dBFS and lost up to 73 ms of soft endings, Task 3.1).
Measured with a script of says and states on Kim and on the portrait used before hers (largest eye step in px, 2 frames before to 13 after each
hand-over; normal speech p95 3.2-3.6):

  | hand-over | before (median / max, n) | after (median / max, n) |
  |---|---|---|
  | idle → speech | 7.1 / 18.3 (24) | 3.8 / 6.0 (15) |
  | speech → idle | 5.8 / 21.2 (24) | 1.3 / 13.5 (24) |
  | idle → gesture | 4.2 / 4.4 (12) | 4.2 / 4.5 (12) |
  | gesture → idle | 2.6 / 4.2 (12) | 5.1 / 10.4 (12) |
  | idle → thinking look | — | 1.7 / 2.7 (12) |
  | thinking look → speech | — | 5.6 / 5.8 (8) |
  | thinking look → idle | — | 3.5 / 5.3 (5) |

  Every after-reading above 5 px was looked at frame by frame: it is either a blink in the idle loop a few frames
  after the hand-over (the eye tracker loses the closed eyes: 5.5 px on the earlier portrait, 10-13.5 on Kim, whose glasses make it
  noisier) or the speech's own motion 9-11 frames in; the step series rise smoothly from 0. No position jump remains.

**Speech speed.** `POST /v1/sessions/{id}/say` takes an optional `speed` (a number 0.8..1.3; otherwise 400
`invalid_speed`), and an `avatars.json` entry takes an optional `speed` as that avatar's default. It reaches Kokoro as
the request's `speed` only when set and not 1.0. One sentence: 5610 ms of audio at 1.0, 5387 ms at 1.08.
The Node client sends it as `avatar.say(id, text, emo, { speed })`.

**The mood speeds.** The Node server sends a speed with every `/say`, by mood: concerned 1.02, neutral and warm
1.08, happy and surprised 1.12 (`AVATAR_SPEED_MAP` in `server/.env` overrides it; see `server/README.md`). These are
tuned for a voice whose own speed is 1.08 (the guide before Kim): for each guide the server scales them by that
guide's `speed` in `avatars.json` over 1.08, so Kim's (1.05) run from about 0.99 to 1.09.

**Kim**, the one guide (added 2026-11-20 at the owner's request), is a real person who has consented to her
likeness being animated. Her portrait is `live/models/avatars/kim.png` (1280x720; it is on the model
volume and never committed), and her `avatars.json` entry uses Kokoro's `af_heart` with a default speed of 1.05 and
emotion class 4. A live call with her sends the mood speeds above scaled by 1.05 / 1.08. The avatar service renders and caches every listed avatar's idle loop and gestures at start-up
(`live/data/idle/<id>-<hash>.pkl`), so adding a portrait means recreating the avatar container once (no image rebuild):
`docker-compose -f live/docker-compose.live.yml up -d --no-deps --force-recreate avatar`, with the same
`AVATAR_API_TOKEN`. `GET /v1/avatars` then lists both, and the Node server offers a guide only when the service lists it
and the server has rules for it (`server/rules-<id>-<mode>.txt`); the proxy also refuses a video session for an avatar
with no rules. Her rules say she is an AI guide and not the real Kim. The emotion map is the same for both guides.
The full portraits are never served to the browser: at start-up the Node server makes a 160 px square JPEG of each
guide's face with ffmpeg (`server/live/portraits.mjs`) into `live/thumbs/` (gitignored), and the picker shows those.
Without ffmpeg the picker shows the names only.
A reply is spoken in few pieces: the first sentence alone (a first sentence under 4 words waits up to 0.6 s to be
joined with the next one), then the rest as one `/say`, split at a sentence once it passes 220 characters and never
longer than 300 characters (`AVATAR_MAX_TEXT_CHARS` is 1000, and 30 s of audio).

## Stop

```bash
AVATAR_API_TOKEN=x docker-compose -f live/docker-compose.live.yml down
```

## Measured on this machine

2026-11-19, RTX 5060 Ti 16 GB, driver 580.196.07, portrait 1280x720 (the one used before Kim's).

- **First start:** all 12 TensorRT engines built from ONNX on sm_120 in about 12 minutes (decoder 192 s,
  warp_network with the plugin 239 s, the rest 4-74 s each). Later starts use the cache and are ready in about 6 s.
- **fps: 25.0** idle, during gestures and while speaking, at the full 1280x720 (source: the avatar service's own
  `scripts/smoke_test.py`, a WebRTC client counting received video frames; also 25.0 for every emo class in
  `emo-renders.py`). The service sends at a fixed 25 fps; the renderer itself made 387 frames in 11.3 s
  (about 34 fps), so there is headroom. No resolution reduction was needed.
- **Latency:** from `say` to the first spoken word 0.6-0.9 s (Kokoro TTS 77-284 ms of that).
- **VRAM** with all three services up and one session speaking: 5074 MiB of 16311 MiB in use on the card
  (avatar 2540 MiB, Kokoro 1368 MiB, Whisper 812 MiB, the desktop about 300 MiB); GPU 88 %, 142 W.
- **WebRTC setup:** 0.14 s on the server (5.01 s before the ICE patch, see "Why the image differs").

## In the browser

Two small models run in the visitor's browser, not in these containers. Both are served from this site only
(`vendor/`, not committed), and each fetch script checks a SHA-384 hash written in it and deletes a file that does not
match. `node tools/start.mjs --live` runs a script when its files are missing.

| What | Files | Fetched by | Source and licence |
|---|---|---|---|
| Voice detection | `vendor/vad/`: Silero VAD v5 with `@ricky0123/vad-web` 0.0.30, `onnxruntime-web` 1.22.0 | `node tools/live/fetch-vad.mjs` | npm packages (via jsDelivr). vad-web is ISC, onnxruntime-web is MIT, Silero VAD is MIT. |
| End of turn | `vendor/turn/smart-turn-v3.2-cpu.onnx` (8,679,182 bytes, int8) | `node tools/live/fetch-turn.mjs` | `https://huggingface.co/pipecat-ai/smart-turn-v3`, revision `f766f81d3cfdf7737ac64aad813d91bbfd56bf93`; code at `https://github.com/pipecat-ai/smart-turn`. BSD-2-Clause, copyright Daily. SHA-256 `2bb026316b14a660486a75b1733cd3fbab8c2fd0314dc9af7be49f8cca967e4f` (equals the file's Git LFS id on Hugging Face). |

Smart Turn is a Whisper-Tiny encoder with a small classifier. It takes the last 8 s of a speech segment and returns
the probability that the speaker has finished. `live-turn.js` computes its input in plain JavaScript, exactly as the
official `inference.py` does with `WhisperFeatureExtractor(chunk_length=8)`:
- the audio is zero-padded at the front to 8 s, then normalised to zero mean and unit variance;
- 80 slaney mel bins, a 400-sample periodic Hann window, a hop of 160 and reflect padding, giving 800 frames;
- log10, floored at the maximum minus 8, then (x + 4) / 4;
- the input is `input_features` [1, 80, 800], and the output `logits` [1, 1] is already a probability.

The JavaScript was checked against the Python original (transformers 5.14.1, in the Kokoro image, with no network).
The largest difference was 2.4e-5 over eight speech clips, and the model's answers agreed to 4 decimal places.
`server/test/live-turn.test.mjs` checks against a stored fixture. How the page uses the answer is described in
`server/README.md` ("When Kim answers").

## Known limits

- **The avatar's HTTP API is on loopback only** (`AVATAR_HOST=127.0.0.1`). Only the Node server on this computer
  calls it. WebRTC media is unaffected (aiortc opens its own UDP sockets on every interface).
- **A video relay (7 December 2026).** A caller whose network cannot reach this computer directly never connected: the
  page said "Connecting to Kim" and went back to the start. With `TURN_KEY_ID` and `TURN_KEY_API_TOKEN` in `server/.env`
  (a TURN key from the Cloudflare dashboard, Realtime > TURN Server), `server/live/turn.mjs` asks Cloudflare for relay addresses
  that last one call and five minutes more, for each new video session and the browser is given those in place of any other list. The relay passes on only what comes from an
  address the browser was told of, and the avatar's answer names this computer's home addresses, so the server also adds
  this computer's public IPv4 address (asked of `1.1.1.1/cdn-cgi/trace`, kept ten minutes) to the answer as one more
  candidate. Measured: without it a relay-only browser failed at once; with it, it connected and showed her at 1280x720.
  **What this shows a caller:** this computer's public IPv4 address, in the answer their browser receives. The website
  itself hides that address behind Cloudflare; a call does not (the answer already named this computer's IPv6
  addresses, and a direct call shows the address anyway). It is given only to someone let in by the access code or
  their sign-in, for a session the server made. Before Kim is opened to everyone, hide it: have the avatar use the
  relay too (it needs a patch to take a relay's name and password) and leave its own addresses out of the answer. With no key, or no answer from Cloudflare, a call
  is set up as before, and a video that never connects now ends with words for it (`COPY.unreachable`).
- **`AVATAR_ICE_SERVERS` is a comma-separated list of URLs**, and the service hands it to the browser as plain strings
  (`ice_servers: ["stun:host:3478"]`). It has no field for TURN credentials. The page turns the strings into
  `RTCIceServer` objects (`normalizeIceServers` in `live-media.js`), reading credentials written as
  `turn:user:pass@host:3478` and dropping a TURN entry without them (the browser would refuse the whole list).
  The avatar's own aiortc cannot take credentials that way, so for a TURN server also set the Node server's
  `AVATAR_ICE_SERVERS` in `server/.env` as JSON (objects with `urls`, `username`, `credential`); it takes precedence
  over the service's list for the browser. `node tools/start.mjs --live` hands the service no list when the value
  is JSON (`avatarIceServers` in `tools/live/up.mjs`): given the JSON text, aiortc refuses every session with
  "malformed uri: invalid scheme" (measured 2026-11-24). The service then offers its own addresses only (IPv4 and
  IPv6), and the browser's relay does the rest.

## AVATAR_EMO_MAP

`AVATAR_EMO_MAP=neutral:4,warm:7,happy:7,concerned:4,surprised:3` (the default `tools/live/up.mjs` applies when
`server/.env` does not set one; also in `server/.env.example`).

Measured 2026-11-19, on the portrait used before Kim's. Ditto's classes change only the mouth and the amount of head movement, never
the brows. Classes 1, 2 and 6 smile or open the mouth more but roughly halve head movement, so they are not used.
Clear expressions will come from scripted brow and cheek movements, not from these classes.
(Total head-pose sd: class 4 about 2.0, class 3 about 2.1, class 7 about 1.85, class 1 about 1.0, class 6 about 1.1.)
