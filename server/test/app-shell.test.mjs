// The app shell: every page is a phone-width app screen with one shared top bar and tab bar (app.css, app.js), the
// site is an installable web app (manifest.webmanifest), and its service worker (sw.js) caches the shell only: never
// /api, /avatar, the avatar's pictures, the voice models, or any media.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { KIM_CALLS, CALL_HTML } from './helpers/kim-calls.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
// 2026-11-25: the map became the home page (index.html); what Home held is about.html under More; person.html is new.
// While calls with Kim are paused (KIM_CALLS), quest.html is the paused note, under no tab.
const PAGES = { 'index.html': 'home', 'quest.html': KIM_CALLS ? 'ai' : '', 'coaches.html': 'pros', 'providers.html': 'more', 'more.html': 'more', 'offline.html': '', 'about.html': 'more', 'person.html': 'pros' };

// ---------- the pages ----------
test('every page is in the shell: app.css, the top bar and app.js first in the body, the manifest, and a body that says which tab it is', () => {
  for (const [f, tab] of Object.entries(PAGES)) {
    const h = read(f);
    assert.match(h, /<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">/, f + ': safe areas');
    assert.match(h, /<link rel="stylesheet" href="app\.css">/, f);
    assert.match(h, /<link rel="manifest" href="manifest\.webmanifest">/, f);
    assert.match(h, /<meta name="theme-color" content="#3B2E6B">/, f);
    const body = /<body class="app[^"]*" data-page="([a-z]*)" data-title="([^"]+)"[^>]*>\s*<!-- shell:top -->[\s\S]*?<!-- \/shell:top -->\s*<script src="app\.js"><\/script>\s*<main /.exec(h);
    assert.ok(body, f + ': <body class="app" data-page data-title>, the top bar, app.js, then the page');
    assert.equal(body[1], tab, f + ': tab');
    assert.match(h, /<main class="app-main[^"]*" id="main"/, f + ': one scrolling main');
    assert.ok(!/class="(chrome|hdr)"/.test(h), f + ': the old site header is gone');
    assert.ok(!/Mockup/.test(h.replace(/<script[\s\S]*?<\/script>/g, '')), f + ': no mockup strip');
  }
  assert.match(read('providers.html'), /<body class="app" data-page="more" data-title="[^"]+" data-subpage>/, 'providers sits under More');
});

// ---------- the bars are plain HTML, the same in every page: the site can be walked with no JavaScript ----------
const SNIPPET = read('tools/shell.html');
const part = (h, name) => new RegExp(`<!-- shell:${name} -->[\\s\\S]*?<!-- /shell:${name} -->`).exec(h)?.[0];

test('every page carries the identical top bar and tab bar, written by tools/build-site.mjs from tools/shell.html', () => {
  const top = part(SNIPPET, 'top'), snippetTabs = part(SNIPPET, 'tabs');
  assert.ok(top && snippetTabs, 'the snippet has both parts');
  // while calls with Kim are paused the build writes hidden on the Kim tab (data-kim-call), and on nothing else
  const tabs = KIM_CALLS ? snippetTabs : snippetTabs.replace(' data-kim-call>', ' data-kim-call hidden>');
  assert.equal(snippetTabs.split(' data-kim-call').length, 2, 'only the Kim tab follows the switch');
  for (const f of Object.keys(PAGES)) {
    const h = read(f);
    assert.equal(part(h, 'top'), top, f + ': the top bar');
    assert.equal(part(h, 'tabs'), tabs, f + ': the tab bar');
    assert.equal(h.split('<!-- shell:top -->').length, 2, f + ': once');
    assert.equal(h.split('<!-- shell:tabs -->').length, 2, f + ': once');
    // the source order is the reading order: skip link and logo, the page, then the tabs
    const iTop = h.indexOf('<!-- shell:top -->'), iMain = h.indexOf('<main '), iEnd = h.indexOf('</main>'), iTabs = h.indexOf('<!-- shell:tabs -->');
    assert.ok(iTop < iMain && iMain < iEnd, f);
    assert.match(h.slice(iEnd, iTabs + '<!-- shell:tabs -->'.length), /^<\/main>\s*<!-- shell:tabs -->$/, f + ': the nav comes straight after <main>');
  }
});

// Changed on purpose 2026-11-25: the journey is the spine of the app, so the map is the first tab, and the tabs are
// named Map, Kim, People, More (design 2026-11-25-journey-design.md, section 5). Was: AI professional, Home, Professionals, More.
test('the tab bar is four real links, the map first, with inline icons; the top bar is a skip link and the logo', () => {
  const top = part(SNIPPET, 'top'), tabs = part(SNIPPET, 'tabs');
  assert.match(top, /<a class="app-skip" href="#main">Skip to content<\/a>\s*<header class="app-top"><a class="app-logo" href="index\.html" aria-label="Eluvo home"><svg [^>]*aria-hidden="true"[\s\S]*<\/svg><span>eluvo<\/span><\/a><p class="app-title"><\/p><\/header>/);
  assert.match(tabs, /<nav class="app-tabs" aria-label="Sections">/);
  const links = [...tabs.matchAll(/<a class="app-tab" href="([a-z]+\.html)" data-tab="([a-z]+)"( data-kim-call)?><svg [^>]*aria-hidden="true" focusable="false">[\s\S]*?<\/svg><span>([^<]+)<\/span><\/a>/g)].map((m) => m.slice(1));
  // the Kim tab is the one marked data-kim-call: the build hides it while calls with Kim are paused (KIM_CALLS)
  assert.deepEqual(links, [['index.html', 'home', undefined, 'Map'], ['quest.html', 'ai', ' data-kim-call', 'Kim'], ['coaches.html', 'pros', undefined, 'People'], ['more.html', 'more', undefined, 'More']]);
  // with one tab hidden the rest share the bar: the columns are as many as the tabs shown, not a fixed four
  assert.match(read('app.css'), /\.app-tabs\{[^}]*grid-auto-flow:column;grid-auto-columns:minmax\(0,1fr\)/);
  assert.ok(!/<script|aria-current/.test(top + tabs), 'no script, and no page is marked in the shared snippet');
  // with no JavaScript the page's own tab still looks current: the styles read the body's data-page
  const css = read('app.css');
  for (const t of ['ai', 'home', 'pros', 'more']) assert.ok(css.includes(`body[data-page="${t}"] .app-tab[data-tab="${t}"]`), t);
});

// app.js run against a small stand-in for the page: { top, tabs, win, body, ready() }
function shell(page, { sub = false, caches, loading = false, ua = 'x', localStorage } = {}) {
  const node = (tag, attrs = {}) => ({ tag, attrs: { ...attrs }, kids: [], className: '', textContent: '', classList: { add() {}, remove() {}, toggle() {} },
    setAttribute(k, v) { this.attrs[k] = String(v); }, getAttribute(k) { return this.attrs[k] ?? null; }, hasAttribute(k) { return k in this.attrs; },
    appendChild(c) { this.kids.push(c); return c; }, insertBefore(c) { this.kids.push(c); return c; }, addEventListener() {}, querySelector() { return null; } });
  const body = node('body', { 'data-page': page, 'data-title': 'T' });
  if (sub) body.attrs['data-subpage'] = '';
  const title = node('p'), top = node('header');
  top.querySelector = (q) => (q === '.app-title' ? title : null);
  const tabs = ['ai', 'home', 'pros', 'more'].map((t) => node('a', { 'data-tab': t }));
  const on = {};
  const win = { navigator: { userAgent: ua }, location: { protocol: 'file:' }, addEventListener() {}, matchMedia: () => ({ matches: false }) };
  if (caches) win.caches = caches;
  if (localStorage) win.localStorage = localStorage;
  const steps = [node('details')];
  const doc = { body, documentElement: node('html'), readyState: loading ? 'loading' : 'interactive',
    createElement: (t) => node(t), createElementNS: (ns, t) => Object.assign(node(t), { ns }),
    addEventListener: (t, f) => { on[t] = f; }, querySelector: (q) => (q === '.app-top' ? top : null),
    querySelectorAll: (q) => (loading && !doc.parsed ? [] : q === '.app-tab' ? tabs : q === '[data-install-steps]' ? steps : []) };
  vm.runInNewContext(read('app.js'), { window: win, document: doc, Promise });
  return { body, top, title, tabs, steps, win, ready() { doc.parsed = true; on.DOMContentLoaded(); } };
}
const current = (r) => r.tabs.map((t) => t.attrs['aria-current']);

test('app.js draws no bars: it marks the page\'s own tab with aria-current, and puts the page\'s title in the top bar', () => {
  const src = read('app.js');
  assert.ok(!/TABS|ICON\b|insertBefore|createElement\('(nav|header)'/.test(src), 'the bars are in the pages, not made here');
  const ai = shell('ai');
  assert.equal(ai.body.kids.length, 0, 'nothing is added to the body');
  assert.deepEqual(current(ai), ['page', undefined, undefined, undefined]);
  assert.equal(ai.title.textContent, 'T');
  assert.equal(typeof ai.win.EluvoApp.inCall, 'function');
  assert.deepEqual(current(shell('more', { sub: true })), [undefined, undefined, undefined, 'true'], 'a page under More');
  assert.deepEqual(current(shell('home')), [undefined, 'page', undefined, undefined]);
  assert.deepEqual(current(shell('')), [undefined, undefined, undefined, undefined], 'the offline page is under no tab');
  // the script runs before the tab bar is parsed (the nav comes after <main>): the tab is marked once the page is read
  const early = shell('pros', { loading: true });
  assert.equal(early.title.textContent, 'T', 'the top bar is already there');
  assert.deepEqual(current(early), [undefined, undefined, undefined, undefined]);
  early.ready();
  assert.deepEqual(current(early), [undefined, undefined, 'page', undefined]);
});

test('EluvoApp.action adds a button to the top bar (the call page\'s Help), its icon built with DOM methods from a short list of shapes', () => {
  const { top, win } = shell('ai');
  assert.ok(!/innerHTML/.test(read('app.js')), 'no markup is ever parsed from a string');
  let taps = 0;
  const b = win.EluvoApp.action('Need a hand?', [['circle', { cx: 12, cy: 12, r: 8.5 }], ['path', { d: 'M1 2h3' }], ['script', { src: 'x' }], ['path', { d: 'M0 0', onclick: 'x()' }]], () => { taps += 1; });
  assert.equal(top.kids.at(-1), b);
  assert.equal(b.tag, 'button'); assert.equal(b.type, 'button'); assert.equal(b.attrs['aria-label'], 'Need a hand?');
  const [icon] = b.kids;
  assert.equal(icon.tag, 'svg'); assert.equal(icon.ns, 'http://www.w3.org/2000/svg');
  assert.equal(icon.attrs['aria-hidden'], 'true'); assert.equal(icon.attrs.viewBox, '0 0 24 24');
  assert.deepEqual(icon.kids.map((k) => [k.tag, k.ns, k.attrs]), [
    ['circle', 'http://www.w3.org/2000/svg', { cx: '12', cy: '12', r: '8.5' }],
    ['path', 'http://www.w3.org/2000/svg', { d: 'M1 2h3' }],
    ['path', 'http://www.w3.org/2000/svg', { d: 'M0 0' }],
  ], 'only circle, path and rect, with only their shape attributes');
  // the call page uses it for Help
  assert.match(read('artifact/c-quest.html'), /window\.EluvoApp\.action\('Need a hand\? Open support',\[\['circle',\{cx:12,cy:12,r:8\.5\}\],\['path',\{d:'[^']+'\}\]\],openHelp\)\.id='helpBtn'/);
});

// ---------- no dead ends in the installed app, and the small fixes to the pages ----------
test('the installed app has no dead ends: no link to the brand guide from Home or More, and the old scripted preview is gone', () => {
  for (const f of ['index.html', 'more.html']) assert.ok(!/brand-guide|Brand guide/.test(read(f)), f + ': no Brand guide link (it has no way back)');
  assert.ok(fs.existsSync(path.join(ROOT, 'brand-guide.html')), 'the brand guide itself stays');
  assert.ok(!fs.existsSync(path.join(ROOT, 'quest-preview.html')));
  for (const f of [...Object.keys(PAGES), 'README.md', 'brand-guide.html', 'sw.js', 'app.js', 'manifest.webmanifest']) assert.ok(!read(f).includes('quest-preview'), f);
});

// Changed on purpose 2026-11-25: the install steps moved with the rest of the old Home page to about.html.
test('About gives the iPhone steps once; on an iPhone the script opens them (the Install button is hidden there)', () => {
  const h = read('about.html');
  assert.equal(h.split('class="steps-ios"').length - 1, 1, 'one list of steps');
  assert.equal(h.split('Choose “Add to Home Screen”').length - 1, 1);
  assert.match(h, /<\/div>\s*<details data-install-steps>\s*<summary>On iPhone or iPad<\/summary>\s*<ol class="steps-ios">/, 'outside the part an iPhone hides');
  assert.ok(!h.includes('data-install-ios>'), 'no second copy for iPhones');
  const phone = shell('home', { ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)' });
  assert.deepEqual(phone.steps.map((d) => d.open), [true]);
  assert.deepEqual(shell('home').steps.map((d) => d.open), [undefined], 'closed elsewhere: the button is the way');
});

test('the providers page: the cohort table keeps its table roles where the styles make it a block, and says what is true about the app', () => {
  const h = read('providers.html');
  const table = /<table[\s\S]*?<\/table>/.exec(h)[0];
  assert.match(h, /table\{[^}]*display:block/, 'the styles do make it a block');
  assert.match(table, /^<table role="table">/);
  assert.match(table, /<thead role="rowgroup"><tr role="row">(<th role="columnheader">[^<]+<\/th>){5}<\/tr><\/thead>/);
  assert.match(table, /<tbody role="rowgroup">/);
  assert.equal(table.split('<tr').length - 1, table.split('<tr role="row">').length - 1, 'every row');
  assert.equal(table.split('<td').length - 1, table.split('<td role="cell" ').length - 1, 'every cell');
  assert.ok(table.split('<td role="cell" ').length - 1 >= 20);
  assert.ok(!h.includes('No app to install'), 'there is an app now');
  assert.ok(h.includes('<li>Nothing to set up: it runs in the browser, and installs as an app if you want. No IT project.</li>'));
});

test('the share picture is 1200 by 630 and under 300 KB', () => {
  assert.deepEqual(pngSize('og.png'), [1200, 630]);
  assert.ok(fs.statSync(path.join(ROOT, 'og.png')).size < 300_000);
});

// The launch address since 30 November 2026 (the owner): a Cloudflare tunnel to the owner's computer, not GitHub.
test('the pages name the launch address in their sharing tags, and no page names the old GitHub address', () => {
  const SITE = 'https://eluvo.theclarus.org/';
  const pages = fs.readdirSync(ROOT).filter((f) => f.endsWith('.html'));
  assert.ok(pages.length >= 10, 'the pages at the site root');
  for (const f of pages) {
    const html = read(f);
    assert.doesNotMatch(html, /haiderlse\.github\.io/, f);
    for (const m of html.matchAll(/<meta property="og:(?:image|url)" content="([^"]*)"|<link rel="canonical" href="([^"]*)"/g)) assert.ok((m[1] || m[2]).startsWith(SITE), f + ': ' + (m[1] || m[2]));
  }
  assert.ok(read('index.html').includes('<link rel="canonical" href="' + SITE + '">'), 'the map is the front page');
  assert.ok(read('index.html').includes('<meta property="og:image" content="' + SITE + 'og.png">'));
  assert.ok(read('about.html').includes('<link rel="canonical" href="' + SITE + 'about.html">'));
  assert.doesNotMatch(read('tools/build-site.mjs'), /haiderlse\.github\.io/, 'the build writes the launch address into quest.html');
});

test('app.css: a 430 px column, 44 px targets, safe areas, a phone frame on wide screens, and reduced motion', () => {
  const css = read('app.css');
  assert.match(css, /--app-w:430px/);
  assert.match(css, /body\.app\{[^}]*max-width:var\(--app-w\)[^}]*height:100dvh/);
  assert.match(css, /\.app-tab\{[^}]*min-width:44px;min-height:var\(--app-tabs\)/);
  assert.match(css, /--app-tabs:60px/);
  for (const side of ['top', 'bottom', 'left', 'right']) assert.ok(css.includes(`env(safe-area-inset-${side},0px)`), side);
  assert.match(css, /@media \(min-width:500px\)\{[\s\S]*border-radius:36px[\s\S]*box-shadow/);
  assert.match(css, /@media \(prefers-reduced-motion:reduce\)/);
  assert.match(css, /:focus-visible/);
  for (const c of ['#3B2E6B', '#1F1A3A', '#F4B205', '#8A6100', '#FBF9F5', '#5A5670']) assert.ok(css.includes(c), 'brand colour ' + c);
  assert.ok(css.includes('"Outfit"') && css.includes('"Figtree"'));
});

// ---------- the manifest ----------
function pngSize(f) { const b = fs.readFileSync(path.join(ROOT, f)); assert.equal(b.toString('latin1', 1, 4), 'PNG', f); return [b.readUInt32BE(16), b.readUInt32BE(20)]; }

// Changed on purpose 2026-11-25: the installed app opens on the map, not on Kim's screen ("the app is Kim" no longer holds).
test('the manifest makes the site installable, and the installed app opens on the map', () => {
  const m = JSON.parse(read('manifest.webmanifest'));
  assert.equal(m.name, 'Eluvo'); assert.equal(m.short_name, 'Eluvo');
  assert.equal(m.start_url, 'index.html');
  assert.equal(m.scope, './');
  assert.equal(m.display, 'standalone');
  assert.equal(m.theme_color, '#3B2E6B'); assert.equal(m.background_color, '#FBF9F5');
  const by = Object.fromEntries(m.icons.map((i) => [i.src, i]));
  assert.deepEqual(Object.keys(by).sort(), ['icon-192.png', 'icon-512.png', 'icon-maskable-512.png']);
  assert.deepEqual(pngSize('icon-192.png'), [192, 192]);
  assert.deepEqual(pngSize('icon-512.png'), [512, 512]);
  assert.deepEqual(pngSize('icon-maskable-512.png'), [512, 512]);
  assert.equal(by['icon-512.png'].sizes, '512x512'); assert.equal(by['icon-512.png'].purpose, 'any');
  assert.equal(by['icon-maskable-512.png'].purpose, 'maskable');
  for (const i of m.icons) { assert.equal(i.type, 'image/png'); assert.ok(fs.statSync(path.join(ROOT, i.src)).size < 40_000, i.src + ' is small'); }
});

// ---------- the service worker ----------
function worker({ online = true, headers = {} } = {}) {
  const listeners = {}, store = new Map(), fetched = [], deleted = [], precached = [];
  const abs = (u) => new URL(typeof u === 'string' ? u : u.url, 'https://x.test/eluvo/').href;
  const cache = {
    addAll: async (list) => { for (const u of list) { precached.push(u); store.set(abs(u), { cached: new URL(abs(u)).pathname.replace('/eluvo/', '') }); } },
    put: async (req, res) => { store.set(abs(req), res); },
    match: async (req, opts) => { const url = abs(req); return store.get(url) ?? (opts?.ignoreSearch ? store.get(url.split('?')[0]) : undefined); },
  };
  const names = new Set(['eluvo-shell-old', 'something-else']);
  const self = {
    registration: { scope: 'https://x.test/eluvo/' }, location: new URL('https://x.test/eluvo/sw.js'),
    addEventListener: (t, f) => { listeners[t] = f; }, skipWaiting: async () => {}, clients: { claim: async () => {} },
  };
  const ctx = {
    self, URL, Promise, Request,
    caches: { open: async (n) => { names.add(n); return cache; }, keys: async () => [...names], delete: async (n) => { deleted.push(n); names.delete(n); }, match: (r, o) => cache.match(r, o) },
    // the network's answer: headers maps a path to its Cache-Control
    fetch: async (req) => {
      const url = req.url ?? req;
      fetched.push(url);
      if (!online) throw new TypeError('offline');
      const cc = headers[new URL(url).pathname.replace('/eluvo/', '')] ?? 'no-cache';
      return { ok: true, status: 200, type: 'basic', from: 'network', headers: { get: (k) => (k.toLowerCase() === 'cache-control' ? cc : null) }, clone() { return { ...this, cloned: true }; } };
    },
  };
  vm.runInNewContext(read('sw.js'), ctx);
  const req = (url, o = {}) => ({ url: new URL(url, 'https://x.test/eluvo/').href, method: o.method || 'GET', mode: o.mode || 'no-cors', destination: o.destination || '',
    headers: { get: (k) => (o.headers || {})[k.toLowerCase()] ?? null } });
  // one fetch event: { handled, response } (handled false: the worker left it to the browser, so nothing came from a cache)
  const fetchEvent = async (url, o) => {
    let p = null; const waits = [];
    listeners.fetch({ request: req(url, o), respondWith: (x) => { p = x; }, waitUntil: (x) => waits.push(x) });
    const response = p ? await p : undefined;
    await Promise.all(waits);
    return { handled: !!p, response };
  };
  const life = async (t) => { const waits = []; listeners[t]({ waitUntil: (x) => waits.push(x) }); await Promise.all(waits); };
  return { listeners, store, fetched, deleted, precached, names, fetchEvent, life, ctx, has: (f) => store.has(abs(f)) };
}

test('the service worker never answers /api, /avatar, the avatar\'s pictures, models, media, or anything that is not a plain GET of a site file', async () => {
  const w = worker();
  await w.life('install');
  const never = [
    ['api/health'], ['api/live'], ['api/live/stats'], ['api/chat', { method: 'POST' }], ['avatar/sessions', { method: 'POST' }], ['avatar/sessions/s1/offer', { method: 'POST' }],
    ['avatar/sessions/s1', { method: 'DELETE' }], ['/api/health'], ['/avatar/sessions'], ['x/api/health'], ['live/thumbs/kim.jpg'], ['live/models/avatars/kim.png'],
    ['vendor/vad/silero_vad_v5.onnx'], ['vendor/vad/ort-wasm-simd-threaded.wasm'], ['vendor/vad/bundle.min.js'], ['vendor/turn/smart-turn.onnx'],
    ['clip.mp4'], ['voice.wav'], ['song.mp3'], ['kim.webm'], ['index.html', { headers: { range: 'bytes=0-' } }], ['app.css', { method: 'POST' }],
    ['kim-avatar.jpg', { destination: 'video' }], ['x.js', { destination: 'audio' }], ['https://other.test/eluvo/app.css'], ['https://fonts.googleapis.com/css2?family=Outfit'],
    ['config.js'], ['server/rules.txt'], ['data.json'], ['events', { headers: { accept: 'text/event-stream' } }],
  ];
  for (const [url, o] of never) {
    const before = w.store.size;
    const r = await w.fetchEvent(url, o);
    assert.equal(r.handled, false, url + ' must be left to the network');
    assert.equal(w.store.size, before, url + ' must not be cached');
  }
  assert.deepEqual(w.fetched, [], 'the worker made no request of its own for any of them');
});

test('the service worker precaches the shell under a versioned name, and a new version removes the old cache only', async () => {
  const w = worker();
  const src = read('sw.js');
  const version = /^const VERSION = '([0-9a-f]{12})';/m.exec(src)?.[1];
  assert.ok(version, 'a stamped version');
  const shell = JSON.parse(/^const SHELL = (\[[^\n]*\]);/m.exec(src)[1].replaceAll("'", '"'));
  for (const f of ['index.html', 'quest.html', 'coaches.html', 'providers.html', 'more.html', 'offline.html', 'app.css', 'app.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'favicon.png']) assert.ok(shell.includes(f), f);
  for (const f of shell) assert.ok(fs.existsSync(path.join(ROOT, f)), f + ' exists (a missing file would fail the install)');
  assert.ok(!shell.some((f) => /^(api|avatar|live|vendor|server|tools)\/|^config\.js$/.test(f)));
  // the version is a hash of the shell's files, stamped by tools/build-site.mjs: a release that changes any of them replaces the cache
  const h = crypto.createHash('sha256');
  for (const f of shell) h.update(f + '\0').update(fs.readFileSync(path.join(ROOT, f))).update('\0');
  assert.equal(version, h.digest('hex').slice(0, 12), 'sw.js version is stale: run node tools/build-site.mjs');
  await w.life('install');
  assert.ok(w.names.has('eluvo-shell-' + version));
  assert.equal(w.store.size, shell.length);
  // each file is asked for past the browser's own HTTP cache, so a new worker never precaches an old copy
  assert.equal(w.precached.length, shell.length);
  for (const r of w.precached) { assert.ok(r instanceof Request, 'a Request'); assert.equal(r.cache, 'reload', r.url); }
  await w.life('activate');
  assert.deepEqual(w.deleted, ['eluvo-shell-old'], 'only Eluvo\'s old shell caches go');
});

test('pages, styles and scripts come from the network first, then the cache; pages fall back to the offline page; images and the hashed Live scripts come from the cache', async () => {
  const on = worker();
  await on.life('install');
  const page = await on.fetchEvent('quest.html', { mode: 'navigate' });
  assert.equal(page.handled, true);
  assert.equal(page.response.from, 'network', 'a page is fresh whenever the network answers');
  // after a release: the old cache is still there (the old worker, or a new one mid-install), and the new page asks
  // for app.js and app.css. It must get the new ones, never the kept copies.
  for (const f of ['app.js', 'app.css', 'manifest.webmanifest']) {
    assert.deepEqual(await on.ctx.caches.match(f), { cached: f }, f + ' is in the old cache');
    const r = await on.fetchEvent(f, { destination: f.endsWith('.js') ? 'script' : f.endsWith('.css') ? 'style' : 'manifest' });
    assert.equal(r.response.from, 'network', f + ': the network\'s copy, not the kept one');
    assert.equal((await on.ctx.caches.match(f)).cloned, true, f + ': and the kept copy is replaced');
  }
  on.fetched.length = 0;
  for (const f of ['kim-avatar.jpg', 'icon-192.png', 'favicon.png']) assert.deepEqual((await on.fetchEvent(f, { destination: 'image' })).response, { cached: f }, f);
  assert.deepEqual(on.fetched, [], 'an image is not asked for again');
  const live = await on.fetchEvent('live.js?v=0123abcd', { destination: 'script' });   // a hashed script: fetched once, then kept
  assert.equal(live.response.from, 'network');
  assert.equal((await on.fetchEvent('live.js?v=0123abcd', { destination: 'script' })).response.cloned, true);
  assert.equal(on.fetched.length, 1, 'the hashed script was fetched once');

  const off = worker({ online: false });
  await off.life('install');
  assert.deepEqual((await off.fetchEvent('quest.html', { mode: 'navigate' })).response, { cached: 'quest.html' });
  assert.deepEqual((await off.fetchEvent('quest.html?source=pwa', { mode: 'navigate' })).response, { cached: 'quest.html' });
  assert.deepEqual((await off.fetchEvent('./', { mode: 'navigate' })).response, { cached: 'index.html' });
  assert.deepEqual((await off.fetchEvent('nowhere.html', { mode: 'navigate' })).response, { cached: 'offline.html' });
  assert.deepEqual((await off.fetchEvent('app.js', { destination: 'script' })).response, { cached: 'app.js' }, 'offline: the kept script');
  assert.deepEqual((await off.fetchEvent('app.css', { destination: 'style' })).response, { cached: 'app.css' }, 'offline: the kept styles');
  await assert.rejects(off.fetchEvent('other.js', { destination: 'script' }), 'offline with no kept copy: the request fails, as with no worker');
});

test('the service worker keeps only the shell\'s pages: another page is never cached, nor is anything marked no-store or private', async () => {
  const w = worker({ headers: { 'quest.html': 'no-store', 'more.html': 'private, max-age=0', 'app.js': 'no-store', 'live.js': 'private' } });
  await w.life('install');
  const size = w.store.size, shellQuest = w.store.get('https://x.test/eluvo/quest.html');
  // a page outside the shell (the brand guide, or one the profiles branch adds): fetched, never kept
  for (const f of ['brand-guide.html', 'profile.html', 'account/', 'account/me.html']) {
    const r = await w.fetchEvent(f, { mode: 'navigate' });
    if (r.handled) assert.equal(r.response.from, 'network', f);
    assert.equal(w.has(f), false, f + ' must not be cached');
  }
  assert.equal((await w.fetchEvent('brand-guide.html')).handled, false, 'a fetch() of one is left to the browser');
  // no-store and private answers are passed on, and never kept
  for (const [f, o] of [['quest.html', { mode: 'navigate' }], ['more.html', { mode: 'navigate' }], ['app.js', { destination: 'script' }], ['live.js?v=11112222', { destination: 'script' }]]) {
    const r = await w.fetchEvent(f, o);
    assert.equal(r.response.from, 'network', f);
    assert.equal(r.response.cloned, undefined, f);
  }
  assert.equal(w.store.size, size, 'nothing was added');
  assert.equal(w.store.get('https://x.test/eluvo/quest.html'), shellQuest, 'and no kept copy was replaced');
  assert.equal(w.has('live.js?v=11112222'), false);
  // a shell page with an ordinary answer is kept, as before
  assert.equal((await w.fetchEvent('coaches.html', { mode: 'navigate' })).response.from, 'network');
  assert.equal(w.store.get('https://x.test/eluvo/coaches.html').cloned, true);
});

test('the page can drop the kept shell (for a sign-out): EluvoApp.forgetShell deletes Eluvo\'s caches only', async () => {
  const names = new Set(['eluvo-shell-abc', 'eluvo-shell-def', 'something-else']);
  const { win } = shell('home', { caches: { keys: async () => [...names], delete: async (n) => names.delete(n) } });
  assert.equal(await win.EluvoApp.forgetShell(), 2);
  assert.deepEqual([...names], ['something-else']);
  const none = shell('home').win;   // a browser with no Cache API
  assert.equal(await none.EluvoApp.forgetShell(), 0);
});

// Found by the security review of saving to an account (2026-12-03): a map that an account saved must not stay on a
// shared phone after its owner signs out.
test('signing out also clears a map that was saved to an account from this phone; a map that was never an account’s is left alone', async () => {
  const store = (seed) => { const data = new Map(Object.entries(seed)); return { data, getItem: (k) => (data.has(k) ? data.get(k) : null), removeItem: (k) => { data.delete(k); } }; };
  const synced = store({ 'eluvo-journey-v1': '{"areas":{}}', 'eluvo-journey-v1.sync': '{"user":"u1","revs":{}}', 'eluvo-journey-v1.bad': 'x', other: 'kept' });
  await shell('home', { localStorage: synced }).win.EluvoApp.forgetShell();
  assert.deepEqual([...synced.data.keys()], ['other']);
  const own = store({ 'eluvo-journey-v1': '{"areas":{}}', other: 'kept' });
  await shell('home', { localStorage: own }).win.EluvoApp.forgetShell();
  assert.deepEqual([...own.data.keys()], ['eluvo-journey-v1', 'other'], 'answers made signed out are the phone’s own');
  const blocked = { getItem() { throw new Error('blocked'); }, removeItem() { throw new Error('blocked'); } };
  assert.equal(await shell('home', { localStorage: blocked }).win.EluvoApp.forgetShell(), 0, 'a browser that blocks storage does not stop the sign-out');
});

// ---------- the server serves the new files ----------
test('the server serves the manifest and the service worker with their types, from the site root (so the worker\'s scope is the whole site)', async () => {
  const SERVER = path.join(ROOT, 'server', 'server.mjs');
  const child = spawn(process.execPath, [SERVER], { env: { PATH: process.env.PATH, HOST: '127.0.0.1', PORT: '0', ELUVO_NO_ENV_FILE: '1' }, stdio: ['ignore', 'pipe', 'ignore'] });
  after(() => new Promise((r) => { if (child.exitCode !== null) return r(); child.once('exit', r); child.kill(); }));
  const port = await new Promise((resolve, reject) => {
    let out = '';
    child.stdout.on('data', (d) => { out += d; const m = /localhost:(\d+)\//.exec(out); if (m) resolve(Number(m[1])); });
    child.once('exit', (c) => reject(new Error('server exited early: ' + c)));
  });
  const types = { 'manifest.webmanifest': 'application/manifest+json; charset=utf-8', 'sw.js': 'text/javascript; charset=utf-8', 'app.js': 'text/javascript; charset=utf-8',
    'app.css': 'text/css; charset=utf-8', 'offline.html': 'text/html; charset=utf-8', 'more.html': 'text/html; charset=utf-8', 'icon-512.png': 'image/png', 'icon-maskable-512.png': 'image/png',
    'fonts/fonts.css': 'text/css; charset=utf-8', 'fonts/bricolage-grotesque-latin.woff2': 'font/woff2' };   // the site's own fonts (the launch review)
  for (const [f, type] of Object.entries(types)) {
    const r = await fetch(`http://127.0.0.1:${port}/${f}`);
    assert.equal(r.status, 200, f);
    assert.equal(r.headers.get('content-type'), type, f);
    assert.equal(r.headers.get('cache-control'), 'no-cache, no-transform', f + ': the browser always checks for a new one, and nothing in between may alter it');
    await r.arrayBuffer();
  }
  // the server is the server: it answers config.js itself with "" (this site), whatever the committed file says
  const config = await fetch(`http://127.0.0.1:${port}/config.js`);
  assert.equal(config.status, 200);
  assert.equal(config.headers.get('content-type'), 'text/javascript; charset=utf-8');
  assert.equal(config.headers.get('cache-control'), 'no-cache, no-transform', 'like the files of the site: nothing in between may alter it');
  const served = { window: {} };
  vm.runInNewContext(await config.text(), served);
  assert.equal(served.window.ELUVO_API, '', 'the server names itself');
  const api = await fetch(`http://127.0.0.1:${port}/api/health`);
  assert.equal(api.headers.get('cache-control'), 'no-store', '/api is never kept by any cache');
  await api.arrayBuffer();
});

test('the service worker never touches the accounts area: /api/* and /account/* are not answered, not kept and not replaced by the offline page', async () => {
  const paths = [
    ['account/', { mode: 'navigate' }], ['account/index.html', { mode: 'navigate' }], ['account/signup.html', { mode: 'navigate' }], ['account/legal.html', { mode: 'navigate' }],
    ['account/profile.html', { mode: 'navigate' }], ['account/admin.html', { mode: 'navigate' }], ['account/reset.html', { mode: 'navigate' }], ['account/index.html?next=/quest.html', { mode: 'navigate' }],
    ['account/account.js', { destination: 'script' }], ['account/index.page.js', { destination: 'script' }], ['account/anything.css', { destination: 'style' }], ['account/x.png', { destination: 'image' }],
    ['/account/index.html', { mode: 'navigate' }],
    ['api/me'], ['api/profile'], ['api/schema/stage1'], ['api/legal/privacy'], ['api/files/00000000-0000-0000-0000-000000000000'], ['api/admin/users'], ['api/admin/files/x/text'],
    ['api/auth/linkedin/start', { mode: 'navigate' }], ['api/auth/linkedin/callback?code=c&state=s', { mode: 'navigate' }], ['api/auth/linkedin/connect', { mode: 'navigate' }],
    ['api/export', { method: 'POST' }], ['api/auth/login', { method: 'POST' }], ['api/auth/logout', { method: 'POST' }], ['api/account/delete', { method: 'POST' }],
  ];
  for (const online of [true, false]) {
    const w = worker({ online });
    await w.life('install');
    for (const [url, o] of paths) {
      const before = w.store.size;
      const r = await w.fetchEvent(url, o);
      assert.equal(r.handled, false, `${url} must be left to the network (${online ? 'online' : 'offline'})`);
      assert.equal(w.store.size, before, `${url} must not be cached`);
    }
    assert.deepEqual(w.fetched, [], 'the worker made no request of its own for any of them');
  }
  // nothing of the accounts area is in the shell it keeps, and its own notes say so
  const src = read('sw.js');
  const shell = JSON.parse(/^const SHELL = (\[[^\n]*\]);?$/m.exec(src)[1].replace(/'/g, '"'));
  assert.deepEqual(shell.filter((f) => /account|api/.test(f)), []);
  assert.match(src, /const NEVER = \/\(\^\|\\\/\)\(api\|account\|/);
  assert.match(src, /\/account\/\*/);
  // another page of the site that is not in the shell is still what it was: the network only, and the offline page with no connection
  const off = worker({ online: false });
  await off.life('install');
  assert.equal((await off.fetchEvent('brand-guide.html', { mode: 'navigate' })).handled, true);
});

// ---------- plan 4: Look C, on the map page first ----------
// The custom properties a page gets under body.app[data-look="c"] in app.css, read from the stylesheet itself.
function lookC() {
  const block = /body\.app\[data-look="c"\]\{([^}]*)\}/.exec(read('app.css'));
  assert.ok(block, 'app.css has a body.app[data-look="c"] block');
  return Object.fromEntries([...block[1].matchAll(/(--[a-z-]+):([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
}
// WCAG 2 contrast between two #RRGGBB colours.
function contrast(a, b) {
  const lum = (hex) => {
    const [r, g, bl] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

test('the map page opts into Look C and loads the font Look C names; the pages not yet redrawn keep their look', () => {
  const index = read('index.html');
  assert.match(index, /<body class="app" data-page="home" data-title="My map" data-look="c">/);
  const t = lookC();
  for (const token of ['--app-text', '--app-display']) assert.ok(t[token].startsWith('"Bricolage Grotesque"'), token + ': ' + t[token]);
  // Changed on purpose 2026-11-27 (the launch review): the fonts are served from this site, not by Google.
  assert.ok(index.includes('<link rel="stylesheet" href="fonts/fonts.css">'), 'it loads the site\'s own fonts');
  assert.match(read('fonts/fonts.css'), /font-family:'Bricolage Grotesque'/, 'the font it names is one the stylesheet declares');
  for (const f of ['more.html', 'quest.html', 'coaches.html', 'person.html', 'about.html']) assert.ok(!read(f).includes('data-look'), f + ' keeps its look');
});

test('Look C’s text passes 4.5 to 1 on every ground it sits on', () => {
  const t = lookC(), white = '#FFFFFF';
  const pairs = [
    ['ink on the page', t['--app-ink'], t['--app-cream']], ['muted text on the page', t['--app-slate'], t['--app-cream']],
    ['links on the page', t['--app-plum'], t['--app-cream']], ['button text on blue', white, t['--app-plum']],
    ['ink on the highlighter', t['--app-ink'], t['--app-gold']], ['blue on mist', t['--app-plum'], t['--app-tint']],
    ['ink on mist', t['--app-ink'], t['--app-tint']], ['muted on mist', t['--app-slate'], t['--app-tint']],
    ['soft text on blue', t['--app-c-soft'], t['--app-plum']],
  ];
  for (const [what, fg, bg] of pairs) {
    assert.match(String(fg) + ' ' + String(bg), /^#[0-9A-F]{6} #[0-9A-F]{6}$/i, what);
    assert.ok(contrast(fg, bg) >= 4.5, what + ': ' + contrast(fg, bg).toFixed(2));
  }
});

// Plan 4's final review, 2026-11-27. A keyboard walk at 360 x 640 put "Help" and the sentence step's three boxes entirely
// under the session's pinned foot when they took focus (WCAG 2.2, 2.4.11): while a session is shown, the scrolling
// area keeps the foot's height free at its bottom, with room for the focus ring.
test('while a session is shown, a control that takes focus is never hidden under its pinned foot', () => {
  const css = read('journey.css');
  const room = /\.app-main:has\(\.jr-s-foot\)\{[^}]*scroll-padding-bottom:(\d+)px/.exec(css);
  assert.ok(room, 'journey.css keeps room at the bottom of .app-main while it holds a session foot');
  const [, top, bottom] = /\.jr-s-foot\{[^}]*?padding:(\d+)px \S+ (\d+)px/.exec(css);
  const border = Number(/\.jr-s-foot\{[^}]*border-top:(\d+)px/.exec(css)[1]);
  const button = Number(/\.app-btn\{[^}]*min-height:(\d+)px/.exec(read('app.css'))[1]);
  const foot = Number(top) + Number(bottom) + border + button;
  assert.equal(foot, 71, 'the foot: 10 + 12 + 1 + a 48 px button');
  assert.ok(Number(room[1]) >= foot + 3 + 2 + 8, room[1] + 'px leaves the focus ring (3 px, 2 px off) and a little air above the foot');
});

// Plan 4's final review: on the map's blue card the focus ring was the card's own blue (WCAG 2.4.7).
test('under Look C, keyboard focus shows on the map’s blue card: its focus ring stands out from the blue', () => {
  const ring = /\.jr-next :focus-visible\{[^}]*outline-color:(#[0-9a-fA-F]{3}\b|#[0-9a-fA-F]{6}\b)/.exec(read('journey.css'));
  assert.ok(ring, 'a focus ring colour for the controls on the blue card');
  const six = ring[1].length === 4 ? '#' + [...ring[1].slice(1)].map((c) => c + c).join('') : ring[1];
  const blue = lookC()['--app-plum'];
  assert.ok(contrast(six, blue) >= 3, six + ' on ' + blue + ' is ' + contrast(six, blue).toFixed(2) + ':1');
});

// Plan 4's final review: the session's foot was pinned only on long screens, so the main button moved from screen to
// screen (and sat where the next screen drew its options). As in the approved prototype, it sits at the bottom of every
// screen: the scrolling area, the page and the session are columns that fill it, and the foot takes the space above it.
test('a session’s foot sits at the bottom of every screen, short ones too', () => {
  const css = read('journey.css');
  assert.match(css, /\.app-main:has\(\.jr-s-foot\)\{display:flex;flex-direction:column\}/);
  assert.match(css, /\.app-main:has\(\.jr-s-foot\)>\.jr-page\{flex:1 0 auto;display:flex;flex-direction:column;padding-bottom:0\}/);
  assert.match(css, /\.jr-page>\.jr-s\{flex:1 0 auto;display:flex;flex-direction:column\}/);
  assert.match(css, /\.jr-s>\.jr-s-foot\{margin-top:auto\}/);
});

// Plan 4's final review: the part they are on was told apart by colour alone, 2.35:1 against its neighbours (WCAG 1.4.11
// asks 3:1, and no colour is 3:1 against both the blue done parts and the pale ones to come). It is twice as long too.
test('the part of the session they are on is told apart by its shape as well as its colour', () => {
  const css = read('journey.css');
  assert.match(css, /\.jr-segs i\{flex:1;/, 'every part takes an equal share');
  assert.match(css, /\.jr-segs i\.jr-seg-now\{[^}]*flex-grow:2/, 'the part they are on takes two');
});

// The phone checks of 2026-11-28 (the launch checklist's double tap on Next): Safari on an iPhone turns double-tap zoom
// off only at the page's first zoom (WebKit, "More responsive tapping on iOS"). Zoomed in with a pinch, a quick second tap
// on Next can zoom the page instead. Controls take touch-action:manipulation, as sanitize.css does: a tap is a tap at any
// zoom, and pinching to zoom still works (nothing asks for more than manipulation).
test('on a phone, a quick second tap on a control is a tap, never a zoom, and pinch-zoom still works', () => {
  const css = read('app.css');
  const rule = /(?:^|\})([^{}]+)\{[^}]*touch-action:manipulation/.exec(css);
  assert.ok(rule, 'app.css gives the controls touch-action:manipulation');
  const selectors = rule[1].split(',').map((s) => s.trim());
  for (const tag of ['a', 'button', 'input', 'label', 'select', 'summary', 'textarea']) assert.ok(selectors.includes(tag), tag + ' is one of them');
  for (const file of ['app.css', 'journey.css']) assert.doesNotMatch(read(file), /touch-action:(?!manipulation)/, file + ' blocks no pinch or pan');
});

// Lighthouse on 2026-11-27 (the launch review): the Verified tag on Professionals was 4.23:1 and the "Coming soon"
// store badges on About 4.19:1 (12 px bold, so 4.5:1 is needed). Read from the pages' own styles and tokens.
test('the small labels on Professionals and About pass 4.5:1', () => {
  const hex = /#[0-9A-Fa-f]{6}/;
  const coaches = read('coaches.html');
  const token = (name) => new RegExp('--' + name + ':(#[0-9A-Fa-f]{6})').exec(coaches)[1];
  const [, ground, ink] = /\.tag\.ok\{background:var\(--([a-z-]+)\);color:([^}]+)\}/.exec(coaches);
  const okInk = hex.test(ink) ? ink : token(/var\(--([a-z-]+)\)/.exec(ink)[1]);
  assert.ok(contrast(okInk, token(ground)) >= 4.5, 'Verified: ' + contrast(okInk, token(ground)).toFixed(2) + ':1');
  // the badge is drawn at an opacity over the white page: its ground and its gold text are both blended with white
  const opacity = Number(/\.store\{[^}]*opacity:([.\d]+)/.exec(read('about.html'))[1]);
  const app = read('app.css');
  const blend = (color) => '#' + [1, 3, 5].map((i) => Math.round(opacity * parseInt(color.slice(i, i + 2), 16) + (1 - opacity) * 255).toString(16).padStart(2, '0')).join('');
  const appInk = /--app-ink:(#[0-9A-Fa-f]{6})/.exec(app)[1], gold = /--app-gold:(#[0-9A-Fa-f]{6})/.exec(app)[1];
  assert.ok(contrast(blend(gold), blend(appInk)) >= 4.5, 'Coming soon: ' + contrast(blend(gold), blend(appInk)).toFixed(2) + ':1');
});

// The launch review, 2026-11-27: every page asked Google for its fonts, so each visit gave Google the visitor's address
// (beside "your answers stay on this phone"), and the installed app lost its fonts with no connection. The fonts are
// served from this site (fonts/), with their licences (SIL Open Font License).
const HTML_PAGES = () => [...fs.readdirSync(ROOT).filter((f) => f.endsWith('.html')),
  ...fs.readdirSync(path.join(ROOT, 'account')).filter((f) => f.endsWith('.html')).map((f) => 'account/' + f), 'artifact/c-quest.html'];
const FACES = () => [...read('fonts/fonts.css').matchAll(/@font-face\{([^}]*)\}/g)].map((m) => m[1]);

test('no page asks another site for its fonts', () => {
  for (const f of HTML_PAGES()) assert.ok(!/fonts\.(googleapis|gstatic)\.com/.test(read(f)), f);
});

test('every font the pages name is declared in fonts/fonts.css, each file it points to is here, and so are the licences', () => {
  const faces = FACES();
  assert.deepEqual([...new Set(faces.map((f) => /font-family:'([^']+)'/.exec(f)[1]))].sort(), ['Bricolage Grotesque', 'Figtree', 'Outfit']);
  for (const face of faces) {
    const file = /url\(([^)]+)\) format\('woff2'\)/.exec(face)[1];
    assert.ok(fs.existsSync(path.join(ROOT, 'fonts', file)), file);
    assert.equal(fs.readFileSync(path.join(ROOT, 'fonts', file)).subarray(0, 4).toString(), 'wOF2', file + ' is a woff2 file');
    assert.match(face, /font-display:swap/, file + ' shows text at once in a fallback font');
  }
  for (const name of ['bricolagegrotesque', 'outfit', 'figtree']) assert.match(read('fonts/OFL-' + name + '.txt'), /SIL OPEN FONT LICENSE/i, name);
  // a page whose styles name one of these families loads the stylesheet that declares it
  for (const f of HTML_PAGES().filter((p) => !p.startsWith('account/'))) {
    const html = read(f);
    if (/Outfit|Figtree|Bricolage/.test(html) || f === 'index.html') assert.ok(html.includes('href="fonts/fonts.css"'), f);
  }
});

test('the installed app keeps the fonts for when there is no connection', () => {
  const sw = read('sw.js');
  const shell = JSON.parse(/const SHELL = (\[[^\]]*\]);/.exec(sw)[1].replaceAll("'", '"'));
  const files = FACES().map((face) => 'fonts/' + /url\(([^)]+)\)/.exec(face)[1]);
  for (const f of ['fonts/fonts.css', ...files]) assert.ok(shell.includes(f), f + ' is in the shell');
  assert.match(/const KEPT = (.*);/.exec(sw)[1], /woff2/, 'the worker keeps font files');
});

// The launch review, 2026-11-27: a mistyped or old address on GitHub Pages showed GitHub's own "404" page. 404.html is
// Eluvo's: the top bar and tabs (kept current by tools/build-site.mjs), what happened, and the way back to the map.
test('a page that is not there shows Eluvo’s own page, with the way back to the map', () => {
  const html = read('404.html');
  assert.match(html, /<title>Page not found · Eluvo<\/title>/);
  assert.match(html, /<meta name="robots" content="noindex">/, 'never listed by a search engine');
  assert.ok(html.includes('<header class="app-top">') && html.includes('<nav class="app-tabs"'), 'the app’s top bar and tabs');
  assert.match(html, /<h1 class="app-h1">This page isn’t here<\/h1>/);
  assert.match(html, /<a class="app-btn app-btn-gold" href="index.html">Go to your map<\/a>/);
  assert.match(read('tools/build-site.mjs'), /STATIC_PAGES = \[[^\]]*"404\.html"/, 'the build keeps its shell current');
  assert.ok(!/<script>/.test(html), 'no script written in the page');
});

// The launch review, 2026-11-27: the committed config.js said "" (this site is the server), so a static copy on GitHub
// Pages asked itself for /api on every page (each a 404), and the call page told every visitor "Kim can't be reached
// right now ... Check your internet connection". A static copy has no server: null, and the call page says Kim isn't
// switched on for this site. The Eluvo server answers /config.js itself (the test above).
test('a static copy of the site has no server: the committed config.js says null', () => {
  const sandbox = { window: {} };
  vm.runInNewContext(read('config.js'), sandbox);
  assert.equal(sandbox.window.ELUVO_API, null);
});

// The launch review, 2026-11-27: the lists on More and the call page said only "headspace". eheadspace is for ages 12 to
// 25 and open 3pm to 10pm local time (since July 2025, headspace.org.au); it is not a crisis line, so the times matter
// to someone choosing whom to call at night. The other lines already say when they answer or whom they are for. (The
// support screen's list is her wording: it waits for her, docs/launch/2026-11-27-launch-readiness.md.)
test('the help lines on More and the call page say whom each is for or when it answers', () => {
  for (const [f, h] of [['more.html', read('more.html')], ['quest.html (the call page, as built with calls on)', CALL_HTML]]) {
    const text = h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    assert.match(text, /Lifeline · any time 13 11 14/, f);
    assert.match(text, /Kids Helpline · ages 5 to 25 1800 55 1800/, f);
    assert.match(text, /headspace · ages 12 to 25, 3pm to 10pm 1800 650 890/, f);
  }
});

// The owner, 2026-11-28: the coach waitlist (Professionals) and the pilot request (Providers) sent nothing ("This form is
// not connected in the mockup"), so they are off the pages until there is somewhere for them to send. Each section is
// hidden, not deleted (taking hidden off brings it back), and nothing on the page still points to it.
test('the coach waitlist and the pilot request are off their pages, and nothing points to them', () => {
  for (const [file, id] of [['coaches.html', 'join'], ['providers.html', 'contact']]) {
    const html = read(file);
    assert.match(html, new RegExp('<section class="cta" id="' + id + '" hidden>'), file + ': the form’s section is hidden');
    const links = [...html.matchAll(new RegExp('<a [^>]*href="#' + id + '"[^>]*>', 'g'))].map((m) => m[0]);
    assert.ok(links.length > 0 && links.every((a) => /\shidden(\s|>)/.test(a)), file + ': every link to #' + id + ' is hidden too');
  }
});

// The launch review's "soon after launch" list, 2026-11-28: the map page (the app itself) carries a content security
// policy. Everything it loads is this site's own (scripts, styles, fonts, pictures, the worker), nothing is written into
// the page, so the policy is strict: no inline script or style, no other site. GitHub Pages cannot send headers, so it
// is a meta tag; the server's own policy for the account pages is the model.
test('the map page allows only this site’s own scripts, styles, fonts and requests', () => {
  const index = read('index.html');
  const meta = /<meta http-equiv="Content-Security-Policy" content="([^"]+)">/.exec(index);
  assert.ok(meta, 'a content security policy');
  assert.ok(index.indexOf(meta[0]) < index.indexOf('<link rel="stylesheet"'), 'before anything it governs is loaded');
  const policy = Object.fromEntries(meta[1].split(';').map((d) => d.trim().split(/\s+/)).map(([k, ...v]) => [k, v]));
  for (const k of ['default-src', 'script-src', 'style-src', 'font-src', 'connect-src']) assert.deepEqual(policy[k], ["'self'"], k);
  assert.deepEqual(policy['object-src'], ["'none'"]);
  assert.deepEqual(policy['base-uri'], ["'none'"]);
  // sound: the clips (this site's files) and a sentence the server has just spoken, held by the page (the server plan, part 4)
  assert.deepEqual(policy['media-src'], ["'self'", 'blob:']);
  assert.ok(!/unsafe-inline|unsafe-eval/.test(meta[1]), 'nothing inline, nothing evaluated');
});

// The owner, 18 December 2026 ("Yes, plum"): under Look C the logo in the top bar keeps the logo files' plum and ink,
// not Look C's blue; the gold bar stays as Look C has it. The rest of Look C's colours are unchanged.
test('Look C draws the top bar’s logo in the logo files’ plum and ink', () => {
  const css = read('app.css');
  const rule = (sel) => {
    const m = new RegExp(sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\{([^}]*)\\}').exec(css);
    assert.ok(m, 'app.css has ' + sel);
    return m[1];
  };
  const files = read('logo/eluvo-logo.svg');
  assert.ok(files.includes('fill="#3B2E6B"') && files.includes('fill="#1F1A3A"'), 'the logo files are plum and ink');
  assert.match(rule('body.app[data-look="c"] .app-logo'), /color:#1F1A3A/);
  assert.match(rule('body.app[data-look="c"] .app-logo rect:nth-of-type(1)'), /fill:var\(--app-gold\)/);
  assert.match(rule('body.app[data-look="c"] .app-logo rect:nth-of-type(2)'), /fill:#3B2E6B/);
  assert.match(rule('body.app[data-look="c"] .app-logo rect:nth-of-type(3)'), /fill:#1F1A3A/);
  assert.equal(lookC()['--app-plum'], '#2B3BFF', 'the rest of Look C keeps its blue');
});
