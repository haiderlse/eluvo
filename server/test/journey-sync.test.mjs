// The journey following a signed-in person between devices (the server plan, part 1; journey/sync.mjs): each changed
// area is sent to their account shortly after; answers on a device with none in the account are moved up; an area the
// account has and the device does not is brought down; and where both have a different one, the person picks. Nothing
// is thrown away and nothing is overwritten without their say.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore, KEY } from '../../journey/store.mjs';
import { createSync, SYNC_KEY } from '../../journey/sync.mjs';
import { DEFS } from '../../journey/areas.mjs';
import { areaOf } from '../../journey/engine.mjs';
import { drawMap } from '../../journey/screens/map.mjs';
import { fakeDocument, byClass, byTag, fire } from './helpers/fake-dom.mjs';

function memory(seed = {}) { const data = new Map(Object.entries(seed)); return { data, getItem: (k) => (data.has(k) ? data.get(k) : null), setItem: (k, v) => { data.set(k, String(v)); }, removeItem: (k) => { data.delete(k); } }; }
// A server that keeps areas with revisions, as server/profile/journey-routes.mjs does; `down` makes it unreachable.
function fakeServer(areas = {}) {
  const s = { areas: structuredClone(areas), puts: [], down: false, refuse: false };
  s.api = {
    get: async () => { if (s.down) throw new Error('offline'); return { areas: structuredClone(s.areas) }; },
    put: async (area, body) => {
      if (s.down) throw new Error('offline');
      s.puts.push([area, body.rev]);
      if (s.refuse) return { status: 400, json: { error: 'bad_area' } };
      const had = s.areas[area];
      if ((had ? had.rev : 0) !== body.rev) return { status: 409, json: { error: 'conflict', current: had ? structuredClone(had) : null } };
      s.areas[area] = { data: structuredClone(body.data), rev: body.rev + 1, updatedAt: '2026-12-03T10:00:00.000Z' };
      return { status: 200, json: { rev: body.rev + 1, updatedAt: s.areas[area].updatedAt } };
    },
  };
  return s;
}
// A device: its own storage and store, a clock that runs what is waiting when told to.
function device(server, storage = memory()) {
  const store = createStore({ storage, defs: DEFS, now: () => 1000 });
  const waiting = [];
  const sync = createSync({ store, storage, defs: DEFS, api: server.api, later: (fn) => { waiting.push(fn); } });
  const settle = async () => { for (let i = 0; i < 6; i += 1) { while (waiting.length) waiting.shift()(); await new Promise((r) => setImmediate(r)); } };
  return { store, sync, storage, settle, waiting };
}
const begin = (d, name = 'Sam') => d.store.dispatch({ type: 'profile', name, age: '18 to 25' });
const answerPurpose = (d, know = 'Not yet') => { d.store.dispatch({ type: 'start', area: 'pp' }); d.store.dispatch({ type: 'next', area: 'pp', screens: true }); d.store.dispatch({ type: 'answer', area: 'pp', key: 'know', value: know }); };
const pp = (d) => areaOf(d.store.get(), 'pp');

test('answers on a device with none in the account are moved up, and each later change follows shortly after', async () => {
  const server = fakeServer(), d = device(server);
  begin(d); answerPurpose(d);
  await d.sync.start('u1'); await d.settle();
  assert.deepEqual(server.areas.pp.data, pp(d));
  assert.equal(server.areas.pp.rev, 1);
  d.store.dispatch({ type: 'answer', area: 'pp', key: 'know', value: 'Yes, I know my why' });
  assert.equal(d.sync.status().pending, 1, 'waiting to be sent');
  await d.settle();
  assert.deepEqual([server.areas.pp.rev, server.areas.pp.data.answers.know, d.sync.status().pending], [2, 'Yes, I know my why', 0]);
  assert.deepEqual(Object.keys(server.areas), ['pp'], 'an area never opened is not sent');
});

test('a new device brings the account’s areas down; it does not ask about what it never had', async () => {
  const server = fakeServer(), phone = device(server);
  begin(phone); answerPurpose(phone);
  await phone.sync.start('u1'); await phone.settle();
  const laptop = device(server);
  begin(laptop);
  await laptop.sync.start('u1'); await laptop.settle();
  assert.deepEqual(pp(laptop), pp(phone));
  assert.deepEqual([laptop.sync.status().conflicts, server.puts.length], [[], 1]);
});

test('two devices changed the same area: nothing is overwritten; the person picks, and either choice is kept everywhere', async () => {
  const server = fakeServer(), phone = device(server), laptop = device(server);
  begin(phone); answerPurpose(phone, 'Not yet'); await phone.sync.start('u1'); await phone.settle();
  begin(laptop); await laptop.sync.start('u1'); await laptop.settle();
  phone.store.dispatch({ type: 'answer', area: 'pp', key: 'know', value: 'Yes, I know my why' }); await phone.settle();
  laptop.store.dispatch({ type: 'answer', area: 'pp', key: 'know', value: 'I have a rough idea' }); await laptop.settle();
  assert.deepEqual(laptop.sync.status().conflicts, ['pp']);
  assert.equal(server.areas.pp.data.answers.know, 'Yes, I know my why', 'the account still has the phone’s');
  assert.equal(pp(laptop).answers.know, 'I have a rough idea', 'the laptop still has its own');
  const both = laptop.sync.conflict('pp');
  assert.deepEqual([both.mine.answers.know, both.theirs.data.answers.know], ['I have a rough idea', 'Yes, I know my why']);
  laptop.sync.choose('pp', 'mine'); await laptop.settle();
  assert.deepEqual([server.areas.pp.data.answers.know, laptop.sync.status().conflicts], ['I have a rough idea', []]);
  // the other way, on the phone, which is now the one behind
  phone.store.dispatch({ type: 'answer', area: 'pp', key: 'know', value: 'Not yet' }); await phone.settle();
  assert.deepEqual(phone.sync.status().conflicts, ['pp']);
  phone.sync.choose('pp', 'theirs'); await phone.settle();
  assert.equal(pp(phone).answers.know, 'I have a rough idea');
  assert.deepEqual([phone.sync.status().conflicts, phone.sync.status().pending], [[], 0]);
});

test('signing in with answers on the device when the account has different ones: the person picks per area', async () => {
  const server = fakeServer(), phone = device(server);
  begin(phone); answerPurpose(phone, 'Yes, I know my why'); await phone.sync.start('u1'); await phone.settle();
  const borrowed = device(server);
  begin(borrowed); answerPurpose(borrowed, 'Not yet');
  await borrowed.sync.start('u1'); await borrowed.settle();
  assert.deepEqual(borrowed.sync.status().conflicts, ['pp']);
  assert.equal(server.puts.length, 1, 'nothing was sent over the account’s');
});

test('offline: changes wait and are sent when the server answers again; a reload in between loses nothing', async () => {
  const server = fakeServer(), storage = memory(), d = device(server, storage);
  begin(d); answerPurpose(d); await d.sync.start('u1'); await d.settle();
  server.down = true;
  d.store.dispatch({ type: 'answer', area: 'pp', key: 'know', value: 'I have a rough idea' }); await d.settle();
  assert.deepEqual([d.sync.status().pending, d.sync.status().offline, server.areas.pp.data.answers.know], [1, true, 'Not yet']);
  const again = device(server, storage);   // the page is opened again, still offline
  await again.sync.start('u1'); await again.settle();
  assert.equal(again.sync.status().offline, true);
  server.down = false;
  await again.sync.start('u1'); await again.settle();
  assert.deepEqual([server.areas.pp.data.answers.know, again.sync.status().pending, again.sync.status().conflicts], ['I have a rough idea', 0, []], 'this device was ahead, so it is sent, not asked about');
});

test('a save the server will not take is not sent again and again', async () => {
  const server = fakeServer(), d = device(server);
  server.refuse = true;
  begin(d); answerPurpose(d); await d.sync.start('u1'); await d.settle(); await d.settle();
  assert.equal(server.puts.length, 1);
  assert.deepEqual([d.sync.status().pending, d.sync.status().refused], [0, ['pp']]);
});

test('setArea takes only what the app could have made', () => {
  const store = createStore({ storage: memory(), defs: DEFS, now: () => 1 });
  const good = { step: 1, hist: [0], started: true, done: false, doneAt: null, answers: { know: 'Not yet' } };
  assert.equal(store.setArea('pp', good), true);
  assert.deepEqual(areaOf(store.get(), 'pp'), good);
  assert.equal(store.setArea('pp', { ...good, step: 99 }), false);
  assert.equal(store.setArea('zz', good), false);
  assert.deepEqual(areaOf(store.get(), 'pp'), good);
});

test('the map says so when two devices disagree: both versions, and a button for each', () => {
  const j = createStore({ storage: memory(), defs: DEFS, now: () => 1 });
  j.dispatch({ type: 'profile', name: 'Sam', age: '18 to 25' });
  const picked = [];
  const node = drawMap(fakeDocument(), j.get(), { saving: true, sync: { on: true, pending: 0, offline: false, conflicts: [{ id: 'pp', name: 'Purpose', mine: 'In progress', theirs: 'Finished', when: '3 December 2026' }], choose: (id, which) => picked.push([id, which]) } });
  const card = byClass(node, 'jr-sync-pick')[0];
  assert.match(card.textContent, /Purpose is different on another device\./);
  assert.match(card.textContent, /On this device: In progress/);
  assert.match(card.textContent, /In your account: Finished, saved 3 December 2026/);
  const buttons = byTag(card, 'button');
  assert.deepEqual(buttons.map((b) => b.textContent), ['Keep this device’s', 'Keep my account’s']);
  fire(buttons[1], 'click');
  assert.deepEqual(picked, [['pp', 'theirs']]);
  const calm = drawMap(fakeDocument(), j.get(), { saving: true, sync: { on: true, pending: 0, offline: false, conflicts: [], choose() {} } });
  assert.match(byClass(calm, 'jr-sync-note')[0].textContent, /^Saved to your account\.$/);
  const waiting = drawMap(fakeDocument(), j.get(), { saving: true, sync: { on: true, pending: 2, offline: true, conflicts: [], choose() {} } });
  assert.match(byClass(waiting, 'jr-sync-note')[0].textContent, /^Not sent to your account yet\. It will go when you’re back online\.$/);
  assert.equal(byClass(drawMap(fakeDocument(), j.get(), { saving: true }), 'jr-sync-note').length, 0, 'signed out: nothing is said');
});

// ---------- on the page ----------
import { createPage } from '../../journey/page.mjs';
const settle = async (waiting) => { for (let i = 0; i < 6; i += 1) { while (waiting.length) waiting.shift()(); await new Promise((r) => setImmediate(r)); } };
function pageWith(server, { me = { user: { id: 'u1' } }, storage = memory() } = {}) {
  const doc = fakeDocument(), main = doc.createElement('main'), waiting = [];
  let t = 0;
  const env = { doc, main, storage, hash: '#/', getHash: () => env.hash, go(next) { env.hash = next; env.onHash(); }, replace(next) { env.hash = next; }, setTitle() {}, scrollTop() {}, copy: async () => {},
    fetchJson: async (url) => (url === '/api/health' ? { accounts: true } : url === '/api/me' ? me : url === '/api/journey' ? server.api.get().catch(() => null) : null),
    sendJson: (method, path, body) => server.api.put(path.slice('/api/journey/'.length), body).catch(() => null),
    later: (fn) => { waiting.push(fn); }, now: () => (t += 1000) };
  env.page = createPage(env);
  env.onHash = () => env.page.render();
  return { env, main, waiting, storage, settle: () => settle(waiting) };
}

test('page: a signed-in person’s account copy is brought down, the map says it is saved, and a change is sent', async () => {
  const server = fakeServer(), phone = device(server);
  begin(phone); answerPurpose(phone); await phone.sync.start('u1'); await phone.settle();
  const p = pageWith(server);
  p.env.page.store.dispatch({ type: 'profile', name: 'Sam', age: '18 to 25' });
  await p.settle();
  assert.deepEqual(areaOf(p.env.page.store.get(), 'pp'), pp(phone));
  assert.match(p.main.textContent, /Saved to your account\./);
  p.env.page.store.dispatch({ type: 'answer', area: 'pp', key: 'know', value: 'I have a rough idea' });
  await p.settle();
  assert.equal(server.areas.pp.data.answers.know, 'I have a rough idea');
});

test('page: signed out, or with no accounts, nothing is sent and nothing is said about an account', async () => {
  const server = fakeServer(), p = pageWith(server, { me: null });
  p.env.page.store.dispatch({ type: 'profile', name: 'Sam', age: '18 to 25' });
  p.env.page.store.dispatch({ type: 'start', area: 'pp' });
  await p.settle();
  assert.deepEqual([server.puts.length, /account/i.test(p.main.textContent)], [0, false]);
});

test('page: two devices disagree: the map shows both and the choice is carried out', async () => {
  const server = fakeServer(), phone = device(server);
  begin(phone); answerPurpose(phone, 'Yes, I know my why'); await phone.sync.start('u1'); await phone.settle();
  const mine = memory(), local = createStore({ storage: mine, defs: DEFS, now: () => 1 });
  local.dispatch({ type: 'profile', name: 'Sam', age: '18 to 25' }); local.dispatch({ type: 'start', area: 'pp' }); local.dispatch({ type: 'next', area: 'pp', screens: true }); local.dispatch({ type: 'answer', area: 'pp', key: 'know', value: 'Not yet' });
  const p = pageWith(server, { storage: mine });
  await p.settle();
  const card = byClass(p.main, 'jr-sync-pick')[0];
  assert.match(card.textContent, /Purpose is different on another device\..*On this device: In progress, step \d of \d, 1 answer.*In your account: In progress, step \d of \d, 1 answer, saved 3 December 2026/);
  fire(byTag(card, 'button').find((b) => b.textContent === 'Keep my account’s'), 'click');
  await p.settle();
  assert.equal(areaOf(p.env.page.store.get(), 'pp').answers.know, 'Yes, I know my why');
  assert.equal(byClass(p.main, 'jr-sync-pick').length, 0);
});

test('page: a signed-in person is not asked their name and age again: the account’s are used; what they typed on this device is kept', async () => {
  const p = pageWith(fakeServer(), { me: { user: { id: 'u1', firstName: 'Sam', ageBand: '18 to 25' } } });
  await p.settle();
  assert.deepEqual(p.env.page.store.get().profile, { name: 'Sam', age: '18 to 25' });
  assert.match(byTag(p.main, 'h1')[0].textContent, /^Hi Sam\./);
  const own = memory(), mine = createStore({ storage: own, defs: DEFS, now: () => 1 });
  mine.dispatch({ type: 'profile', name: 'Sammy', age: '18 to 25' });
  const q = pageWith(fakeServer(), { storage: own, me: { user: { id: 'u1', firstName: 'Sam', ageBand: '26 to 40' } } });
  await q.settle();
  assert.equal(q.env.page.store.get().profile.name, 'Sammy');
  const odd = pageWith(fakeServer(), { me: { user: { id: 'u1', firstName: 'Sam', ageBand: 'Unknown band' } } });
  await odd.settle();
  assert.equal(odd.env.page.store.get().profile.name, '', 'an age this app does not know: they are asked, as anyone is');
});

// ---------- found in review of the server plan, part 1 (2026-12-03) ----------
import { savable } from '../../journey/store.mjs';

test('savable: only what the app could have made is sent to, or taken by, an account', () => {
  const good = { step: 1, hist: [0], started: true, done: false, doneAt: null, answers: { know: 'Not yet', reasons: ['a', 'b'], conf: { Teamwork: 'On my own' } } };
  assert.equal(savable(good, DEFS.pp), true);
  assert.equal(savable({ ...good, junk: 'x' }, DEFS.pp), false, 'no other keys');
  assert.equal(savable({ ...good, answers: { ...good.answers, know: 'x'.repeat(601) } }, DEFS.pp), false, 'text no longer than the app allows');
  assert.equal(savable({ ...good, answers: { ...good.answers, reasons: ['x'.repeat(201)] } }, DEFS.pp), false);
  assert.equal(savable({ ...good, answers: JSON.parse('{"__proto__":"x"}') }, DEFS.pp), false);
  assert.equal(savable({ ...good, answers: { constructor: 'x' } }, DEFS.pp), true, 'an ordinary name');
  assert.equal(savable({ ...good, answers: { 'bad key': 'x' } }, DEFS.pp), false);
  assert.equal(savable({ ...good, answers: Object.fromEntries(Array.from({ length: 301 }, (_, i) => ['k' + i, 'x'])) }, DEFS.pp), false, 'no more answers than an area could hold');
  assert.equal(savable({ ...good, hist: Array.from({ length: 401 }, () => 0) }, DEFS.pp), false);
  assert.equal(savable({ ...good, doneAt: 1e300 }, DEFS.pp), false);
  assert.equal(savable({ step: 0, hist: [], started: true, done: false, doneAt: null, answers: { roles: ['Barista'] }, junk: 1 }, DEFS.rm), false);
  assert.equal(savable({ step: 0, hist: [], started: true, done: false, doneAt: null, answers: { roles: ['Barista'] } }, DEFS.rm), true);
});

test('clearing this phone never wipes the account: an area emptied here is not sent up', async () => {
  const server = fakeServer(), d = device(server);
  begin(d); answerPurpose(d); await d.sync.start('u1'); await d.settle();
  d.store.clear(); await d.settle();
  assert.equal(server.areas.pp.data.answers.know, 'Not yet');
  assert.equal(d.sync.status().pending, 0);
  const again = device(server, d.storage);
  await again.sync.start('u1'); await again.settle();
  assert.equal(pp(again).answers.know, 'Not yet', 'the account’s copy comes back on the next visit');
});

test('another person signs in on a phone that holds an account’s answers: nothing is sent, and clearing them brings their own map down', async () => {
  const one = fakeServer(), storage = memory(), a = device(one, storage);
  begin(a, 'Ana'); answerPurpose(a); await a.sync.start('u1'); await a.settle();
  const two = fakeServer({ vl: { data: { step: 0, hist: [], started: true, done: false, doneAt: null, answers: {} }, rev: 3, updatedAt: '2026-12-01T00:00:00.000Z' } }), b = device(two, storage);
  await b.sync.start('u2'); await b.settle();
  assert.deepEqual([two.puts.length, b.sync.status().foreign, b.sync.status().conflicts], [0, true, []]);
  b.sync.claim(false); await b.settle();
  assert.deepEqual([pp(b).started, b.store.get().profile.name, two.puts.length, b.sync.status().foreign], [false, '', 0, false], 'not theirs: cleared from this phone, nothing sent');
  assert.equal(areaOf(b.store.get(), 'vl').started, true, 'and their own account’s areas come down');
});

test('a save the account refuses is never called saved; a sign-in that has ended stops the sending and says so', async () => {
  const server = fakeServer(), d = device(server);
  begin(d); answerPurpose(d); await d.sync.start('u1'); await d.settle();
  const put = server.api.put;
  server.api.put = async () => ({ status: 401, json: { error: 'need_signin' } });
  d.store.dispatch({ type: 'answer', area: 'pp', key: 'know', value: 'I have a rough idea' }); await d.settle();
  assert.deepEqual([d.sync.status().signedOut, d.sync.status().pending], [true, 0]);
  server.api.put = put;
  d.store.dispatch({ type: 'answer', area: 'pp', key: 'know', value: 'Not yet' }); await d.settle();
  assert.equal(server.areas.pp.data.answers.know, 'Not yet', 'nothing more is sent once signed out');
  const view = (sync) => byClass(drawMap(fakeDocument(), d.store.get(), { saving: true, sync: { on: true, pending: 0, offline: false, conflicts: [], refused: [], choose() {}, ...sync } }), 'jr-sync-note')[0].textContent;
  assert.equal(view({ signedOut: true }), 'You’re signed out. Your answers are on this phone only.');
  assert.equal(view({ refused: ['Purpose'] }), 'Purpose couldn’t be saved to your account. It is still on this phone.');
  assert.equal(view({ pending: 1 }), 'Saving to your account…');
  assert.equal(view({ pending: 1, offline: true }), 'Not sent to your account yet. It will go when you’re back online.');
});

test('the same answers given in another order are the same; a reply that cannot be read is tried again', async () => {
  const server = fakeServer(), a = device(server), b = device(server);
  begin(a); answerPurpose(a); await a.sync.start('u1'); await a.settle();
  const other = { ...pp(a), answers: Object.fromEntries(Object.entries({ extra: 'x', ...pp(a).answers }).filter(([k]) => k !== 'extra').reverse()) };
  begin(b); b.store.setArea('pp', other);
  await b.sync.start('u1'); await b.settle();
  assert.deepEqual(b.sync.status().conflicts, []);
  const put = server.api.put; let n = 0;
  server.api.put = async (...args) => { n += 1; if (n === 1) { await put(...args); return { status: 200, json: null }; } return put(...args); };
  a.store.dispatch({ type: 'answer', area: 'pp', key: 'know', value: 'I have a rough idea' }); await a.settle(); await a.settle();
  assert.deepEqual([a.sync.status().pending, a.sync.status().conflicts, server.areas.pp.data.answers.know], [0, [], 'I have a rough idea']);
});

test('the connection coming back while a save is on its way does not invent a conflict with their own older copy', async () => {
  const server = fakeServer(), d = device(server);
  begin(d); answerPurpose(d); await d.sync.start('u1'); await d.settle();
  server.down = true;
  d.store.dispatch({ type: 'answer', area: 'pp', key: 'know', value: 'I have a rough idea' }); await d.settle();
  server.down = false;
  const p1 = d.sync.retry(), p2 = d.sync.retry();
  await p1; await p2; await d.settle();
  assert.deepEqual([d.sync.status().conflicts, d.sync.status().pending, server.areas.pp.data.answers.know], [[], 0, 'I have a rough idea']);
});

test('the page is told only when what it shows has changed', async () => {
  const server = fakeServer(), storage = memory();
  const store = createStore({ storage, defs: DEFS, now: () => 1 }), waiting = [];
  let told = 0;
  const sync = createSync({ store, storage, defs: DEFS, api: server.api, later: (fn) => waiting.push(fn), onChange: () => { told += 1; } });
  store.dispatch({ type: 'profile', name: 'Sam', age: '18 to 25' });
  await sync.start('u1');
  const run = async () => { for (let i = 0; i < 6; i += 1) { while (waiting.length) waiting.shift()(); await new Promise((r) => setImmediate(r)); } };
  await run();
  const before = told;
  store.dispatch({ type: 'start', area: 'pp' }); await run();
  assert.ok(told - before <= 2, 'at most: something is waiting, then it is saved (' + (told - before) + ')');
});

test('page: a save going through does not redraw the map: no jump to the top, focus left where it is', async () => {
  const server = fakeServer(), p = pageWith(server);
  let scrolled = 0;
  p.env.scrollTop = () => { scrolled += 1; };
  p.env.page.store.dispatch({ type: 'profile', name: 'Sam', age: '18 to 25' });
  await p.settle();
  const before = scrolled, heading = byTag(p.main, 'h1')[0];
  server.down = true;
  await p.env.page.online(); await p.settle();
  server.down = false;
  await p.env.page.online(); await p.settle();
  assert.equal(scrolled, before, 'the status line changed; the page did not move');
  assert.equal(byTag(p.main, 'h1')[0], heading, 'the same map');
  assert.match(byClass(p.main, 'jr-sync-note')[0].textContent, /^Saved to your account\.$/);
});

test('page: another account’s answers on this phone: clearing them is the only way on, and then this person’s name is used', async () => {
  const storage = memory(), one = fakeServer(), a = device(one, storage);
  begin(a, 'Ana'); answerPurpose(a); await a.sync.start('u1'); await a.settle();
  const two = fakeServer(), p = pageWith(two, { storage, me: { user: { id: 'u2', firstName: 'Bo', ageBand: '18 to 25' } } });
  await p.settle();
  const card = byClass(p.main, 'jr-sync-pick')[0];
  assert.match(card.textContent, /This phone has answers that were saved to another account\./);
  assert.equal(two.puts.length, 0);
  fire(byTag(card, 'button').find((b) => b.textContent === 'Clear them from this phone'), 'click');
  await p.settle();
  assert.deepEqual([p.env.page.store.get().profile.name, areaOf(p.env.page.store.get(), 'pp').started, two.puts.length], ['Bo', false, 0]);
  assert.equal(byClass(p.main, 'jr-sync-pick').length, 0);
});

test('page: the two copies are told apart by how far each has got', async () => {
  const server = fakeServer(), phone = device(server);
  begin(phone); answerPurpose(phone, 'Yes, I know my why'); phone.store.dispatch({ type: 'next', area: 'pp', screens: true }); await phone.sync.start('u1'); await phone.settle();
  const mine = memory(), local = createStore({ storage: mine, defs: DEFS, now: () => 1 });
  local.dispatch({ type: 'profile', name: 'Sam', age: '18 to 25' }); local.dispatch({ type: 'start', area: 'pp' }); local.dispatch({ type: 'next', area: 'pp', screens: true }); local.dispatch({ type: 'answer', area: 'pp', key: 'know', value: 'Not yet' });
  const p = pageWith(server, { storage: mine });
  await p.settle();
  const text = byClass(p.main, 'jr-sync-pick')[0].textContent;
  const [here, there] = [/On this device: ([^.]*?)In your account/.exec(text)[1], /In your account: (.*?), saved/.exec(text)[1]];
  assert.notEqual(here, there, here + ' | ' + there);
  assert.match(here, /^In progress, step \d of \d, \d answers?$/);
});

// ---------- found by the security review after the commit (2026-12-03) ----------
test('answers saved by another account are never claimed: the only way on is to clear them from this phone', async () => {
  const storage = memory(), one = fakeServer(), a = device(one, storage);
  begin(a, 'Ana'); answerPurpose(a); await a.sync.start('u1'); await a.settle();
  const two = fakeServer(), b = device(two, storage);
  await b.sync.start('u2'); await b.settle();
  assert.equal(b.sync.status().foreign, true);
  await b.sync.claim(true); await b.settle();
  assert.deepEqual([two.puts.length, b.sync.status().foreign], [0, true], 'saying “they’re mine” sends nothing');
  const card = byClass(drawMap(fakeDocument(), b.store.get(), { saving: true, sync: { on: true, pending: 0, offline: false, foreign: true, conflicts: [], refused: [], choose() {}, claim() {} } }), 'jr-sync-pick')[0];
  assert.deepEqual(byTag(card, 'button').map((x) => x.textContent), ['Clear them from this phone']);
  assert.match(card.textContent, /This phone has answers that were saved to another account\./);
});
