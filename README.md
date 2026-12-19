# Eluvo

Grow forward.

Eluvo is an app for your working life: "Elevating lives". You work through your map, or talk to a human professional. Every page is a phone-width app screen, and the site installs as an app that opens on the map. Live at https://eluvo.theclarus.org/.

**Calls with Kim, the AI professional, are paused for now** (the owner, December 2026). The site shows no way to call her, and `quest.html` says the calls are paused, with a way back. The call's code, the server's `/api/live` and her avatar are all still here: see [Pausing and bringing back calls with Kim](#pausing-and-bringing-back-calls-with-kim).

Kim is an AI modelled on Kim's coaching approach. She is not Kim herself, and the pages say so.

## Run it on your own computer

1. **Download.** On the repository page press the green **Code** button, then **Download ZIP**, and unzip it. (Direct link: https://github.com/haiderlse/eluvo/archive/refs/heads/main.zip)
2. **Install Node.js** if the computer does not have it: get the LTS version from https://nodejs.org.
3. **Start.**
   - Windows: double-click `start.bat`. If Windows shows "Windows protected your PC", press **More info**, then **Run anyway**.
   - Mac: double-click `start.command`. If macOS refuses to open it, right-click the file and choose **Open**, or allow it under System Settings, Privacy & Security.
   - Linux, or any terminal: `node tools/start.mjs`

The first start installs what the server needs, asks for your keys, then opens the site at http://localhost:8787/. What you paste is hidden as you paste it, and is saved in `server/.env` on your computer only. Keep the window open while you use the site; close it to stop.

| Key | What it gives | Needed? |
|---|---|---|
| Anthropic API key | Replies when the call's brain is set to `anthropic`, and `/api/chat` (which no page uses now) | No, when calls answer through Claude Code (the default for Live). |
| ElevenLabs API key and Voice ID | `/api/tts` and hearing through ElevenLabs | No. |
| OpenAI API key | Hearing through Whisper, if there is no ElevenLabs key | No. |

To change a key later, start with `--keys` (for example `node tools/start.mjs --keys`) or edit `server/.env`.

Only this computer can reach a site started this way.

## Calling Kim (Live)

Paused for now: see the next section to switch the calls back on. Kim only talks on a video call: a photoreal, hands-free call where you speak or type, she answers in a moving face, and she can see you through your camera. There is no text-only chat. When video cannot run (Live is off, the avatar is still starting, or the camera and microphone were refused) the call page says what is wrong and how to fix it, with a way to try again.

The call runs on your own computer's graphics card. It needs an NVIDIA graphics card with about 6 GB of free video memory, Docker with the NVIDIA runtime, about 35 GB of disk space, and Chrome. After the one-time setup, start it with:

```bash
node tools/start.mjs --live
```

The setup, settings, privacy rules, how to show it to someone else, and what has been tested are in `server/README.md` (parts of it still describe the earlier site, with its typed chat and cartoon stage).

## Pausing and bringing back calls with Kim

One switch: `KIM_CALLS` at the top of `tools/build-site.mjs` (now `false`). Set it, then run `node tools/build-site.mjs`. While it is `false` the build:

- writes `quest.html` as a short "Calls with Kim are paused for now" page with links to the map and to a person, loading none of the Live scripts (so nothing opens `/api/live`);
- writes `hidden` on everything marked `data-kim-call`: the Kim tab (in `tools/shell.html`) and the "Talk to Kim" links on the map's no-script page, People, Providers and About;
- puts `data-kim-calls="off"` on every page's `<html>`, which the map reads (no "Talk to Kim" on the welcome, no Kim card on Ask for support, no "Talk it through with Kim" on a step) and the sign-in pages read (afterwards they go to the map, not the call page);
- leaves the "Call Kim" shortcut out of `manifest.webmanifest`.

Set it back to `true` and rebuild, and all of it returns as it was. Mark any new link to the call with `data-kim-call`.

## The app

- `app.css`, `app.js` – the shell every page shares: one 430 px column (a phone on a desk on wide screens), the top bar, and the bottom tabs (AI professional, Home, Professionals, More). A page says which tab it is on its `<body>`: `class="app" data-page="ai|home|pros|more" data-title="..."`.
- `manifest.webmanifest`, `icon-192.png`, `icon-512.png`, `icon-maskable-512.png` – the installable app. It starts on the map (`index.html`).
- `sw.js` – a small service worker: it keeps the shell (pages, styles, scripts, icons) and shows `offline.html` with no connection. It never answers or keeps `/api/*`, `/avatar/*`, the avatar's pictures, the voice models or any media. Its cache is named after a hash of the shell's files, stamped by `node tools/build-site.mjs`, so run that after changing any page.

## What is in here

- `index.html` – the app's home: what Eluvo is, how to install it (an Install button, Add to Home Screen steps for iPhone, store badges marked "Coming soon"), and its sections.
- `quest.html` – "Call an AI professional": the call with Kim, generated from `artifact/c-quest.html` by `node tools/build-site.mjs`. While calls are paused (`KIM_CALLS`), a note that says so instead.
- `artifact/c-quest.html` – the one source file for the call page and for Kim's rules (`server/rules*.txt`).
- `more.html`, `offline.html` – the More tab (install, privacy notice, help lines, links), and the page shown with no connection.
- `server/` – the server that holds the API keys (Anthropic, ElevenLabs, optionally OpenAI Whisper). See `server/README.md`.
- `start.bat`, `start.command`, `tools/start.mjs` – start the site on your own computer (see above).
- `config.js` – where the website looks for that server: `null` in this folder (a static copy, such as GitHub Pages, has no server, so the call page says Kim isn't switched on for this site), or a server's address. The Eluvo server answers `/config.js` itself with its own address.
- `coaches.html` – the Professionals tab: Kim Ali's profile and booking link, then the pitch for coaches (how the AI coach is trained, what coaches keep, waitlist).
- `providers.html` – pitch page for employment providers and universities, with an example cohort dashboard (under More).
- `brand-guide.html` – brand guide v2: logo, colours, type, tagline, voice.
- `fonts/` – the site's own fonts (Bricolage Grotesque, Outfit, Figtree, under the SIL Open Font License): no page asks another site for them, and the installed app keeps them offline.
- `tools/e2e/journey.e2e.mjs` – browser checks to run before a release, with the site running and Playwright installed: `node tools/e2e/journey.e2e.mjs [address]`. They walk the Purpose session as a young person would (real taps, double taps, Back and Forward, the keyboard, two phone sizes, the service worker offline) and exit 1 if anything fails. `E2E_BROWSER=webkit` (Safari's engine) or `firefox` picks the browser; `E2E_PHONE=1` makes it a touch phone.
- `logo/` – logo SVGs (full, reversed, symbol). `kim.jpg` and `kim-avatar.jpg` are the coach photos. `og.png` is the link-preview image.

Kim Ali is the human coach and co-founder; her profile on the Professionals tab is real.

Hosted with GitHub Pages.
