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

// The fonts come from this site, no page asks another site for anything, and the installed app keeps them offline.
async function fontsAndOffline() {
  const p = await phone({ worker: true, welcome: false });
  const outside = new Set();
  p.page.on('request', (r) => { const u = new URL(r.url()); if (u.origin !== SITE.origin) outside.add(u.host); });
  for (const where of ['./', 'coaches.html', 'more.html', 'about.html', 'quest.html']) { await p.page.goto(at(where)); await p.wait(600); }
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

// E2E_ONLY=name,name runs only those checks (their names are below)
// fontsAndOffline runs first: in Playwright's WebKit, a worker started in a new browser right after the walk did not answer
// (2026-11-27; not the walk's download), while it answers on a clean start and after the other checks.
const CHECKS = [['fontsAndOffline', fontsAndOffline], ['walk', walk], ['doubleTaps', doubleTaps], ['backAndForward', backAndForward],
  ['foot390', () => footAndWidth(390, 844)], ['foot360', () => footAndWidth(360, 640)], ['keyboardFocus', keyboardFocus], ['sheet', sheet]];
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
