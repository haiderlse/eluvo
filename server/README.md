# Eluvo server

A small program that lets Kim work on the website. It holds the API keys, so they never appear in the site's public code.

| Part of Kim | Service | Key needed |
|---|---|---|
| Brain (her replies) | Claude, through the Anthropic API | `ANTHROPIC_API_KEY` (required) |
| Voice (she speaks, mouth and subtitles follow the sound) | ElevenLabs | `ELEVENLABS_API_KEY` and `ELEVENLABS_VOICE_ID` |
| Ears (people can speak their reply) | ElevenLabs, or OpenAI Whisper | the ElevenLabs key, or `OPENAI_API_KEY` |

An Anthropic API key is separate from a Claude.ai subscription. Create one at https://console.anthropic.com.

Without the voice key the page falls back to the browser's built-in voice. Without a listening key the microphone button is hidden. Without the Claude key Kim cannot reply at all.

## Run it on your own computer

You need Node.js 20 or newer with accounts off, and Node.js 22.13 or newer with accounts on (`OWNER_EMAIL` set): accounts are kept with Node's built-in SQLite (`node:sqlite`), which older versions do not have. The LTS version from https://nodejs.org is new enough for both. With accounts on and an older Node, the server stops at start-up and says so.

- Windows: double-click `start.bat` in the top folder.
- Mac: double-click `start.command` in the top folder.
- Any terminal, from the top folder:

```bash
node tools/start.mjs
```

The first start installs what the server needs, asks for your keys and saves them in `server/.env`, starts the server and opens http://localhost:8787/. The start-up message says which of the three parts are ready. What you paste at the prompts is hidden.

- `node tools/start.mjs --keys` asks for every key again. Pressing Enter keeps the one already saved.
- `node tools/start.mjs --no-open` starts without opening the browser.
- Started this way, the server answers only this computer (`HOST=127.0.0.1`), so nobody else on the network can spend your keys.
- If port 8787 is taken, add `PORT=8788` to `server/.env`.

`server/.env` is listed in `.gitignore`, so git will not upload it. Never paste keys into any other file.

To do the same by hand: `cd server`, `npm install`, copy `.env.example` to `.env`, fill it in, `npm start`.

## Put it online

The site on GitHub Pages cannot run this program, so it needs a host that runs Node.js (Render, Railway, Fly.io and similar all work).

1. Create a web service from this repository with the root directory set to `server`, build command `npm install`, start command `npm start`.
2. Add the same settings as in `.env` using the host's environment-variable screen. Do not upload the `.env` file.
3. Set `ACCESS_CODE` to something only your testers know.
4. Set `ALLOWED_ORIGINS` to the address of the website, for example `https://eluvo.theclarus.org`.
5. Put the service's address in `config.js` at the top of the repository:
   `window.ELUVO_API = "https://your-service.example.com";`
6. Commit and push `config.js`. The website's "Call an AI professional" page will now use the server.

## Keeping costs under control

Anyone who can reach the server can spend your credits, so it has these guards:

- `ACCESS_CODE`: visitors must enter this code before Kim will talk.
- `ALLOWED_ORIGINS`: only the listed websites may call the server from a browser.
- `DAILY_LIMIT`: the total number of requests per day across all visitors (default 600), plus a per-visitor limit every five minutes.
- `CODE_FAIL_CAP`: how many wrong access codes the server accepts from everyone together in five minutes (default 30), on top of 10 per visitor. Once it is reached, no code is checked until the five minutes have passed, so even the right code has to wait. This stops guessing from many addresses at once. Visitors who send no code are not counted.
- `TRUST_PROXY`: which header names the visitor when the server sits behind a tunnel or proxy on the same computer. Leave it unset for the last `X-Forwarded-For` entry. Set `TRUST_PROXY=cloudflare` with a Cloudflare Tunnel, so the `CF-Connecting-IP` header is used. Do not set it for any other proxy: a visitor could then choose their own address.

Kim's instructions live on the server (`rules.txt`), so the endpoint cannot be used as a general-purpose chatbot.

The instructions are built from the page (`artifact/c-quest.html`) by `node tools/build-site.mjs`, which writes them for the one guide (`kim`) and each kind of live call (`quest`, `free`) as `rules-kim-<mode>.txt`. `rules.txt` is Kim's C-Quest set (the same text as `rules-kim-quest.txt`) and is what `/api/chat` uses (no page calls it now; with accounts on it answers 410 `gone`, because a signed-in person types to Kim inside a call). The free-chat sets keep every shared rule word for word (who the guide is and that they are an AI, how to talk, the camera rule, the lines not to cross with the crisis reply and its helplines, and the output format), and leave out the story. Never edit these files by hand.

## Settings

| Setting | Default | What it does |
|---|---|---|
| `ANTHROPIC_MODEL` | `claude-opus-5-5` | The Claude model. A smaller model such as `claude-haiku-5-5` is cheaper and faster. |
| `ANTHROPIC_EFFORT` | `low` | How long Claude thinks before replying. `low` keeps a spoken chat quick. |
| `ELEVENLABS_TTS_MODEL` | ElevenLabs' default | The voice model. |
| `ELEVENLABS_STT_MODEL` | `scribe_v2` | The ElevenLabs speech-to-text model. |
| `STT_PROVIDER` | `elevenlabs` if that key is set, otherwise `openai` | Which service listens. |
| `OPENAI_STT_MODEL` | `whisper-1` | The OpenAI speech-to-text model. OpenAI has announced that `whisper-1` shuts down on 26 February 2027. |
| `PORT` | `8787` | The port to listen on. |
| `HOST` | all addresses | Which address to listen on. `tools/start.mjs` sets `127.0.0.1` (this computer only); a host needs the default. |
| `OWNER_EMAIL` | none | Turns accounts on: people sign up and sign in before they talk, and this email is the owner. Needs Node.js 22.13 or newer. See "Turning accounts on". |
| `OWNER_SETUP_TOKEN` | none | A code of 24 characters or more that lets you, and nobody else, make the owner account at `/account/signup.html?setup=1` (`tools/start.mjs --keys` makes one). It is never printed. Once the owner account is made, remove the line: the start-up report reminds you. |
| `PUBLIC_HOST` | none | The name people reach the site by when it is not this computer, such as `quest.example.com` (several: separate with commas). With accounts on, sign-in is refused from any other name, so set it for a tunnel or a host. |
| `TRUST_PROXY` | unset (`X-Forwarded-For`) | Which header names the visitor behind a tunnel or proxy on the same computer. `cloudflare` with a Cloudflare Tunnel. The per-visitor limits and the count of wrong sign-ins per address use it. See "Keeping costs under control". |
| `DATA_DIR` | `server/data` | Where accounts, profiles and uploaded files are kept: a SQLite file (`cquest.db`) and a `files` folder, readable only by you. Never served. Back-ups are your job: copy this folder, and keep `FILES_KEY` somewhere else. |
| `PROFILE_MODEL` | `claude-haiku-5-5` | The model that turns a finished session, or an uploaded CV, into profile fields. |
| `FILES_KEY` | none | 64 hex characters (`openssl rand -hex 32`; `tools/start.mjs` makes one). Uploaded files are encrypted with it. Without it uploads are off. |
| `LINKEDIN_CLIENT_ID`, `LINKEDIN_CLIENT_SECRET`, `PUBLIC_URL` | none | Turn on "Sign in with LinkedIn" when all three are set. |
| `LINKEDIN_PKCE` | off | `1` also sends PKCE. |

## Accounts

With `OWNER_EMAIL` set, people sign up and sign in before they talk to Kim, and what they say is saved to their profile.

With accounts on, people use the server's own address (`https://your-server/quest.html`), not a copy of the site on GitHub Pages: the sign-in is kept for the server's address only. A copy of the call page served from somewhere else sends its "Sign in", "Make an account" and "Your profile" links to the server's own `/account/` pages, and they come back to the server's own `quest.html`.

### Turning accounts on

Do these in order. Every setting goes in `server/.env` (or the host's settings screen).

1. **Node version.** Use Node.js 22.13 or newer (`node --version`). Accounts are kept with Node's built-in SQLite. With an older Node the server stops at start-up and says so.
2. **Use the server's own address.** People must open the site from the server itself (`http://localhost:8787/` on your computer, or the tunnel's or host's name), not from GitHub Pages. Sign-in only works there.
3. **`OWNER_EMAIL`.** Set it to your own email address. This turns accounts on. If it is not an email address the server stops and says so.
4. **`OWNER_SETUP_TOKEN`.** Set it to a secret of 24 characters or more (`openssl rand -hex 24`; `node tools/start.mjs --keys` makes one for you). Start the server, open `/account/signup.html?setup=1`, sign up with the `OWNER_EMAIL` address, and paste the token as the setup code. Then remove the `OWNER_SETUP_TOKEN` line and start again.
5. **`PUBLIC_HOST`.** For anything but this computer, set it to the name people use, such as `quest.example.com`. Without it people can only sign in on this computer. For a tunnel pilot also set `TRUST_PROXY=cloudflare` (with a Cloudflare Tunnel only), `ALLOWED_ORIGINS` to the tunnel's address, and `ACCESS_CODE` (a video call needs one whenever another computer can reach the server; sign-up and sign-in then ask for it too).
6. **`ANTHROPIC_API_KEY`.** Everyone except the owner is answered, and summarised, through this key. Without it only the owner can talk to Kim (through Claude Code, on your own subscription), and other people's summaries wait.
7. **LinkedIn (optional).** Create an app at https://www.linkedin.com/developers/apps, add "Sign In with LinkedIn using OpenID Connect", set `LINKEDIN_CLIENT_ID`, `LINKEDIN_CLIENT_SECRET` and `PUBLIC_URL` (the site's address, whose name must be this computer's own or one of `PUBLIC_HOST`), and register the redirect address `<PUBLIC_URL>/api/auth/linkedin/callback` on the app, exactly.
8. **Uploads.** Set `FILES_KEY` to 64 hex characters (`openssl rand -hex 32`; `tools/start.mjs` makes one when accounts are on). Without it uploads are off. To read PDFs install `poppler-utils` (`sudo apt install poppler-utils`), and on Linux make sure `prlimit` is installed (it is part of util-linux), so the PDF reader runs with a memory and CPU limit.
9. **Back-ups.** Stop the server and copy `DATA_DIR` (default `server/data`). Keep `FILES_KEY` somewhere else: with it a copy of the files can be read, and without it they never can be again.
10. **Check the start-up lines.** `Accounts: on (owner o***@...)` must be there. `Owner account: not made yet...` means step 4 is not finished, and `Owner account: made. OWNER_SETUP_TOKEN is still set...` means the token line is still to be removed. `Public name: none set...` means step 5 is not done. `Uploaded PDFs: prlimit was not found...` means the PDF reader has no memory and CPU limit.
11. **The unlock command.** Five wrong passwords lock an account for 15 minutes. To unlock one sooner, on the server's own machine: `node tools/profile/unlock.mjs <email>`.
12. **The privacy notice and the terms are drafts.** `server/profile/privacy-v2.txt` and `terms-v2.txt` say so in their first line. They need legal review before real users.

### How accounts work

- **The owner only on your subscription.** The owner is the account made with `OWNER_SETUP_TOKEN` whose email is `OWNER_EMAIL`. Only that account's replies and summaries may use your Claude subscription (`LLM_BACKEND=claude-code`). Everyone else is answered, and summarised, with `ANTHROPIC_API_KEY`; with no key they cannot start a session and their summaries wait.
- **Summaries.** When a session ends, one model call fills the profile from what the person said. Each value is checked against the data dictionary before it is saved. A failed summary is tried three times, then left for you.
- **A story saved in the browser.** A person whose browser holds a C-Quest story from before they had an account is offered it once they sign in: bring it in, not now, or "it's not mine" (it is removed from that browser). The server takes one import per account, and none once the account has any C-Quest session; "Start over" does not open it again. An import is summarised like a session, so it counts as one of the person's `EXTRACTIONS_PER_DAY`.
- **A signed-out call.** With accounts on, a live socket from someone who is not signed in is opened, sent `error` `need_signin` and closed, so the page can show the sign-in prompt. Nothing else is done for it.
- **Uploads.** A CV (PDF or Word, up to 5 MB) is kept encrypted in `DATA_DIR/files`. `FILES_KEY` protects the files as they lie on disk and in a back-up of `DATA_DIR` taken without `server/.env`: such a copy cannot be read, and a file that was changed, swapped or renamed does not open. It does not protect against someone who can read `server/.env` or get into the running server (the key is on the same machine), and it does not encrypt the database. Without the key the files cannot be read again, so keep it with your back-ups, apart from the data. The file itself only ever goes back to the person who uploaded it; the owner's page gets its words as plain text (`GET /api/admin/files/<id>/text`, logged) and never the file. A Word file with macros, with content from outside the file (a remote template, picture or object), with two parts of one name or with a DOCTYPE in its XML is refused; an ordinary link is fine. Those checks are tidiness, not the safeguard: the safeguard is that nobody but its author is ever handed the file. Reading a PDF's text needs the `pdftotext` tool (`sudo apt install poppler-utils`, or `brew install poppler`); Word files need nothing. On Linux the tool runs under `prlimit` (512 MB of memory, 20 seconds of CPU) when that is installed, and with no network when `unshare` can give it one without root; the server looks once at start-up and says so in one line when `prlimit` is missing. Two files are read at a time and four more may wait; after that an upload is answered 503. A model reads at most `EXTRACTIONS_PER_DAY` (5) files per person per day, 30,000 characters of each, one file per person at a time.
- **Sign in with LinkedIn.** Create a free app at https://www.linkedin.com/developers/apps, add the product "Sign In with LinkedIn using OpenID Connect", put its Client ID and Client Secret in `server/.env`, set `PUBLIC_URL` to the site's address, and register the redirect address `<PUBLIC_URL>/api/auth/linkedin/callback` on the app, exactly. `PUBLIC_URL`'s name must be this computer's own or one of `PUBLIC_HOST`, or the server will not start. An account is found by LinkedIn's own id for the person, kept only as a SHA-256 hash, and never by email: a new person goes through the sign-up questions first, and someone whose email already has an account is sent to sign in with their password and connect LinkedIn from Your profile (`GET /api/auth/linkedin/connect`, which only connects when LinkedIn's verified email is the account's; `POST /api/auth/linkedin/disconnect` undoes it, for an account that has a password). With `ACCESS_CODE` set, the page begins a sign-in with `GET /api/auth/linkedin/start?json=1` and the code in `x-eluvo-code`. The owner account never signs in or connects this way, and the LinkedIn picture is never kept.
- **Back-ups** are yours to make: stop the server, copy `DATA_DIR`, and keep `FILES_KEY` somewhere safe.

If a safety check declines a request, the Anthropic API retries it once on a fallback model (the `fallbacks: "default"` option). This applies to the default model and is skipped for models that do not support it.

## Changing what Kim says

Kim's instructions and the page itself live in one file, `artifact/c-quest.html`. After editing it, rebuild the website copy and the server's copy of the instructions:

```bash
node tools/build-site.mjs
```

## Live Kim

Live Kim is a photoreal, hands-free video call with Kim. You speak, she answers in a moving face, and she can see you through your camera. It runs on your own computer's graphics card. There is no text-only chat to fall back on: when a video call cannot run, the page says why.

### What the computer needs

- An NVIDIA graphics card with about 6 GB of free video memory. The tested target is an RTX 5060 Ti with 16 GB.
- Docker, with the NVIDIA runtime.
- About 35 GB of disk space for the images and models.
- Chrome.

### First-time setup

1. Build the avatar engine: `bash live/build-avatar.sh`.
2. Download the models. When the build finishes it prints the command, which looks like `bash ~/.cache/eluvo/avatar-service/scripts/download_models.sh live/models`. This is a large download and happens once.
3. Put Kim's portrait at `live/models/avatars/kim.png`. It must be:
   - head and shoulders, facing the camera;
   - mouth closed;
   - evenly lit;
   - an even pixel width and height (for example 512 by 512);
   - a face you have the right to animate.

### Start it

```bash
node tools/start.mjs --live
```

Either `docker compose` (the plugin) or `docker-compose` (the standalone program) works; the start-up uses whichever is installed. The first start builds engines and takes 5 to 15 minutes. Later starts are quicker. The program waits for Kokoro (her voice), Whisper (her hearing) and the avatar (her face), and prints a line for each one when it is ready. If one is not ready after 15 minutes, it says which, and starts without Live. `--no-open` still works with `--live`.

### During a call

- **Reply buttons.** When Kim has finished saying a reply, up to three short replies she suggested appear over the bottom of the video. Tapping one sends it as your turn, with no microphone needed. After her greeting, the page's opening replies (such as "I feel stuck") appear if she suggested none. They go away when you start talking, tap one, or she starts a new reply.
- **Say that again.** Kim says her last finished reply again, in the same mood, without asking Claude, and nothing is added to the conversation. It does not count against the daily limit, works at most once every 3 seconds, and does nothing while she is still talking or thinking. Talking over her stops it.
- **Slower / Normal speed.** Kim speaks at 0.9 times her usual speed (never below 0.8 or above 1.3) from her next sentence group on, for this call only.
- **C-Quest and Free chat.** Before a call you choose **C-Quest** (the story) or **Free chat** (a relaxed open conversation on anything, with the same safety rules and no story), then press **Call Kim**. During a call one button switches to the other: Kim stops, and greets you again in the new mode. Free chat has its own conversation, saved in this browser apart from the C-Quest story, and the two never mix. **Clear free chat** (on the video and in the transcript, during a free chat) and **Clear free chat history** (under the Call button, while one is saved) delete it after a second tap. Free chat keeps to friendly topics for a young audience: no flirting, romance or sexual talk, no role-play as anyone else, and balanced views on contested political or religious questions. A switch counts against the daily limit and works at most once every 5 seconds.
- **One guide.** Kim is the only AI professional, so there is nothing to choose. A choice an older page saved in this browser (or a story begun before Kim) is hers now. `/api/health` says a call can run only when the avatar service has Kim (`liveWhy: "no_avatar"` otherwise).
- **Type instead of speaking.** A text box in the call sends a typed message (up to 1000 characters) as your turn. It needs no microphone, so it works while muted, and it resumes a paused call. A message typed while your last spoken turn is still being transcribed waits for those words, so both lines are kept, in order.
- **Pause / Resume.** Pause stops Kim if she is talking and stops listening: the microphone sends nothing until you press Resume, and the avatar shows no listening gestures. The 30-minute limit still applies. Mute is different: it only turns your microphone off, and Kim may keep talking.

The page and the server talk over the WebSocket at `/api/live`, in JSON:

- **Page to server:** `auth`, `start` (`{avatarSessionId, mode, avatar}`: `mode` is `"quest"` (the default) or `"free"`, `avatar` is `"kim"` (the default, and the only one) and must be the avatar the video session was made for; anything else gets `bad_request`), `hello`, `mode` (a switch: `{value: "quest" | "free", state, history, frame?}`, with that mode's own state and history), `turn` (a recording), `turn_text` (a tapped reply: `{text, frame?, state, history}`, text 1 to 300 characters; or a typed message, with `typed: true`, up to 1000; control characters and line breaks in it become spaces; counted against the daily limit like a spoken turn), `interrupt`, `speech_start`, `pause` (a short silence), `spoke`, `done_speaking`, and the controls `repeat`, `pace` (`{value: "slow"}` or `"normal"`), `pause_call` and `resume_call`.
- **Server to page:** `ready`, `mode` (`{value, ok}`: the answer to every switch, with the mode the call is in now. `ok: true`: the switch is done, and the greeting in the new mode follows, as after `hello`. `ok: false`: refused, and the call stays in `value`. The page always takes `value` as the call's mode), `transcript`, `state` (`thinking`, `speaking` or `listening`), `reply_delta` (`{text, piece}`, plus `replay: true` when Kim is saying a reply again), `story`, `error`. The `listening` that ends a reply (or a replay) has `canRepeat`: `true` when a finished reply is stored for "Say that again". The page enables that button from it, and only while Kim has nothing more to say.

The first message must be `auth`, or the socket is closed (4401). After that, an unknown or malformed message, or a call message sent before `start`, gets `error` `bad_request`, and the call goes on. A malformed `turn` or `turn_text` also gets a `listening` after the error.

A `mode` switch closes the call's brain and starts one with the other rules (`rules-<guide>-<mode>.txt`). If Kim is talking or thinking she is stopped first (`listening`), then the server sends `mode`, then the greeting, chosen for the mode. The camera-picture count carries on across a switch. A switch to the mode already on gets only `mode` with `ok: false`. A malformed switch, one within 5 seconds of the last one, past the daily limit, while the call is paused, or one whose new brain could not be made gets `error` (`bad_request`, `rate_limited`, `paused` or `brain_failed`), then `listening`, then `mode` with `ok: false`, and the mode stays as it was. While a switch is on its way the page treats any other error as a note only (one that ends the call still ends it), so an error from the turn before cannot undo a switch the server made. A switch before the call's greeting (`hello`) is refused with `bad_request`, so two greetings can never cross. The new brain is made before the switch is counted, so one that cannot be made costs nothing. A transcript or story from the mode being left that arrives while the switch is on its way is kept in that mode (the line in its history, the story's state in its state), never dropped. `hello` is still allowed once per call; the switch greeting is separate and counted. `POST /avatar/sessions` takes `{avatar}`, which must be a guide the server has rules for and an avatar the avatar service lists (`GET /v1/avatars`), or it gets 400 `bad_request`; with none, the server's default is used. `/api/health` lists the guides a call can have as `avatars` (`[{id, name, image}]`) when Live is on. `image` is `live/thumbs/<id>.jpg`, a 160 px face thumbnail the server makes from the portrait at start-up (with ffmpeg; `""` when it could not). The portraits themselves, and everything else under `live/models/`, are never served.

A `turn` or `turn_text` that arrives while the call is paused gets `error` `paused` ("The call is paused."), then `listening`. It is not counted against the daily limit, and the call stays paused: only `resume_call` resumes it. The page keeps Pause, Slower and Say that again disabled until the call is up, so nothing they send is lost while it is connecting.

### When something fails on our side

Kim's face and voice run on this computer; only her brain needs the internet. So when a turn fails through no fault of the person, she says one short line of her own through the avatar instead of leaving a note and silence. The note above the video still appears as well.

| What failed | What she does |
|---|---|
| Hearing (Whisper answers with an error) | Says it was her end and asks them to say it again, for example "Sorry, that was a glitch on my end. Could you say that again?" |
| The brain fails, or sends nothing for 8 s (`BRAIN_WAIT_MS`), before she has said anything | The brain gets one more try, with a 5 s limit. If that fails too she says "Sorry, I lost my thread for a second. Could you say that again?" The longest anyone waits for her to speak is about 13 s, where it used to be 20 s of silence and a note. |
| The brain fails after she has started | No second try (she would say the start twice). She finishes the sentences that arrived, then says "Sorry, I lost the rest of that thought. Where were we?" |
| The third turn in a row that came to nothing in hearing | She points to the text box: "Sorry, I still can't hear you properly. You can also type it below." From then on she speaks at most once every 20 s until words get through. |
| The greeting fails | "Hi, I'm here. Give me a moment, then tell me what's on your mind." |

The wordings are in `server/live/sorry.mjs` and rotate, so the same one is never said twice in a row. These lines are not replies: "Say that again" does not repeat them. They are counted in the call stats under `sorry` by kind (`stt`, `brain`, `cut`, `type`, `hello`). The `listening` message after such a turn carries `failed: true`, and the page then does not start its "are you still there?" wait, because the person did speak. If hearing fails while Kim is still speaking, she is not made to talk over herself.

### What reaches her voice

The text sent to Kokoro has phone numbers and a few signs written out (`server/live/speakable.mjs`); captions and the saved story keep what Kim wrote. Checked on 23 November 2026 by having Kokoro read the crisis line and Whisper write down what it said: "000" was read as a single "zero", "1800 55 1800" as "eighteen oh, fifty-five, eighteen oh", and "1800 650 890" came out garbled. Written out, they are read correctly: "thirteen, eleven, fourteen", "one eight hundred, five five, one eight hundred", "one eight hundred, six five oh, eight nine oh" and "triple zero". Listen to the crisis line yourself once; a machine check is not the same as your ear.

### Checking that Kim can really hear

A part that answers is not always a part that works. On 23 November 2026 Whisper's container had lost the graphics card: it answered its health address as usual, then failed every transcription, and Kim never answered anyone for a whole call. So two real checks run:

- **When you start with `--live`.** After the three parts answer, Kokoro is asked to speak one word and must send back sound, and Whisper is sent a short spoken test sentence (`server/live/hearing-check.mp3`, made with Kokoro, so it is nobody's voice) and must send back at least one of its words. A part that fails is restarted once and checked again. The start-up lines then say "Whisper (her hearing): wrote down a test sentence".
  - If Kokoro still cannot speak, Live stays off, and the lines say why.
  - If Whisper still cannot hear, Live starts anyway, because people can type to Kim in a call. The lines say "Kim cannot hear right now" and how to see why.
  - Only the Whisper that `--live` starts is checked. If you pointed hearing somewhere else (`OPENAI_BASE_URL`, or ElevenLabs), that is not checked here.
- **While the server runs.** `/api/health` has a `hearing` field. It is `false` only when the last real check of the local Whisper failed, and `true` otherwise (including before the first check is in). The check runs in the background when someone asks `/api/health`, at most once a minute, and never while a call is on. `stt` still says only whether hearing is set up.

### When Kim answers

The page decides when you have finished speaking, on your own computer: no extra audio is sent, and there is no extra trip to the server.

- Whenever you go quiet for 0.2 s, in anything long enough to count as speech at all (0.25 s, the voice detector's own minimum, so a quick "Yes." counts too), a small model (Smart Turn v3.2, about 8 MB, see `live/README.md`) listens to what you said so far and judges whether you sound finished.
- If it is fairly sure you have finished, Kim answers straight away.
- If not, it does not ask again during that same quiet spell, and Kim waits up to 1.6 s of quiet, so a pause to think does not cut you off. (The model grows surer you have finished the longer the quiet lasts, so asking again would end a mid-thought pause early.) If you start speaking again, your next pause gets its own check.
- **How long she waits depends on what she asked.** Each of Kim's replies carries a hidden `"expect"` tag in its `@@STATE` line. `"short"` means a word or two will answer her question ("Retail or an office?"): the page then waits 0.7 s of quiet instead of 1.6 s, and passes even a faint one-word answer to Whisper. `"long"` means an open question: the page waits up to 2 s, so a pause to think does not cut you off. (A faint one-word answer is still passed to Whisper: people answer open questions in one word too.) With no tag, reply buttons on screen count as `"short"`; otherwise nothing changes (1.6 s). The values are `LISTEN` in `live-media.js`.
- **A short burst always gets the short wait.** Whatever she asked, every answer starts on the 0.7 s wait. It moves to the wait above (1.6 s, or 2 s after an open question) only once the page has heard about 0.6 s of speech in it. So a bare "Yeah", or a faint "Retail" after an open question, is answered after 0.7 s of quiet instead of 2 s. The cost: an "Um…" on its own can go as a turn. What you say next, while Kim is still thinking, joins it (see "A sentence that goes on" below).
- Without the model the page waits for a plain 0.7 s pause, as before. That happens when the model was never fetched, cannot load, or fails during a call (an error, or no answer within 0.8 s); the browser console then says so in one line.
- Mute and Pause make the model forget the audio it kept, so it never hears anything said before them.
- Talking over Kim stops her after 0.4 s of speech, counted within a plain 0.7 s window: the count starts again after 0.7 s of quiet, even though your turn can now stay open for 1.6 s. So "mm" … "right" a second apart does not cut her off. `--live` fetches the model on first use, or run `node tools/live/fetch-turn.mjs`.
- Add `?turn=off` to the page address (for example `quest.html?turn=off`) to switch the model off and compare.
- The model only decides *when* your turn ends. Whether it is sent works as before: Mute and Pause still send nothing, and a short "mm" over Kim is still dropped, but only if she is still talking when it ends. A quick "Yes." that starts as she finishes her question is a turn.
- **A sentence that goes on.** Kim thinking about your turn is not Kim talking. If you add something before her reply to that turn starts ("I've got an interview on Friday." … "At Google."), the page sends one turn with both recordings, 0.2 s apart (never over 30 s in all; past that, the new part goes alone). The server stops the old turn, as for any new turn, and Kim answers both together. Your line appears once in the conversation, as the whole. The page keeps the last turn's recording in memory only for this, until her reply starts, the call ends, or 30 s pass.

The settings are constants at the top of `live-media.js`:

| Constant | Value | What it does |
|---|---|---|
| `TURN_CHECK_MS` | `200` | How long a quiet spell lasts before the model is asked. Each quiet spell is checked once. |
| `TURN_DONE_P` | `0.6` | How sure the model must be that you have finished (0 to 1) for Kim to answer at once. |
| `MIN_SPEECH_MS` | `250` | The least speech the voice detector sends as a turn at all. Every segment that long is checked. |
| `REDEMPTION_MS` | `1600` | The longest quiet spell before your turn ends anyway, while the model is on. |
| `PLAIN_REDEMPTION_MS` | `700` | The quiet spell that ends a turn when the model is off. Also the quiet that starts the barge-in count again. |
| `WAIT_SPEECH_MS` | `600` | The speech an answer must hold before it gets the longer wait its question asked for (1.6 s or 2 s). Until then the wait is 0.7 s. |
| `TURN_TIMEOUT_MS` | `800` | The longest the model may take to answer. Longer counts as a failure: the plain pause for the rest of the call. |
| `BARGE_MS` | `400` | The speech, within one 0.7 s window, that stops Kim when you talk over her. |
| `PRE_SPEECH_MS` | `500` | The sound kept before the first moment the detector calls speech. The detector notices speech up to 0.3 s after it starts, so less than this can cut the first sound of a short answer. |
| `MAX_CLIP_S` | `30` | The longest recording sent as one turn, a merged one included. |
| `JOIN_GAP_MS` | `200` | The silence put between the two recordings of a merged turn. |

On this computer (Chrome, no GPU used) the model takes about 140 to 170 ms to answer. A finished sentence is therefore sent 0.4 to 0.5 s after the last speech the page heard, instead of 0.7 s.

### Settings

Put these in `server/.env`. Anything you set there is never overwritten by `--live`. If the GPU services are not ready, `--live` turns Live off for that run, even if `LIVE=1` is saved.

| Setting | Default | What it does |
|---|---|---|
| `LIVE` | off | `1` turns Live on. `--live` sets it for you when everything is ready. |
| `LLM_BACKEND` | `claude-code` with `--live` | `claude-code` uses your Claude subscription (owner only, see below). `anthropic` uses the API key. |
| `LLM_MODEL` | `claude-opus-5-5` | The Claude model for live calls. |
| `LLM_EFFORT` | `low` | How long Claude thinks before replying. |
| `LLM_TIMEOUT_MS` | `20000` | How long to wait for a reply before giving up. |
| `LLM_KEEP_PROCESS` | off | `1` keeps one Claude Code process for the whole call, which sends earlier pictures again; owner testing only (for comparing the timing). |
| (no setting) | always | With the Claude Code brain, a process is started as soon as a call's brain is made, and again the moment a turn is stopped or times out, so the greeting and the turn after an interruption do not wait for it to start (measured: the first answer came 1.0 s after a message to a waiting process, 1.7 s after one sent as the process started). A waiting process is sent nothing, so it asks Claude nothing, and it is stopped when the call ends. |
| `AVATAR_BASE_URL` | `http://127.0.0.1:4040` with `--live` | Where the avatar service is. |
| `AVATAR_API_TOKEN` | a random one for each `--live` run | A password for the avatar service. `--live` passes it to the avatar and makes one up if you set none. It never reaches the browser. |
| `AVATAR_NAME` | `kim` with `--live` | Which portrait to use (`live/models/avatars/<name>.png`). |
| `AVATAR_EMO_MAP` | none | Which expression each mood uses. The values are to be chosen from test renders (not measured yet). |
| `AVATAR_SPEED_MAP` | `neutral:1.08,warm:1.08,happy:1.12,concerned:1.02,surprised:1.12` | How fast Kim speaks in each mood, sent with every sentence group she says. Same `mood:number` form as `AVATAR_EMO_MAP`; each number must be 0.8 to 1.3, and a mood left out (or out of range) keeps its default. The defaults are tuned for a voice whose own speed is 1.08: every speed is scaled by the guide's `speed` in `live/avatars.json` over 1.08 (Kim, 1.05: about 0.99 to 1.09). |
| `AVATAR_ICE_SERVERS` | the avatar service's own | A list that replaces the connection helpers (STUN and TURN servers). Needed for stage 2. Written as JSON (`[{"urls":["stun:stun.cloudflare.com:3478"]}]`, with `username` and `credential` for a TURN server) it goes to the browser only, and `--live` gives the avatar service no list. Written as plain addresses separated by commas it goes to both. |
| `WHISPER_MODEL` | `Systran/faster-whisper-small.en` with `--live`, otherwise `whisper-1` | The model name sent to Whisper. With `--live` it is the model the local Whisper loads. |
| `WHISPER_PORT` | `8002` | The host port the local Whisper listens on, read by `live/docker-compose.live.yml` and by `--live` (which sets `OPENAI_BASE_URL` to match unless you set it). 8002 is used because 8001 is often taken by other tools; change `WHISPER_PORT` (it moves the container and `OPENAI_BASE_URL` together). |
| `TRUST_PROXY` | unset (`X-Forwarded-For`) | `cloudflare` when a Cloudflare Tunnel is in front of the server. See "Keeping costs under control". `--live` never sets it. |
| `LIVE_MAX_CALL_MS` | `1800000` (30 minutes) | The longest a call can last. |
| `LIVE_SWITCH_MS` | `5000` | The shortest time between two switches between C-Quest and Free chat in one call. |
| `LIVE_FRAME_EVERY` | `10` | A camera picture goes to Claude with every Nth turn (spoken and tapped turns both count; repeats, refused turns and empty transcripts do not). A whole number from 0 to 100; `1` is every turn, `0` is never apart from the greeting and the next rule. Any other value means `10`. Kim is also shown a picture on a turn where you clearly ask her to look ("can you see", "what am I holding", "how do I look" and so on). The page captures a small picture (at most 512 px wide) with every turn, and the server drops it unless one of these applies. Fewer pictures means faster replies, because a reply with a picture starts a fresh Claude Code process. |
| `LIVE_NUDGE_MS` | `5000` | How long you can stay silent after Kim has finished before she checks in once ("No rush, want me to say that again?"). Any sound from you cancels it while it lasts. If that sound came to nothing (a cough, or a word the page or Whisper did not catch), the wait starts again from its end, so she still asks. There is no second check-in until you have spoken. Never while paused or muted, during a switch, after a support reply, or after she has said to take your time. The conversation records your line as `(quiet)`. A whole number from 0 to 60000; `0` is never. |
| `LIVE_FRAME_HELLO` | `1` | `0` stops the greeting from carrying a picture (the greeting is when Kim makes her one first-look remark). |
| `GUIDE_PER_DAY` | `40` | With accounts on: how many of the journey's AI tasks (the ✦ buttons: purpose sentences, resume summary, LinkedIn About, cover letter, tailoring a job, "Tell me about yourself", STAR, practice feedback) one person is answered in a day. They are answered by the same rule as every reply: your Claude subscription for the owner's account only, `ANTHROPIC_API_KEY` for everyone else, and hidden for anyone neither can answer. Nothing asked or answered is kept. |
| `VOICE_PYTHON` | `~/.local/share/eluvo/voice/venv/bin/python`, when it is there | With accounts on: the Python that has Kokoro installed, for the Goals clip's voice to say a signed-in person's own sentence and date (`server/voice/say.py`; made on this computer, sent, and forgotten). Set it to nothing (`VOICE_PYTHON=`) to turn the spoken sentence off. `VOICE_NAME` (default `bf_emma`) and `VOICE_SPEED` (default `0.9`) are the clips' voice and speed. |
| `SAY_PER_DAY` | `60` | How many sentences one person can have spoken in a day. |

### Privacy

- A picture is sent to Claude with the greeting, every tenth turn, and when you ask Kim to look. Pictures are never stored, and earlier pictures are not sent again.
- Camera pictures and audio are handled in memory. This program never writes them to disk or to its logs.
- Nothing is captured before you press Start live.
- With the `claude-code` backend, Claude Code itself leaves a small file under `~/.claude/sessions/` with process details. It holds no conversation, picture or audio.

### Claude Code is for the owner only

The `claude-code` backend uses the owner's Claude subscription. Only the owner may use it. For anyone else, set `LLM_BACKEND=anthropic` and an Anthropic API key.

### Choosing Kim's Claude model

`LLM_MODEL` in `server/.env` selects the Claude model for live calls. To compare models for first-word speed and reply format, run the benchmark from a plain terminal. It makes about 24 real calls on your Claude subscription, sends text only, and prints only timings and check names, never what Kim said:

```
env -i HOME="$HOME" PATH="$PATH" USER="$USER" LANG="${LANG:-C.UTF-8}" node tools/live/bench-brain.mjs --out bench-brain.json
```

`--models a,b` picks which models to test. `--dry` uses a stand-in instead of the real Claude, for checking the script itself.

### Stage 2: showing it to someone else

Live runs on your computer, so someone else needs a way in. Do all of these:

1. Set `LLM_BACKEND=anthropic` and your API key.
2. Run a Cloudflare Tunnel to `localhost:8787`, and set `TRUST_PROXY=cloudflare`.
3. Add a TURN server to `AVATAR_ICE_SERVERS`, as JSON (Cloudflare's TURN service works). The tunnel does not carry the video, so without TURN the face may not appear: Kim's face and voice travel straight from this computer to the visitor's browser, and many home routers and mobile networks block that. Without TURN it still connects when both ends have IPv6, or when the visitor's router is an open kind and the list has a STUN server.
4. Set `ACCESS_CODE`. Without a code, Live only answers this computer itself. Anyone arriving through a tunnel or proxy needs the code.
5. Set `ALLOWED_ORIGINS` to the tunnel address.
6. With accounts on (`OWNER_EMAIL`), set `PUBLIC_HOST` to the tunnel's name, such as `quest.example.com`. Without it people can only sign in on this computer.

Only one person can use Live at a time.

### The timing page

On the machine itself, run `curl localhost:8787/api/live/stats`. It shows how long each step of a call takes. Other computers cannot see it.

It also counts, since the server started, numbers only:
- `noReply`: why turns ended with no reply. `empty_transcript` (Whisper heard no words), `stt_failed`, `interrupted_before_stt` and `interrupted_in_brain` (a newer turn or a stop came first), `merged` (a sentence that went on joined it), `paused`, and, for sounds the page never sent, `too_short` (under the detector's or the page's minimum), `ignored_noise` (a sound over Kim that was not real speech) and `background` (a voice further away, such as a TV or people nearby: not clearly louder than the room, so it started no turn, stopped nothing and joined no turn). The page keeps the room's level over the last 12 s (frames outside the person's own turns, her voice playing included) and the person's own level from their transcribed turns, as numbers in memory only; a segment counts as the person when it is 8 dB or more above the room and, while other voices are about, not more than 10 dB below the person (the second loudest of their last five transcribed turns). Each dropped clip's log line gives `db=` (its level) and `bg=` (the room's), in dBFS.
- `bargeIns`: how often your real speech stopped Kim's voice, and `bargeEmpty`: how many of those turns had no words, which points to Kim's own voice or a noise reaching the microphone.
- `missed`: how often Kim said "Sorry, I missed that" (below).
- `no_reply=unheard`: a sound at your level (12 dB or more above the room, for a quarter of a second or more) that the voice detector never took for speech, so it was no turn at all. The line carries its length, the detector's best score in it (`peak`) and the levels, never audio. If you said a word and Kim did nothing, look for this line: several of them mean the detector itself is missing your voice, not the rules after it. The page reports at most one every 2 s, and none while Kim is speaking or the microphone is muted.
- `rescued`: how many spoken turns the page sent although its detector called them a misfire (too little speech for it). That happens when the guide is quiet and the sound still looks like speech: at least 0.45 s long, with 2 frames scored 0.35 or more and a peak of 0.45 or more, and clearly louder than the room. The bar is that low because a one-word answer ("retail") scored only 2 or 3 such frames on the owner's microphone. A microphone with echo cancelling and noise suppression can make a clear answer score that low. Whisper decides: a rescued turn with no words is only counted (`empty_transcript`), and gets no "missed" line.

The console shows the same: each turn's timing line ends in `no_reply=<reason>` when it got no reply, a page-dropped sound prints `[live] turn no_reply=<reason>`, and each call ends with one `[live] call …` line of its counts. No words or audio are ever printed.

When a turn with at least 0.25 s of real speech comes back from Whisper with no words, Kim says one short line such as "Sorry, I missed that. Say it again?" through the avatar (not Claude), at most once every 20 s. The conversation records your line as `(inaudible)`. The local Whisper is always asked with `vad_filter=false`, since the page's own detector already decided what is speech.

### Licence note

Ditto's face-detection models appear to derive from InsightFace, which is licensed for non-commercial research. Resolve this before any commercial use.

## What has and has not been tested

The server and page were tested end to end against stand-in services that imitate Anthropic, ElevenLabs and OpenAI. They have not yet been run with real keys, so the first run with yours is the real test. The start program was tested on Linux; `start.bat` has not been run on Windows, nor `start.command` on a Mac. The request formats for ElevenLabs and OpenAI were taken from their public documentation as of November 2026.

Live Kim: unit and integration tests ran against stand-ins, and a headless browser check ran against stand-ins. The real avatar, Kokoro and Whisper on the GPU have not been run yet. The frame rate, the timing, talking over Kim, and vision have not been run yet either. The start program's `--live` steps were tested with fakes, not with real Docker.

Known limits of Live:

- A dropped connection ends the call with a plain note. There is no automatic reconnect: press Start live again, and the saved story carries on.
- After a late interruption, the saved conversation can include a sentence Kim was cut off before finishing.
- A cough or other short noise can cut Kim off without starting a turn.
- Sentence splitting does not break after a closing quote, so a quoted sentence and the one after it are spoken as one.
