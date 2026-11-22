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

test('the shell draws four tabs as real links, the AI professional first, with aria-current on the page\'s own', () => {
  const made = [];
  const node = (tag) => ({ tag, attrs: {}, kids: [], className: '', classList: { add() {}, remove() {}, toggle() {} },
    setAttribute(k, v) { this.attrs[k] = v; }, getAttribute(k) { return this.attrs[k] ?? null; }, hasAttribute(k) { return k in this.attrs; },
    appendChild(c) { this.kids.push(c); return c; }, insertBefore(c) { this.kids.push(c); return c; }, addEventListener() {}, querySelector() { return null; } });
  const run = (page, sub) => {
    const body = node('body');
    body.attrs['data-page'] = page; body.attrs['data-title'] = 'T';
    if (sub) body.attrs['data-subpage'] = '';
    const win = { navigator: { userAgent: 'x' }, location: { protocol: 'file:' }, addEventListener() {}, matchMedia: () => ({ matches: false }) };
    const doc = { body, documentElement: node('html'), createElement: (t) => { const n = node(t); made.push(n); return n; }, addEventListener() {}, querySelectorAll: () => [] };
    vm.runInNewContext(read('app.js'), { window: win, document: doc });
    const nav = body.kids.find((k) => k.tag === 'nav');
    return { body, nav, tabs: nav.kids, win };
  };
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
function worker({ online = true } = {}) {
  const listeners = {}, store = new Map(), fetched = [], deleted = [];
  const cache = {
    addAll: async (list) => { for (const u of list) store.set(new URL(u, 'https://x.test/eluvo/').href, { cached: new URL(u, 'https://x.test/eluvo/').pathname.replace('/eluvo/', '') }); },
    put: async (req, res) => { store.set(typeof req === 'string' ? new URL(req, 'https://x.test/eluvo/').href : req.url, res); },
    match: async (req, opts) => {
      const url = typeof req === 'string' ? new URL(req, 'https://x.test/eluvo/').href : req.url;
      return store.get(url) ?? (opts?.ignoreSearch ? store.get(url.split('?')[0]) : undefined);
    },
  };
  const names = new Set(['eluvo-shell-old', 'something-else']);
  const self = {
    registration: { scope: 'https://x.test/eluvo/' }, location: new URL('https://x.test/eluvo/sw.js'),
    addEventListener: (t, f) => { listeners[t] = f; }, skipWaiting: async () => {}, clients: { claim: async () => {} },
  };
  const ctx = {
    self, URL, Promise,
    caches: { open: async (n) => { names.add(n); return cache; }, keys: async () => [...names], delete: async (n) => { deleted.push(n); names.delete(n); }, match: (r, o) => cache.match(r, o) },
    fetch: async (req) => { fetched.push(req.url ?? req); if (!online) throw new TypeError('offline'); return { ok: true, status: 200, type: 'basic', from: 'network', clone() { return { ...this, cloned: true }; } }; },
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
  return { listeners, store, fetched, deleted, names, fetchEvent, life, ctx };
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
  await w.life('activate');
  assert.deepEqual(w.deleted, ['eluvo-shell-old'], 'only Eluvo\'s old shell caches go');
});

test('pages come from the network first, then the cache, then the offline page; shell files come from the cache', async () => {
  const on = worker();
  await on.life('install');
  const page = await on.fetchEvent('quest.html', { mode: 'navigate' });
  assert.equal(page.handled, true);
  assert.equal(page.response.from, 'network', 'a page is fresh whenever the network answers');
  const css = await on.fetchEvent('app.css');
  assert.deepEqual(css.response, { cached: 'app.css' });
  const live = await on.fetchEvent('live.js?v=0123abcd', { destination: 'script' });   // a hashed script: fetched once, then kept
  assert.equal(live.response.from, 'network');
  assert.equal((await on.fetchEvent('live.js?v=0123abcd', { destination: 'script' })).response.cloned, true);

  const off = worker({ online: false });
  await off.life('install');
  assert.deepEqual((await off.fetchEvent('quest.html', { mode: 'navigate' })).response, { cached: 'quest.html' });
  assert.deepEqual((await off.fetchEvent('quest.html?source=pwa', { mode: 'navigate' })).response, { cached: 'quest.html' });
  assert.deepEqual((await off.fetchEvent('./', { mode: 'navigate' })).response, { cached: 'index.html' });
  assert.deepEqual((await off.fetchEvent('nowhere.html', { mode: 'navigate' })).response, { cached: 'offline.html' });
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
