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

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const PAGES = { 'index.html': 'home', 'quest.html': 'ai', 'coaches.html': 'pros', 'providers.html': 'more', 'more.html': 'more', 'offline.html': '' };

// ---------- the pages ----------
test('every page is in the shell: app.css, app.js first in the body, the manifest, and a body that says which tab it is', () => {
  for (const [f, tab] of Object.entries(PAGES)) {
    const h = read(f);
    assert.match(h, /<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">/, f + ': safe areas');
    assert.match(h, /<link rel="stylesheet" href="app\.css">/, f);
    assert.match(h, /<link rel="manifest" href="manifest\.webmanifest">/, f);
    assert.match(h, /<meta name="theme-color" content="#3B2E6B">/, f);
    const body = /<body class="app[^"]*" data-page="([a-z]*)" data-title="([^"]+)"[^>]*>\s*<script src="app\.js"><\/script>/.exec(h);
    assert.ok(body, f + ': <body class="app" data-page data-title> then app.js');
    assert.equal(body[1], tab, f + ': tab');
    assert.match(h, /<main class="app-main[^"]*" id="main"/, f + ': one scrolling main');
    assert.ok(!/class="(chrome|hdr)"/.test(h), f + ': the old site header is gone');
    assert.ok(!/Mockup/.test(h.replace(/<script[\s\S]*?<\/script>/g, '')), f + ': no mockup strip');
  }
  assert.match(read('providers.html'), /<body class="app" data-page="more" data-title="[^"]+" data-subpage>/, 'providers sits under More');
});

// app.js run against a small stand-in for the page: { body, nav, tabs, win }
function shell(page, { sub = false, caches } = {}) {
  const node = (tag) => ({ tag, attrs: {}, kids: [], className: '', classList: { add() {}, remove() {}, toggle() {} },
    setAttribute(k, v) { this.attrs[k] = v; }, getAttribute(k) { return this.attrs[k] ?? null; }, hasAttribute(k) { return k in this.attrs; },
    appendChild(c) { this.kids.push(c); return c; }, insertBefore(c) { this.kids.push(c); return c; }, addEventListener() {}, querySelector() { return null; } });
  const body = node('body');
  body.attrs['data-page'] = page; body.attrs['data-title'] = 'T';
  if (sub) body.attrs['data-subpage'] = '';
  const win = { navigator: { userAgent: 'x' }, location: { protocol: 'file:' }, addEventListener() {}, matchMedia: () => ({ matches: false }) };
  if (caches) win.caches = caches;
  const doc = { body, documentElement: node('html'), createElement: (t) => node(t), addEventListener() {}, querySelectorAll: () => [] };
  vm.runInNewContext(read('app.js'), { window: win, document: doc, Promise });
  const nav = body.kids.find((k) => k.tag === 'nav');
  return { body, nav, tabs: nav.kids, win };
}

test('the shell draws four tabs as real links, the AI professional first, with aria-current on the page\'s own', () => {
  const run = (page, sub) => shell(page, { sub });
  const { body, nav, tabs, win } = run('ai');
  assert.deepEqual(body.kids.map((k) => k.tag), ['a', 'header', 'nav'], 'skip link, top bar, tab bar');
  assert.equal(nav.attrs['aria-label'], 'Sections');
  assert.deepEqual(tabs.map((t) => [t.tag, t.href, t.kids[0].textContent]), [['a', 'quest.html', 'AI professional'], ['a', 'index.html', 'Home'], ['a', 'coaches.html', 'Professionals'], ['a', 'more.html', 'More']]);
  assert.deepEqual(tabs.map((t) => t.attrs['aria-current']), ['page', undefined, undefined, undefined]);
  for (const t of tabs) assert.match(t.innerHTML, /^<svg [^>]*aria-hidden="true"/, 'an inline icon, hidden from screen readers');
  assert.equal(typeof win.EluvoApp.inCall, 'function');
  assert.deepEqual(run('more', true).tabs.map((t) => t.attrs['aria-current']), [undefined, undefined, undefined, 'true'], 'a page under More');
  assert.deepEqual(run('home').tabs.map((t) => t.attrs['aria-current']), [undefined, 'page', undefined, undefined]);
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
const pngSize = (f) => { const b = fs.readFileSync(path.join(ROOT, f)); assert.equal(b.toString('latin1', 1, 4), 'PNG', f); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };

test('the manifest makes the site installable, and the installed app opens on Kim\'s screen', () => {
  const m = JSON.parse(read('manifest.webmanifest'));
  assert.equal(m.name, 'Eluvo'); assert.equal(m.short_name, 'Eluvo');
  assert.equal(m.start_url, 'quest.html');   // "the app is Kim"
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
    'app.css': 'text/css; charset=utf-8', 'offline.html': 'text/html; charset=utf-8', 'more.html': 'text/html; charset=utf-8', 'icon-512.png': 'image/png', 'icon-maskable-512.png': 'image/png' };
  for (const [f, type] of Object.entries(types)) {
    const r = await fetch(`http://127.0.0.1:${port}/${f}`);
    assert.equal(r.status, 200, f);
    assert.equal(r.headers.get('content-type'), type, f);
    assert.equal(r.headers.get('cache-control'), 'no-cache', f + ': the browser always checks for a new one');
    await r.arrayBuffer();
  }
  const api = await fetch(`http://127.0.0.1:${port}/api/health`);
  assert.equal(api.headers.get('cache-control'), 'no-store', '/api is never kept by any cache');
  await api.arrayBuffer();
});
