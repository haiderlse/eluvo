# Eluvo: launch readiness

**Date:** 27 November 2026, with your decisions of 28 November, the phone checks of 28 November, and the move to
your own computer on 30 November. **Branch:** `feat/journey` (it goes into `main` as a fast-forward, with no conflicts).
**What was checked:** the whole site as GitHub Pages would publish it, plus the journey's Purpose session, then
the live site on Chrome for Android, and on 30 November the site at its new address.

## In short

**The launch address is https://eluvo.theclarus.org** (you, 30 November). The site runs on your computer and reaches
people through a Cloudflare tunnel. The GitHub site is switched off. How it works is in
`docs/launch/2026-11-30-hosting.md`.

Every release check passes at the new address, as an Android phone and as an iPhone. Every page and every session
screen that was checked passes the automated accessibility audit. No page contacts another site when it opens. The
journey's answers never leave the phone. Kim answers only people who have the access code.

Two things changed for the worse with the move, and both are known:

- **A first visit is slower.** On a slow phone connection the map takes about 3.2 s here and took about 2.2 s on
  GitHub, measured from this computer. From Australia it will be slower again if this computer is far away, because
  every file is fetched from it. Later visits open from the phone's saved copy. Two fixes are listed under "Soon
  after launch".
- **The site is up only while this computer is on and online.**

Three things still need people: three answers from you for the privacy notice (who runs Eluvo, an email, and the
country this computer is in) and then an adviser; a try on an iPhone; and the pilot, which can cover the iPhone too.

## Launch checklist

The engineering side is done; the rest needs a person. Each open item names who does it, and links what is ready for
them.

- [x] Every page passes the automated accessibility audit (Lighthouse, phone): 100 on every page and on each session screen checked.
- [x] It works in all three browser engines:
  - Chromium (Chrome, Android): every release check passes.
  - WebKit (Safari, iPhone), as a touch phone: every check passes.
  - Firefox 159: every check passes.
  - Reloading with no connection can only be tested in Chromium. In WebKit and Firefox the check confirms instead that the installed app keeps the map and its fonts.
- [x] It is fast on a slow phone connection: the map's largest paint is about 1.8 s, the other pages about 1 s.
- [x] No page contacts another site when it opens. The fonts are Eluvo's own.
- [x] It works offline once installed, fonts included.
- [x] A missing address shows Eluvo's own page.
- [x] On the static site, the call page explains that Kim isn't switched on instead of blaming the visitor's connection.
- [x] The help lines are checked against official sources (27 November 2026).
- [x] There is a release check to run before each release: `tools/e2e/journey.e2e.mjs`.
- [x] **The launch address (you, 30 November):** https://eluvo.theclarus.org, a permanent Cloudflare tunnel to the
  site on your computer, started by two services that come back by themselves after a restart. At that address:
  - every release check passes, as an Android phone (35 of 35) and as an iPhone (34 of 34);
  - each page arrives exactly as the server sends it. Cloudflare had been adding a visitor-analytics script and a
    bot check to every page of the domain; the server now tells it not to alter anything;
  - a missing address shows Eluvo's own page, and the files travel packed, as they did on GitHub;
  - Kim refuses anyone without the access code.
- [x] **The GitHub site is switched off (you, 30 November).** `haiderlse.github.io/eluvo` answers "not found". The
  code stays on GitHub. A push publishes nothing now.
- [x] **Kim at launch (you, 30 November):** she stays behind the access code at the new address. Before the code
  goes to anyone new, she needs an Anthropic API key in place of your Claude subscription, which may answer for you
  only. This replaces the choice of 28 November, when the GitHub site said she wasn't switched on.
- [x] **The forms (you, 28 November):** the coach waitlist and the pilot request are off their pages (hidden, not deleted) until you choose where they send.
- [x] **Her (28 November):** she agreed all 40 new or changed lines on her sign-off page. `journey/wording-changes.json` records it.
- [x] **The privacy notice, reviewed (28 November):** every claim in the draft was checked against the live site and
  Chrome for Android, and the notes now give the law as it stands on 28 November (the small-business exemption, APP 1.7
  to 1.9 from 10 December, the Children's Online Privacy Code not yet registered). Three small corrections were made
  to the draft.
- [ ] **You, then an adviser:** the privacy notice. Three answers only you can give: who runs Eluvo (and an ABN if
  there is one), the email for privacy questions and complaints, and the country this computer is in. The draft is
  `docs/launch/privacy-notice-draft.md`. It was rewritten on 30 November for the new hosting: Cloudflare in place
  of GitHub, and calls with Kim for people who have the code.
- [x] **Chrome for Android (28 November),** on the live site, in the Android emulator (a Pixel 6 with Android 15, Chrome
  124 and Google's own voices; not a physical phone):
  - "Read this to me" read the whole screen with the phone's own "English Australia" voice, then the button went back;
  - "Save as an image" put the picture in Downloads, in Eluvo's own font;
  - a real double tap on Next (two Android taps) moved one screen and saved nothing on the next;
  - with the phone's keyboard up, the field being typed in stayed in view;
  - the map and More opened in airplane mode, and Chrome found the app installable;
  - a help line's number opened the dialler with the number filled in, and nothing was called.
- [ ] **You: an iPhone.** Safari for iPhone cannot run on this computer. WebKit, run as a touch phone, passes every
  release check. The code paths that Safari treats differently were also checked: reading starts inside the tap, text
  fields are 17 px so Safari does not zoom into them, and a quick second tap stays a tap after zooming in (fixed on 28
  November). Still to see on a real iPhone: "Read this to me", where "Save as an image" puts the picture (Safari saves
  to the Files app, not Photos), and a double tap on Next. The pilot covers this if one of the five has an iPhone.
- [x] **A practice run of the pilot guide (28 November),** on the live site as an iPhone: 15 screens, 1,173 words
  (about 6 minutes of reading at an average pace, 10 for a slow reader), no tap target under 44 px, no page errors. The
  guide was out of date and is fixed: it now opens the live site instead of the owner's share link, quotes what Kim's
  page says, lists the screens by heading (Safari on an iPhone does not show the address after #), names all three ways
  to keep the sentence, and records each person's phone.
- [ ] **You:** the pilot with five young people, if you want it before launch. The guide is `docs/journey/testing/2026-11-27-pilot-test-guide.md`.
- [x] **Merged into `main`** on this computer (you, 28 November).
- [x] **Pushed and live on GitHub (you, 28 November), until 30 November.** `main` was pushed to GitHub and the site
  was live at `haiderlse.github.io/eluvo`. Every release check passed there, and Lighthouse on the home page gave
  accessibility 100, best practices 100, SEO 91. It was switched off on 30 November (above). Pushing any later change
  to GitHub still needs your go-ahead; it now only backs the code up.

## What is launched

- **At https://eluvo.theclarus.org, open to everyone:** the map, with Purpose as a guided session and the other areas
  as before; More; Professionals; Providers; About; and pages for offline and for a missing address.
- **Kim (live video calls)** runs on the same computer, with its graphics card, and stays by invitation. Her page says
  "This preview is by invitation" and asks for an access code. She takes one caller at a time.
- **A static copy** (any plain web host, as GitHub was) still works without the server. There the call page says "Kim
  isn't switched on for this site yet".

## Where it stands

| Check | Result |
|---|---|
| Automated tests | 1,603 of 1,603 pass (30 November); 95.7% of lines covered |
| The new address, https://eluvo.theclarus.org (30 November) | Release checks: 35 of 35 as an Android phone, 34 of 34 as an iPhone. Pages arrive unchanged through Cloudflare (compared byte for byte). No cookie is set. A visit sends the server one question (is Kim on?) and none of the person's answers. Kim's routes answer 401 without the access code |
| Speed at the new address, first visit, slow phone connection (1.6 Mbit/s, 150 ms delay, a 4× slower phone CPU; measured from this computer on 30 November, the middle of three runs) | Map: largest paint 3.2 s here, 2.2 s on GitHub the same day by the same method (good is under 2.5 s). More, Professionals and the call page: 0.7 to 0.8 s here, 0.5 s on GitHub. A first visit to the map asks for 62 small script files. Here each one is fetched from this computer, and Cloudflare keeps no copy; on GitHub they came from a copy near the visitor |
| Chrome for Android (Android emulator, Pixel 6, Android 15, Chrome 124), on the live site | Every check passes: reading aloud with the phone's own voice, the saved picture, a real double tap on Next, the keyboard, offline, installable, the dialler |
| Browser checks before a release (`node tools/e2e/journey.e2e.mjs`) | Every check passes: Sam's whole session, double taps on Next and Finish, the phone's Back and Forward, keyboard focus never hidden under the foot, the foot at the bottom at two phone sizes, the help sheet by keyboard, no page contacting another site, and the installed app opening offline with its fonts |
| Browser engines (`E2E_BROWSER=chromium`, `webkit` or `firefox`) | Chromium 153: every check passes. WebKit 27.2 (Safari's engine, as on an iPhone), run as a touch phone: every check passes. Firefox 159: every check passes. Playwright can emulate a reload with no connection only in Chromium; in WebKit and Firefox the installed copy is checked instead |
| Lighthouse, phone (accessibility) | 100 on every page: map, welcome, More, Professionals, Providers, About, the call page, Talk to a person, offline. Also 100 on the session's reasons and sentence screens, on its end screen and on the finished map |
| Lighthouse (best practices) | 100 on every page |
| Lighthouse (SEO) | 90 to 100. The only point lost on any page is the "More" tab's one-word link, which stays: it is a tab name |
| Speed before the move (27 November: Lighthouse's simulated slow 4G and 4× slower CPU, served like GitHub Pages) | Map: largest paint about 1.8 s. The other pages about 1 s. The row above replaces this for the new address |
| Layout shift | None on the map, More, About or Professionals. At the new address the call page, with its invitation box, scores 0.01 (30 November), which is good (under 0.1) |
| Help lines | Checked against official sources: Lifeline 13 11 14 (24/7), Kids Helpline 1800 55 1800 (24/7, ages 5 to 25), eheadspace 1800 650 890 (ages 12 to 25, 3pm to 10pm local time, not a crisis service), 000. The lists on More and the call page now give headspace's ages and hours |
| Other areas (the older step screen) at 360 × 640 | Values, Goals, Strengths and Stretches walked step by step: 27 steps, nothing too wide, no tap target under 44 px, no page errors |
| Privacy | No page contacts another site when it opens; the fonts are now served by Eluvo, not Google. The journey's answers stay in the phone's browser. This computer keeps no record of visits. Cloudflare carries every request and, on some visits, asks the browser for a technical report (the privacy draft says so). Under-18s see "Not yet, but soon", with a careers adviser and Kids Helpline. No secrets are in the repository |
| Offline | The installed app opens with no connection, fonts included. A new release replaces the old copy at once |

## Fixed in this review

- **Fonts:** the site now serves its own fonts (Bricolage Grotesque, Outfit and Figtree, under the SIL Open Font
  License) instead of fetching them from Google. That is one less outside party with each visitor's address, and the
  fonts now work offline (`7663024`).
- **Contrast:** the "Verified" tag on Professionals and the "Coming soon" store badges on About now pass 4.5:1
  (`4255c19`).
- **The site's own 404 page:** a missing address shows the app with a way back to the map, not GitHub's error
  page (`27d0714`).
- **No server on a static copy:** a static copy says so (`config.js` is `null`). GitHub Pages no longer requests
  `/api` on every page, and the call page explains instead of blaming the connection. The Eluvo server still
  names itself (`24d78c4`).
- **"Read this to me":** when a phone has no voice to read with, a line now says so, and a slow speech engine gets three
  seconds (`08a37ad`).
- **Release checks:** the browser checks are now a script to run before each release (`39c46e9`). The README was
  corrected: the installed app starts on the map.
- **headspace's ages and hours:** the help lists on More and the call page now say "ages 12 to 25, 3pm to 10pm" (`4358bf1`).
- **The browser checks in three engines:** Chromium, WebKit (Safari's engine, as an iPhone) and Firefox, with a fresh browser
  for each check, and `E2E_ONLY` to run a few (`30d0b47`).
- **Ready for her and the adviser:** the wording sheet (`docs/journey/wording-to-agree.md`, written by
  `node tools/wording-sheet.mjs`) and a draft public privacy notice (`docs/launch/privacy-notice-draft.md`).
- **A quick second tap is a tap at any zoom (28 November):** Safari on an iPhone turns double-tap zoom off only at
  the page's first zoom. Buttons and links now take `touch-action: manipulation`, and pinch-zoom still works (`86abf4b`).
- **A double tap on Remove in the plan (28 November):** Remove takes a job or a row out at once and the list closes up,
  so the second half of a double tap could land on the next Remove. In the first moment after a removal, another one
  now does nothing, as for Next (`a4e8e09`). Found by the review of the tap fix.
- **The pilot guide (28 November):** brought up to date with the live site, after a practice run.
- **Tried and dropped:** preloading the journey's modules. Measured over HTTP/2 with compression it made no
  difference (about 1.8 s with and without), so it was not kept.
- **The move to your computer (30 November),** found by running the release checks at the new address:
  - **Cloudflare was adding two scripts to every page:** a visitor-analytics script and a bot check, on every page
    of your domain. The server now sends its files with `no-transform`, and each page arrives unchanged (`3cb1e67`,
    `8aec073`).
  - **Files travel packed again:** with `no-transform` nothing in between packs a file, so the server does (Brotli,
    or gzip). Text files travel at about a third of their size (`19c30a0`).
  - **A missing address shows Eluvo's own page again,** at any depth. GitHub did this for the static site; the
    server answered with a line of code (`19c30a0`).
  - **The pages name the new address** when they are shared (`2de8800`).
  - **The release checks note Cloudflare's report-only policy** instead of failing on it. Nothing is blocked by it
    (`d79ab84`).
  - An independent review of these changes found nothing serious. One small point was fixed (`8aec073`).

## Decisions only you (or she) can make before launch

1. **Kim on the public site (decided 30 November: behind the access code).** Her page asks for the code, and "Try
   Coach Kim's AI" on Professionals and "Try the check yourself" on Providers lead to it. Opening her to everyone
   will need:
   - an Anthropic API key (your Claude subscription is for you only; see `server/README.md`). This is also needed
     before the code goes to anyone new;
   - a relay for her video, so her face connects on mobile networks;
   - a privacy notice that an adviser has read (the draft now covers calls);
   - a check against eSafety's codes for AI chatbots;
   - more than one caller at a time, which this computer cannot do today.
2. **Her agreement to the new wording (done 28 November).** She agreed all 40 entries in `journey/wording-changes.json`.
   The sheet to read and tick is `docs/journey/wording-to-agree.md` (written by `node tools/wording-sheet.mjs`).
3. **The pilot first?** The sessions design says to test Purpose with five young people before the other areas become
   sessions. The guide is `docs/journey/testing/2026-11-27-pilot-test-guide.md`. Chrome for Android was tried on 28
   November in the Android emulator. An iPhone is still to try ("Read this to me", "Save as an image", a double tap on
   Next), and the pilot covers it if one of the five has an iPhone.
4. **Privacy and legal.** This is not legal advice; please ask an adviser. A draft public notice is in
   `docs/launch/privacy-notice-draft.md`, checked against the site on 28 November and rewritten on 30 November for
   the new hosting. It covers your computer and Cloudflare as host, calls with Kim, Cal.com, overseas handling and
   complaints. Three gaps are yours to fill: who runs Eluvo, a contact email, and the country this computer is in.
   - Who is responsible for the data, and whether the Privacy Act applies to Eluvo (small businesses are often
     exempt).
   - If Kim or accounts go public: the privacy notice must name the AI services and the countries their servers are
     in (Australian Privacy Principles 1 and 8).
   - The OAIC must register its Children's Online Privacy Code by 10 December 2026. Its start date is not set yet. It
     covers services likely to be used by children. Eluvo already turns under-18s away and keeps the journey on the
     phone, so read the code once it is registered.
   - eSafety's industry codes have covered AI chatbots since 9 March 2026. They matter if Kim goes public.
5. **Publishing (changed 30 November).** A release now goes to the launch copy on this computer; the steps are in
   `docs/launch/2026-11-30-hosting.md`. A push to GitHub only backs the code up, and I still do not push without your
   go-ahead. The repository is public, so anyone can read `docs/` (designs, plans and the pilot guide) there. The
   site itself never serves `docs/`. Her trial copy is not committed.
6. **"No, let me change it"** on the "Read it back" screen moves on like "Yes"; the boxes are one screen back. This is
   her flow to decide, and the pilot guide watches it.
7. **The coach waitlist and the pilot request (decided 28 November: off the pages for now).** Both sections, and the
   buttons that jumped to them, are hidden. When you choose where they send (an email address, a form service, or
   the server), I wire them up and take `hidden` off.
8. **eheadspace on the support screen.** The lists on More and the call page now give its ages and hours. The
   support screen's list is her wording ("headspace", with no hours), so it waits for her. It is open 3pm to 10pm and
   is not a crisis line.

## Soon after launch

- A content security policy: **done for the map page** (28 November), the app itself. It allows only Eluvo's own
  scripts, styles, fonts and requests. All the release checks pass under it in Chromium, WebKit and Firefox, and an
  injected script or inline style is refused in all three. The other pages still have their own inline styles and
  scripts, so each needs its own policy.
- **A faster first visit at the new address.** The map takes about 3.2 s on a slow connection, against 2.2 s on
  GitHub. Two things to try, each measured before it is kept:
  - let Cloudflare keep the site's files near the visitor for a few minutes (a cache rule for this address in your
    Cloudflare dashboard), with the server stamping each file so a check for a newer one is cheap;
  - send the map's 62 script files as one file.
- **Cloudflare's technical reports.** To stop them, switch off Network Error Logging and client-side script
  monitoring for the domain in your Cloudflare dashboard. That also switches them off for your other sites there.
- **Kim's video on mobile networks:** add a relay (TURN) before her code goes to people outside your own network.
- The call page's layout shift: measured at the new address on 30 November, with the invitation box: 0.01. Nothing to fix.
- **Before accounts or Kim go public:** some "tap again" buttons take a double tap as both the first tap and the
  "yes": Clear and Remove on Your profile (`account/profile.page.js`), "Clear free chat" (`live.js`), and "Start over"
  on the call page (`artifact/c-quest.html`). None of them is on the static site. Each should ignore a "yes" in the
  first 400 ms after it asks, as Remove in the plan now does. No test runs these scripts yet, so add one with the fix
  (the review of 28 November).
- Counting visits, which needs a privacy decision first (open decision 5 in the sessions design).
- The pilot review's smaller points:
  - ~~a single very long word runs off the saved picture~~: fixed on 28 November (it is broken where the line ends);
  - the podium's text is fixed, and Values will need its own;
  - phones that ran an earlier build keep "started" after only looking at the opening;
  - one old commit fails its tests, which matters only when searching history.

## Before each release

```
node --test server/test/*.test.mjs            # the automated tests
node tools/e2e/journey.e2e.mjs [address]      # the browser checks (the site running, Playwright installed)
```

Then run Lighthouse in phone mode on the map, More, Professionals, About and the call page.

A release goes to the launch copy on this computer, not to GitHub. The steps, and the two commands that check the
new address as an Android phone and as an iPhone, are in `docs/launch/2026-11-30-hosting.md`.

## Sources

- Help lines: [headspace, connect 1-on-1](https://headspace.org.au/online-and-phone-support/connect-with-us/),
  [healthdirect, mental health helplines](https://www.healthdirect.gov.au/mental-health-helplines),
  [Department of Education, emergency support services](https://www.education.gov.au/about-department/contact-us/emergency-support-services)
- Children's privacy: [OAIC, Children's Online Privacy Code exposure draft](https://www.oaic.gov.au/news/media-centre/oaic-releases-exposure-draft-of-the-childrens-online-privacy-code),
  [Corrs Chambers Westgarth on the draft](https://www.corrs.com.au/insights/oaics-childrens-online-privacy-exposure-draft-from-consultation-to-code)
- AI chatbots: [eSafety, overview of the Phase 2 industry codes](https://www.esafety.gov.au/sites/default/files/2025-09/Overview-of-the-Phase-2-Industry-Codes.pdf),
  [eSafety on AI companions](https://www.esafety.gov.au/newsroom/media-releases/esafety-report-shows-ai-companions-are-putting-children-at-risk)
