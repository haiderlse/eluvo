// The journey kept on the server for a signed-in person (the server plan, part 1): one document per area with a
// revision; a save that started from an older copy is refused and handed the newer one, never overwritten; nothing is
// kept that the app could not have made; it is in the person's download and goes with their deletion.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, api, goodSignup, cookieOf } from './helpers/spawn-server.mjs';
import { validArea } from '../../journey/store.mjs';
import { DEFS } from '../../journey/areas.mjs';
import path from 'node:path';
import { openDb } from '../profile/db.mjs';

const cleanups = [];
after(async () => { for (const fn of cleanups.reverse()) await fn(); });
async function server(env = {}) {
  const s = await startServer({ OWNER_EMAIL: 'owner@example.com', ...env });
  cleanups.push(s.stop);
  const join = async (email) => { const r = await api(s.base, '/api/auth/signup', { method: 'POST', body: goodSignup({ email }) }); assert.equal(r.status, 201); await r.arrayBuffer(); return cookieOf(r); };
  const call = async (pathname, { cookie, method = 'GET', body, origin } = {}) => {
    const r = await api(s.base, pathname, { method, body, cookie, ...(origin === undefined ? {} : { origin }) });
    const text = await r.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* not JSON */ }
    return { status: r.status, json, text };
  };
  return { s, join, call };
}
const PP = { step: 2, hist: [0, 1], started: true, done: false, doneAt: null, answers: { know: 'Not yet', reasons: ['Helping my family'] } };
const RM = { step: 0, hist: [], started: true, done: false, doneAt: null, answers: { roles: ['Barista'], tracker: [{ id: 'j1', title: 'Waiter', status: 'Saved', dates: { Saved: '2026-12-01' } }] } };

test('validArea: what the app could have made, and nothing else', () => {
  assert.equal(validArea(PP, DEFS.pp), true);
  assert.equal(validArea(RM, DEFS.rm), true);
  assert.equal(validArea({ ...PP, step: 99 }, DEFS.pp), false);
  assert.equal(validArea({ ...RM, answers: { nonsense: 1 } }, DEFS.rm), false);
  assert.equal(validArea({ ...PP, answers: { know: { deep: {} } } }, DEFS.pp), false);
  assert.equal(validArea({ ...PP, doneAt: 'yesterday' }, DEFS.pp), false);
});

test('a signed-in person saves an area and gets it back; a signed-out one is asked to sign in; another person sees none of it', async () => {
  const { join, call } = await server();
  const sam = await join('sam@example.com'), kit = await join('kit@example.com');
  assert.equal((await call('/api/journey')).status, 401);
  assert.equal((await call('/api/journey/pp', { method: 'PUT', body: { rev: 0, data: PP } })).status, 401);
  assert.deepEqual((await call('/api/journey', { cookie: sam })).json, { areas: {} });
  const saved = await call('/api/journey/pp', { cookie: sam, method: 'PUT', body: { rev: 0, data: PP } });
  assert.deepEqual([saved.status, saved.json.rev], [200, 1]);
  const got = (await call('/api/journey', { cookie: sam })).json.areas;
  assert.deepEqual(Object.keys(got), ['pp']);
  assert.deepEqual([got.pp.data, got.pp.rev, typeof got.pp.updatedAt], [PP, 1, 'string']);
  assert.deepEqual((await call('/api/journey', { cookie: kit })).json, { areas: {} });
  const again = await call('/api/journey/pp', { cookie: sam, method: 'PUT', body: { rev: 1, data: { ...PP, step: 3, hist: [0, 1, 2] } } });
  assert.deepEqual([again.status, again.json.rev], [200, 2]);
});

test('two devices: a save from an older copy is refused and handed the newer one; nothing is overwritten', async () => {
  const { join, call } = await server();
  const sam = await join('sam@example.com');
  await call('/api/journey/pp', { cookie: sam, method: 'PUT', body: { rev: 0, data: PP } });
  const phone = { ...PP, answers: { ...PP.answers, know: 'Yes' } };
  await call('/api/journey/pp', { cookie: sam, method: 'PUT', body: { rev: 1, data: phone } });
  const laptop = await call('/api/journey/pp', { cookie: sam, method: 'PUT', body: { rev: 1, data: PP } });
  assert.equal(laptop.status, 409);
  assert.deepEqual([laptop.json.error, laptop.json.current.rev, laptop.json.current.data], ['conflict', 2, phone]);
  assert.deepEqual((await call('/api/journey', { cookie: sam })).json.areas.pp.data, phone, 'the newer one is still there');
  const first = await call('/api/journey/vl', { cookie: sam, method: 'PUT', body: { rev: 3, data: { step: 0, hist: [], started: true, done: false, doneAt: null, answers: {} } } });
  assert.equal(first.status, 409, 'a revision the server never gave is a conflict too');
  assert.equal(first.json.current, null);
});

test('nothing is kept that the app could not have made, or for an area it does not have, or from another site', async () => {
  const { join, call } = await server();
  const sam = await join('sam@example.com');
  const put = (area, body, more = {}) => call('/api/journey/' + area, { cookie: sam, method: 'PUT', body, ...more });
  assert.equal((await put('zz', { rev: 0, data: PP })).status, 404);
  assert.equal((await put('pp', { rev: 0, data: { ...PP, step: 99 } })).status, 400);
  assert.equal((await put('rm', { rev: 0, data: { ...RM, answers: { secret: 'x' } } })).status, 400);
  assert.equal((await put('pp', { rev: 'one', data: PP })).status, 400);
  assert.equal((await put('pp', { data: PP })).status, 400);
  assert.equal((await put('pp', { rev: 0, data: PP }, { origin: 'https://elsewhere.example' })).status, 403);
  assert.equal((await call('/api/journey/pp', { cookie: sam, method: 'POST', body: {} })).status, 405);
  assert.deepEqual((await call('/api/journey', { cookie: sam })).json, { areas: {} });
  assert.equal((await put('pp', { rev: 0, data: { ...PP, junk: 'x'.repeat(1000) } })).status, 400, 'no key the app does not use');
  assert.equal((await put('pp', { rev: 0, data: { ...PP, answers: { know: 'x'.repeat(5000) } } })).status, 400, 'text no longer than its box');
  assert.equal((await put('rm', { rev: 0, data: RM })).status, 200);
});

test('the journey is in the person’s download, and goes with their deletion', async () => {
  const { join, call, s: s2 } = await server();
  const sam = await join('sam@example.com');
  await call('/api/journey/pp', { cookie: sam, method: 'PUT', body: { rev: 0, data: PP } });
  const all = await call('/api/export', { cookie: sam, method: 'POST', body: {} });
  assert.equal(all.status, 200);
  assert.deepEqual(all.json.journey.map((a) => [a.area, a.rev, a.data]), [['pp', 1, PP]]);
  const gone = await call('/api/account/delete', { cookie: sam, method: 'POST', body: { confirm: 'DELETE', password: goodSignup().password } });
  assert.ok([200, 204].includes(gone.status), gone.text);
  // nothing of theirs is left in the table (not only: a new account sees none)
  const db = openDb(path.join(s2.dataDir, 'cquest.db'));
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM journey_areas').get().n, 0);
  db.close();
  const back = await join('sam@example.com');
  assert.deepEqual((await call('/api/journey', { cookie: back })).json, { areas: {} });
});
