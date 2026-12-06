// The age rule (the owner's decision, 4 December 2026): one rule for the whole site, the account system's. Someone 17
// or under may use Eluvo when a parent or guardian has agreed at sign-up. Without accounts there is no way to record
// that, so the map turns them away as it always has.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeDocument, byTag, fire } from './helpers/fake-dom.mjs';
import { newJourney, reduce, ready, tooYoung } from '../../journey/engine.mjs';
import { DEFS } from '../../journey/areas.mjs';
import { drawWelcome } from '../../journey/screens/welcome.mjs';
import { createPage } from '../../journey/page.mjs';
import { KEY } from '../../journey/store.mjs';
import { nodeText } from '../../journey/text.mjs';

const tick = () => new Promise((r) => setImmediate(r));
const person = (age, more = {}) => reduce(newJourney(1), { type: 'profile', name: 'Sam', age, ...more }, DEFS, 2);

test('17 and under is turned away, unless a parent or guardian has agreed; the agreement is only ever kept with that age', () => {
  assert.deepEqual([tooYoung(person('17 and under')), ready(person('17 and under'))], [true, false]);
  const agreed = person('17 and under', { guardian: true });
  assert.deepEqual([agreed.profile, tooYoung(agreed), ready(agreed)], [{ name: 'Sam', age: '17 and under', guardian: true }, false, true]);
  assert.deepEqual(person('18 to 25', { guardian: true }).profile, { name: 'Sam', age: '18 to 25' });
  assert.deepEqual(person('17 and under', { guardian: 'yes' }).profile, { name: 'Sam', age: '17 and under' }, 'only a plain true');
  // choosing the age again on the device does not carry the agreement over
  assert.deepEqual(reduce(agreed, { type: 'profile', name: 'Sam', age: '17 and under' }, DEFS, 3).profile, { name: 'Sam', age: '17 and under' });
});

test('the screen for 17 and under: hers when there are no accounts; with accounts, the way in with a parent or guardian', () => {
  const doc = fakeDocument();
  const hers = drawWelcome(doc, person('17 and under'), { wrongAge() {} });
  assert.equal(byTag(hers, 'h1')[0].textContent, 'Not yet, but soon');
  assert.equal(byTag(hers, 'a').some((a) => a.getAttribute('href') === 'account/signup.html'), false);
  let wrong = 0;
  const way = drawWelcome(doc, person('17 and under'), { wrongAge: () => { wrong += 1; } }, { guardianWay: true });
  assert.equal(byTag(way, 'h1')[0].textContent, 'You’ll need a parent or guardian');
  assert.match(nodeText(way), /Eluvo is built for people aged 18 to 25\. If you’re 17 or under, you can use it when a parent or guardian agrees\. Ask them to be with you while you make an account\./);
  assert.match(nodeText(way), /A careers adviser at school or Kids Helpline \(1800 55 1800\) can help too\./);
  const links = byTag(way, 'a').map((a) => [a.textContent, a.getAttribute('href')]);
  assert.deepEqual(links, [['Make an account', 'account/signup.html'], ['Call Kids Helpline1800 55 1800', 'tel:1800551800']]);
  fire(byTag(way, 'button').find((b) => b.textContent === 'I chose the wrong age'), 'click');
  assert.equal(wrong, 1);
});

function memory(start = {}) { const data = new Map(Object.entries(start)); return { data, getItem: (k) => (data.has(k) ? data.get(k) : null), setItem: (k, v) => { data.set(k, String(v)); }, removeItem: (k) => { data.delete(k); } }; }
function pageWith({ health, me = null, journey = null }) {
  const doc = fakeDocument(), main = doc.createElement('main');
  const env = { doc, main, storage: memory(journey ? { [KEY]: JSON.stringify(journey) } : {}), hash: '', t: 0,
    getHash: () => env.hash, go(next) { env.hash = next; env.page.render(); }, replace(next) { env.hash = next; }, setTitle() {}, scrollTop() {}, copy: async () => {},
    fetchJson: async (url) => (url === '/api/health' ? health : url === '/api/me' ? me : url === '/api/journey' ? { areas: {} } : null),
    sendJson: async () => ({ status: 200, json: { rev: 1, updatedAt: '2026-12-04T00:00:00.000Z' } }), later: () => {}, now: () => (env.t += 1000) };
  env.page = createPage(env);
  return env;
}
const h1 = (env) => byTag(env.main, 'h1')[0].textContent;
const YOUNG = { user: { id: 'u1', firstName: 'Kit', ageBand: '17 and under' }, consents: { guardian: { value: 'Yes' } } };

test('the page: with no accounts, 17 and under sees her screen, as before', async () => {
  const env = pageWith({ health: { accounts: false }, journey: person('17 and under') });
  await tick(); await tick();
  assert.equal(h1(env), 'Not yet, but soon');
});

test('the page: with accounts, signed out, 17 and under is shown the way in with a parent or guardian', async () => {
  const env = pageWith({ health: { accounts: true }, journey: person('17 and under') });
  assert.equal(h1(env), 'Not yet, but soon', 'until the server has said there are accounts');
  await tick(); await tick();
  assert.equal(h1(env), 'You’ll need a parent or guardian');
});

test('the page: someone part way through typing their name is not disturbed when the server answers', async () => {
  const env = pageWith({ health: { accounts: true } });
  const box = byTag(env.main, 'input')[0];
  box.value = 'Sa';
  await tick(); await tick();
  assert.equal(byTag(env.main, 'input')[0], box, 'the same box');
  assert.equal(box.value, 'Sa');
});

test('the page: signed in to an account for 17 and under that a parent or guardian agreed to, the map opens', async () => {
  const fresh = pageWith({ health: { accounts: true }, me: YOUNG });
  await tick(); await tick(); await tick();
  assert.deepEqual(fresh.page.store.get().profile, { name: 'Kit', age: '17 and under', guardian: true });
  assert.ok(!/Not yet|parent or guardian/.test(h1(fresh)), h1(fresh));
  // they had already said 17 and under on this phone before signing in: the same
  const said = pageWith({ health: { accounts: true }, me: YOUNG, journey: person('17 and under') });
  await tick(); await tick(); await tick();
  assert.equal(said.page.store.get().profile.guardian, true);
  assert.ok(!/Not yet|parent or guardian/.test(h1(said)), h1(said));
});

test('the page: an account for 17 and under with no agreement on record is not let in', async () => {
  const env = pageWith({ health: { accounts: true }, me: { user: YOUNG.user, consents: {} } });
  await tick(); await tick(); await tick();
  assert.notEqual(env.page.store.get().profile.guardian, true);
  const adult = pageWith({ health: { accounts: true }, me: { user: { id: 'u2', firstName: 'Sam', ageBand: '18 to 25' }, consents: { guardian: { value: 'Yes' } } } });
  await tick(); await tick(); await tick();
  assert.deepEqual(adult.page.store.get().profile, { name: 'Sam', age: '18 to 25' });
});

// ---------- found in review, 6 December 2026 ----------
const AGREED = () => person('17 and under', { guardian: true });

test('the page: an agreement saved on the phone does not open the map once the server has answered and no agreed account is signed in', async () => {
  const out = pageWith({ health: { accounts: true }, me: null, journey: AGREED() });   // signed out, or the sign-in ended
  await tick(); await tick(); await tick();
  assert.deepEqual(out.page.store.get().profile, { name: 'Sam', age: '17 and under' });
  assert.equal(h1(out), 'You’ll need a parent or guardian');
  const off = pageWith({ health: { accounts: false }, journey: AGREED() });   // accounts turned off since
  await tick(); await tick(); await tick();
  assert.equal(h1(off), 'Not yet, but soon');
  const other = pageWith({ health: { accounts: true }, me: { user: YOUNG.user, consents: {} }, journey: AGREED() });   // an account with no agreement
  await tick(); await tick(); await tick();
  assert.notEqual(other.page.store.get().profile.guardian, true);
  assert.match(h1(other), /Not yet|parent or guardian/);
});

test('the page: with no answer from the server (offline), an agreed person keeps their map', async () => {
  const env = pageWith({ health: null, journey: AGREED() });
  await tick(); await tick(); await tick();
  assert.equal(env.page.store.get().profile.guardian, true);
  assert.ok(!/Not yet|parent or guardian/.test(h1(env)), h1(env));
});

test('the page: signed in to an agreed account, choosing 17 and under on the welcome form keeps the agreement', async () => {
  const env = pageWith({ health: { accounts: true }, me: YOUNG });
  await tick(); await tick(); await tick();
  env.page.store.dispatch({ type: 'profile', name: '', age: '' });   // the phone's answers were cleared: the form is asked again
  assert.equal(byTag(env.main, 'input').length, 1, 'the welcome form');
  byTag(env.main, 'input')[0].value = 'Kit';
  fire(byTag(env.main, 'button').find((b) => b.textContent === '17 and under'), 'click');
  fire(byTag(env.main, 'button').find((b) => b.textContent === 'Let’s start'), 'click');
  assert.deepEqual(env.page.store.get().profile, { name: 'Kit', age: '17 and under', guardian: true });
});
