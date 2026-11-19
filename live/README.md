# Live Ali: GPU services

Three services on one RTX 5060 Ti (16 GB, Blackwell, compute capability 12.0 / sm_120):

| Service | Image | Address | What it does |
|---|---|---|---|
| `avatar` | `eluvo-avatar:blackwell` (built here) | `127.0.0.1:4040` (host network, WebRTC) | Ditto photoreal talking head, TensorRT 10 |
| `kokoro` | `ghcr.io/remsky/kokoro-fastapi-gpu:v0.10.0-cu128` (pinned by digest) | `127.0.0.1:8880` | Text to speech (OpenAI `/v1/audio/speech`) |
| `whisper` | `ghcr.io/speaches-ai/speaches:latest-cuda` (pinned by digest) | `127.0.0.1:8002` | Speech to text (OpenAI `/v1/audio/transcriptions`), model `Systran/faster-whisper-small.en` |

This host has the standalone `docker-compose` (v2.29), not the `docker compose` plugin; either works.

## Build (once)

```bash
bash live/build-avatar.sh            # ~4 min once the wheelhouse is complete
bash ~/.cache/eluvo/avatar-service/scripts/download_models.sh live/models   # Ditto models, ~2.2 GB, once
```

`live/models` and `live/data` are gitignored (`live/models` is a symlink to `/mnt/games/eluvo-live-models` here,
because the NVMe drive that holds Docker's data is nearly full).

`build-avatar.sh` clones `stone-shi-org/avatar-service` at the pinned commit `bb7276f`, overlays `live/avatar-patch/`,
fills a wheelhouse and builds `eluvo-avatar:blackwell` (14.8 GB, shares its base layers with the Kokoro image).
Set `ELUVO_WHEELHOUSE` to reuse a wheelhouse (on this host: `/mnt/games/eluvo-live-wheelhouse`, 3.3 GB).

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
docker-compose -f live/docker-compose.live.yml up -d avatar      # needs live/models/avatars/ali.png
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
  --base http://127.0.0.1:4040 --token "$AVATAR_API_TOKEN" --avatar ali
```

Emotion renders for choosing `AVATAR_EMO_MAP` (writes `live/data/emo/emo-0.png` … `emo-7.png` and `sheet.png`):

```bash
docker run --rm --network host --user "$(id -u):$(id -g)" -v "$PWD/live:/live" -e AVATAR_API_TOKEN \
  --entrypoint python eluvo-avatar:blackwell /live/emo-renders.py --out /live/data/emo
```

## Stop

```bash
AVATAR_API_TOKEN=x docker-compose -f live/docker-compose.live.yml down
```

## Measured on this machine

2026-11-19, RTX 5060 Ti 16 GB, driver 580.196.07, portrait 1280x720 (`live/models/avatars/ali.png`).

- **First start:** all 12 TensorRT engines built from ONNX on sm_120 in about 12 minutes (decoder 192 s,
  warp_network with the plugin 239 s, the rest 4-74 s each). Later starts use the cache and are ready in about 6 s.
- **fps: 25.0** idle, during gestures and while speaking, at the full 1280x720 (source: the avatar service's own
  `scripts/smoke_test.py`, a WebRTC client counting received video frames; also 25.0 for every emo class in
  `emo-renders.py`). The service sends at a fixed 25 fps; the renderer itself made 387 frames in 11.3 s
  (about 34 fps), so there is headroom. No resolution reduction was needed.
- **Latency:** from `say` to the first spoken word 0.6-0.9 s (Kokoro TTS 77-284 ms of that).
- **VRAM** with all three services up and one session speaking: 5074 MiB of 16311 MiB in use on the card
  (avatar 2540 MiB, Kokoro 1368 MiB, Whisper 812 MiB, the desktop about 300 MiB); GPU 88 %, 142 W.
- **WebRTC setup takes about 5 s on the server** (and 5 s in the aiortc test client): aiortc waits for its STUN
  timeout on every host interface while gathering candidates, and this host has many (Docker bridges, Tailscale).
  This delays the start of a call, not each turn. Fixing it needs a change in avatar-service's `server.py`.

## AVATAR_EMO_MAP: waiting for the owner

The owner chooses which Ditto emotion class (0-7) each mood uses, from `live/data/emo/sheet.png`:
`AVATAR_EMO_MAP=neutral:N,warm:N,happy:N,concerned:N,surprised:N`. Not chosen yet.
