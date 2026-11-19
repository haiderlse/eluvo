# Live Ali: making the conversation feel natural

## Context

The first hands-on Live call worked on 2026-11-19: the photoreal Ali on the RTX 5060 Ti at 25 fps, hands-free, with Claude Code replies. The owner then asked for research and a discussion on five improvement areas before any execution:

1. Speaking and interruption feel less natural than ChatGPT, Claude or Gemini voice.
2. Head movement and facial expression do not follow the conversation.
3. The voice sounds robotic.
4. Interactive buttons on the Live video.
5. Ali speaking in the owner's own voice.

Baseline: end of user speech to Ali's first word is 3.1 s at p50 and 4.4 s at p95 (Whisper 0.26 s; Claude's first token 2.0–2.8 s on `claude-opus-5-5` through the Claude Code CLI; voice and face 0.6–0.8 s).

**Research conclusions, in short:**
- **Turn-taking.** The big products feel natural because they filter interruptions, detect the end of a turn from meaning, and answer in about 1 s or less. Three causes are in our own code: barge-in fires on the first flicker of sound and cannot be undone; every turn waits a fixed 700 ms of silence; and Opus is two-thirds of the delay.
- **Face.** Ditto only lets its model move the lips and head pose. Brows, cheeks and eyes are pinned to the portrait (Ditto `core/atomic_components/motion_stitch.py:343-359`). Scripted pose and expression offsets can be layered on top of speech, and a head-motion gain exists, but the avatar service uses neither yet.
- **Voice.** `bm_daniel` is Kokoro's D-graded voice. Each sentence is synthesised in isolation, pauses are uniform, there is no emotion channel, and the prompt writes for reading. Kokoro cannot clone.
- **Buttons.** The cartoon page already has Claude-written reply chips (`renderChips` in `artifact/c-quest.html`). Live mode hides them.

**Owner's decisions (2026-11-19):**
- **Budget:** stay free. Try a faster Claude model on the subscription, through Claude Code. No API key for now.
- **Voice:** do the free Kokoro fixes first, then also trial a new free local voice engine.
- **Own voice:** after the voice is sorted.
- **Buttons:** reply buttons and call controls. No story cards for now.

Work continues on branch `feat/live-ali` in `/mnt/clarus_nvme/Eluvo/.worktrees/live-ali`, using the same subagent-driven process: test first, a review after each task, and the owner checks in at the end of each round. The avatar service is patched through `live/avatar-patch/` and rebuilt offline with `bash live/build-avatar.sh`.

## Round 1: free and low-risk

### 1.1 Barge-in only on real speech
- **Files:** `live-media.js` (VAD callbacks, about lines 141-155), `live-state.js` (`onSpeechStart`, about lines 125-131), `server/test/live-state.test.mjs`.
- Wire `@ricky0123/vad-web`'s `onSpeechRealStart` (it fires after `minSpeechMs`). Raise `minSpeechMs` to about 400 ms.
- `onSpeechStart` (the first flicker) keeps sending only `speech_start`, the listening gesture.
- `interrupt` and `cut()` move to the real-start event.
- A misfire (`onVADMisfire`) sends nothing and leaves Ali talking.
- Tests: a flicker shorter than `minSpeechMs` sends no `interrupt`; real speech does; every existing barge-in test still passes with the new event.

### 1.2 Faster Claude model on the subscription
- **Files:** a new `tools/live/bench-brain.mjs`; `server/live/brain-claude-code.mjs` (default model only); `server/README.md`.
- The benchmark runs about 10 canned C-Quest turns through the real CLI for each of `claude-opus-5-5`, `claude-sonnet-5-5` and `claude-haiku-5-5` at effort low.
  - Owner-only, a few dozen real calls, text only with no camera frame.
  - It reports first-token p50 and p95.
  - It checks format compliance: `@@EMO` first, valid `@@STATE`, 45 words or fewer, a question at the end where the arc expects one.
- I send the owner the table. Then `LLM_MODEL` in `server/.env` is set to the fastest model that keeps the format. The default in code stays Opus unless the owner approves a change.
- Also narrow the child-process allowlist in `brain-claude-code.mjs`. The `CLAUDE_CODE_*` prefix passed this session's internal variables to Ali's process when the server was started from inside Claude Code. Pass none of them, and add a test.

### 1.3 Livelier listening (settings and state calls)
- **Files:** `live/docker-compose.live.yml` (env), `server/live/session.mjs`, `server/test/session.test.mjs`, `server/.env.example`.
- Env: `AVATAR_GESTURE_SCALE=1.5`, `AVATAR_LISTEN_GESTURE_MIN_S=3`, `AVATAR_LISTEN_GESTURE_MAX_S=7`, `AVATAR_IDLE_LOOP_SECONDS=20`, `AVATAR_GESTURE_ANCHORS=4`.
- Session: send `hint` (a smile) with the greeting, and `probe` (a tilt) when the user's transcript ends in a question. Keep `backchannel` on pauses, rate-limited as now.
- `AVATAR_EMO_MAP` gets a provisional value (`neutral:4,warm:3,happy:3,concerned:5,surprised:6`). Task 1.4 confirms or corrects it.

### 1.4 Face measurement harness (decides round 2's face work)
- **Files:** a new `live/avatar-patch/measure_motion.py`, run inside the avatar container against a fixed 10 s Kokoro sentence; outputs go to `live/data/measure/` (gitignored).
- For each variant, record Ditto's raw motion, and report the standard deviation of pitch, yaw and roll in degrees plus a contact sheet. The variants:
  - `emo` 0-7;
  - `emo=4` against Ditto's default emotion track;
  - pose gain (`use_d_keys`) 1.0, 1.5 and 2.0;
  - sampling steps 5, 10 and 20;
  - two voices;
  - masks unlocked (the model drives brows and cheeks) against the current masks.
- Read-only for the running service: it uses a separate renderer instance, or a brief stop if VRAM requires one.
- Deliverable: a numbers table and contact sheets sent to the owner.

### 1.5 Kokoro voice and wording fixes
- **Files:** `live/avatars.json`, `server/live/reply.mjs`, `server/live/session.mjs`, `artifact/c-quest.html` (the "HOW YOU TALK" rules; `quest.html` and `server/rules.txt` are regenerated with `node tools/build-site.mjs`), and tests.
- **Voice.** Render the same 6 Ali lines as A/B clips: `bm_daniel` (now), `bm_george`, `bm_fable`, a George+Fable blend, and `am_michael`, each at speed 1.0 and 1.08. Send them to the owner. The owner picks; nothing is switched before that. Speed needs the avatar to pass `speed` to the TTS, which is a small patch in `live/avatar-patch/` on the service's `tts.py`.
- **Chunking.** `reply.mjs` and the session send the first sentence alone, to keep latency, and the rest of the reply as one `/say`. A sentence under about 5 words is merged into its neighbour. Captions (`reply_delta`) stay per sentence.
- **Wording.** Rewrite the speaking rules for the ear:
  - commas and dashes in place of full stops;
  - openers ("Oh,", "So,", "Hmm,");
  - varied reply shape, and "usually" (not "always") ending on a question;
  - no stock phrase repeated in consecutive turns;
  - numbers written as words;
  - no "um" or "uh" on Kokoro.
  
  The crisis rule, the vision rules and the `@@EMO`/`@@STATE` contract are unchanged.
- Add per-emotion pacing through the same `speed` field: concerned slightly slower, happy slightly faster.

### 1.6 Reply buttons and call controls on the Live video
- **Files:** `artifact/c-quest.html` (live stage markup and CSS, `window.CQuest`), `live.js`, `live-state.js`, `server/live/ws.mjs`, `server/live/session.mjs`, and tests.
- **Reply buttons.**
  - Show the `chips` from each `story` message over the lower part of the Live video, reusing the existing chip styles.
  - A tap sends a new message, `{type:"turn_text", text, frame, state, history}`.
  - Server: `session.turn` gains a text path that skips Whisper. Everything else is the same: the daily count, single hello, limits, and `state: listening` on refusal. The text is capped at 300 characters.
  - The chips clear when the user speaks or taps.
- **Call controls**, next to Mute and End:
  - **Say that again:** the server re-sends the last reply's sentences to `/say`, with no Claude call.
  - **Slower / Normal:** toggles a per-session speed (0.9 / default), using the 1.5 `speed` patch.
  - **Pause / Resume:** stops the VAD and sends avatar state `paused`. Resume restores listening.
- Accessibility: real buttons, with labels, reachable by keyboard.

### Round 1 exit
The owner does a hands-on call. I report `/api/live/stats` before and after, the brain benchmark table, the motion-harness table and sheets, and the voice clips.

## Round 2: bigger gains (order confirmed with the owner after round 1)

- **2.1 Smarter end of turn.** Smart Turn v3.2 (8 MB ONNX, BSD-2) decides whether the user has finished, the silence trigger drops to about 250 ms, and there is a long fallback when the model says "incomplete". Start server-side with the audio already sent, and move to the browser later if needed. Then add speculative generation at the pause: start Claude, and discard the result if the user continues.
- **2.2 Face follows the content**, guided by 1.4's numbers:
  - head-motion gain (`AVATAR_POSE_GAIN`);
  - an `expr` track on `/say` (brow, cheek-smile, emphasis nod) written into Ditto's per-frame controls;
  - per-sentence emotion;
  - new clips (head shake, double nod, brow raise, concern);
  - the "unlock brows and cheeks" experiment only if 1.4 shows it is stable.
  
  All of it goes through `live/avatar-patch/`.
- **2.3 New local voice engine trial.** Run Chatterbox-Turbo and Qwen3-TTS 0.6B behind an OpenAI-compatible `/v1/audio/speech`, measure per-sentence synthesis time on this GPU, and send the owner blind A/B clips against the tuned Kokoro. Switch `AVATAR_TTS_URL` only if one clearly wins and stays faster than real time. Emotion and non-verbal tags are mapped from `@@EMO`.
- **2.4 Own voice.** After 2.3 settles the engine: the owner records 20–30 s of casual speech, kept outside git. Try zero-shot cloning on the chosen engine and send clips. If the accent flattens, discuss fine-tuning or ElevenLabs Professional cloning. Watermarking stays on, and the page still says Ali is an AI.

## Not doing

- Switching to a speech-to-speech model (OpenAI Realtime, Gemini Live, Moshi). It bypasses Claude, the C-Quest rules and the avatar pipeline.
- Replacing Ditto now. The more expressive open models are non-commercial, not real-time on 16 GB, or have no emotion control.
- Story cards on the video (not selected).
- An API key or any paid service in these rounds.

## Verification

- `node --test server/test/*.test.mjs` stays green (222 now). Every behaviour change gets a failing test first.
- Latency: `curl localhost:8787/api/live/stats` before and after each round. Target after round 1: p50 at or under about 2.3 s on the subscription. Target after round 2: at or under about 1.5 s.
- Barge-in: a cough or an "mm-hm" does not stop Ali; a real sentence stops him within about 0.5 s.
- Face: the 1.4 harness table and contact sheets. After 2.2, the same harness shows higher head-motion variance, with no jitter in the sheets.
- Voice: the owner picks from clips before any default changes. `tts_ms` per sentence is logged.
- Buttons: tapping a chip produces the same server path as a spoken turn (ws test). The controls work with the microphone muted.
- Privacy unchanged: no frame, audio or text on disk or in logs. The marker-grep check on the three containers is repeated after any avatar or TTS change.
- The owner's hands-on call ends each round.
