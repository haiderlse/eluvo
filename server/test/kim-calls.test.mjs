// Calls with Kim (the live video call) follow one switch: KIM_CALLS in tools/build-site.mjs. The owner paused them in
// December 2026 ("remove the Kim live video for now"). The built pages are checked in whichever state they were
// built in; the map and the sign-in pages are checked in both.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { fakeDocument, byTag } from './helpers/fake-dom.mjs';
import { createPage } from '../../journey/page.mjs';
import { KIM_CALLS, questPage } from './helpers/kim-calls.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const tick = () => new Promise((r) => setImmediate(r));
const PAGES = ['index.html', 'quest.html', 'coaches.html', 'providers.html', 'more.html', 'offline.html', 'person.html', 'about.html', '404.html',
  'account/index.html', 'account/signup.html', 'account/legal.html', 'account/profile.html', 'account/admin.html', 'account/reset.html'];
const LIVE = ['live-turn.js', 'live-media.js', 'live-state.js', 'live.js'];

test('the switch is in the build, and the call page, its scripts, the server\'s /api/live and Kim\'s avatar are all still there', () => {
  assert.match(read('tools/build-site.mjs'), /^export const KIM_CALLS = (true|false);$/m);
  for (const f of [...LIVE, 'artifact/c-quest.html', 'server/live/ws.mjs', 'live/avatars.json']) assert.ok(fs.existsSync(path.join(ROOT, f)), f);
});

test('quest.html is the call page while calls are on, and otherwise a short note with a way back that opens no call', () => {
  const h = read('quest.html');
  assert.equal(h, questPage(), 'quest.html is stale: run node tools/build-site.mjs');
  if (KIM_CALLS) {
    for (const f of LIVE) assert.match(h, new RegExp(`<script src="${f.replace('.', '\\.')}\\?v=[0-9a-f]{8}" defer></script>`), f);
    assert.ok(!/paused for now/.test(h));
    return;
  }
  assert.match(h, /<h1 class="app-h1">Calls with Kim are paused for now<\/h1>/);
  assert.match(h, /<a class="app-btn app-btn-plum" href="index\.html">Back to my map<\/a>/);
  assert.match(h, /<a class="app-btn app-btn-line" href="person\.html">Talk to a person<\/a>/);
  for (const f of [...LIVE, 'config.js']) assert.ok(!h.includes(`src="${f}`), f + ' is not loaded');
  assert.ok(!/\/api\/|WebSocket|getUserMedia/.test(h), 'nothing asks the server or the camera');
  assert.match(h, /<body class="app" data-page="" data-title="[^"]+">/, 'under no tab');
});

test('every page says on <html> whether calls are paused, and every way to the call is marked and hidden while they are', () => {
  for (const f of PAGES) {
    const h = read(f);
    assert.equal(/<html lang="en" data-kim-calls="off">/.test(h), !KIM_CALLS, f + ': <html data-kim-calls>');
    const marked = [...h.matchAll(/ data-kim-call( hidden)?(?=[\s>])/g)];
    assert.ok(marked.length > 0, f + ': at least the Kim tab');
    for (const m of marked) assert.equal(Boolean(m[1]), !KIM_CALLS, f + ': hidden only while paused');
    // a link to the call page is on a line marked data-kim-call (the link, or the element around it): none is left showing
    if (f !== 'quest.html') {
      for (const line of h.split('\n').filter((l) => /href="(\.\.\/)?quest\.html"/.test(l))) assert.match(line, / data-kim-call/, f + ': ' + line.trim().slice(0, 80));
    }
  }
});

test('the installed app offers a call with Kim only while calls are on', () => {
  const m = JSON.parse(read('manifest.webmanifest'));
  assert.equal(m.shortcuts.some((s) => s.url === 'quest.html'), KIM_CALLS);
  assert.equal(/Call an AI professional/.test(m.description), KIM_CALLS);
  assert.equal(m.start_url, 'index.html');
});

// ---------- the map (journey/page.mjs), told by journey/main.mjs ----------
function memory() { const data = new Map(); return { getItem: (k) => (data.has(k) ? data.get(k) : null), setItem: (k, v) => { data.set(k, String(v)); }, removeItem: (k) => { data.delete(k); } }; }
function mapPage({ hash, kimCalls }) {
  const doc = fakeDocument(), main = doc.createElement('main');
  const env = { doc, main, storage: memory(), hash, called: [], t: 0, kimCalls,
    getHash: () => env.hash, go(next) { env.hash = next; env.page.render(); }, replace(next) { env.hash = next; }, setTitle() {}, scrollTop() {}, copy: async () => {},
    // the server says Kim can take a call, and they are signed in: only the switch stands in the way
    fetchJson: async (url) => (url === '/api/health' ? { live: true, accounts: true } : url === '/api/me' ? { ok: true } : null),
    sendJson: async () => null, later: () => {}, now: () => (env.t += 1000), callKim: (moment) => env.called.push(moment) };
  env.page = createPage(env);
  return env;
}
const texts = (env) => byTag(env.main, 'a').map((a) => a.textContent);

test('the map reads the switch from the page\'s <html>', () => {
  assert.match(read('journey/main.mjs'), /kimCalls: doc\.documentElement\.getAttribute\('data-kim-calls'\) !== 'off'/);
});

test('while calls are paused the map offers none: not on the welcome, not on the support sheet, and not before a step', async () => {
  const on = mapPage({ hash: '#/support', kimCalls: true });
  await tick(); await tick();
  assert.ok(texts(on).includes('Call Kim'), 'switched on, the sheet offers the call');
  const off = mapPage({ hash: '#/support', kimCalls: false });
  await tick(); await tick();
  assert.ok(!/Talk to Kim now|Kim is not available/.test(off.main.textContent), 'no card for Kim at all');
  assert.ok(!texts(off).includes('Call Kim') && texts(off).includes('Book a time with Kim Ali'), 'a person is still there');

  const welcomeOn = mapPage({ hash: '', kimCalls: true }), welcomeOff = mapPage({ hash: '', kimCalls: false });
  await tick(); await tick();
  assert.ok(texts(welcomeOn).includes('Talk to Kim'));
  assert.ok(!texts(welcomeOff).includes('Talk to Kim'));
  assert.ok(byTag(welcomeOff.main, 'button').some((b) => b.textContent === 'Let’s start'), 'the welcome still works');

  const before = mapPage({ hash: '#/kim/pp', kimCalls: false });
  await tick(); await tick();
  assert.ok(!before.hash.startsWith('#/kim'), before.hash);
  assert.notEqual(byTag(before.main, 'h1')[0].textContent, 'Talk it through with Kim');
  assert.deepEqual(before.called, []);
});

// ---------- the sign-in pages: where they send someone afterwards ----------
function account(off) {
  const sandbox = { URLSearchParams, URL, document: { documentElement: { getAttribute: (k) => (k === 'data-kim-calls' && off ? 'off' : null) } } };
  sandbox.self = sandbox;
  vm.runInNewContext(read('account/account.js'), sandbox);
  return sandbox.Account;
}

test('after signing in: the call page while calls are on, the map while they are paused; a page asked for is kept either way', () => {
  assert.equal(account(false).nextUrl(''), '/quest.html');
  assert.equal(account(true).nextUrl(''), '/index.html');
  assert.equal(account(true).nextUrl('?next=//evil.com'), '/index.html');
  assert.equal(account(true).nextUrl('?next=%2Faccount%2Fprofile.html'), '/account/profile.html');
});
