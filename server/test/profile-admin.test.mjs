// The owner's page, server side: who may see whose data, that every look is logged, and that no list is unbounded.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer, api, goodSignup, cookieOf } from './helpers/spawn-server.mjs';
import { startFakeAnthropic } from './fakes/fake-anthropic.mjs';
import { openDb } from '../profile/db.mjs';
import { createStore } from '../profile/store.mjs';

const FAKE_CLI = fileURLToPath(new URL('./fakes/fake-claude-profile.mjs', import.meta.url));
const SETUP = 'setup-token-0123456789abcdef';
const cleanups = [];
after(async () => { for (const fn of cleanups.reverse()) await fn(); });

async function server(env = {}) {
  const s = await startServer({ OWNER_EMAIL: 'owner@example.com', OWNER_SETUP_TOKEN: SETUP, SIGNUP_PER_WINDOW: '1000', ...env });
  cleanups.push(s.stop);
  const db = openDb(path.join(s.dataDir, 'cquest.db'));
  cleanups.push(() => db.close());
  const store = createStore(db);
  const join = async (overrides) => {
    const r = await api(s.base, '/api/auth/signup', { method: 'POST', body: goodSignup(overrides) });
    assert.equal(r.status, 201, 'sign-up');
    return { cookie: cookieOf(r), id: (await r.json()).user.id };
  };
  const call = async (pathname, { cookie, method = 'GET', body, origin } = {}) => {
    const r = await api(s.base, pathname, { method, body, cookie, ...(origin === undefined ? {} : { origin }) });
    const text = await r.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* not JSON */ }
    return { status: r.status, json, text, headers: r.headers };
  };
  const owner = await join({ email: 'owner@example.com', setup_token: SETUP, first_name: 'Olive' });
  return { ...s, db, store, join, call, owner };
}
function talk(store, userId, { end = 'ended', turns = [['assistant', 'Hello.'], ['user', 'I want to work in hospitality.']] } = {}) {
  const id = store.openSession({ userId, mode: 'quest', channel: 'text', storyId: store.currentStory(userId, 'quest').id });
  for (const [role, text] of turns) store.addTurn(id, role, text);
  if (end) store.endSession(id, end);
  return id;
}
const ADMIN_ROUTES = (userId, sessionId, recordId) => [
  ['GET', '/api/admin/users'], ['GET', `/api/admin/users/${userId}`], ['GET', `/api/admin/users/${userId}/sessions`], ['GET', `/api/admin/users/${userId}/records`],
  ['GET', `/api/admin/sessions/${sessionId}/turns`], ['POST', `/api/admin/sessions/${sessionId}/resummarize`, {}], ['PUT', `/api/admin/records/${recordId}/status`, { status: 'closed' }],
  ['POST', `/api/admin/users/${userId}/reset-link`, {}], ['GET', '/api/admin/access-log'], ['GET', '/api/admin/nothing-here'],
];

test('a non-owner gets 403 on every admin route, nobody signed in gets 401, and nothing is read, changed or logged', async () => {
  const s = await server();
  const sam = await s.join();
  const li = await s.join({ email: 'li@example.com', first_name: 'Li' });
  const session = talk(s.store, li.id);
  const flag = s.store.addRecord(li.id, 'support_flags', { date: '2026-11-22T00:00:00.000Z', stage: 1, reason: 'safety', status: 'open' }, { source: 'system' });
  // someone whose role says owner but whose email is not the owner's, and the other way round, is not the owner
  s.db.prepare("UPDATE users SET role = 'owner' WHERE id = ?").run(sam.id);
  const admin = await s.join({ email: 'admin@example.com' });
  s.db.prepare("UPDATE users SET role = 'admin' WHERE id = ?").run(admin.id);
  for (const [method, pathname, body] of ADMIN_ROUTES(li.id, session, flag)) {
    for (const who of [sam, admin]) {
      const r = await s.call(pathname, { method, body, cookie: who.cookie });
      assert.deepEqual([r.status, r.json.error], [403, 'not_owner'], `${method} ${pathname}`);
      assert.ok(!r.text.includes('hospitality') && !r.text.includes('li@example.com'));
    }
    assert.equal((await s.call(pathname, { method, body })).status, 401, `${method} ${pathname} signed out`);
    assert.equal(r404(await s.call(pathname, { method, body, cookie: s.owner.cookie, origin: method === 'GET' ? undefined : 'https://evil.example' }), method), true, `${method} ${pathname} from another site`);
  }
  function r404(r, method) { return method === 'GET' ? true : r.status === 403; }
  assert.deepEqual(s.store.accessLog(100).filter((e) => e.actorId !== s.owner.id), [], 'a refused look writes no row');
  assert.equal(s.store.recordsOf(li.id, 'support_flags')[0].data.status, 'open');
  assert.equal(s.store.sessionById(session).summaryStatus, 'pending');
  assert.equal(s.db.prepare("SELECT COUNT(*) AS n FROM auth_tokens WHERE kind = 'reset'").get().n, 0);
});

test('the user list is paged and shows open support flags; a person\'s page lists every value with its source, and the Essential fields still missing per stage', async () => {
  const s = await server();
  const sam = await s.join();
  for (let i = 0; i < 4; i += 1) await s.join({ email: `p${i}@example.com`, first_name: 'Pat' });
  const session = talk(s.store, sam.id);
  s.store.setField(sam.id, 'target_industry', 'Hospitality', { source: 'session', sessionId: session });
  s.store.addRecord(sam.id, 'support_flags', { date: '2026-11-22T00:00:00.000Z', stage: 1, reason: 'safety', status: 'open' }, { source: 'system', sessionId: session });
  s.store.addRecord(sam.id, 'support_flags', { date: '2026-11-22T00:00:00.000Z', stage: 1, reason: 'did not know', status: 'closed' }, { source: 'system', sessionId: session });
  s.store.addRecord(sam.id, 'work_history', { role: 'Barista' }, { source: 'upload' });

  const list = await s.call('/api/admin/users?limit=3', { cookie: s.owner.cookie });
  assert.equal(list.status, 200);
  assert.deepEqual([list.json.page, list.json.limit, list.json.total, list.json.users.length], [1, 3, 6, 3]);
  assert.deepEqual(Object.keys(list.json.users[0]).sort(), ['ageBand', 'firstName', 'id', 'lastActiveAt', 'openFlags', 'stage']);
  const row = list.json.users.find((u) => u.id === sam.id);
  assert.deepEqual([row.firstName, row.ageBand, row.stage, row.openFlags], ['Sam', '18 to 25', 1, 1]);
  const second = await s.call('/api/admin/users?limit=3&page=2', { cookie: s.owner.cookie });
  assert.equal(second.json.users.length, 3);
  assert.equal(new Set([...list.json.users, ...second.json.users].map((u) => u.id)).size, 6);
  // no list is unbounded: a huge or odd limit is brought into range
  for (const q of ['limit=100000', 'limit=-5', 'limit=abc', 'page=0', 'page=1e9', 'limit=1.5']) {
    const r = await s.call(`/api/admin/users?${q}`, { cookie: s.owner.cookie });
    assert.equal(r.status, 200, q);
    assert.ok(r.json.limit >= 1 && r.json.limit <= 100 && r.json.page >= 1 && r.json.users.length <= 100, q);
  }

  const one = await s.call(`/api/admin/users/${sam.id}`, { cookie: s.owner.cookie });
  assert.equal(one.status, 200);
  assert.deepEqual([one.json.user.id, one.json.user.email, one.json.user.stage], [sam.id, 'sam@example.com', 1]);
  assert.deepEqual([one.json.fields.target_industry.value, one.json.fields.target_industry.source, one.json.fields.target_industry.sessionId], ['Hospitality', 'session', session]);
  assert.deepEqual(one.json.fields.first_name.source, 'form');
  assert.deepEqual(one.json.records.items.map((r) => [r.type, r.source]).sort(), [['support_flags', 'system'], ['support_flags', 'system'], ['work_history', 'upload']]);
  assert.equal(one.json.records.total, 3);
  assert.deepEqual(one.json.sessions.items.map((x) => [x.id, x.mode, x.channel, x.endReason, x.summaryStatus, x.attempts, x.lastError]), [[session, 'quest', 'text', 'ended', 'pending', 0, null]]);
  assert.ok(!JSON.stringify(one.json.sessions).includes('hospitality'), 'the session list has no words of the conversation');
  assert.deepEqual(one.json.consents.ai.value, 'Yes');
  assert.deepEqual(one.json.files, []);
  // Essential fields with no value yet, by stage (the sign-up ones are all there; work history is there now)
  assert.equal(one.json.missingEssential['1'], undefined);
  assert.deepEqual(one.json.missingEssential['2'], ['know_values', 'know_purpose', 'know_goals']);
  assert.deepEqual(one.json.missingEssential['5'], ['target_roles', 'highest_qualification', 'has_resume', 'has_linkedin']);
  assert.ok(!JSON.stringify(one.json).includes('scrypt') && !('passwordHash' in one.json.user));
  assert.equal((await s.call('/api/admin/users/nobody', { cookie: s.owner.cookie })).status, 404);
  // the lists inside a person's page are paged too
  for (let i = 0; i < 5; i += 1) talk(s.store, sam.id);
  const sessions = await s.call(`/api/admin/users/${sam.id}/sessions?limit=4&page=2`, { cookie: s.owner.cookie });
  assert.deepEqual([sessions.json.total, sessions.json.items.length, sessions.json.page, sessions.json.limit], [6, 2, 2, 4]);
  const records = await s.call(`/api/admin/users/${sam.id}/records?limit=2`, { cookie: s.owner.cookie });
  assert.deepEqual([records.json.total, records.json.items.length], [3, 2]);
});

test('every look at a person\'s data writes an access-log row with no content: who, what, whose, when', async () => {
  const s = await server();
  const sam = await s.join();
  const session = talk(s.store, sam.id, { turns: [['assistant', 'Hello.'], ['user', 'A PRIVATE LINE'], ['assistant', 'I see.'], ['user', 'Another one.']] });
  const flag = s.store.addRecord(sam.id, 'support_flags', { date: '2026-11-22T00:00:00.000Z', stage: 1, reason: 'safety', status: 'open' }, { source: 'system' });
  const log = () => s.store.accessLog(100).map((e) => [e.actorId === s.owner.id, e.action, e.targetUserId, e.sessionId]).reverse();
  assert.deepEqual(log(), []);
  await s.call('/api/admin/users', { cookie: s.owner.cookie });
  await s.call(`/api/admin/users/${sam.id}`, { cookie: s.owner.cookie });
  await s.call(`/api/admin/users/${sam.id}/sessions`, { cookie: s.owner.cookie });
  await s.call(`/api/admin/users/${sam.id}/records`, { cookie: s.owner.cookie });
  const turns = await s.call(`/api/admin/sessions/${session}/turns?limit=3`, { cookie: s.owner.cookie });
  assert.deepEqual([turns.status, turns.json.total, turns.json.limit, turns.json.turns.map((t) => [t.index, t.role, t.text])], [200, 4, 3, [[0, 'assistant', 'Hello.'], [1, 'user', 'A PRIVATE LINE'], [2, 'assistant', 'I see.']]]);
  assert.deepEqual([turns.json.session.id, turns.json.session.userId], [session, sam.id]);
  assert.deepEqual((await s.call(`/api/admin/sessions/${session}/turns?limit=3&page=2`, { cookie: s.owner.cookie })).json.turns.map((t) => t.text), ['Another one.']);
  await s.call(`/api/admin/records/${flag}/status`, { cookie: s.owner.cookie, method: 'PUT', body: { status: 'contacted' } });
  assert.deepEqual(log(), [
    [true, 'list_users', null, null], [true, 'view_profile', sam.id, null], [true, 'view_sessions', sam.id, null], [true, 'view_records', sam.id, null],
    [true, 'view_transcript', sam.id, session], [true, 'view_transcript', sam.id, session], [true, 'update_flag', sam.id, null],
  ]);
  assert.ok(!JSON.stringify(s.db.prepare('SELECT * FROM access_log').all()).includes('PRIVATE'), 'the log holds no content');
  // a look that finds nothing writes nothing
  assert.equal((await s.call('/api/admin/sessions/00000000-0000-4000-8000-000000000000/turns', { cookie: s.owner.cookie })).status, 404);
  assert.equal(log().length, 7);
  // the log itself, paged, newest first; reading it is not a look at a person
  const read = await s.call('/api/admin/access-log?limit=5', { cookie: s.owner.cookie });
  assert.deepEqual([read.status, read.json.total, read.json.entries.length, read.json.entries[0].action, read.json.entries[0].targetUserId], [200, 7, 5, 'update_flag', sam.id]);
  assert.deepEqual(Object.keys(read.json.entries[0]).sort(), ['action', 'actorId', 'at', 'sessionId', 'targetUserId']);
  assert.equal(log().length, 7);
  assert.ok(!s.output().includes('PRIVATE') && !s.errors().includes('PRIVATE'));
});

test('a support flag\'s status can be set by the owner, and nothing else can be changed that way', async () => {
  const s = await server();
  const sam = await s.join();
  const flag = s.store.addRecord(sam.id, 'support_flags', { date: '2026-11-22T00:00:00.000Z', stage: 1, reason: 'safety', status: 'open' }, { source: 'system' });
  const work = s.store.addRecord(sam.id, 'work_history', { role: 'Barista' }, { source: 'person' });
  const put = (id, body) => s.call(`/api/admin/records/${id}/status`, { cookie: s.owner.cookie, method: 'PUT', body });
  const ok = await put(flag, { status: 'contacted', responder: 'Olive' });
  assert.deepEqual([ok.status, ok.json.record.data], [200, { date: '2026-11-22T00:00:00.000Z', stage: 1, reason: 'safety', status: 'contacted', responder: 'Olive' }]);
  assert.equal(s.store.recordsOf(sam.id, 'support_flags')[0].source, 'system');
  assert.equal((await put(flag, { status: 'closed' })).json.record.data.status, 'closed');
  for (const body of [{ status: 'gone' }, { status: 7 }, {}, { status: 'open', reason: 'out of scope' }, { status: 'open', responder: 'call 0491 570 156' }]) assert.equal((await put(flag, body)).status, 400, JSON.stringify(body));
  assert.equal(s.store.recordsOf(sam.id, 'support_flags')[0].data.reason, 'safety');
  assert.equal((await put(work, { status: 'closed' })).status, 404, 'only a support flag');
  assert.equal((await put('nope', { status: 'closed' })).status, 404);
  assert.deepEqual(s.store.recordsOf(sam.id, 'work_history')[0].data, { role: 'Barista' });
  assert.equal((await s.call('/api/admin/users', { cookie: s.owner.cookie })).json.users.find((u) => u.id === sam.id).openFlags, 0);
});

test('re-run summary: an ended session only; the count starts again, and it is summarised with the model of the person whose session it is', async () => {
  const output = { fields: [{ name: 'target_industry', value: 'Hospitality', turn: 1 }], records: [], safety: { out_of_scope: false, support_reason: null } };
  let fail = true;
  const anthropic = await startFakeAnthropic({ reply: () => (fail ? 'not json' : JSON.stringify(output)) });
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'eluvo-admin-'));
  const marks = path.join(tmp, 'cli-started');
  cleanups.push(async () => { await anthropic.close(); fs.rmSync(tmp, { recursive: true, force: true }); });
  const s = await server({ TMPDIR: tmp, ANTHROPIC_API_KEY: 'sk-ant-fake', ANTHROPIC_BASE_URL: anthropic.url, LLM_BACKEND: 'claude-code',
    PROFILE_CLAUDE_BIN: process.execPath, PROFILE_CLAUDE_ARGS_PREFIX: FAKE_CLI, FAKE_CLAUDE_PROFILE_LOG: marks, FAKE_CLAUDE_PROFILE_OUTPUT: JSON.stringify(output) });
  const sam = await s.join();
  const open = talk(s.store, sam.id, { end: null });
  const rerun = (id) => s.call(`/api/admin/sessions/${id}/resummarize`, { cookie: s.owner.cookie, method: 'POST', body: {} });
  const still = await rerun(open);
  assert.deepEqual([still.status, still.json.error], [409, 'not_ended'], 'a session that is still going is not summarised');
  assert.equal((await rerun('00000000-0000-4000-8000-000000000000')).status, 404);
  // a session that failed three times and was left for the owner
  const id = talk(s.store, sam.id);
  for (let i = 0; i < 3; i += 1) s.store.markSummary(id, 'failed', { error: 'bad_output' });
  const shown = (await s.call(`/api/admin/users/${sam.id}`, { cookie: s.owner.cookie })).json.sessions.items.find((x) => x.id === id);
  assert.deepEqual([shown.summaryStatus, shown.attempts, shown.lastError], ['failed', 3, 'bad_output'], 'the owner sees that it failed, and the code');
  fail = false;
  const r = await rerun(id);
  assert.deepEqual([r.status, r.json.ok], [200, true]);
  for (const end = Date.now() + 8000; s.store.sessionById(id).summaryStatus !== 'done' && Date.now() < end;) await new Promise((x) => setTimeout(x, 25));
  const done = s.store.sessionById(id);
  assert.deepEqual([done.summaryStatus, done.attempts, done.lastError], ['done', 1, null]);
  assert.equal(s.store.getFields(sam.id).target_industry.value, 'Hospitality');
  assert.equal(anthropic.calls.length, 1, 'Sam is not the owner: the API key');
  assert.ok(!fs.existsSync(marks), 'the owner pressing the button does not put someone else\'s conversation on the owner\'s subscription');
  assert.deepEqual(s.store.accessLog(1).map((e) => [e.action, e.targetUserId, e.sessionId]), [['rerun_summary', sam.id, id]]);
  // the owner's own session goes to the subscription
  const mine = talk(s.store, s.owner.id);
  s.store.markSummary(mine, 'failed', { error: 'model_timeout' });
  await rerun(mine);
  for (const end = Date.now() + 8000; s.store.sessionById(mine).summaryStatus !== 'done' && Date.now() < end;) await new Promise((x) => setTimeout(x, 25));
  assert.equal(s.store.sessionById(mine).summaryStatus, 'done');
  assert.ok(fs.existsSync(marks));
  assert.equal(anthropic.calls.length, 1);
});

test('a reset link works once and expires after 24 hours', async () => {
  const s = await server();
  const sam = await s.join();
  const made = await s.call(`/api/admin/users/${sam.id}/reset-link`, { cookie: s.owner.cookie, method: 'POST', body: {} });
  assert.equal(made.status, 200);
  const m = new RegExp(`^${s.base}/account/reset\\.html#([A-Za-z0-9_-]{43})$`).exec(made.json.url);
  assert.ok(m, 'the token is in the fragment, which is never sent to a server');
  assert.ok(Math.abs(Date.parse(made.json.expiresAt) - (Date.now() + 24 * 3600 * 1000)) < 60_000);
  assert.ok(!JSON.stringify(s.db.prepare('SELECT * FROM auth_tokens').all()).includes(m[1]), 'only its hash is stored');
  assert.ok(!s.output().includes(m[1]) && !s.errors().includes(m[1]));
  assert.deepEqual(s.store.accessLog(1).map((e) => [e.action, e.targetUserId]), [['make_reset_link', sam.id]]);
  // a second link replaces the first
  const again = await s.call(`/api/admin/users/${sam.id}/reset-link`, { cookie: s.owner.cookie, method: 'POST', body: {} });
  const token = again.json.url.split('#')[1];
  const reset = (t, password = 'a brand new password') => s.call('/api/auth/reset', { method: 'POST', body: { token: t, password } });
  assert.equal((await reset(m[1])).status, 400, 'the first link no longer works');
  assert.equal((await reset(token)).status, 200);
  assert.equal((await reset(token)).status, 400, 'once only');
  assert.equal((await s.call('/api/auth/login', { method: 'POST', body: { email: 'sam@example.com', password: 'a brand new password' } })).status, 200);
  assert.equal((await s.call('/api/me', { cookie: sam.cookie })).status, 401, 'the sign-ins made with the old password have ended');
  // one that is a day old
  const old = await s.call(`/api/admin/users/${sam.id}/reset-link`, { cookie: s.owner.cookie, method: 'POST', body: {} });
  s.db.prepare("UPDATE auth_tokens SET expires_at = ? WHERE kind = 'reset'").run(new Date(Date.now() - 1000).toISOString());
  assert.equal((await reset(old.json.url.split('#')[1], 'yet another password')).status, 400);
  assert.equal((await s.call('/api/admin/users/nobody/reset-link', { cookie: s.owner.cookie, method: 'POST', body: {} })).status, 404);
  // nothing the owner is shown may be kept by a browser or a proxy
  const talked = talk(s.store, sam.id);
  const flagged = s.store.addRecord(sam.id, 'support_flags', { date: '2026-11-22T00:00:00.000Z', stage: 1, reason: 'safety', status: 'open' }, { source: 'system' });
  for (const [method, pathname, body] of ADMIN_ROUTES(sam.id, talked, flagged)) {
    const r = await s.call(pathname, { method, body, cookie: s.owner.cookie });
    assert.equal(r.headers.get('cache-control'), 'no-store', `${method} ${pathname} (${r.status})`);
  }
  // there is no route that hands out other people's data in bulk
  for (const p of ['/api/admin/export', '/api/admin/users/export', `/api/admin/users/${sam.id}/export`]) assert.equal((await s.call(p, { cookie: s.owner.cookie })).status, 404, p);
});
