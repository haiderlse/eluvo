# Eluvo

Grow forward.

Mockups for Eluvo, a free site that helps people who feel stuck with work or study find what is really holding them back, then gives them one next step. Live at https://haiderlse.github.io/eluvo/.

## Run it on your own computer

1. **Download.** On the repository page press the green **Code** button, then **Download ZIP**, and unzip it. (Direct link: https://github.com/haiderlse/eluvo/archive/refs/heads/main.zip)
2. **Install Node.js** if the computer does not have it: get the LTS version from https://nodejs.org.
3. **Start.**
   - Windows: double-click `start.bat`. If Windows shows "Windows protected your PC", press **More info**, then **Run anyway**.
   - Mac: double-click `start.command`. If macOS refuses to open it, right-click the file and choose **Open**, or allow it under System Settings, Privacy & Security.
   - Linux, or any terminal: `node tools/start.mjs`

The first start installs what the server needs, asks for your keys, then opens the site at http://localhost:8787/. What you paste is hidden as you paste it, and is saved in `server/.env` on your computer only. Keep the window open while you use the site; close it to stop.

| Key | What it gives Ali | Needed? |
|---|---|---|
| Anthropic API key | His replies | Yes. Without it the site works but Ali cannot answer. This is separate from a Claude.ai subscription. |
| ElevenLabs API key and Voice ID | His voice, and hearing you through the microphone | No. Without it he uses the browser's built-in voice. |
| OpenAI API key | Hearing through Whisper, if there is no ElevenLabs key | No. |

To change a key later, start with `--keys` (for example `node tools/start.mjs --keys`) or edit `server/.env`.

Only this computer can reach a site started this way. To look at the pages without Ali and without installing anything, double-click `index.html`.

More detail, and how to put Ali online for other people, is in `server/README.md`.

## Live Ali

Live Ali is a photoreal, hands-free video call with Ali. You speak, he answers in a moving face, and he can see you through your camera. It runs on your own computer's graphics card, and the cartoon Ali keeps working if it is off or fails.

### What the computer needs

- An NVIDIA graphics card with about 6 GB of free video memory. The tested target is an RTX 5060 Ti with 16 GB.
- Docker, with the NVIDIA runtime.
- About 35 GB of disk space for the images and models.
- Chrome.

### First-time setup

1. Build the avatar engine: `bash live/build-avatar.sh`.
2. Download the models. When the build finishes it prints the command, which looks like `bash ~/.cache/eluvo/avatar-service/scripts/download_models.sh live/models`. This is a large download and happens once.
3. Put Ali's portrait at `live/models/avatars/ali.png`. It must be:
   - head and shoulders, facing the camera;
   - mouth closed;
   - evenly lit;
   - an even pixel width and height (for example 512 by 512);
   - a face you have the right to animate.

### Start it

```bash
node tools/start.mjs --live
```

The first start builds engines and takes 5 to 15 minutes. Later starts are quicker. The program waits for Kokoro (his voice), Whisper (his hearing) and the avatar (his face), and prints a line for each one when it is ready. If one is not ready after 15 minutes, it says which, and starts without Live. `--no-open` still works with `--live`.

### Settings

Put these in `server/.env`. Anything you set there is never overwritten by `--live`.

| Setting | Default | What it does |
|---|---|---|
| `LIVE` | off | `1` turns Live on. `--live` sets it for you when everything is ready. |
| `LLM_BACKEND` | `claude-code` with `--live` | `claude-code` uses your Claude subscription (owner only, see below). `anthropic` uses the API key. |
| `LLM_MODEL` | `claude-opus-5-5` | The Claude model for live calls. |
| `LLM_EFFORT` | `low` | How long Claude thinks before replying. |
| `LLM_TIMEOUT_MS` | `20000` | How long to wait for a reply before giving up. |
| `AVATAR_BASE_URL` | `http://127.0.0.1:4040` with `--live` | Where the avatar service is. |
| `AVATAR_API_TOKEN` | none | A password for the avatar service, if you set one. It never reaches the browser. |
| `AVATAR_NAME` | `ali` with `--live` | Which portrait to use (`live/models/avatars/<name>.png`). |
| `AVATAR_EMO_MAP` | none | Which expression each mood uses. The values are to be chosen from test renders (not measured yet). |
| `AVATAR_ICE_SERVERS` | the avatar service's own | A list that replaces the connection helpers (STUN and TURN servers). Needed for stage 2. |
| `WHISPER_MODEL` | `whisper-1` | The model name sent to Whisper. |
| `LIVE_MAX_CALL_MS` | `1800000` (30 minutes) | The longest a call can last. |

### Privacy

- Each time you speak, the picture from your camera goes to the AI along with your words.
- Nothing is saved: not the pictures, not the audio.
- Nothing is captured before you press Start live.

### Claude Code is for the owner only

The `claude-code` backend uses the owner's Claude subscription. Only the owner may use it. For anyone else, set `LLM_BACKEND=anthropic` and an Anthropic API key.

### Stage 2: showing it to someone else

Live runs on your computer, so someone else needs a way in. Do all of these:

1. Set `LLM_BACKEND=anthropic` and your API key.
2. Run a Cloudflare Tunnel to `localhost:8787`.
3. Add a TURN server to `AVATAR_ICE_SERVERS` (Cloudflare's TURN service works). The tunnel does not carry the video, so without TURN the face may not appear.
4. Set `ACCESS_CODE`. Live refuses to turn on for other computers without one.
5. Set `ALLOWED_ORIGINS` to the tunnel address.

Only one person can use Live at a time.

### The timing page

On the machine itself, run `curl localhost:8787/api/live/stats`. It shows how long each step of a call takes. Other computers cannot see it.

### Licence note

Ditto's face-detection models appear to derive from InsightFace, which is licensed for non-commercial research. Resolve this before any commercial use.

### What has and has not been tested

Unit and integration tests ran against stand-ins, and a headless browser check ran against stand-ins. The real avatar, Kokoro and Whisper on the GPU have not been run yet. The frame rate, the timing, talking over Ali, and vision have not been run yet either. The start program's `--live` steps were tested with fakes, not with real Docker.

## What is in here

- `index.html` – coach directory mockup with Kim Ali as co-founder and a Coach Kim AI chat. On GitHub Pages the chat uses scripted demo replies; the live AI version runs inside claude.ai.
- `quest.html` – "Talk to Ali": the C-Quest session on the website. Ali, an AI character, sits in his room, speaks with subtitles and listens. It needs the small server in `server/` for his replies, voice and hearing; without it the page says so and links to the Claude-hosted version and the scripted preview. Generated from `artifact/c-quest.html` by `node tools/build-site.mjs`.
- `artifact/c-quest.html` – the one source file for the session. It also runs as a Claude artifact (https://claude.ai/artifact/JZMMFAqmiBjt3LBfHMrdu1), where Claude itself provides the replies and voice.
- `server/` – the server that holds the API keys (Anthropic, ElevenLabs, optionally OpenAI Whisper). See `server/README.md`.
- `start.bat`, `start.command`, `tools/start.mjs` – start the site on your own computer (see above).
- `config.js` – where the website looks for that server.
- `quest-preview.html` – scripted C-Quest preview with no AI: voices quiz, Leader skills kit, one retail scene per voice, small real action, debrief and profile.
- `coaches.html` – pitch page for coaches: how the AI coach is trained, what coaches keep, waitlist.
- `providers.html` – pitch page for employment providers and universities, with an example cohort dashboard.
- `brand-guide.html` – brand guide v2: logo, colours, type, tagline, voice.
- `logo/` – logo SVGs (full, reversed, symbol). `kim.jpg` and `kim-avatar.jpg` are the coach photos. `og.png` is the link-preview image.

## What Eluvo does

Eluvo helps young people work out what is really holding them back, then gives them one next step. A two-minute check in the chat ends with a named blocker; guides, practice and human coaches are matched to it.

## Blockers (draft, for Kiran to correct)

The eight blockers and the questions that tell them apart are a first draft, written to make the mockup work. They live in `BLOCKERS`, `BEH` and `VOICE` in `index.html`.

| Blocker | What it looks like | What helps |
|---|---|---|
| Bracing for another no | After knock-backs, not applying feels safer than risking another no | One small, low-stakes attempt |
| Can't see what you offer | Judging yourself by job titles you haven't had yet | Naming three strengths from real moments |
| No clear direction | Can't push toward something you can't picture | A direction good enough to test |
| Too much at once | Everything feels urgent, so nothing starts | Shrinking the week to one thing |
| Nerves on the day | Fine until someone is watching | Practising out loud |
| A how-to gap | Nobody showed you how this part works | Learning the one missing piece and using it |
| Working hard, standing still | Good work, waiting to be noticed | Making the work visible and asking what comes next |
| Life outside is taking the room | Money, family, health or housing is using the energy | Lightening one thing, and bringing a person in |

The blockers sit under the four pathways from the strategic foundation:

- I want to know what I want: No clear direction, Can't see what you offer
- I want to grow my confidence: Bracing for another no, Nerves on the day
- I want to get a job ASAP: A how-to gap, Too much at once
- I want to grow my career: Working hard, standing still
- No pathway (a person first): Life outside is taking the room

The check asks: what's going on (own words), what happens when it is time to act, which voice in your head sounds most familiar, and confidence from 1 to 10. The person then says whether the result fits ("Yes, that's it" / "Not quite").

Only Kim Ali's profile is real. Every other coach is an invented example.

Hosted with GitHub Pages.
