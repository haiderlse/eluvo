// The map page (index.html, journey/page.mjs, journey/main.mjs, journey/clear.mjs): the screens wired to the store,
// the address and the server's health, and the page's place in the app (tabs, the installed app, the offline copy).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fakeDocument, all, byClass, byTag, fire, tapIn } from './helpers/fake-dom.mjs';
import { startServer } from './helpers/spawn-server.mjs';
import { createPage } from '../../journey/page.mjs';
import { wireClear } from '../../journey/clear.mjs';
import { KEY } from '../../journey/store.mjs';
import { KIM_CALLS } from './helpers/kim-calls.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const walk = (dir) => fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(dir + '/' + e.name) : [dir + '/' + e.name]));
const tick = () => new Promise((r) => setImmediate(r));

function memory(initial = {}) {
  const data = new Map(Object.entries(initial));
  return { data, getItem: (k) => (data.has(k) ? data.get(k) : null), setItem: (k, v) => { data.set(k, String(v)); }, removeItem: (k) => { data.delete(k); } };
}
// A page with a fake address bar: go() pushes and tells the page, as a browser's hashchange would.
function page({ hash = '', storage = memory(), health = null, me = false, extra = {} } = {}) {
  const doc = fakeDocument(), main = doc.createElement('main');
  const env = {
    ...extra,
    doc, main, storage, titles: [], copied: [], replaced: [], scrolled: 0, hash, clock: { t: 0, hold: false },
    getHash: () => env.hash,
    go(next) { env.hash = next; env.onHash(); },
    replace(next) { env.hash = next; env.replaced.push(next); },
    setTitle: (t) => env.titles.push(t),
    scrollTop: () => { env.scrolled += 1; },
    copy: async (t) => { env.copied.push(t); },
    fetchJson: async (url) => (url === '/api/health' ? health : url === '/api/me' ? (me ? { ok: true } : null) : null),
    now: () => (env.clock.hold ? env.clock.t : (env.clock.t += 1000)),   // a second passes between any two things, unless held
  };
  env.page = createPage(env);
  env.onHash = () => env.page.render();
  return env;
}
const button = (node, label) => byTag(node, 'button').find((b) => b.textContent === label);
const link = (node, label) => byTag(node, 'a').find((a) => a.textContent === label);
const h1 = (env) => byTag(env.main, 'h1')[0].textContent;
function begin(env, name = 'Sam') {
  byTag(env.main, 'input')[0].value = name;
  fire(byClass(env.main, 'jr-chip').find((b) => b.textContent === '18 to 25'), 'click');
  fire(button(env.main, 'Let’s start'), 'click');
  // Kiran's Career Compass comes next now (journey-compass-screen.test.mjs); the front door is still on the map, and
  // this answer there opens Purpose, as the welcome itself used to
  env.go('#/today');
  fire(button(env.main, 'I don’t know what I want yet'), 'click');
}
// Sam's way through the Purpose session (plan 4), screen by screen: what to tap or type on each, then the main button.
const type = (env, id, value) => { const box = all(env.main, (e) => e.id === id)[0]; box.value = value; fire(box, 'input'); };
const SESSION = [[], ['Not yet'], ['Helping my family'], ['Being active or outdoors'], [], ['Kids'], ['Ideas'], ['Yes, that’s me'],
  [(env) => type(env, 'jr-doWhat', 'help kids')], ['Yes'], ['None, it felt fine'], ['Not right now']];
const SENTENCE = 'To help kids for kids, so that I can help my family.';
const where = (env) => [env.hash, byTag(env.main, 'h1')[0].textContent];
const press = (env) => fire(byClass(env.main, 'jr-s-next')[0], 'click');
// from wherever Purpose is, the first `screens` screens of Sam's way (all of them: to Earned)
function walkSession(env, screens = SESSION.length) {
  env.go('#/pp');
  for (const taps of SESSION.slice(0, screens)) {
    for (const t of taps) { if (typeof t === 'function') t(env); else tap(env, t); }
    press(env);
  }
}
const tap = (env, label) => fire(button(env.main, label), 'click');

// Changed on purpose 2026-11-27 (plan 4): the welcome goes straight into Purpose's session start, with Later beside Start.
test('a new visitor sees the welcome; a name and an age open Purpose’s session start, and Later returns to the map', () => {
  const env = page();
  assert.equal(h1(env), 'Hi, I’m your Eluvo guide.');
  assert.equal(env.titles.at(-1), 'Welcome');
  begin(env);
  assert.deepEqual(where(env), ['#/pp/1', 'Your why']);
  assert.equal(env.titles.at(-1), 'Purpose');
  assert.equal(JSON.parse(env.storage.data.get(KEY)).profile.name, 'Sam');
  tap(env, 'Later');
  assert.deepEqual(where(env), ['#/', 'Hi Sam. Let’s light up your map.']);
  assert.equal(env.titles.at(-1), 'My map');
});

test('an address for a step, before starting, shows the welcome and is put right', () => {
  const env = page({ hash: '#/pp/7' });
  assert.equal(h1(env), 'Hi, I’m your Eluvo guide.');
  assert.deepEqual(env.replaced, ['#/']);
});

// Changed on purpose 2026-11-27 (plan 4): Purpose is a session; these tests walk its screens. The step screen's own
// behaviour is proved in journey-screens.test.mjs.
test('opening Purpose shows the opening screen at #/pp/1; Start moves to #/pp/1/2; each Next moves screen by screen', () => {
  const env = page();
  begin(env);
  assert.deepEqual(where(env), ['#/pp/1', 'Your why']);
  assert.equal(env.titles.at(-1), 'Purpose');
  press(env);
  assert.deepEqual(where(env), ['#/pp/1/2', 'Your why']);
  assert.equal(byClass(env.main, 'jr-lede')[0].textContent, 'Do you already know why you want to work?');
  tap(env, 'Not yet');
  press(env);
  assert.deepEqual(where(env), ['#/pp/2', 'Your why right now']);
  assert.equal(env.doc.activeElement, byTag(env.main, 'h1')[0], 'focus is on the new heading');
  tap(env, 'Helping my family');
  tap(env, 'Doing something useful');
  press(env);
  assert.deepEqual(where(env), ['#/pp/2/2', 'Your why right now'], 'two reasons: the podium');
});

test('an answer updates the screen in place: the heading and the buttons are the same nodes', () => {
  const env = page();
  begin(env);
  press(env);
  const heading = byTag(env.main, 'h1')[0], opts = byClass(env.main, 'jr-opt');
  tap(env, 'What does that mean?');
  assert.equal(byTag(env.main, 'h1')[0], heading);
  assert.deepEqual(byClass(env.main, 'jr-opt'), opts);
  assert.equal(byClass(env.main, 'jr-note').length, 1);
});

test('Back, and the phone’s Back button: from a step’s first screen to the step before’s last, with the answers kept', () => {
  const env = page();
  begin(env);
  press(env);
  tap(env, 'Not yet');
  press(env);
  tap(env, 'Helping my family');
  tap(env, 'Doing something useful');
  press(env);
  tap(env, 'Helping my family');
  press(env);
  assert.equal(env.hash, '#/pp/3');
  tap(env, 'Back');
  assert.deepEqual(where(env), ['#/pp/2/2', 'Your why right now']);
  assert.equal(byClass(env.main, 'jr-podium-card')[0].getAttribute('aria-pressed'), 'true');
  env.go('#/pp/2');   // what the phone's Back does next
  assert.deepEqual(where(env), ['#/pp/2', 'Your why right now']);
  assert.equal(button(env.main, 'Helping my family').getAttribute('aria-pressed'), 'true');
  env.go('#/pp/3');   // Forward again: after Back, the next step is reached by Next, never by address
  assert.equal(env.hash, '#/pp/2');
});

test('an address ahead of where they are is pulled back to their screen; an unknown area is the map', () => {
  const env = page();
  begin(env);
  env.go('#/pp/9');
  assert.deepEqual(where(env), ['#/pp/1', 'Your why']);
  press(env);
  tap(env, 'Not yet');
  press(env);
  env.go('#/pp/2/2');
  assert.deepEqual(where(env), ['#/pp/2', 'Your why right now'], 'no podium before two reasons');
  env.go('#/pp/3');
  assert.equal(env.hash, '#/pp/2');
  env.go('#/zz/3');
  assert.deepEqual(where(env), ['#/', 'Hi Sam. Let’s light up your map.']);
});

test('× returns to the map and Carry on opens the same screen; there is no Back on the opening screen', () => {
  const env = page();
  begin(env);
  assert.equal(button(env.main, 'Back'), undefined);
  press(env);
  tap(env, 'Not yet');
  fire(byClass(env.main, 'jr-s-x')[0], 'click');
  assert.deepEqual(where(env), ['#/', 'Hi Sam. Let’s light up your map.']);
  env.go(link(env.main, 'Carry on').getAttribute('href'));
  assert.deepEqual(where(env), ['#/pp/1/2', 'Your why']);
  assert.equal(button(env.main, 'Not yet').getAttribute('aria-pressed'), 'true');
});

test('Sam walks the whole session: Earned, the keep card, and the map says 1 of 5 foundations done.', async () => {
  const env = page();
  begin(env);
  walkSession(env);
  assert.equal(env.hash, '#/pp/done');
  assert.equal(h1(env), 'That’s your why, in your own words.');
  assert.deepEqual(byClass(env.main, 'jr-mark').map((m) => m.textContent), [SENTENCE]);
  tap(env, 'Copy');
  await tick();
  assert.deepEqual(env.copied, [SENTENCE]);
  assert.equal(all(env.main, (e) => e.getAttribute('role') === 'status').some((e) => e.textContent === 'Copied'), true);
  env.go('#/');
  assert.equal(h1(env), 'Hi Sam. 1 of 5 foundations done.');
});

test('Go through it again opens the session’s opening screen with the answers kept', () => {
  const env = page();
  begin(env);
  walkSession(env);
  tap(env, 'Go through it again');
  assert.deepEqual(where(env), ['#/pp/1', 'Your why']);
  press(env);
  assert.equal(button(env.main, 'Not yet').getAttribute('aria-pressed'), 'true');
});

test('a reload keeps the place: a second page on the same storage opens the same screen', () => {
  const storage = memory();
  const first = page({ storage });
  begin(first);
  press(first);
  tap(first, 'Not yet');
  const second = page({ storage, hash: '#/pp' });
  assert.deepEqual(where(second), ['#/pp/1/2', 'Your why']);
  assert.equal(button(second.main, 'Not yet').getAttribute('aria-pressed'), 'true');
});

test('every screen but support itself has the Ask for support link, which remembers the area', () => {
  const env = page();
  assert.equal(link(env.main, 'Ask for support').getAttribute('href'), '#/support');
  begin(env);
  assert.equal(link(env.main, 'Ask for support').getAttribute('href'), '#/support/pp');
  assert.equal(byTag(env.main, 'a').filter((a) => a.textContent === 'Ask for support').length, 1, 'once, in the corner');
  press(env);
  assert.equal(link(env.main, 'Ask for support').getAttribute('href'), '#/support/pp');
  env.go('#/support/pp');
  assert.equal(h1(env), 'You don’t have to do this alone');
  assert.equal(link(env.main, 'Ask for support'), undefined);
  assert.equal(link(env.main, 'Back to where I was').getAttribute('href'), '#/pp');
  assert.equal(env.titles.at(-1), 'Support');
});

test('support is there for someone who has not started', () => {
  const env = page({ hash: '#/support' });
  assert.equal(h1(env), 'You don’t have to do this alone');
  assert.equal(byClass(env.main, 'jr-tel').length, 4);
});

test('Kim on the support sheet follows the server: off with no answer, sign in first with accounts on, ready when signed in', async () => {
  const off = page({ hash: '#/support' });
  await tick(); await tick();
  assert.match(off.main.textContent, /Kim is not available right now\./);
  const signin = page({ hash: '#/support', health: { live: true, accounts: true } });
  await tick(); await tick();
  assert.ok(link(signin.main, 'Sign in to talk to Kim'));
  const ready = page({ hash: '#/support', health: { live: true, accounts: true }, me: true });
  await tick(); await tick();
  assert.ok(link(ready.main, 'Call Kim'));
});

test('typing "I don’t know" in the sentence’s box offers support from there', () => {
  const env = page();
  begin(env);
  walkSession(env, 8);
  assert.equal(h1(env), 'Your purpose in a sentence');
  const box = all(env.main, (e) => e.id === 'jr-doWhat')[0];
  box.value = 'idk';
  fire(box, 'blur');
  fire(byTag(byClass(env.main, 'jr-stuck')[0], 'button')[0], 'click');
  assert.equal(env.hash, '#/support/pp');
});

test('when the browser will not save, the map and each session screen say so once, and the session can still be finished', () => {
  const storage = { getItem: () => null, setItem() { throw new Error('full'); }, removeItem() {} };
  const env = page({ storage });
  begin(env);
  assert.deepEqual(byClass(env.main, 'jr-warn').map((w) => w.textContent), ['Your answers can’t be saved on this phone right now.']);
  press(env);
  assert.equal(byClass(env.main, 'jr-warn').length, 1);
  walkSession(env);
  assert.equal(env.hash, '#/pp/done');
  env.go('#/');
  assert.equal(byClass(env.main, 'jr-warn').length, 1);
});

test('17 and under: Not yet, and "I chose the wrong age" brings the welcome back', () => {
  const env = page();
  byTag(env.main, 'input')[0].value = 'Sam';
  fire(byClass(env.main, 'jr-chip')[0], 'click');
  fire(button(env.main, 'Let’s start'), 'click');
  assert.equal(h1(env), 'Not yet, but soon');
  env.go('#/pp/1');
  assert.equal(h1(env), 'Not yet, but soon');
  tap(env, 'I chose the wrong age');
  assert.equal(h1(env), 'Hi, I’m your Eluvo guide.');
});

test('clearing this phone asks first, then removes the journey and says so', () => {
  const doc = fakeDocument(), storage = memory({ [KEY]: '{}', [KEY + '.bad']: 'x', other: 'kept' });
  const box = doc.createElement('div');
  wireClear(doc, box, storage);
  fire(button(box, 'Clear my answers from this phone'), 'click');
  assert.match(box.textContent, /This removes every answer saved on this phone\. It cannot be undone\./);
  fire(button(box, 'Keep them'), 'click');
  assert.equal(storage.data.has(KEY), true);
  fire(button(box, 'Clear my answers from this phone'), 'click');
  fire(button(box, 'Yes, clear them'), 'click');
  assert.deepEqual([...storage.data.keys()], ['other']);
  assert.match(box.textContent, /Cleared\. Your map starts fresh\./);
  assert.equal(all(box, (e) => e.getAttribute('role') === 'status').length, 1);
});

test('clearing this phone when its answers are saved to an account: it says the account keeps its copy, and does not say it cannot be undone', () => {
  const doc = fakeDocument(), storage = memory({ [KEY]: '{}', [KEY + '.sync']: '{"user":"u1","revs":{}}' });
  const box = doc.createElement('div');
  wireClear(doc, box, storage);
  fire(button(box, 'Clear my answers from this phone'), 'click');
  assert.match(box.textContent, /This removes every answer from this phone\. Your account keeps its copy: sign in and your map is back\./);
  assert.ok(!box.textContent.includes('cannot be undone'));
  fire(button(box, 'Yes, clear them'), 'click');
  assert.deepEqual([...storage.data.keys()], [KEY + '.sync'], 'whose account this phone follows is kept: the account’s copy comes back, and nothing empty is sent up');
  assert.match(box.textContent, /Cleared from this phone\. Your account still has your answers\./);
});

// ---------- the page's place in the app ----------
test('index.html is the map page: in the shell, tab home, with journey.css, config.js and journey/main.mjs as a module, and no script or style of its own', () => {
  const h = read('index.html');
  // Changed on purpose 2026-11-27 (plan 4): the map page opts into Look C.
  assert.match(h, /<body class="app" data-page="home" data-title="My map" data-look="c">/);
  assert.match(h, /<link rel="stylesheet" href="journey\.css">/);
  assert.match(h, /<script src="config\.js"><\/script>\s*<script type="module" src="journey\/main\.mjs"><\/script>/);
  assert.ok(!/<script>(?!\s*<\/script>)/.test(h) && !/<style/.test(h) && !/ style="/.test(h));
  assert.match(h, /<main class="app-main" id="main" tabindex="-1">/);
});

test('with scripts off the map page still says what Eluvo is, gives the helplines and links to Kim and to a person', () => {
  const noscript = /<noscript>([\s\S]*?)<\/noscript>/.exec(read('index.html'));
  assert.ok(noscript);
  assert.match(noscript[1], /href="quest\.html"/);
  assert.match(noscript[1], /href="person\.html"/);
  assert.match(noscript[1], /13 11 14/);
});

test('the tab bar is Map, Kim, People, More, in that order', () => {
  const tabs = [...read('tools/shell.html').matchAll(/<a class="app-tab" href="([a-z]+\.html)" data-tab="([a-z]+)"(?: data-kim-call)?>[\s\S]*?<span>([^<]+)<\/span><\/a>/g)].map((m) => m.slice(1));
  assert.deepEqual(tabs, [['index.html', 'home', 'Map'], ['quest.html', 'ai', 'Kim'], ['coaches.html', 'pros', 'People'], ['more.html', 'more', 'More']]);
});

test('the installed app opens on the map, with shortcuts to the map and to Kim (none to Kim while her calls are paused)', () => {
  const m = JSON.parse(read('manifest.webmanifest'));
  assert.equal(m.start_url, 'index.html');
  assert.deepEqual(m.shortcuts.map((s) => s.url), KIM_CALLS ? ['index.html', 'quest.html', 'coaches.html'] : ['index.html', 'coaches.html']);
});

test('what Home used to hold is on its own page under More, and More links to it and can clear this phone', () => {
  const about = read('about.html'), more = read('more.html');
  assert.match(about, /<body class="app" data-page="more" data-title="About Eluvo" data-subpage>/);
  assert.match(about, /Get the app/);
  assert.match(about, /How it works/);
  assert.match(more, /href="about\.html"/);
  assert.match(more, /<div id="clearPhone"><\/div>/);
  assert.match(more, /<script type="module" src="journey\/clear-main\.mjs"><\/script>/);
  for (const f of ['about.html', 'more.html']) assert.ok(!/opens straight to Kim/.test(read(f)), f + ': the installed app opens on the map now');
});

test('the service worker keeps module files, and its shell lists every journey file on disk and nothing that is not there', () => {
  const sw = read('sw.js');
  assert.match(sw, /const KEPT = \/\\\.\(html\|css\|js\|mjs\|/);
  const shell = JSON.parse(/^const SHELL = (\[[^\n]*\]);$/m.exec(sw)[1].replaceAll("'", '"'));
  const onDisk = [...walk('journey').filter((f) => f.endsWith('.mjs')), 'journey.css', 'index.html', 'person.html', 'about.html'];
  for (const f of onDisk) assert.ok(shell.includes(f), f + ' is in the shell');
  for (const f of shell) assert.ok(fs.existsSync(path.join(ROOT, f)), f + ' exists');
  assert.ok(!shell.some((f) => f.endsWith('.json') || f.includes('docs/')), 'no notes or sources in the offline copy');
});

let server;
after(() => server?.stop());
test('the server serves journey/main.mjs as JavaScript, journey.css as CSS, and never her source file', async () => {
  server = await startServer();
  const js = await fetch(server.base + '/journey/main.mjs');
  assert.equal(js.status, 200);
  assert.match(js.headers.get('content-type'), /javascript/);
  assert.match((await fetch(server.base + '/journey.css')).headers.get('content-type'), /text\/css/);
  assert.equal((await fetch(server.base + '/index.html')).status, 200);
  assert.equal((await fetch(server.base + '/docs/journey/source/trial-1794966428-ef0b.html')).status, 404);
});

// Found in the browser walk, 2026-11-25: with accounts off the server answers /api/me with 405, an error in the console.
test('the page asks who is signed in only when the server says accounts are on', async () => {
  const build = async (health) => {
    const doc = fakeDocument(), urls = [];
    createPage({ doc, main: doc.createElement('main'), storage: memory(), getHash: () => '', go() {}, replace() {}, setTitle() {}, scrollTop() {}, copy: async () => {}, now: () => 1,
      fetchJson: async (u) => { urls.push(u); return u === '/api/health' ? health : { ok: true }; } });
    await tick(); await tick();
    return urls;
  };
  assert.deepEqual(await build({ live: true, accounts: false }), ['/api/health']);
  assert.deepEqual(await build(null), ['/api/health']);
  assert.deepEqual(await build({ live: true, accounts: true }), ['/api/health', '/api/me']);
});

// Found in the browser walk, 2026-11-25: after Let's start, focus fell to the page body, so a keyboard or screen-reader
// user lost their place. Every new screen takes focus on its heading; the first screen of a visit does not.
test('a new screen puts focus on its heading, except the first one of a visit', () => {
  const env = page();
  assert.equal(env.doc.activeElement, null, 'opening the page does not move focus');
  begin(env);
  assert.equal(env.doc.activeElement, byTag(env.main, 'h1')[0]);
  assert.equal(env.doc.activeElement.textContent, 'Your why');
  env.go('#/support');
  assert.equal(env.doc.activeElement.textContent, 'You don’t have to do this alone');
  env.go('#/');
  assert.equal(env.doc.activeElement.textContent, 'Hi Sam. Let’s light up your map.');
});

// From the branch review, 2026-11-25.
test('answers cleared on the More page (or in another tab) are gone when the map is shown again: nothing is written back', () => {
  const env = page();
  begin(env);
  press(env);
  tap(env, 'Not yet');
  env.storage.data.delete(KEY);
  env.page.reload();   // what main.mjs does when the page comes back from the browser's memory, or storage changes
  assert.equal(h1(env), 'Hi, I’m your Eluvo guide.');
  assert.equal(env.storage.data.has(KEY), false, 'the cleared answers were not saved again');
});

test('a saved answer the step cannot draw does not leave a blank page: the map opens and says so', () => {
  const saved = { v: 1, created: 1, profile: { name: 'Sam', age: '18 to 25' }, areas: { pp: { step: 5, hist: [0, 1, 2, 3, 4], started: true, done: false, doneAt: null, answers: { know: 'Not yet', reasons: 'not a list', energy: 'x', help: 'y', comefor: 'z' } } } };
  const env = page({ storage: memory({ [KEY]: JSON.stringify(saved) }), hash: '#/pp/2' });
  assert.ok(byTag(env.main, 'h1')[0], 'something is on the page');
  assert.doesNotThrow(() => env.go('#/pp/6'));
  assert.doesNotThrow(() => env.go('#/'));
  assert.equal(h1(env), 'Hi Sam. Let’s light up your map.');
});

test('someone who said 17 and under gets the helplines from Ask for support, and is not offered Kim or a booking', () => {
  const env = page();
  byTag(env.main, 'input')[0].value = 'Sam';
  fire(byClass(env.main, 'jr-chip')[0], 'click');
  fire(button(env.main, 'Let’s start'), 'click');
  env.go('#/support');
  assert.equal(byClass(env.main, 'jr-tel').length, 4);
  assert.equal(byTag(env.main, 'a').some((a) => /quest\.html|person\.html|account/.test(a.getAttribute('href'))), false);
  assert.ok(!/Talk to Kim now|Talk to a person/.test(env.main.textContent));
});

test('a second tap that lands on the next screen’s Next within a moment does not skip that screen', () => {
  const env = page();
  begin(env);
  press(env);
  tap(env, 'Not yet');
  press(env);
  env.clock.hold = true;   // no time passes: the same double tap
  // the reasons screen is made done already, as on a second walk through
  env.page.store.dispatch({ type: 'answer', area: 'pp', key: 'reasons', value: ['Helping my family'] });
  press(env);
  assert.equal(env.hash, '#/pp/2', 'still on the reasons screen');
  env.clock.hold = false;
  press(env);
  assert.equal(env.hash, '#/pp/3');
});

// Every area is a session now (plan 6): what the step screen proved on Strengths (and before that on Purpose and Values)
// is proved here on Strengths' session screens. The step screen's own drawing is in journey-screens.test.mjs.
function atStrengthsQuestion(env) {
  begin(env);
  env.go('#/st/1');
  press(env);                  // Start
  assert.deepEqual(where(env), ['#/st/1/2', 'The doing and the being']);
}
test('a session screen, on Strengths: an answer updates the screen in place, and the heading and the options are the same nodes', () => {
  const env = page();
  atStrengthsQuestion(env);
  const heading = byTag(env.main, 'h1')[0], opts = byClass(env.main, 'jr-opt');
  tap(env, 'Not yet');
  assert.equal(byTag(env.main, 'h1')[0], heading);
  assert.deepEqual(byClass(env.main, 'jr-opt'), opts);
  assert.equal(opts.find((b) => b.textContent === 'Not yet').getAttribute('aria-pressed'), 'true');
});

test('a session screen, on Strengths: the phone’s Back button shows the earlier screen with its answer kept', () => {
  const env = page();
  atStrengthsQuestion(env);
  tap(env, 'Not yet');
  press(env);
  assert.equal(env.hash, '#/st/2');
  env.go('#/st/1/2');
  assert.equal(h1(env), 'The doing and the being');
  assert.equal(byClass(env.main, 'jr-opt').find((b) => b.textContent === 'Not yet').getAttribute('aria-pressed'), 'true');
  press(env);
  assert.equal(env.hash, '#/st/2');
});

test('a session screen, on Strengths: Later on the opening, and the cross on a later screen, return to the map', () => {
  const env = page();
  begin(env);
  env.go('#/st/1');
  tap(env, 'Later');
  assert.equal(env.hash, '#/');
  env.go('#/st/1');
  press(env);
  fire(byClass(env.main, 'jr-s-x')[0], 'click');
  assert.equal(env.hash, '#/');
});

test('a session screen, on Strengths: a second tap that lands on the next screen’s Next within a moment does not skip that screen', () => {
  const env = page();
  atStrengthsQuestion(env);
  tap(env, 'Not yet');
  press(env);
  env.clock.hold = true;
  env.page.store.dispatch({ type: 'answer', area: 'st', key: 'areas', value: ['School or study'] });
  press(env);
  assert.equal(env.hash, '#/st/2', 'still on the parts of life');
  env.clock.hold = false;
  press(env);
  assert.equal(env.hash, '#/st/2/3', 'the screen for School or study');
});

// ---------- plan 4: the Review Focus ----------
test('a journey saved before screens, at Purpose step 6, opens that step on its first screen with every answer', () => {
  const answers = { know: 'Not yet', reasons: ['Helping my family'], top: 'Helping my family', energy: ['Ideas'], drains: [], help: ['Kids'], comefor: ['Ideas'] };
  const before = JSON.stringify({ v: 1, created: 1, profile: { name: 'Sam', age: '18 to 25' }, areas: { pp: { step: 5, hist: [0, 1, 2, 3, 4], started: true, done: false, doneAt: null, answers } } });
  const env = page({ storage: memory({ [KEY]: before }), hash: '#/pp' });
  assert.deepEqual(where(env), ['#/pp/6', 'What I’m noticing']);
  assert.deepEqual(JSON.parse(env.storage.data.get(KEY)).areas.pp.answers, answers);
});

test('a saved podium screen with one reason left (changed in another tab) opens the reasons screen', () => {
  const savedArea = { step: 1, hist: [0], started: true, done: false, doneAt: null, screen: 1, answers: { know: 'Not yet', reasons: ['Helping my family'] } };
  const env = page({ storage: memory({ [KEY]: JSON.stringify({ v: 1, created: 1, profile: { name: 'Sam', age: '18 to 25' }, areas: { pp: savedArea } }) }), hash: '#/pp' });
  assert.deepEqual(where(env), ['#/pp/2', 'Your why right now']);
  assert.equal(button(env.main, 'Helping my family').getAttribute('aria-pressed'), 'true');
});

test('reading aloud stops when the screen changes, on ×, and when another screen is drawn', () => {
  const said = [], stops = [];
  const env = page({ extra: { speak: (words) => said.push(words), hush: () => stops.push(1) } });
  begin(env);
  tap(env, 'Read this to me');
  assert.equal(said.length, 1);
  // Changed on purpose 2026-11-27 (plan 4's final review): the opening reads its minutes and what they will leave with first.
  assert.ok(said[0].startsWith('Your why\nAbout 12 minutes\nYou’ll leave with your purpose in one sentence.\nToday we’re working on your purpose'), said[0]);
  let n = stops.length;
  press(env);
  assert.ok(stops.length > n, 'Start stops the reading');
  n = stops.length;
  tap(env, 'Read this to me');
  fire(byClass(env.main, 'jr-s-x')[0], 'click');
  assert.ok(stops.length > n, '× stops it');
  n = stops.length;
  env.go('#/pp');
  tap(env, 'Read this to me');
  env.go('#/support/pp');
  assert.ok(stops.length > n, 'another screen stops it');
});

test('Save as an image hands the sentence to env.saveImage, and says Saved to your downloads.', async () => {
  const images = [];
  const env = page({ extra: { saveImage: async (words) => { images.push(words); return true; } } });
  begin(env);
  walkSession(env);
  tap(env, 'Save as an image');
  await tick(); await tick();
  assert.deepEqual(images, [SENTENCE]);
  assert.ok(all(env.main, (e) => e.getAttribute('role') === 'status').some((e) => e.textContent === 'Saved to your downloads.'));
});

// ---------- plan 2 ----------
// A saved journey for Sam with one area part-way through: the quick way to a step deep inside an area.
const saved = (areas) => JSON.stringify({ v: 1, created: 1, profile: { name: 'Sam', age: '18 to 25' }, areas });
const partWay = (step, answers) => ({ step, hist: Array.from({ length: step }, (_, i) => i), started: true, done: false, doneAt: null, answers });
const THREE = ['Love', 'Honesty', 'Loyalty'];
const VALUES_AT_YOURS = partWay(8, { know: 'Not yet', coll: THREE, short: THREE, pairsFor: THREE.join('\n'), picks: ['Love', 'Love', 'Honesty'], top: THREE });

test('an answer for one entry of a record reaches the store: typing what a value means, and tapping an idea for it', () => {
  const env = page({ hash: '#/vl/9', storage: memory({ [KEY]: saved({ vl: VALUES_AT_YOURS }) }) });
  assert.equal(h1(env), 'Make them yours');
  const boxes = byTag(env.main, 'input');
  assert.equal(boxes.length, 3);
  boxes[1].value = 'to tell the truth';
  fire(boxes[1], 'input');
  assert.deepEqual(JSON.parse(env.storage.data.get(KEY)).areas.vl.answers.phr, { Honesty: 'to tell the truth' });
  const idea = byClass(env.main, 'jr-chip')[0];
  fire(idea, 'click');
  assert.equal(JSON.parse(env.storage.data.get(KEY)).areas.vl.answers.phr.Love, idea.textContent);
  assert.deepEqual(byTag(env.main, 'input'), boxes, 'the boxes are the same nodes');
  assert.equal(boxes[0].value, idea.textContent);
  assert.equal(env.doc.activeElement, boxes[0], 'focus is in the box the idea went into');
});

test('a pair answered through the page shows the next pair, with focus on it', () => {
  const env = page({ hash: '#/vl/7', storage: memory({ [KEY]: saved({ vl: partWay(6, { coll: THREE, short: THREE, pairsFor: THREE.join('\n'), picks: [] }) }) }) });
  assert.equal(h1(env), 'Compare them');
  const first = byClass(env.main, 'jr-opt')[0];
  first.focus();
  fire(first, 'click');
  assert.deepEqual(JSON.parse(env.storage.data.get(KEY)).areas.vl.answers.picks, ['Love']);
  assert.match(env.main.textContent, /Pair 2 of 3/);
  assert.equal(env.doc.activeElement, byClass(env.main, 'jr-opt')[0]);
  assert.notEqual(env.doc.activeElement, first);
  assert.equal(h1(env), 'Compare them', 'the same screen: the heading was not drawn again');
});

test('"Make it smaller" on the goals scale opens the goal\'s wording at its own address, and Back returns to the scale', () => {
  const answers = { know: 'Not yet', areas: ['Getting work'], count: 1, gi: 0, g0area: 'Getting work', g0pic: 'I got a job', g0text: 'Get a job by June', g0hands: 'Yes', g0why: ['It’ll make my life easier'], g0voice: 'Doubter', g0first: 'Ask', g0when: 'Today', g0sure: 4 };
  const env = page({ hash: '#/gl/8', storage: memory({ [KEY]: saved({ gl: partWay(7, answers) }) }) });
  assert.equal(h1(env), 'How sure are you?');
  tap(env, 'Make it smaller');
  assert.equal(h1(env), 'Your goal');
  assert.equal(env.hash, '#/gl/4');
  assert.equal(byTag(env.main, 'textarea')[0].value, 'Get a job by June');
  tap(env, 'Back');
  assert.equal(h1(env), 'How sure are you?');
});

test('"Copy message" in What others see copies her message and says so', async () => {
  const env = page({ hash: '#/st/9', storage: memory({ [KEY]: saved({ st: partWay(8, { know: 'Not yet', areas: ['Volunteering'], skPeople: ['Listening'], conf: { Listening: 'Still learning' }, tickets: ['None yet'], cs: ['Calm'] }) }) }) });
  assert.equal(h1(env), 'What others see');
  tap(env, 'Copy message');
  await tick();
  assert.deepEqual(env.copied, ['Hi! I’m doing an exercise about my strengths. Could you tell me about a time you saw me at my best? A sentence or two is plenty. Thanks!']);
  assert.equal(all(env.main, (e) => e.getAttribute('role') === 'status').at(-1).textContent, 'Copied');
});

const QUIZ = Object.fromEntries(['db', 'db', 'leader', 'db', 'leader', 'db', 'leader'].map((v, i) => ['q' + i, v]));
const STRETCHES_AT_REPLY = partWay(7, { consent: 'I’m okay to look at what holds me back', skipped: false, qi: 6, ...QUIZ, voice: 'db', when: ['Interviews'], job: 'I’m not sure', fear: 'I’m not sure' });

test('leaving a gentle box with a listed word opens Ask for support for Stretches; the text is still in the box on return', () => {
  const env = page({ hash: '#/sx/8', storage: memory({ [KEY]: saved({ sx: STRETCHES_AT_REPLY }) }) });
  assert.equal(h1(env), 'Your kind reply');
  const box = byTag(env.main, 'textarea')[0];
  box.value = 'It started after the assault.';
  fire(box, 'input');
  fire(box, 'blur');
  assert.equal(env.hash, '#/support/sx');
  assert.equal(h1(env), 'You don’t have to do this alone');
  assert.match(env.main.textContent, /Thanks for telling us\. That sounds like a lot to carry\./);
  assert.equal(JSON.parse(env.storage.data.get(KEY)).areas.sx.answers.reply, 'It started after the assault.', 'nothing is taken out or changed');
  fire(link(env.main, 'Back to where I was'), 'click');
  env.go('#/sx');
  assert.equal(h1(env), 'Your kind reply');
  const again = byTag(env.main, 'textarea')[0];
  assert.equal(again.value, 'It started after the assault.');
  fire(again, 'blur');
  assert.equal(h1(env), 'Your kind reply', 'the sheet opens by itself once for the same words, not every time they leave the box');
  // opened by the link at the top instead: no gentle line
  env.go('#/support/sx');
  assert.ok(!/Thanks for telling us/.test(env.main.textContent));
});

test('a text box that is not gentle never opens the sheet, whatever is typed', () => {
  const answers = { know: 'Not yet', areas: ['Getting work'], count: 1, gi: 0, g0area: 'Getting work', g0pic: 'I got a job', g0text: 'x', g0hands: 'Yes', g0why: ['It’ll make my life easier'], g0voice: 'Doubter' };
  const env = page({ hash: '#/gl/7', storage: memory({ [KEY]: saved({ gl: partWay(6, answers) }) }) });
  assert.equal(h1(env), 'Your first step');
  const box = byTag(env.main, 'input')[0];
  box.value = 'numb';
  fire(box, 'input');
  fire(box, 'blur');
  assert.equal(h1(env), 'Your first step');
});

const lit = (answers, doneAt = 5) => ({ step: 0, hist: [], started: true, done: true, doneAt, answers });
const FOUR = { pp: lit({ sentence: 'To help.' }), vl: lit({}), st: lit({ cs: ['Calm'] }), sx: lit({ consent: 'Not now', skipped: true }) };
const GOALS_DONE = { count: 1, gi: 0, g0text: 'Get a casual job', g0first: 'Ask', g0when: 'Today', checkin: 'In a week' };

test('the check-in card: "Later" moves the reminder seven days on and the card goes; "See my goals" opens the goals\' keep card', () => {
  const env = page({ storage: memory({ [KEY]: saved({ gl: lit({ ...GOALS_DONE, checkinAt: 500 }) }) }) });
  env.clock.hold = true; env.clock.t = new Date(2026, 11, 2, 12).getTime();
  env.page.render();
  assert.match(env.main.textContent, /Time to check in on your goals\./);
  assert.equal(link(env.main, 'See my goals').getAttribute('href'), '#/gl/done');
  tap(env, 'Later');
  assert.ok(!/Time to check in on your goals\./.test(env.main.textContent));
  const at = new Date(JSON.parse(env.storage.data.get(KEY)).areas.gl.answers.checkinAt);
  assert.deepEqual([at.getFullYear(), at.getMonth(), at.getDate(), at.getHours()], [2026, 11, 9, 12]);
  env.clock.t = new Date(2026, 11, 9, 12).getTime();
  env.page.render();
  assert.match(env.main.textContent, /Time to check in on your goals\./, 'and it is back a week later');
});

test('#/certificate before all five are done lands on the map; after, it shows the certificate, and Print or save prints', () => {
  const four = page({ hash: '#/certificate', storage: memory({ [KEY]: saved(FOUR) }) });
  assert.equal(four.hash, '#/');
  assert.equal(h1(four), 'Hi Sam. 4 of 5 foundations done.');
  const env = page({ hash: '#/certificate', storage: memory({ [KEY]: saved({ ...FOUR, gl: lit(GOALS_DONE, new Date(2026, 11, 9, 12).getTime()) }) }) });
  env.printed = 0;
  assert.equal(h1(env), 'Foundations certificate');
  assert.equal(env.titles.at(-1), 'Certificate');
  assert.match(env.main.textContent, /Sam.*has lit up all five foundations of their Eluvo map:.*9 December 2026/);
  assert.ok(!env.main.textContent.includes('To help.'), 'none of their answers');
  let printed = 0;
  env.print = () => { printed += 1; };
  tap(env, 'Print or save');
  assert.equal(printed, 1);
  env.go('#/');
  assert.equal(link(env.main, 'See your certificate').getAttribute('href'), '#/certificate');
});

test('the finished screen of an area goes on to the next foundation not yet done, and Earned offers That’s enough for today beside it', () => {
  const env = page({ hash: '#/pp/done', storage: memory({ [KEY]: saved({ pp: lit({ sentence: 'To help.' }) }) }) });
  assert.deepEqual(byTag(env.main, 'h2').map((h) => h.textContent), ['Next: Values']);
  assert.equal(link(env.main, 'Start').getAttribute('href'), '#/vl');
  tap(env, 'Copy');
  env.go(link(env.main, 'That’s enough for today').getAttribute('href'));
  assert.equal(env.hash, '#/');
  const last = page({ hash: '#/sx/done', storage: memory({ [KEY]: saved({ ...FOUR, gl: lit(GOALS_DONE) }) }) });
  assert.equal(byTag(last.main, 'a').some((a) => a.textContent.startsWith('Next:')), false);
});

// ---------- from the review of plan 2, 2026-11-25 ----------
// A browser tells the page about a new address later, not at once: the box's blur and the tap that caused it both
// run before either address is acted on. The first test of this used an address bar that answered at once, and passed
// while the sheet never showed in a real browser.
function lazyAddress(env) {
  const waiting = [];
  env.go = (next) => { env.hash = next; waiting.push(next); };
  return () => { while (waiting.length) { waiting.shift(); env.onHash(); } };
}
for (const [label, press] of [['Next', (env) => tap(env, 'Next')], ['Back', (env) => tap(env, 'Back')], ['the cross', (env) => fire(byClass(env.main, 'jr-s-x')[0], 'click')]]) {
  test('a listed word in a gentle box, left by tapping ' + label + ': the support sheet still opens, and the tap does not carry them past it', () => {
    const env = page({ hash: '#/sx/8', storage: memory({ [KEY]: saved({ sx: STRETCHES_AT_REPLY }) }) });
    const settle = lazyAddress(env);
    env.clock.t += 5000;
    const box = byTag(env.main, 'textarea')[0];
    box.value = 'I want to kill myself';
    fire(box, 'input');
    fire(box, 'blur');      // the tap takes focus from the box first
    press(env);             // then the button hears it, before the page has moved
    settle();
    assert.equal(env.hash, '#/support/sx', label);
    assert.equal(h1(env), 'You don’t have to do this alone');
    assert.match(env.main.textContent, /Thanks for telling us\./);
    assert.equal(JSON.parse(env.storage.data.get(KEY)).areas.sx.step, 7, 'they are still on the reply');
    // back at the box, the same words do not open it again, and the button now does what it says
    env.go('#/sx'); settle();
    assert.equal(h1(env), 'Your kind reply');
    env.clock.t += 5000;
    fire(byTag(env.main, 'textarea')[0], 'blur');
    press(env); settle();
    assert.notEqual(h1(env), 'You don’t have to do this alone');
  });
}

test('the sheet is not counted as shown until it is shown: words left for another screen open it the next time', () => {
  const env = page({ hash: '#/sx/8', storage: memory({ [KEY]: saved({ sx: STRETCHES_AT_REPLY }) }) });
  const settle = lazyAddress(env);
  const box = byTag(env.main, 'textarea')[0];
  box.value = 'the abuse';
  fire(box, 'input');
  fire(box, 'blur');
  env.go('#/'); settle();   // the tab bar took them to the map before the sheet could draw
  assert.equal(h1(env), 'Hi Sam. Let’s light up your map.');
  env.go('#/sx'); settle();
  fire(byTag(env.main, 'textarea')[0], 'blur'); settle();
  assert.equal(h1(env), 'You don’t have to do this alone');
});

test('"See my goals" on the check-in card is the check-in: the card does not come back', () => {
  const env = page({ storage: memory({ [KEY]: saved({ gl: lit({ ...GOALS_DONE, checkinAt: 500 }) }) }) });
  env.clock.hold = true; env.clock.t = new Date(2026, 11, 2, 12).getTime();
  env.page.render();
  fire(link(env.main, 'See my goals'), 'click');
  assert.equal(JSON.parse(env.storage.data.get(KEY)).areas.gl.answers.checkinAt, null);
  env.clock.t += 40 * 24 * 3600 * 1000;
  env.page.render();
  assert.ok(!/Time to check in on your goals\./.test(env.main.textContent));
});

// ---------- plan 3 ----------
test('Download on a keep card saves a text file and says so; when the file cannot be saved the page says so and nothing is lost', async () => {
  const env = page({ hash: '#/pp/done', storage: memory({ [KEY]: saved({ pp: lit({ sentence: 'To help.' }) }) }) });
  env.files = [];
  env.saveFile = async (name, data, type) => { env.files.push([name, data, type]); return true; };
  tap(env, 'Download');
  await tick();
  assert.deepEqual(env.files, [['Eluvo-Purpose.txt', 'To help.\n', 'text/plain;charset=utf-8']]);
  const status = () => all(env.main, (e) => e.getAttribute('role') === 'status').at(-1).textContent;
  assert.equal(status(), 'Saved to your downloads.');
  env.saveFile = async () => false;
  tap(env, 'Download');
  await tick();
  assert.equal(status(), 'That file couldn’t be saved here. Use Copy instead.');
  delete env.saveFile;
  tap(env, 'Download');
  await tick();
  assert.equal(status(), 'That file couldn’t be saved here. Use Copy instead.', 'a browser with no way to save a file');
  assert.equal(JSON.parse(env.storage.data.get(KEY)).areas.pp.answers.sentence, 'To help.');
});

test('opening #/rm starts the Roadmap, puts the address right and titles the page "Roadmap"; a reload on a tab opens that tab', () => {
  const storage = memory({ [KEY]: saved({ pp: lit({ sentence: 'To help.' }) }) });
  const env = page({ hash: '#/rm', storage });
  assert.equal(env.hash, '#/rm/base');
  assert.equal(env.titles.at(-1), 'Roadmap');
  assert.equal(h1(env), 'Roadmap');
  assert.match(env.main.textContent, /Best after your foundations/);
  assert.equal(JSON.parse(storage.data.get(KEY)).areas.rm.started, true);
  assert.ok(link(env.main, 'Ask for support'));
  const heading = byTag(env.main, 'h1')[0];
  fire(byTag(env.main, 'button').find((b) => b.textContent === 'Open my jobs'), 'click');
  assert.deepEqual([env.hash, h1(env)], ['#/rm/tracker', 'Your jobs']);
  assert.equal(byTag(env.main, 'h1')[0], heading, 'the same page: only the screen changed');
  assert.equal(env.doc.activeElement, heading, 'focus is on the heading of the screen they opened');
  const again = page({ hash: '#/rm/tracker', storage });
  assert.equal(h1(again), 'Your jobs');
  again.go('#/rm/cover');
  assert.equal(JSON.parse(storage.data.get(KEY)).areas.rm.answers.sec, 'cover');
  again.go('#/rm/kit');
  assert.equal(again.hash, '#/rm/cover', 'the kit reopens at the section last open');
  again.go('#/');
  assert.equal(h1(again), 'Hi Sam. 1 of 5 foundations done.');
});

// ---------- from the review of plan 3, 2026-11-25: a page left open while the day changes ----------
const sheetPage = (hash, rm, at) => {
  const env = page({ hash: '#/', storage: memory({ [KEY]: saved({ rm: { step: 0, hist: [], started: true, done: false, doneAt: null, answers: rm } }) }) });
  env.clock.hold = true; env.clock.t = at;
  env.go(hash);
  return env;
};
const rmOf = (env) => JSON.parse(env.storage.data.get(KEY)).areas.rm.answers;

test('the tracker left open over Sunday night: Monday\'s first tap shows Monday\'s page and saves nothing under Sunday; the next tap is Monday\'s', () => {
  const env = sheetPage('#/rm/tracker', { plans: { '2026-11': { searches: 3, set: true } }, searches: ['2026-11-22'] }, new Date(2026, 10, 22, 23, 55).getTime());
  assert.match(env.main.textContent, /Searches this week1 \/ 3/);
  env.clock.t = new Date(2026, 10, 23, 8, 0).getTime();
  tap(env, '+ I did a job search');
  assert.deepEqual(rmOf(env).searches, ['2026-11-22'], 'not logged under yesterday');
  assert.match(env.main.textContent, /Searches this week0 \/ 3/, 'the page is the new week\'s');
  env.clock.t += 1000;   // the next tap is a tap of its own (a double tap is one search)
  tap(env, '+ I did a job search');
  assert.deepEqual(rmOf(env).searches, ['2026-11-22', '2026-11-23']);
  assert.match(env.main.textContent, /Searches this week1 \/ 3/);
});

test('the month\'s plan left open over the 1st: the page becomes the new month\'s, and nothing is written to the old one', () => {
  const env = sheetPage('#/rm/month', { plans: { '2026-11': { time: 'More', helper: 'Aunty May', set: true } } }, new Date(2026, 10, 30, 23, 50).getTime());
  assert.match(env.main.textContent, /Let’s plan November/);
  env.clock.t = new Date(2026, 11, 1, 8, 0).getTime();
  tap(env, '3 to 5 hours');
  assert.deepEqual(rmOf(env).plans, { '2026-11': { time: 'More', helper: 'Aunty May', set: true } }, 'November is as it was');
  assert.match(env.main.textContent, /Let’s plan December/);
  assert.equal(byTag(env.main, 'input').find((i) => i.getAttribute('type') === 'text').value, '', 'December starts empty');
  tap(env, '3 to 5 hours');
  assert.equal(rmOf(env).plans['2026-12'].time, '3 to 5 hours');
  assert.equal(byClass(env.main, 'jr-opt').find((b) => b.textContent === '3 to 5 hours').getAttribute('aria-pressed'), 'true');
});

test('the review left open over the 1st becomes the new month\'s review', () => {
  const env = sheetPage('#/rm/review', { reviews: [{ month: '2026-11', well: 'Two replies' }] }, new Date(2026, 10, 30, 23, 50).getTime());
  assert.match(env.main.textContent, /That’s November/);
  env.clock.t = new Date(2026, 11, 1, 8, 0).getTime();
  env.page.render();
  assert.match(env.main.textContent, /That’s December/);
  assert.equal(byTag(env.main, 'textarea')[0].value, '');
});

// The review of the tap fix (2026-11-28): Remove takes a job or a row out at once and the list closes up, so the second
// half of a double tap landed on the next Remove and took that one out too. In the first moment after a removal, another
// is that second half and does nothing. A Remove after that moment is a real one.
test('a double tap on Remove in the plan takes out one job, not the next one as well', () => {
  const jobs = [{ title: 'Barista', employer: 'Bean Bar' }, { title: 'Picker', employer: 'Big Shed' }, { title: 'Cook', employer: 'Grill' }];
  const env = sheetPage('#/rm/tracker', { tracker: jobs }, new Date(2026, 10, 28, 10, 0).getTime());
  tap(env, 'Open');             // a job is opened from the board as a sheet (plan 7), and Remove is in it
  env.clock.t += 1000;
  tap(env, 'Remove');
  env.clock.t += 150;
  tap(env, 'Open');
  tap(env, 'Remove');
  assert.deepEqual(rmOf(env).tracker.map((j) => j.title), ['Picker', 'Cook'], 'the second half of the double tap took nothing out');
  env.clock.t += 1000;
  tap(env, 'Remove');
  assert.deepEqual(rmOf(env).tracker.map((j) => j.title), ['Cook'], 'a Remove a moment later is a real one');
});

// ---------- found by plan 4's final review (2026-11-27) ----------
// Review Focus 4: two real clicks 120 ms apart on Next saved "Learning skills for my future", which nobody chose.
test('a double tap on Next whose second half lands on the next screen’s option saves nothing', () => {
  const env = page();
  begin(env);
  press(env);
  tap(env, 'Not yet');
  press(env);                  // the reasons screen is drawn
  env.clock.hold = true;       // no time passes: the second half of the same double tap
  tapIn(env.main, button(env.main, 'Learning skills for my future'));
  assert.equal(env.page.store.get().areas.pp.answers.reasons, undefined, 'nothing saved');
  env.clock.hold = false;
  tapIn(env.main, button(env.main, 'Learning skills for my future'));
  assert.deepEqual(env.page.store.get().areas.pp.answers.reasons, ['Learning skills for my future']);
});

test('a double tap on Finish does not leave the end of the session', () => {
  const env = page();
  begin(env);
  walkSession(env);
  assert.equal(env.hash, '#/pp/done');
  env.clock.hold = true;
  assert.equal(tapIn(env.main, link(env.main, 'That’s enough for today')).defaultPrevented, true);
  env.clock.hold = false;
  assert.notEqual(tapIn(env.main, link(env.main, 'That’s enough for today')).defaultPrevented, true);
});

// Review Focus 3: the phone's Forward, after its Back, moved them back a screen.
test('the phone’s Forward after its Back keeps them on their screen', () => {
  const env = page();
  begin(env);
  press(env);
  tap(env, 'Not yet');
  press(env);
  tap(env, 'Helping my family');
  tap(env, 'Doing something useful');
  press(env);
  tap(env, 'Helping my family');
  press(env);
  assert.equal(env.hash, '#/pp/3');
  env.go('#/pp/2/2');          // the phone's Back
  assert.deepEqual(where(env), ['#/pp/2/2', 'Your why right now']);
  env.go('#/pp/3');            // the phone's Forward
  assert.deepEqual(where(env), ['#/pp/2/2', 'Your why right now']);
  assert.equal(byClass(env.main, 'jr-podium-card').length, 2, 'still the podium');
  assert.equal(env.page.store.get().areas.pp.screen, 1);
});

// Plan 4's final review found this gap on the step screen; every area is a session now, so it is proved on Strengths' session.
test('a session screen, on Strengths: a double tap on Next whose second half lands on the next screen’s option saves nothing', () => {
  const env = page();
  atStrengthsQuestion(env);
  tap(env, 'Not yet');
  press(env);                  // the parts of life are drawn
  env.clock.hold = true;       // the second half of the same double tap
  tapIn(env.main, button(env.main, 'School or study'));
  assert.equal(env.page.store.get().areas.st.answers.areas, undefined, 'nothing saved');
  env.clock.hold = false;
  tapIn(env.main, button(env.main, 'School or study'));
  assert.deepEqual(env.page.store.get().areas.st.answers.areas, ['School or study']);
});

// Plan 4's final review: Later on the opening left Purpose "in progress", and the map then said "Carry on where you left
// off" to someone who had answered nothing. The opening is only looked at; the session begins with its Start.
test('Later on the opening leaves Purpose as it was: the map offers Start and its minutes; Start begins it', () => {
  const env = page();
  begin(env);
  tap(env, 'Later');
  assert.equal(env.hash, '#/');
  const card = () => byClass(env.main, 'jr-next')[0];
  assert.deepEqual([byClass(card(), 'jr-next-l')[0].textContent, byTag(card(), 'a')[0].textContent],
    ['About 12 minutes. You’ll leave with your purpose in one sentence.', 'Start']);
  assert.equal(env.page.store.get().areas.pp?.started ?? false, false);
  env.go('#/pp');
  press(env);
  assert.deepEqual(where(env), ['#/pp/1/2', 'Your why']);
  assert.equal(env.page.store.get().areas.pp.started, true);
  env.go('#/');
  assert.deepEqual([byClass(card(), 'jr-next-l')[0].textContent, byTag(card(), 'a')[0].textContent],
    ['Carry on where you left off. Your answers are kept.', 'Carry on']);
});

// ---------- clips (plan 5) ----------
function sound() {
  const a = { src: null, currentTime: 0, plays: 0, pauses: 0, play() { a.plays += 1; return Promise.resolve(); }, pause() { a.pauses += 1; }, addEventListener() {} };
  return a;
}
test('a clip plays only where the browser gives the page sound, and the phone’s own Back stops it', () => {
  const quiet = page();
  begin(quiet);
  assert.equal(byClass(quiet.main, 'jr-clip-play').length, 0, 'no sound to play with: her lines as text');
  const a = sound();
  const env = page({ extra: { audio: (src) => { a.src = src; return a; }, frame: () => () => {} } });
  begin(env);
  fire(byClass(env.main, 'jr-clip-play')[0], 'click');
  assert.deepEqual([a.src, a.plays, a.pauses], ['journey/clips/pp.mp3', 1, 0]);
  env.go('#/');
  assert.equal(a.pauses, 1, 'the map is drawn over it: the sound stops');
  assert.match(h1(env), /^Hi Sam\./);
});

// Found in review (2026-12-01): when a screen could not be drawn, the map took its place and a clip played on unseen.
test('a clip stops when the page falls back to the map because a screen could not be drawn', () => {
  const a = sound();
  const env = page({ extra: { audio: () => a, frame: () => () => {} } });
  begin(env);
  fire(byClass(env.main, 'jr-clip-play')[0], 'click');
  const setTitle = env.setTitle;
  let broken = true;
  env.setTitle = (t) => { if (broken) { broken = false; throw new Error('cannot draw'); } setTitle(t); };
  env.page.render();
  assert.match(h1(env), /^Hi Sam\./);
  assert.equal(a.pauses, 1);
});

// Found on the live site on 6 December 2026: Kim's state arrives from the server a moment after the page opens, and the
// screen was drawn again for it, whatever was on it. On the welcome that emptied the name and age a person had just
// given; on the front door it went back to the first question.
test('Kim becoming ready does not draw the welcome again: what was typed stays', async () => {
  const env = page({ health: { live: true, accounts: false } });
  env.page.render();
  const input = byTag(env.main, 'input')[0];
  input.value = 'Sam';
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(byTag(env.main, 'input')[0], input, 'the same box');
  assert.equal(byTag(env.main, 'input')[0].value, 'Sam');
});

test('Kim becoming ready does not send the front door back to its first question', async () => {
  const env = page({ health: { live: true, accounts: false } });
  env.page.render();
  byTag(env.main, 'input')[0].value = 'Sam';
  fire(byClass(env.main, 'jr-chip').find((b) => b.textContent === '18 to 25'), 'click');
  fire(button(env.main, 'Let’s start'), 'click');
  env.go('#/today');
  fire(button(env.main, 'I’m stuck getting started'), 'click');
  const stage = () => byClass(env.main, 'jr-stack').find((s) => !s.hidden);
  const before = stage();
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(stage(), before);
  assert.equal(byTag(stage(), 'h2')[0].textContent, 'What makes it hard to get started?');
});

// The two-minute check (2026-12-07): someone stuck goes from the front door to the map, where what they said is named
// above the next step and they are asked "Does that fit?"; "That's me" keeps it, "Not quite" goes back to the door.
// Found in the browser: going straight into the area meant the name was only seen after they had started it.
test('stuck: the front door goes to the map, named, and asks whether it fits; the answer is kept on the phone', () => {
  const storage = memory(), env = page({ storage });
  byTag(env.main, 'input')[0].value = 'Sam';
  fire(byClass(env.main, 'jr-chip').find((b) => b.textContent === '18 to 25'), 'click');
  fire(button(env.main, 'Let’s start'), 'click');
  env.go('#/today');
  fire(button(env.main, 'I’m stuck getting started'), 'click');
  fire(button(env.main, 'I’m worried I’ll get knocked back'), 'click');
  assert.equal(env.hash, '#/', 'the map, not straight into Confidence Builder');
  const card = byClass(env.main, 'jr-named')[0];
  assert.deepEqual(byTag(card, 'h2').map((n) => n.textContent), ['Bracing for another no']);
  assert.equal(byClass(env.main, 'jr-next-k')[0].textContent, 'Confidence Builder', 'the next step is right under it');
  fire(button(card, 'That’s me'), 'click');
  assert.equal(byClass(env.main, 'jr-named').length, 0, 'answered: not asked again');
  assert.ok(byClass(env.main, 'jr-small').some((n) => n.textContent === 'You named what’s in the way: bracing for another no.'));
  assert.equal(JSON.parse(storage.getItem(KEY)).today.fit, 'yes');
  // "Not quite": back to the front door, and the answer is kept as not fitting
  const again = page({ storage: memory() });
  byTag(again.main, 'input')[0].value = 'Sam';
  fire(byClass(again.main, 'jr-chip').find((b) => b.textContent === '18 to 25'), 'click');
  fire(button(again.main, 'Let’s start'), 'click');
  again.go('#/today');
  fire(button(again.main, 'I’m stuck getting started'), 'click');
  fire(button(again.main, 'It all feels like too much'), 'click');
  const notQuite = link(byClass(again.main, 'jr-named')[0], 'Not quite');
  fire(notQuite, 'click');
  again.go(notQuite.getAttribute('href'));
  assert.equal(h1(again), 'What would help most today?');
});

test('a task at the front door still goes straight in: an interview, a resume, applying, or not knowing what they want', () => {
  const into = (label) => {
    const env = page();
    begin(env);
    env.go('#/today');
    fire(button(env.main, label), 'click');
    return env.hash;
  };
  assert.equal(into('I need a resume'), '#/rm/resume');
  assert.ok(into('I don’t know what I want yet').startsWith('#/pp'));
});

// Kiran's welcome and Career Compass in place of the front door (the owner's decision of 13 December 2026), played as
// a session; finishing it goes to the map, where the front door is still "Change what I need today".
test('a name and an age open her Career Compass, a session like the rest', () => {
  const env = page();
  byTag(env.main, 'input')[0].value = 'Sam';
  fire(byClass(env.main, 'jr-chip').find((b) => b.textContent === '18 to 25'), 'click');
  fire(button(env.main, 'Let’s start'), 'click');
  assert.ok(env.hash.startsWith('#/cc'), env.hash);
  assert.equal(h1(env), 'Curiosity first');
  assert.ok(byClass(env.main, 'jr-opt').some((b) => b.textContent.includes('I want to get a job ASAP')));
});
