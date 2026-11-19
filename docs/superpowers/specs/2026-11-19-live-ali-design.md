# Live Ali: photoreal, hands-free, sees the person

Date: 2026-11-19. Status: draft for approval.

## 1. Intent

Ali, the C-Quest guide on `quest.html`, is today a cartoon (`artifact/guide.webp`) with a CSS mouth. People tap a mic to speak, and replies come back whole. Live Ali is the same Ali, running the same C-Quest story under the same rules, but:

- a photoreal face that lip-syncs and shows light, empathetic expressions;
- hands-free turn-taking: he listens, you talk, and you can talk over him;
- he sees the person through the webcam, quietly, as background awareness;
- he starts speaking before his whole reply is written.

It is built in three stages, each a gate for the next:

1. **Tech check, at zero extra cost, on Ali Haider's own machine.** Does a photoreal Ali hold a real C-Quest conversation on the RTX 5060 Ti fast enough to feel live? The replies come from Claude through Claude Code on the owner's subscription, so they are as good as the demo's, with no API bill.
2. **Demo.** The same machine, reachable through a Cloudflare Tunnel, with replies on an Anthropic API key.
3. **Testing** with real young people (18 to 25, Australia), the C-Quest audience.

This design covers stage 1 fully and builds in the switches stages 2 and 3 need. It does not build stage 3's study logistics.

## 2. Goals, non-goals, anti-goals

**Goals (stage 1 passes when all hold)**
- The avatar service runs on the 5060 Ti at 25 fps or better at the portrait's resolution (lower the resolution if needed, per R2).
- Ten hands-free turns with headphones and no self-interruption.
- First word within about 2.5 s of the person finishing speaking (target 1.5 to 2.5 s), logged per stage.
- Speaking over Ali stops him within about 300 ms.
- Ali correctly names an object held up to the camera when asked, and does not comment on visuals on ordinary turns.
- The existing cartoon `quest.html`, the Claude artifact version and the GitHub Pages mockups keep working unchanged when live mode is off or the GPU services are down.

**Non-goals for v1**: voice cloning (stock Kokoro voice), other languages, more than one person speaking at a time (the GPU serves one speaker), memory across sessions beyond what `quest.html` already saves, a mobile layout for live mode, cloud GPU hosting.

**Anti-goals (a failure even if it works)**
- Ali telling someone what they feel, or remarking on body, age, ethnicity, health or attractiveness.
- Ali reading as cold or flat. Empathy is required: warm in words, voice and face.
- A webcam frame or recording written to disk or logs, anywhere: server, Claude Code session files, or the avatar service.
- Opening up the site so strangers can spend the GPU or the keys (this matters once the tunnel is up).
- A second copy of Ali's rules that drifts from `artifact/c-quest.html`.

## 3. Constraints

- **Hardware, verified 2026-11-19:** RTX 5060 Ti 16 GB, driver 580.196.07, Docker 29 with the `nvidia` runtime. Estimated VRAM: renderer about 3 GB, Whisper `small.en` about 1 GB, Kokoro under 1 GB.
- **R1, the first gate.** `stone-shi-org/avatar-service` (Apache-2.0) builds on CUDA 12.1 and TensorRT 8.6, which predate the Blackwell (RTX 50) cards. It must be rebuilt on CUDA 12.8+ with a current TensorRT. If that fails, stop and come back before anything else is built.
- **Avatar service facts (from its README):** it is one portrait per avatar, under `<models>/avatars/`. The portrait must be head and shoulders, facing the camera, mouth closed, evenly lit, with even pixel width and height; 1280x720 works well. It calls an OpenAI-compatible TTS at `AVATAR_TTS_URL` (`/v1/audio/speech`, WAV). It needs `network_mode: host` or a TURN server for media to reach browsers. In Chrome, the remote audio track must be attached to an `<audio>` element. It allows one speaking session per GPU.
- **Ditto `emo` classes are not documented.** The code takes 0 to 7, with 4 as default. Map them by rendering the portrait with each class and looking; do not guess.
- **The portrait comes from Ali Haider**, who also decides how closely it resembles cartoon Ali. The builder does not generate one. It must be a face we have the right to animate, not Kim's or any real person's without consent. An AI-generated face is safest. Step 1 waits on it, and so do the `emo` renders, which are tied to that face.
- **Claude through Claude Code is for the owner's own use only.** It is fine for stage 1, when only Ali Haider talks to it. Stages 2 and 3 must use the Anthropic API key (already supported by `server/server.mjs`).
- **R3, licence.** Ditto's face-detection models appear to derive from InsightFace (non-commercial research). Fine for the tech check and the demo; resolve before any commercial use.
- **Privacy:** nothing is captured until the person presses Start. Frames and audio stay in memory. Only the newest frame goes to Claude; history is text only. A visible notice says the camera is being sent to the AI.
- **Sticking with the existing stack:** Node server with no framework, the single HTML source file `artifact/c-quest.html` built by `tools/build-site.mjs`, and the existing access code, origin check and rate limits.

## 4. Approaches

**Where Ali's replies come from in stage 1**
- **A. Claude Code on the owner's subscription (chosen).** The server keeps one headless Claude Code process per live session and streams messages in and out as JSON. You get real Claude quality at no extra cost. It is for personal use only and may add some delay, which we measure.
- B. An Anthropic API key from day one: cleanest, but a few dollars per stage. Used from stage 2.
- C. A local vision model (Ollama): free, but Ali is noticeably less sharp and drifts from the arc. Rejected because the tech check should show the real Ali.

**How the pieces fit**
- **A. Extend the existing Node server and `quest.html` with a live mode (chosen).** Ali's rules, access code, limits, subtitles and story state are reused, and the three GPU services sit alongside as local services.
- B. The blueprint as written, a new Python FastAPI server and a React app: rejected. It means a second Ali to maintain, the artifact version drifts away from it, and it gains Eluvo nothing.

## 5. Design

### 5.1 Pieces

| Piece | What | Where |
|---|---|---|
| Page | `quest.html` (built from `artifact/c-quest.html`) gains a **Live** mode: Ali's video, a small self-view, captions, a state indicator, mute and end buttons, a camera notice and a headphones tip | Browser |
| Server | `server/server.mjs`, plus a WebSocket at `/api/live` and a pass-through `/avatar/*` for the two calls the browser makes (create session, SDP offer). The avatar token never reaches the browser | Local, Node |
| Brain | `LLM_BACKEND=claude-code` (stage 1) or `anthropic` (stage 2+), both behind one streaming interface | Local CLI / cloud |
| Ears | A local OpenAI-compatible faster-whisper server (`small.en`). The server's existing `STT_PROVIDER=openai` plus `OPENAI_BASE_URL` already points at any such server | Docker, GPU |
| Voice | Kokoro behind an OpenAI-compatible `/v1/audio/speech` (for example Kokoro-FastAPI), called by the avatar service, not by Node | Docker, GPU |
| Face | `avatar-service`, rebuilt for CUDA 12.8+, `network_mode: host`, `AVATAR_API_TOKEN` set | Docker, GPU |

A `docker-compose.live.yml` (new) runs the three GPU services. `tools/start.mjs` gains a `--live` flag that starts them, waits on each health check and reports which parts of Ali are ready, as it does today.

### 5.2 A turn

1. Start → `getUserMedia` (echo cancellation and noise suppression on). The page opens the WebSocket and the WebRTC connection (via `/avatar/*`). One frame is captured and `hello` is sent; Ali greets, and may make one light visual remark.
2. Silero VAD runs in the browser (`@ricky0123/vad-web`, a pinned version, loaded from a CDN with a local fallback in `vendor/`). Pauses under about 700 ms do not end the turn.
3. Speech starts while Ali is speaking → `interrupt`. The server calls the avatar's `/stop` and aborts the reply in progress.
4. Speech ends → `turn` with the clip (16 kHz mono WAV) and a fresh JPEG (at most 768 px wide, quality 0.7). The server sends `/state: silent_thinking`.
5. The server transcribes, then streams Claude with the system prompt, text history, the transcript and the one newest frame.
6. As the text streams, every complete sentence goes to `/say` with that turn's `emo`. Text after the `@@STATE` marker is never spoken.
7. The avatar's data-channel events (`utterance_start` and `utterance_end`) drive captions and the "Ali is speaking" state. After the last `utterance_end` the server sends `/state: listening`.

WebSocket messages follow the blueprint (`hello`, `turn`, `interrupt` / `transcript`, `reply_delta`, `state`, `error`), plus one server-to-client `story` message carrying the parsed `@@STATE` object, so the existing story panel and chips keep working.

### 5.3 Empathy and the reply format

Every reply now **starts** with one short line, `@@EMO <neutral|warm|happy|concerned|surprised>`, so the face shows this turn's emotion from the first word (no lag). The server strips the line before speaking and before captions, and holds back the first `/say` until the line has arrived. Ali's replies keep ending with the existing `@@STATE` JSON line, which also gains `"emo"` so the story state records it. The rules, the artifact version (which simply hides the line) and the parser all change together, in `artifact/c-quest.html`. *(Builder-check call: the face matches this turn's emotion, not the previous one's.)* Ali's empathy shows in three places:

- **Words.** The rules are added to `artifact/c-quest.html` (the one source of truth) and rebuilt into `server/rules.txt`:
  - he responds warmly to how things sound, and names his own reaction ("that sounds like a lot") rather than their feelings ("you're stressed");
  - one image per turn is background awareness. A visual remark is allowed at the greeting, when something clearly changes, or when asked, and at most one every few turns;
  - never comment on body, age, ethnicity, health or attractiveness; say nothing about a dark or unclear image;
  - the crisis rule is unchanged and outranks everything.
- **Face.** `emo` maps to a Ditto class, picked by looking at test renders (section 3).
- **Body language.** Between turns, `backchannel` (a nod) fires when the person pauses mid-thought, and `listening` is on while they talk. `warm` and `happy` turns end with a `wrap_up` smile.

The `@@STATE` contract change is also made in the artifact version, which ignores `emo`.

### 5.4 Claude Code backend

There is one long-lived process per live session:

`claude -p --input-format stream-json --output-format stream-json --include-partial-messages --tools "" --strict-mcp-config --setting-sources "" --no-session-persistence --system-prompt-file <rules> --model <LLM_MODEL>`

It runs in an empty scratch directory. **The page stays the source of truth for the story**, as it is today. Live mode continues the same saved story (`cquest-session-v1`), so a person can switch between cartoon and Live mid-arc. `hello` and every `turn` carry the page's `state`, and the turns since the process started. The server places `STATE SO FAR: …` at the top of each user message, because the system prompt is fixed for the life of the process. Each turn is written as one user message with that state line, the transcript and a base64 image block. Text deltas are read from the partial-message events. Interrupting a reply that is still streaming means killing the process and starting a new one, with the text history replayed. `--bare` cannot be used, because it turns off subscription login.

**The builder must verify:**
- that no frame lands on disk (`--no-session-persistence` and an empty `~/.claude/projects` diff after a session);
- that user hooks and plugins do not load;
- the latency to the first token.

If any of these fails, report it rather than work around it.

### 5.5 Settings (in `server/.env`)

Note: `hasStt` in `server.mjs` currently requires `OPENAI_API_KEY`. When `OPENAI_BASE_URL` points at a local server, no key is needed.

`LIVE=1`, `LLM_BACKEND`, `LLM_MODEL`, `AVATAR_BASE_URL`, `AVATAR_API_TOKEN`, `AVATAR_NAME`, `AVATAR_EMO_MAP` (for example `neutral:4,warm:…`), `STT_PROVIDER=openai`, `OPENAI_BASE_URL=http://127.0.0.1:<whisper port>`, `WHISPER_MODEL`, `KOKORO_VOICE`, `TURN_URLS` (stage 2).

### 5.6 Stage 2 switches

These are built in now and turned on later:
- **the demo page is served by the local server itself, through the tunnel**, never from GitHub Pages calling the tunnel, so the WebSocket and `/avatar/*` are same-origin. The WebSocket checks `Origin` against `ALLOWED_ORIGINS`. A browser cannot set the `x-eluvo-code` header on a WebSocket, so the access code goes in the first message (`{type:"auth", code}`), and the server ignores everything else until it checks out;
- `LLM_BACKEND=anthropic`, using the existing SDK with streaming;
- `AVATAR_ICE_SERVERS` and `TURN_URLS` for Cloudflare's TURN service;
- an access code that is required whenever `LIVE=1` and the server is not bound to 127.0.0.1;
- `ALLOWED_ORIGINS` set to the tunnel hostname;
- if the GPU is already in use, a second visitor gets "Ali is with someone right now" (the avatar's `409 busy`), not an error.

### 5.7 Measuring

Each turn logs, without any content:
- VAD end to WebSocket received;
- speech-to-text time;
- time to Claude's first token;
- time to the first sentence;
- `/say` to `utterance_start`.

These are printed to the console and kept in a small rolling buffer, viewable at `/api/live/stats` (localhost only).

## 6. Build order

Each step has a check, and the next step does not start until it passes.

1. **Renderer up (R1 gate).** Rebuild the avatar service for Blackwell, add Kokoro, load the portrait. Check: the built-in test page speaks a typed sentence at 25+ fps. Render the `emo` 0 to 7 samples.
2. **Text chat, live face.** The WebSocket, the Claude Code backend, sentence-by-sentence `/say`, and the live page with a text box. Check: first word within about 2 s of sending.
3. **Voice in.** VAD and local Whisper. Check: 10 hands-free turns with no self-interruption.
4. **Vision.** Frames, the greeting, and the new rules. Check: Ali names a held-up object, with no visual remark on ordinary turns.
5. **Empathy and barge-in.** `emo`, gestures, interrupt. Check: talking over Ali stops him within about 300 ms, and a sad-sounding turn gets a concerned face and warm words.
6. **Polish.** Error states (GPU busy, service down → fall back to cartoon Ali), reconnect, the stats page, and README updates.

## 7. Left to the builder

- Which faster-whisper and Kokoro server images to use, and their ports.
- How to rebuild the avatar service for CUDA 12.8+ and a current TensorRT.
- The exact VAD tuning, and how the page is structured inside `c-quest.html`, as long as the artifact version still runs.
- Tests: unit tests for sentence splitting, the `@@STATE` and `emo` parsing, the WebSocket protocol and the Claude Code stream parser (with fakes), plus one end-to-end smoke test driving a fake avatar and fake Claude, in the style of the existing stand-in tests. Real GPU checks are the step checks above.
