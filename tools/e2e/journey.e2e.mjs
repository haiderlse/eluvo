// Browser checks of the Purpose session, run before a release: what the unit tests cannot see (layout, focus, real taps,
// the service worker, the fonts). Each check opens a fresh phone (its own browser context) and reports ok or FAIL.
//
//   node tools/e2e/journey.e2e.mjs [site address]        the address defaults to http://localhost:8787/
//   E2E_ONLY=walk,sheet node tools/e2e/journey.e2e.mjs   only those checks (the names are in CHECKS at the end)
//
// The site must be served (node tools/start.mjs, or any static server of this folder). Playwright comes from the
// project (npm i -D playwright, then npx playwright install), or from PLAYWRIGHT_MODULE (the folder of an installed
// playwright package). E2E_BROWSER picks the engine: chromium (the default), webkit (Safari's, as on an iPhone) or
// firefox; BROWSER_PATH (or CHROMIUM_PATH) names a build to run. E2E_PHONE=1 makes the page a touch phone (not in
// Firefox). Exits 1 when a check fails or a page logs an error. Added 2026-11-27 (the launch review): these were throwaway scripts during plan 4.
import { createRequire } from 'node:module';

const SITE = new URL(process.argv[2] || 'http://localhost:8787/');
const at = (where) => new URL(where, SITE).href;
async function loadPlaywright() {
  if (process.env.PLAYWRIGHT_MODULE) return createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE);
  try { return await import('playwright'); } catch { throw new Error('Playwright is not installed: npm i -D playwright, or set PLAYWRIGHT_MODULE'); }
}
const ENGINE = process.env.E2E_BROWSER || 'chromium';
const PATH_TO = process.env.BROWSER_PATH || (ENGINE === 'chromium' ? process.env.CHROMIUM_PATH : '');
const PLAYWRIGHT = await loadPlaywright();
// a fresh browser for each check: one long-lived WebKit crashed its eighth page in a row (2026-11-27)
const launch = () => PLAYWRIGHT[ENGINE].launch(PATH_TO ? { executablePath: PATH_TO } : {});
let browser = await launch();
const PHONE = process.env.E2E_PHONE === '1' && ENGINE !== 'firefox' ? { isMobile: true, hasTouch: true } : {};
process.stdout.write(`${ENGINE} ${browser.version()}${PHONE.isMobile ? ', as a touch phone' : ''}\n`);
const closeBrowser = () => Promise.race([browser.close(), new Promise((r) => setTimeout(r, 10000))]);
const failed = [];
let hostReports = 0;   // lines a host's own report-only policy logged (see phone())
const report = (what, ok, detail = '') => {
  process.stdout.write((ok ? 'ok   ' : 'FAIL ') + what + (ok || !detail ? '' : '  (' + detail + ')') + '\n');
  if (!ok) failed.push(what);
};

// A fresh phone at a size, the journey cleared, then the welcome filled in as Sam (unless fresh: false is not wanted).
async function phone({ width = 390, height = 844, worker = false, welcome = true } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, acceptDownloads: true, serviceWorkers: worker ? 'allow' : 'block', ...PHONE });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // A host may put a report-only content policy of its own on a page load (Cloudflare does on a small share of loads,
  // to list the files a page runs). Safari's engine logs every file under it as an error though nothing is blocked.
  // Those lines are the host's, not the page's: they are counted and shown at the end, and do not fail a check.
  page.on('console', (m) => { if (m.type() !== 'error') return; if (m.text().startsWith('[Report Only]')) hostReports += 1; else errors.push(m.text()); });
  const wait = (ms) => page.waitForTimeout(ms);
  const p = {
    context, page, errors, wait,
    hash: () => page.evaluate(() => location.hash),
    h1: () => page.locator('main h1').first().textContent(),
    tap: async (label) => { await page.getByRole('button', { name: label, exact: true }).first().click(); await wait(450); },
    next: async () => { await page.locator('.jr-s-next').click(); await wait(450); },
    saved: () => page.evaluate(() => JSON.parse(localStorage.getItem('eluvo-journey-v1') || '{}').areas?.pp || {}),
    close: async (what) => { report(what + ': no page errors', !errors.length, errors.join(' | ')); await context.close(); },
  };
  await page.goto(at('./'));
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  if (welcome) {
    await page.fill('#jr-name', 'Sam');
    await p.tap('18 to 25');
    await p.tap('Let’s start');
    await p.tap('I don’t know what I want yet');   // the front door: this answer opens Purpose
  }
  return p;
}
// Sam's way from the opening to the podium (two reasons), then on to the sentence step.
async function toPodium(p) {
  await p.next(); await p.tap('Not yet'); await p.next();
  await p.tap('Helping my family'); await p.tap('Doing something useful'); await p.next();
}
async function podiumToSentence(p) {
  await p.page.locator('.jr-podium-card').first().click(); await p.wait(300); await p.next();
  await p.tap('Being active or outdoors'); await p.next(); await p.next();
  await p.tap('Kids'); await p.next(); await p.tap('Ideas'); await p.next();
  await p.tap('Yes, that’s me'); await p.next();
}

// The whole session as Sam: the main way through, Back, the sheet, ×, Carry on, a reload, Earned and its picture.
async function walk() {
  const p = await phone();
  report('the welcome opens the session start', (await p.h1()) === 'Your why' && (await p.hash()) === '#/pp/1');
  await toPodium(p);
  report('two reasons open the podium', (await p.hash()) === '#/pp/2/2');
  await p.tap('Doing something useful');
  report('the picked reason rises to the top', (await p.page.locator('.jr-podium-card').first().textContent()).startsWith('Doing something useful'));
  await p.next();
  await p.tap('Back');
  report('Back from the next step lands on the podium', (await p.hash()) === '#/pp/2/2');
  await p.next(); await p.tap('Being active or outdoors'); await p.next(); await p.next();
  await p.tap('Kids'); await p.next(); await p.tap('Ideas'); await p.next();
  report('the reveal shows what she noticed', (await p.page.locator('.jr-reveal').count()) === 1);
  await p.tap('Yes, that’s me'); await p.next();
  await p.page.fill('#jr-doWhat', 'help kids'); await p.wait(300); await p.next();
  report('Read it back shows their sentence', (await p.page.locator('.jr-build-preview .jr-mark').count()) === 1);
  await p.tap('Yes'); await p.next(); await p.tap('None, it felt fine'); await p.next();
  const before = await p.hash();
  await p.page.locator('.jr-s-x').click(); await p.wait(450);
  report('× returns to the map', (await p.hash()) === '#/');
  await p.page.getByRole('link', { name: 'Carry on' }).click(); await p.wait(450);
  report('Carry on opens the same screen', (await p.hash()) === before);
  await p.page.reload(); await p.wait(500);
  report('a reload opens the same screen', (await p.hash()) === before);
  await p.tap('Not right now'); await p.next();
  report('Finish opens Earned', (await p.hash()) === '#/pp/done');
  const [file] = await Promise.all([p.page.waitForEvent('download', { timeout: 8000 }), p.page.getByRole('button', { name: 'Save as an image' }).click()]);
  report('Save as an image gives a picture', /\.png$/.test(file.suggestedFilename()));
  await file.delete();   // a download left waiting can keep the browser from closing
  await p.page.emulateMedia({ reducedMotion: 'reduce' });
  await p.page.goto(at('./#/pp/6')); await p.wait(500);
  report('under reduced motion the reveal card does not move', (await p.page.locator('.jr-reveal').evaluate((n) => getComputedStyle(n).animationName)) === 'none');
  await p.close('the walk');
}

// Two real clicks 120 ms apart on Next and on Finish: the second half does nothing.
async function doubleTaps() {
  const p = await phone();
  const twice = async () => {
    const b = await p.page.locator('.jr-s-next').boundingBox();
    await p.page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); await p.wait(120);
    await p.page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); await p.wait(500);
  };
  await p.next(); await p.tap('Not yet'); await twice();
  report('a double tap on Next saves nothing on the next screen', (await p.hash()) === '#/pp/2' && !(await p.saved()).answers?.reasons);
  await p.tap('Helping my family'); await p.next();
  await p.tap('Helping someone with a problem'); await p.next(); await p.next(); await p.tap('Kids'); await p.next(); await p.tap('Ideas'); await p.next();
  await p.tap('Yes, that’s me'); await p.next(); await p.page.fill('#jr-doWhat', 'help kids'); await p.wait(300); await p.next();
  await p.tap('Yes'); await p.next(); await p.tap('None, it felt fine'); await p.next(); await p.tap('Not right now');
  await twice();
  report('a double tap on Finish stays on Earned', (await p.hash()) === '#/pp/done');
  await p.close('double taps');
}

// The phone's Back and Forward keep them on their screen.
async function backAndForward() {
  const p = await phone();
  await toPodium(p);
  await p.page.locator('.jr-podium-card').first().click(); await p.wait(300); await p.next();
  await p.page.goBack(); await p.wait(500);
  report('the phone’s Back opens the podium', (await p.hash()) === '#/pp/2/2');
  await p.page.goForward(); await p.wait(500);
  report('the phone’s Forward keeps them on the podium', (await p.hash()) === '#/pp/2/2' && (await p.saved()).screen === 1);
  await p.close('Back and Forward');
}

// Back and the main button sit at the bottom of every screen, short and long, and nothing is wider than the column.
async function footAndWidth(width, height) {
  const p = await phone({ width, height });
  const look = () => p.page.evaluate(() => {
    const m = document.querySelector('.app-main'), f = document.querySelector('.jr-s-foot');
    return { gap: Math.round(m.getBoundingClientRect().bottom - f.getBoundingClientRect().bottom), wide: m.scrollWidth > m.clientWidth + 1 };
  });
  const seen = [];
  seen.push(await look()); await p.next(); seen.push(await look());
  await p.tap('Not yet'); await p.next(); seen.push(await look());
  await p.tap('Helping my family'); await p.tap('Doing something useful'); await p.next(); seen.push(await look());
  report(`${width}x${height}: the foot sits at the bottom of every screen`, seen.every((s) => s.gap === 0), JSON.stringify(seen.map((s) => s.gap)));
  report(`${width}x${height}: nothing wider than the column`, seen.every((s) => !s.wide));
  await p.close(`${width}x${height}`);
}

// Tab through a long screen: no control that takes focus is hidden under the pinned foot (WCAG 2.2, 2.4.11).
async function keyboardFocus() {
  const p = await phone({ width: 360, height: 640 });
  const sweep = async (where) => {
    await p.page.locator('main h1').first().focus();
    const hidden = [];
    for (let i = 0; i < 40; i += 1) {
      await p.page.keyboard.press('Tab'); await p.wait(700);   // the main area scrolls smoothly
      const r = await p.page.evaluate(() => {
        const a = document.activeElement, foot = document.querySelector('.jr-s-foot');
        if (!a || a === document.body || !a.closest('main') || foot.contains(a)) return a && a.closest('main') ? { done: foot.contains(a) } : { done: true };
        const me = a.getBoundingClientRect(), f = foot.getBoundingClientRect();
        return { name: (a.getAttribute('aria-label') || a.textContent || a.id).trim().slice(0, 30), under: me.top >= f.top - 1 };
      });
      if (r.done) break;
      if (r.under) hidden.push(r.name);
    }
    report(where + ': no focused control is hidden under the foot', !hidden.length, hidden.join(', '));
  };
  await toPodium(p); await p.page.goBack(); await p.wait(500);
  await sweep('the reasons screen');
  await p.next();   // on to the podium (Forward may not skip a screen they have not reached)
  await podiumToSentence(p);
  await sweep('the sentence step');
  await p.close('keyboard');
}

// Help me word it: a click on its text keeps the keyboard in it; Tab stays; Escape closes and focus comes back.
async function sheet() {
  const p = await phone();
  await toPodium(p); await podiumToSentence(p);
  await p.tap('Help me word it');
  await p.page.locator('.jr-drawer-sheet li').first().click(); await p.wait(150);
  await p.page.keyboard.press('Tab'); await p.wait(100);
  report('after a click on its text, Tab stays in the sheet', await p.page.evaluate(() => Boolean(document.activeElement.closest('.jr-drawer'))));
  await p.page.keyboard.press('Escape'); await p.wait(200);
  report('Escape closes the sheet and focus goes back', (await p.page.locator('.jr-drawer').count()) === 0
    && (await p.page.evaluate(() => document.activeElement.textContent.trim())) === 'Help me word it');
  await p.close('the sheet');
}

// The Roadmap redrawn (plan 7): its home, the jobs as a board with a job opening as a sheet, the resume a section to a
// screen, the check-in in two screens and the monthly review as a recap.
async function roadmap() {
  const p = await phone();
  const rm = () => p.page.evaluate(() => JSON.parse(localStorage.getItem('eluvo-journey-v1') || '{}').areas?.rm?.answers || {});
  const wide = () => p.page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
  await p.page.goto(at('./#/rm')); await p.wait(500);
  report('#/rm opens the Roadmap’s home', (await p.hash()) === '#/rm/base' && (await p.h1()) === 'Roadmap' && (await p.page.locator('.jr-rm-paper .jr-resume').count()) === 1);
  await p.tap('Open my jobs');
  report('the jobs open with focus on their heading', (await p.h1()) === 'Your jobs' && (await p.page.evaluate(() => document.activeElement.tagName)) === 'H1');
  for (const title of ['Barista', 'Kitchen hand']) { await p.page.getByLabel('Job title').fill(title); await p.tap('Save to my tracker'); }
  report('two jobs added are at Saved', (await p.page.locator('.jr-rm-stage[aria-pressed="true"]').textContent()) === 'Saved (2)' && (await p.page.locator('.jr-rm-job').count()) === 2);
  await p.page.getByRole('button', { name: 'Move to Applied', exact: true }).first().dblclick(); await p.wait(450);
  const moved = (await rm()).tracker.map((j) => j.status);
  report('a double tap on a job’s button moves that job only, and the board follows it', moved.filter((s) => s === 'Applied').length === 1 && (await p.page.locator('.jr-rm-stage[aria-pressed="true"]').textContent()) === 'Applied (1)', moved.join());
  await p.tap('Open');
  await p.page.keyboard.press('Tab'); await p.page.keyboard.press('Tab'); await p.wait(100);
  report('a job opens as a sheet and Tab stays in it', (await p.page.locator('[role="dialog"]').count()) === 1 && await p.page.evaluate(() => Boolean(document.activeElement.closest('[role="dialog"]'))));
  await p.page.keyboard.press('Escape'); await p.wait(250);
  report('Escape shuts it and focus goes back to Open', (await p.page.locator('[role="dialog"]').count()) === 0 && (await p.page.evaluate(() => document.activeElement.textContent)) === 'Open');
  await p.tap('Back to Roadmap');
  report('the home shows the jobs by stage', (await p.page.locator('.jr-rm-stage').allTextContents()).join() === 'Saved (1),Applied (1)');
  await p.tap('Keep going');
  await p.page.getByLabel('Full name').fill('Sam Taylor'); await p.wait(200);
  report('the resume opens at its first section, and the page above follows what is typed', (await p.page.locator('.jr-rs-now').textContent()).includes('SAM TAYLOR') && (await p.page.locator('main h2:visible').first().textContent()) === 'Contact details');
  for (let i = 0; i < 9; i += 1) await p.tap('Next');
  report('after her nine sections, the whole page and her closing buttons', (await p.page.getByRole('button', { name: 'Download as Word', exact: true }).isVisible()) && (await p.page.locator('.jr-rs-now').count()) === 0 && !(await wide()));
  await p.tap('Back to Roadmap'); await p.tap('Check-in');
  await p.page.locator('.jr-rm-face').nth(0).click(); await p.wait(200);
  await p.tap('Next'); await p.tap('Calm'); await p.tap('Save check-in');
  const kept = await rm();
  report('the check-in in two screens saves how it felt and the moment, and opens the map', kept.checkins?.[0]?.feel === 'Good' && kept.moments?.[0]?.name === 'Calm' && (await p.hash()) === '#/');
  await p.page.goto(at('./#/rm/review')); await p.wait(500);
  report('the monthly review opens on the month in six cards', (await p.page.locator('.jr-rm-big').count()) === 6 && !(await wide()));
  for (let i = 0; i < 4; i += 1) await p.tap('Next');
  report('and ends on her way on', await p.page.getByRole('button', { name: 'Plan next month', exact: true }).isVisible());
  await p.close('the Roadmap');
}

// Interview Ready and Confidence Builder (plan 8): each opens as a session, and their own pieces work on a phone.
async function lastTwo() {
  const p = await phone();
  const saved = (id) => p.page.evaluate((area) => JSON.parse(localStorage.getItem('eluvo-journey-v1') || '{}').areas?.[area]?.answers || {}, id);
  const wide = () => p.page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
  await p.page.goto(at('./#/iv')); await p.wait(500);
  report('Interview Ready opens on its first session', (await p.h1()) === 'Get ready');
  await p.next(); await p.tap('I’ve never had one'); await p.next();
  report('her three tests are three cards', (await p.page.locator('.jr-learn').count()) === 3 && !(await wide()));
  await p.next(); await p.next(); await p.next();
  await p.tap('Will you turn up and try hard?');
  report('the quiz says when it is right', (await p.page.locator('main').textContent()).includes('Yes.'));
  await p.next(); await p.tap('Will you fit in with the team?'); await p.next();
  await p.page.getByLabel('Where', { exact: true }).fill(''); await p.wait(250);
  const before = await p.page.locator('.jr-plane').getAttribute('data-at');
  await p.page.getByLabel('Where', { exact: true }).fill('Now I’m looking for casual work as a barista.'); await p.wait(250);
  report('the flight follows the answer', before === '2' && (await p.page.locator('.jr-plane').getAttribute('data-at')) === '3', before);
  await p.next(); await p.tap('That’s what brings me here today.'); await p.next();
  await p.tap('Start the minute'); await p.wait(2300);
  report('the minute counts', /^0:0[2-4]$/.test(await p.page.locator('.jr-timer-time').textContent()));
  await p.tap('Stop');
  report('Interview Ready keeps their answer', (await saved('iv')).close === 'That’s what brings me here today.');
  await p.page.goto(at('./#/cf')); await p.wait(500);
  report('Confidence Builder opens on its first session', (await p.h1()) === 'Where you’re at');
  await p.next(); await p.tap('4'); await p.next();
  for (const n of ['7', '3', '5', '6', '4', '6', '7', '5']) await p.tap(n);
  report('her eight situations are answered one at a time', Object.keys((await saved('cf')).r || {}).length === 8);
  await p.next();
  report('the focus screen has eight bars and her suggestion', (await p.page.locator('.jr-bar').count()) === 8 && (await p.page.locator('main').textContent()).includes('I’d suggest phoning an employer, but you choose.') && !(await wide()));
  await p.close('Interview Ready and Confidence Builder');
}

// The fonts come from this site, no page asks another site for anything, and the installed app keeps them offline.
async function fontsAndOffline() {
  const p = await phone({ worker: true, welcome: false });
  const outside = new Set();
  p.page.on('request', (r) => { const u = new URL(r.url()); if (u.origin !== SITE.origin) outside.add(u.host); });
  for (const where of ['./', 'coaches.html', 'more.html', 'about.html', 'quest.html']) { await p.page.goto(at(where)); await p.wait(600); }
  // The host's own report-only policy (see phone()) makes the browser send its reports to the host's collector. That is
  // the host's doing, not the page's, and happens only on a load that carried that policy: noted, not failed.
  const HOST_REPORTS = 'csp-reporting.cloudflare.com';
  if (hostReports && outside.delete(HOST_REPORTS)) process.stdout.write('note the browser sent the host’s policy reports to ' + HOST_REPORTS + '\n');
  report('no page asks another site for anything', !outside.size, [...outside].join(', '));
  await p.page.goto(at('./'));
  // a worker that never answers is a failure, not a run that hangs
  const within = (ms, promise, what) => Promise.race([promise, new Promise((_, no) => setTimeout(() => no(new Error(what + ': no answer in ' + ms / 1000 + ' s')), ms))]);
  await within(15000, p.page.evaluate(() => navigator.serviceWorker.ready.then(() => true)), 'the worker'); await p.wait(800);
  // what the worker keeps for offline: the map and its fonts (checked in every engine)
  const kept = await within(15000, p.page.evaluate(async () => {
    const name = (await caches.keys()).find((k) => k.startsWith('eluvo-shell-'));
    const paths = name ? (await (await caches.open(name)).keys()).map((r) => new URL(r.url).pathname) : [];
    return { map: paths.some((x) => x.endsWith('/index.html')), fonts: paths.filter((x) => x.endsWith('.woff2')).length };
  }), 'the worker’s copy');
  report('the installed app keeps the map and its fonts for offline', kept.map && kept.fonts > 0, JSON.stringify(kept));
  // a reload with no connection is emulated in Chromium only: Playwright's WebKit hangs on it with a worker running
  if (ENGINE === 'chromium') {
    await p.context.setOffline(true);
    await p.page.reload(); await p.wait(1000);
    const fonts = await p.page.evaluate(async () => { await document.fonts.ready; return [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family); });
    report('offline, the map opens with its own font', (await p.page.title()).includes('Eluvo') && fonts.some((f) => f.includes('Bricolage')));
    await p.context.setOffline(false);
  } else process.stdout.write('-    offline reload: checked in Chromium only\n');
  // offline, the requests the worker never keeps (config.js, /api) fail by design: not the page's errors
  p.errors.splice(0, p.errors.length, ...p.errors.filter((e) => !/ERR_INTERNET_DISCONNECTED/.test(e)));
  await p.close('fonts and offline');
}

// Values and Goals as sessions, and the clips (plan 5): what the unit tests cannot see (a real sound, the drawings, widths).
async function sessions() {
  const p = await phone();
  const page = p.page, stage = page.locator('.jr-clip');
  const fetched = () => page.evaluate(() => performance.getEntriesByType('resource').filter((r) => /\.(mp3|mp4|webm)$/.test(r.name)).length);
  const wide = () => page.evaluate(() => [...document.querySelectorAll('#main *')].some((e) => e.getBoundingClientRect().right > innerWidth + 1));
  let tooWide = '';
  const look = async (name) => { if (await wide()) tooWide += name + ' '; };
  report('a clip fetches no sound until Play is tapped', (await stage.count()) === 1 && (await fetched()) === 0);
  await page.locator('.jr-clip-play').click(); await p.wait(2600);
  // Kim's film takes a moment longer to start than a sound did, most of all through the tunnel
  for (let n = 0; n < 12 && (await page.locator('.jr-clip-words .jr-said').count()) <= 2; n += 1) await p.wait(500);
  report('Play plays the clip and its words light up', (await stage.getAttribute('data-state')) === 'playing' && (await fetched()) === 1 && (await page.locator('.jr-clip-words .jr-said').count()) > 2,
    (await stage.getAttribute('data-state')) + ', ' + (await page.locator('.jr-clip-words .jr-said').count()) + ' words');
  await page.locator('.jr-clip-play').click(); await p.wait(200);
  report('Pause pauses it', (await stage.getAttribute('data-state')) === 'paused');
  await page.locator('.jr-readit summary').click(); await p.wait(200);
  report('Read it instead shows her lines', await page.locator('.jr-guidecard').isVisible());
  // Purpose as done, then Values
  await page.evaluate(() => { const j = JSON.parse(localStorage.getItem('eluvo-journey-v1')); j.areas.pp = { step: 0, hist: [], started: true, done: true, doneAt: 1, answers: { sentence: 'To help kids, so that I can help my family.' } }; localStorage.setItem('eluvo-journey-v1', JSON.stringify(j)); });
  await page.goto(at('./#/vl')); await page.reload(); await p.wait(500);
  report('Values opens on its first session', (await p.h1()) === 'Collect what matters' && (await stage.count()) === 1);
  await look('values opening');
  await p.next(); await p.tap('Not yet'); await p.next();
  for (const moment of ['I helped someone', 'I was treated unfairly', 'Close family and friends']) {
    await p.tap(moment); await p.next(); await look('deck');
    const first = await page.locator('.jr-deck-name').textContent();
    await p.tap('Keep');
    if (moment === 'I helped someone') {
      report('Keep moves to the next card and the hand holds the one kept', (await page.locator('.jr-deck-name').textContent()) !== first && (await page.locator('.jr-hand span').first().textContent()) === first);
      await p.tap('Undo');
      report('Undo returns to the card and takes it back out', (await page.locator('.jr-deck-name').textContent()) === first && (await page.locator('.jr-hand span').count()) === 0);
      await p.tap('Keep');
    }
    await p.tap('Keep'); await p.next();
  }
  report('the full list is her ten groups as tiles', (await page.locator('.jr-deck-group').count()) === 10);
  await look('groups');
  await page.locator('.jr-deck-group').nth(3).click(); await p.wait(450); await p.tap('Keep'); await p.tap('See the groups'); await p.next();
  report('the second session opens on its own screen', (await p.h1()) === 'Choose your top three' && (await page.locator('.jr-s-foot .jr-link').textContent()) === 'Later');
  await p.next(); await look('shortlist'); await p.next();
  await look('pairs');
  for (let n = 0; n < 15; n += 1) { const o = page.locator('.jr-act-pair .jr-opt'); if (!(await o.count())) break; await o.first().click(); await p.wait(450); }
  await p.next();
  const third = await page.locator('.jr-seat-name').nth(2).textContent();
  await page.locator('.jr-seat').nth(2).click(); await p.wait(200); await page.locator('.jr-seat').nth(0).click(); await p.wait(300);
  report('a tap on the third seat, then the first, swaps them', (await page.locator('.jr-seat-name').nth(0).textContent()) === third && new Set(await page.locator('.jr-seat-name').allTextContents()).size === 3);
  await look('seats');
  await p.next();
  for (const n of [0, 1, 2]) { await page.locator('.jr-act-build .jr-chips').nth(n).locator('button').first().click(); await p.wait(150); }
  await look('yours');
  await p.next(); await p.tap('Yes, these are mine'); await p.next();
  report('Values ends on Earned with the top three', (await p.hash()) === '#/vl/done' && (await page.locator('.jr-keepcard .jr-strong').count()) === 3);
  // Goals
  await page.goto(at('./#/gl')); await page.reload(); await p.wait(500);
  await page.locator('.jr-clip-play').click(); await p.wait(8600);
  report('the Goals clip pauses on their own why, highlighted', (await page.locator('.jr-clip-words .jr-mark').allTextContents()).join('') === 'To help kids, so that I can help my family',
    (await page.locator('.jr-clip-words').textContent()) || '');
  await look('goals opening');
  await p.next();
  report('Start stops the clip’s screen and asks her question', (await p.hash()) === '#/gl/1/2' && (await stage.count()) === 0);
  await p.tap('I have a rough idea'); await p.next(); await p.tap('Getting work'); await p.next(); await p.tap('I got a job'); await p.next();
  report('the goal sits on the runway, in their words', (await page.locator('.jr-runway-goal .jr-mark').textContent()) === (await page.locator('#jr-g0text').inputValue()));
  await look('goal');
  await p.next(); await p.tap('Yes'); await p.next(); await p.tap('It moves me toward my why'); await p.next();
  await page.locator('.jr-opt', { hasText: 'Doubter' }).click(); await p.wait(450); await p.next(); await p.next();
  await page.fill('#jr-g0first', 'Ask at the cafe'); await p.tap('Tomorrow'); await look('first step');
  report('the first step lands on the runway', (await page.locator('.jr-runway-step').textContent()) === 'Ask at the cafe');
  await p.next(); await page.locator('.jr-num').nth(4).click(); await p.wait(450); await p.tap('Make it smaller');
  report('Make it smaller returns to the goal', (await p.h1()) === 'Your goal' && (await p.hash()) === '#/gl/4');
  for (let n = 0; n < 6; n += 1) await p.next();
  await page.locator('.jr-num').nth(7).click(); await p.wait(450); await p.next();
  await p.tap('That’s enough for now'); await p.tap('In a week'); await p.next();
  report('Goals ends on Earned', (await p.hash()) === '#/gl/done');
  report('Values and Goals: nothing wider than the column', !tooWide, tooWide);
  await p.close('Values and Goals');
}

// Strengths and Stretches as sessions (plan 6): the parts of life, the skills deck, one question at a time, the yes.
async function moreSessions() {
  const p = await phone();
  const page = p.page, stage = page.locator('.jr-clip'), at1 = () => page.locator('.jr-deck-at').textContent();
  const wide = () => page.evaluate(() => [...document.querySelectorAll('#main *')].some((e) => e.getBoundingClientRect().right > innerWidth + 1));
  let tooWide = '';
  const look = async (name) => { if (await wide()) tooWide += name + ' '; };
  await page.goto(at('./#/st')); await page.reload(); await p.wait(500);
  report('Strengths opens on its first session, with its clip', (await p.h1()) === 'What you can do' && (await stage.count()) === 1);
  await look('strengths opening');
  await p.next(); await p.tap('I have a rough idea'); await p.next();
  await p.tap('Paid work, any kind'); await p.tap('Caring for family'); await look('parts'); await p.next();
  report('a part of life picked has a screen of its own', (await p.hash()) === '#/st/2/2' && (await page.locator('.jr-heading').first().textContent()) === 'Paid work, any kind');
  await p.tap('Served customers'); await p.next(); await p.tap('Cooked for the household'); await look('a part');
  report('her note for carers is on the caring screen', (await page.locator('.jr-s-act').textContent()).includes('If you’re a young carer, support exists for you too.'));
  await p.next();
  report('the skills are her four groups as tiles', (await page.locator('.jr-deck-group').count()) === 4);
  await page.locator('.jr-deck-group').first().click(); await p.wait(450); await look('skill card');
  await p.tap('I’ve done this'); await p.tap('I’ve done this'); await p.tap('Not yet'); await p.tap('See the groups');
  report('two skills ticked show on their group’s tile', (await page.locator('.jr-deck-group').first().textContent()) === 'People (2)');
  await p.next();
  report('confidence is asked one skill at a time', (await at1()) === '1 of 2' && (await page.locator('.jr-act-rounds .jr-chip').count()) === 3);
  await look('one at a time');
  await p.tap('On my own');
  report('an answer brings the next skill', (await at1()) === '2 of 2');
  await p.tap('With some help');
  report('after the last skill, every answer shows as her list', (await page.locator('.jr-act-rounds .jr-chip').count()) === 6 && (await page.locator('.jr-act-rounds .jr-chip[aria-pressed="true"]').count()) === 2);
  await p.next(); await p.tap('Gives me energy'); await p.next(); await p.tap('White Card'); await p.next();
  report('Strengths’ second session opens on its own screen', (await p.h1()) === 'You at your best' && (await page.locator('.jr-s-foot .jr-link').textContent()) === 'Later' && (await stage.count()) === 1);
  await p.next();
  for (const moment of ['Stay steady', 'Keep my head', 'Ask lots of questions', 'Check in on them', 'Calming things down', 'Do it anyway']) await p.tap(moment);
  await p.next();
  report('what they lean on is said back to them', (await page.locator('.jr-act-reveal').textContent()).includes('you seem to lean on Calm, Curiosity and Compassion.'));
  await look('strengths');
  await p.next(); await p.next();
  await page.locator('#jr-ser0skill').selectOption({ index: 1 }); await page.fill('#jr-ser0ex', 'At the cafe on busy Saturdays, I kept the queue moving.'); await page.fill('#jr-ser0res', 'My manager put me on our busiest shifts.'); await p.wait(300);
  await look('an example');
  await p.next(); await p.next(); await p.next();
  report('Strengths ends on Earned', (await p.hash()) === '#/st/done');
  // Stretches
  await page.goto(at('./#/sx')); await page.reload(); await p.wait(500);
  report('Stretches opens on its first session, with its clip', (await p.h1()) === 'Meet your loudest voice' && (await stage.count()) === 1);
  await p.next();
  report('her yes is asked on its own screen, and Next waits for it', (await p.hash()) === '#/sx/1/2' && (await page.locator('.jr-s-next').isDisabled()));
  await look('the yes');
  await p.tap('I’m okay to look at what holds me back'); await p.next();
  for (let n = 0; n < 7; n += 1) { await page.locator('.jr-act-one .jr-opt').first().click(); await p.wait(500); }
  await p.next();
  if (await page.locator('.jr-act-reveal .jr-opt').count()) { await page.locator('.jr-act-reveal .jr-opt').first().click(); await p.wait(450); }
  report('the loudest voice is shown with what it says', (await p.h1()) === 'Your loudest voice' && (await page.locator('.jr-act-reveal').textContent()).includes('It says: '));
  await look('the voice');
  await p.next(); await p.next();
  report('Stretches’ second session opens on its own screen', (await p.h1()) === 'Lead it' && (await page.locator('.jr-s-foot .jr-link').textContent()) === 'Later');
  await p.next(); await p.tap('Interviews'); await p.next();
  await page.locator('.jr-opt').first().click(); await p.wait(450); await p.next();
  await page.locator('.jr-opt').nth(1).click(); await p.wait(450); await p.next();
  await look('the reply'); await p.next();
  await page.locator('.jr-opt').first().click(); await p.wait(450); await look('a scene');
  report('a scene answered as the voice gives her reply to try', (await page.locator('.jr-s-act').textContent()).includes('That’s honest. Try your reply:'));
  await p.next(); await page.locator('.jr-opt').nth(1).click(); await p.wait(450); await p.next();
  await p.tap('Noticeable'); await p.next();
  report('Stretches ends on Earned, and its card is never offered as an image', (await p.hash()) === '#/sx/done' && (await page.getByRole('button', { name: 'Copy', exact: true }).count()) === 1 && (await page.getByRole('button', { name: 'Save as an image' }).count()) === 0);
  report('Strengths and Stretches: nothing wider than the column', !tooWide, tooWide);
  await p.close('Strengths and Stretches');
}

// E2E_ONLY=name,name runs only those checks (their names are below)
// fontsAndOffline runs first: in Playwright's WebKit, a worker started in a new browser right after the walk did not answer
// (2026-11-27; not the walk's download), while it answers on a clean start and after the other checks.
const CHECKS = [['fontsAndOffline', fontsAndOffline], ['walk', walk], ['doubleTaps', doubleTaps], ['backAndForward', backAndForward],
  ['foot390', () => footAndWidth(390, 844)], ['foot360', () => footAndWidth(360, 640)], ['keyboardFocus', keyboardFocus], ['sheet', sheet], ['sessions', sessions], ['moreSessions', moreSessions], ['roadmap', roadmap], ['lastTwo', lastTwo]];
const ONLY = process.env.E2E_ONLY ? process.env.E2E_ONLY.split(',') : null;
let first = true;
for (const [name, check] of CHECKS.filter(([n]) => !ONLY || ONLY.includes(n))) {
  if (!first) { await closeBrowser(); browser = await launch(); }
  first = false;
  try { await check(); } catch (e) { report(name + ' ran to the end', false, e.message.split('\n')[0]); }
}
await closeBrowser();
if (hostReports) process.stdout.write(`note the host put its own report-only policy on a page load: ${hostReports} lines, nothing blocked\n`);
process.stdout.write(failed.length ? `\n${failed.length} failed\n` : '\nall passed\n');
process.exit(failed.length ? 1 : 0);
