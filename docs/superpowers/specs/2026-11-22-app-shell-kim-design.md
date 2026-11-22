# Eluvo as an app: phone-style site, and "Call an AI professional" (Kim)

Date: 2026-11-22. The owner's decisions are marked **(owner)**. The rest are the controller's calls.

## Why
Eluvo is a brand that helps people with their working life: "Elevating lives". It has sections: an AI professional to talk to, human professionals, videos, tests and personality analysis. The AI conversation is one section, not the whole product. The site should feel like the Eluvo app and lead people to install it.

## Goals
1. **(owner)** Every page looks like a phone app, even on a full screen: one phone-width column, centred.
2. **(owner)** The home page is about the app and about installing it.
3. **(owner)** The AI conversation is "Call an AI professional". The professional is Kim, alone. The cartoon avatar and Ali are removed.
4. **(owner)** In the call the person can speak or type.
5. **(owner)** If video cannot run, the page says so. There is no text-only fallback chat.

6. **(owner, 15:06)** "The app is Kim, basically." The installed app opens straight into Kim's screen (manifest start URL `quest.html`), and the AI professional tab is the first and default tab. The home page is the public front door: it is about the app and how to install it. Ali is removed; only Kim.

## Non-goals
- No native app, and no store listing. No real content for Videos, Tests or Personality analysis.
- No change to the brand's colours, fonts or logo (`brand-guide.html` is the reference).
- No change to the booking link or to what the professionals and providers pages say.

## Anti-goals
- A desktop layout that reads as a broken or shrunken website. It must read as a deliberate app frame.
- Anything that suggests Kim's AI is the real Kim.

## Design

### App shell (all pages: `index.html`, `quest.html`, `coaches.html`, `providers.html`)
- **Column.** Max width 430 px, centred, full height (`100dvh`). On screens wider than about 500 px the column sits on a calm brand-coloured backdrop with a soft shadow and rounded corners, like a phone on a desk. On phones it is edge to edge and respects the safe-area insets.
- **Top bar.** A fixed app bar: the Eluvo logo and the page title.
- **Bottom tab bar.** Fixed, with four tabs: Home, AI professional, Professionals, More. More holds providers, the privacy notice and Install. Tabs are real links, with labels, `aria-current` and 44 px targets.
- **One shared stylesheet and one small script** (`app.css`, `app.js`) for the shell, so the pages cannot drift apart. Pages keep their own content styles.
- **Wide content** on the professionals and providers pages (tables, filters, multi-column cards) is reflowed to one column. No horizontal scrolling.

### Home (`index.html`)
The long landing page is replaced by an app home, top to bottom:
1. **Hero:** "Eluvo" and "Elevating lives", with one line on what the app does for your working life.
2. **Install card:**
   - an "Install Eluvo" button that uses the browser's install prompt where it exists (Android and desktop Chrome);
   - short "Add to Home Screen" steps on iPhone;
   - **(owner)** App Store and Google Play badges marked "Coming soon", not linked.
   
   The card is hidden when the site is already running as an installed app.
3. **Section tiles:**
   - Call an AI professional (Kim) → `quest.html`;
   - Talk to a professional → `coaches.html`;
   - **(owner)** Videos, Tests and Personality analysis as tiles marked "Coming soon", not clickable.
4. **A short "How it works"** in three steps, reusing the current copy where it fits, and the footer links.

Useful copy from today's page is kept where it fits; the rest goes. The page title and social tags are updated.

### Installable web app
- **`manifest.webmanifest`:** name, short name, the existing icons plus a 512 px and a maskable icon made from the logo, the brand theme colour, `display: standalone`, start URL `./`.
- **A minimal service worker:** it caches the shell (HTML, CSS, JS, icons) for fast start-up and shows a simple offline page.
  - It must never cache `/api/*`, `/avatar/*`, the WebSocket, or any model or media stream.
  - It uses a versioned cache, so a new release replaces the old one.
- It works from `localhost`, and through the tunnel over https.

### Call an AI professional (`quest.html`)
- **The cartoon stage, its typed-chat screen and the guide picker are removed.** The page is the call screen, inside the app shell.
- **Before the call:** Kim's photo, "Kim, AI professional", a line that she is an AI modelled on Kim's coaching approach and not Kim herself, the C-Quest / Free chat choice, and one Call button. The camera and microphone permission request and its explanation stay as they are.
- **In the call:** the video fills the column. Captions, reply chips, the pill and the controls (Mute, Pause, Slower, Say that again, End) are laid out for a phone.
- **A text box with Send** sits above the controls. A typed message uses the existing `turn_text` path with `typed: true` (up to 1000 characters; a tapped reply stays at 300), is shown in the transcript, and is answered by voice and face like a spoken turn. Typing does not need the microphone to be unmuted.
- **(owner) If video cannot run** (permission refused, avatar not ready, Live switched off), a clear message says what is wrong and how to fix it, with a retry. No text chat.
- **Ali is removed:** `live/avatars.json`, his portrait and thumbnail, `rules-ali-*`, the `PERSONAS` entry, the guide picker and its storage key.
  - `server/rules.txt` and the pinned rules become Kim's. The pins are updated deliberately. The crisis and safety lines stay byte for byte.
  - A saved Ali story continues with Kim (one story per person).
  - Stored keys are migrated once: `cquest-session-v1` is used if `cquest-session-kim-v1` is empty.
- **Wording:** "guide" becomes "AI professional" in what people see. In the rules, Kim still knows she is an AI and says so if asked.
- **`/api/chat`** (typed chat on the server) is no longer used by the page. It stays in the server for now; the profiles plan decides its fate (see below).

### Effect on the profiles plan (`2026-11-20-user-profiles.md`)
- Sign-up and sign-in pages move into the app shell.
- One AI professional, so there is no persona in stories or sessions (already "one story per person").
- Task 8 (typed chat per user): typed turns inside the call are saved by Task 7's live saving. `/api/chat` stays server-only, with no page.
- Task 13's profile page becomes a tab or a More item.

## Approaches considered
- **A. One shared shell (CSS and JS) applied to the existing pages (chosen).** Smallest change, keeps every page's content and scripts, and keeps one place for the frame.
- **B. A single-page app with client routing.** Smoother tab changes, but a rewrite of four pages and of the build tool. Not worth it now.
- **C. Wrap the old pages in iframes inside a phone frame.** Fast, but it breaks camera and microphone permissions, links and installability.

## Left to the builder
- Exact spacing and the look of the tiles, within the brand guide.
- The tab icons (inline SVG, no icon library).
- How `tools/build-site.mjs` learns the new files.

## Verification
- **Screenshots** of every page at 390 px and at 1440 px wide.
- **No horizontal scroll**; keyboard and screen-reader pass on the tab bar and the call controls.
- **Lighthouse installability** passes. The service worker never serves `/api` or `/avatar`.
- **A full call:** speak a turn, type a turn, tap a chip, End. Free chat and C-Quest both work.
- **Tests** stay green, and new tests cover:
  - `turn_text` from the text box;
  - the storage migration;
  - no Ali anywhere (grep test);
  - the rules pins.
