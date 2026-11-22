// Typed chat with accounts on: the per-user brain, and text sessions saved as they happen.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb } from '../profile/db.mjs';
import { createStore } from '../profile/store.mjs';
import { createTextSessions } from '../profile/text-sessions.mjs';
import { startServer, api, goodSignup, cookieOf } from './helpers/spawn-server.mjs';

const FAKE_CLAUDE = fileURLToPath(new URL('./fakes/fake-claude.mjs', import.meta.url));
const SETUP = 'setup-token-0123456789abcdef';
const FIXED = '@@EMO warm\nHello there. Nice to see you.\n@@STATE {"step":1}';
const MINUTE = 60 * 1000;

const cleanups = [];
after(async () => { for (const fn of cleanups.reverse()) await fn(); });

async function server(env = {}) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'eluvo-text-'));
  const s = await startServer({ OWNER_EMAIL: 'owner@example.com', OWNER_SETUP_TOKEN: SETUP, TMPDIR: tmp, CLAUDE_BIN: process.execPath, CLAUDE_ARGS_PREFIX: FAKE_CLAUDE, ...env });
  cleanups.push(async () => { await s.stop(); fs.rmSync(tmp, { recursive: true, force: true }); });
  const db = openDb(path.join(s.dataDir, 'cquest.db'));
  cleanups.push(() => db.close());
  const store = createStore(db);
  const headers = env.ACCESS_CODE ? { 'x-eluvo-code': env.ACCESS_CODE } : {};
  const join = async (overrides) => cookieOf(await api(s.base, '/api/auth/signup', { method: 'POST', body: goodSignup(overrides), headers }));
  const chat = (cookie, text, extra = {}) => api(s.base, '/api/chat', { method: 'POST', cookie, headers, body: { turns: [{ role: 'user', content: text }], state: {}, ...extra } });
  return { ...s, store, join, chat, owner: () => join({ email: 'owner@example.com', setup_token: SETUP }) };
}
const lines = (store, sessionId) => store.turnsOf(sessionId).map((t) => `${t.role}: ${t.text}`);

test('the owner\'s typed chat goes through Claude Code, not the API key', async () => {
  const s = await server(); // no ANTHROPIC_API_KEY anywhere
  const cookie = await s.owner();
  // the page asks /api/health whether typing can work: yes for the owner (and before sign-in, so the page gets as far
  // as asking who it is), no for someone the server has no brain for
  const health = async (c) => (await (await api(s.base, '/api/health', { cookie: c })).json()).chat;
  assert.deepEqual([await health(undefined), await health(cookie), await health(await s.join())], [true, true, false]);
  const r = await s.chat(cookie, 'I feel stuck');
  assert.equal(r.status, 200);
  const first = await r.json();
  const ownerId = s.store.userByEmail('owner@example.com').id;
  // the whole reply, markers and all (the page parses it), and the id of the session it was saved in, for the page's end beacon
  assert.deepEqual(first, { text: FIXED, sessionId: s.store.sessionsOf(ownerId)[0].id });
  // what the brain was given is the last message, with the turns before it as history
  const echo = await server({ FAKE_CLAUDE_MODE: 'echo' });
  const said = await (await echo.chat(await echo.owner(), 'ignored', { turns: [{ role: 'user', content: 'first' }, { role: 'assistant', content: 'reply' }, { role: 'user', content: 'the last one' }] })).json();
  assert.match(said.text, /the last one/);
  assert.ok(!/ignored/.test(said.text));
  // the one AI professional is Kim: her C-Quest rules answer typed chat
  const rules = await server({ FAKE_CLAUDE_MODE: 'rules' });
  assert.match((await (await rules.chat(await rules.owner(), 'hello')).json()).text, /Rules rules-kim-quest\.txt here\./);
});

test('each message and reply is saved as turns of one text session, the reply without its markers', async () => {
  const s = await server();
  const cookie = await s.owner();
  const id = s.store.userByEmail('owner@example.com').id;
  assert.equal((await s.chat(cookie, '  I feel stuck  ')).status, 200);
  assert.equal((await s.chat(cookie, 'It is about work', { sessionId: 'made-up', storyId: 'made-up', state: { step: 9, sealed: true } })).status, 200);
  const sessions = s.store.sessionsOf(id);
  assert.equal(sessions.length, 1);
  const [session] = sessions;
  assert.deepEqual([session.channel, session.mode, session.persona, session.endedAt], ['text', 'quest', 'kim', null]);
  assert.deepEqual(lines(s.store, session.id), ['user:   I feel stuck  ', 'assistant: Hello there. Nice to see you.', 'user: It is about work', 'assistant: Hello there. Nice to see you.']); // the person's words exactly as sent
  const story = s.store.currentStory(id, 'quest');
  assert.equal(session.storyId, story.id);
  assert.equal(story.state.step, 1, 'the state is the reply\'s, merged into the stored story; the page\'s own is not saved');
  assert.equal(story.state.sealed, false);
  assert.deepEqual(session.state, story.state);
  for (const text of ['I feel stuck', 'It is about work', 'Nice to see you']) assert.ok(!s.output().includes(text) && !s.errors().includes(text), 'turn text is never logged');

  // another person has their own session and story
  const anthropicless = await s.join();
  assert.ok(anthropicless);
  assert.equal(s.store.sessionsOf(s.store.userByEmail('sam@example.com').id).length, 0);
});

test('a reply that fails saves nothing and answers 502; a bad request answers 400', async () => {
  const s = await server({ FAKE_CLAUDE_MODE: 'crash' });
  const cookie = await s.owner();
  const r = await s.chat(cookie, 'I feel stuck');
  assert.deepEqual([r.status, (await r.json()).error], [502, 'upstream_error']);
  const bad = await api(s.base, '/api/chat', { method: 'POST', cookie, body: { turns: 'nope' } });
  assert.deepEqual([bad.status, (await bad.json()).error], [400, 'bad_request']);
  const id = s.store.userByEmail('owner@example.com').id;
  assert.deepEqual(s.store.sessionsOf(id), [], 'no session is opened until the model has answered');
});

test('the page-close beacon ends the session the tab was given, and only that person\'s own', async () => {
  const s = await server({ ACCESS_CODE: 'let-me-in' });
  const cookie = await s.owner();
  const id = s.store.userByEmail('owner@example.com').id;
  const first = (await (await s.chat(cookie, 'I feel stuck')).json()).sessionId;
  assert.equal(first, s.store.sessionsOf(id)[0].id);
  const beacon = (opts, body = { sessionId: first }) => api(s.base, '/api/session/end', { method: 'POST', body, ...opts }); // a beacon cannot send the access code
  assert.equal((await beacon({})).status, 401);
  assert.equal((await beacon({ cookie, origin: 'https://evil.example' })).status, 403);
  assert.equal((await beacon({ cookie, origin: null })).status, 403);
  // no id, or something that is not one: refused, and nothing ends
  for (const body of [{}, { sessionId: 7 }, { sessionId: 'x'.repeat(200) }, { sessionId: '../etc' }, []]) assert.equal((await beacon({ cookie }, body)).status, 400, JSON.stringify(body));
  assert.equal(s.store.sessionsOf(id)[0].endedAt, null);
  // someone else, sending this session's id: answered the same, and nothing ends
  const sam = await s.join();
  assert.equal((await beacon({ cookie: sam })).status, 204);
  assert.equal(s.store.sessionsOf(id)[0].endedAt, null);

  const r = await beacon({ cookie });
  assert.equal(r.status, 204);
  assert.equal(await r.text(), '');
  const [ended] = s.store.sessionsOf(id);
  assert.equal(ended.endReason, 'page_closed');
  assert.equal((await beacon({ cookie })).status, 204); // already ended: still fine
  // the next message opens a new session, in the same story
  const second = (await (await s.chat(cookie, 'Back again')).json()).sessionId;
  const [, next] = s.store.sessionsOf(id);
  assert.deepEqual([next.id, next.endedAt, next.storyId], [second, null, ended.storyId]);
  assert.deepEqual(lines(s.store, next.id), ['user: Back again', 'assistant: Hello there. Nice to see you.']);
  // an old tab closing (it was given the first session) does not end the one another tab is using
  assert.equal((await beacon({ cookie })).status, 204);
  assert.equal(s.store.sessionById(second).endedAt, null);
  // a live call is not a text session: its id ends nothing here
  const call = s.store.openSession({ userId: id, mode: 'quest', channel: 'live', persona: 'kim', storyId: null });
  assert.equal((await beacon({ cookie }, { sessionId: call })).status, 204);
  assert.equal(s.store.sessionById(call).endedAt, null);

  // the beacon is limited per visitor
  let limited = 0;
  for (let i = 0; i < 40; i += 1) if ((await beacon({ cookie })).status === 429) limited += 1;
  assert.ok(limited > 0 && limited < 40, `limited ${limited} of 40`);
});

test('a non-owner with no API key gets 503 not_configured; with consent_ai off, 403 no_ai_consent', async () => {
  const s = await server();
  const sam = await s.join();
  const samId = s.store.userByEmail('sam@example.com').id;
  // refused before it is counted: more refusals than the chat window holds, and never "too many requests"
  for (let i = 0; i < 45; i += 1) {
    const r = await s.chat(sam, 'hello');
    assert.deepEqual([r.status, (await r.json()).error], [503, 'not_configured'], `try ${i}`);
  }
  assert.deepEqual(s.store.sessionsOf(samId), [], 'the subscription never answered, and nothing was opened');

  const owner = await s.owner();
  const ownerId = s.store.userByEmail('owner@example.com').id;
  s.store.setConsent(ownerId, { kind: 'ai', value: 'No' });
  const off = await s.chat(owner, 'hello');
  const body = await off.json();
  assert.deepEqual([off.status, body.error], [403, 'no_ai_consent']);
  assert.match(body.message, /turned off AI replies/);
  assert.deepEqual(s.store.sessionsOf(ownerId), []);
  s.store.setConsent(ownerId, { kind: 'ai', value: 'Yes' });
  assert.equal((await s.chat(owner, 'hello')).status, 200);
});

// ---------- text sessions on their own, with a clock the test holds ----------
function fresh() {
  const db = openDb(':memory:');
  cleanups.push(() => db.close());
  let t = Date.parse('2026-11-20T00:00:00.000Z');
  const now = () => t;
  const store = createStore(db, { now });
  const ended = [];
  const starting = [];
  const text = createTextSessions({ store, now, onEnded: (id) => ended.push(id), onStarting: (userId) => starting.push(userId) });
  const user = store.createUser({ email: 'sam@example.com', passwordHash: 'scrypt$fake', role: 'user' });
  return { db, store, text, user, ended, starting, advance: (ms) => { t += ms; } };
}

test('30 minutes with no message ends the session (idle) and the next message opens a new one', () => {
  const f = fresh();
  const first = f.text.sessionFor(f.user);
  assert.equal(f.text.sessionFor(f.user), first, 'the open session is used again');
  assert.equal(f.store.sessionById(first).persona, 'kim', 'Kim unless told otherwise');
  assert.deepEqual(f.starting, [f.user.id], 'starting is told once for a session');
  f.text.record(first, { userId: f.user.id, userText: 'hello', rawReply: '@@EMO warm\nHi Sam.\n@@STATE {"step":2,"voice":"Doubter"}' });
  f.advance(29 * MINUTE);
  assert.equal(f.text.sessionFor(f.user), first);
  f.text.record(first, { userId: f.user.id, userText: 'still here', rawReply: 'Good.' });
  assert.deepEqual(lines(f.store, first), ['user: hello', 'assistant: Hi Sam.', 'user: still here', 'assistant: Good.']);
  assert.deepEqual(f.store.currentStory(f.user.id, 'quest').state.voice, 'Doubter');

  f.advance(29 * MINUTE); // 29 minutes after the last message: not idle yet
  f.text.sweep();
  assert.deepEqual(f.ended, []);
  f.advance(MINUTE);
  const second = f.text.sessionFor(f.user); // the message itself finds the old one idle
  assert.notEqual(second, first);
  assert.deepEqual(f.ended, [first]);
  assert.equal(f.store.sessionById(first).endReason, 'idle');
  assert.deepEqual(f.starting, [f.user.id, f.user.id]);
  assert.equal(f.store.sessionById(second).storyId, f.store.sessionById(first).storyId, 'the story carries on');

  // the sweep ends idle sessions on its own, everyone's, and leaves fresh ones and live calls alone
  const li = f.store.createUser({ email: 'li@example.com', passwordHash: 'scrypt$fake', role: 'user' });
  f.advance(20 * MINUTE);
  const theirs = f.text.sessionFor(li);
  const call = f.store.openSession({ userId: li.id, mode: 'quest', channel: 'live', persona: 'ali', storyId: null });
  f.advance(15 * MINUTE); // second: 35 minutes old with no turn; theirs: 15
  f.text.sweep();
  assert.deepEqual(f.ended, [first, second]);
  assert.equal(f.store.sessionById(second).endReason, 'idle');
  assert.equal(f.store.sessionById(theirs).endedAt, null);
  assert.equal(f.store.sessionById(call).endedAt, null);

  f.text.endFor(li.id, 'page_closed');
  assert.deepEqual(f.ended, [first, second, theirs]);
  assert.equal(f.store.sessionById(call).endedAt, null, 'a live call is not a text session');
  f.text.endFor(li.id, 'page_closed'); // nothing open
  assert.deepEqual(f.ended.length, 3);

  // endOne ends one session, only for its own person, only a text session, only once
  const mine = f.text.sessionFor(f.user);
  assert.equal(f.text.endOne(li.id, mine, 'page_closed'), false);
  assert.equal(f.text.endOne(f.user.id, call, 'page_closed'), false);
  assert.equal(f.text.endOne(f.user.id, 'made-up', 'page_closed'), false);
  assert.equal(f.store.sessionById(mine).endedAt, null);
  assert.equal(f.text.endOne(f.user.id, mine, 'page_closed'), true);
  assert.equal(f.text.endOne(f.user.id, mine, 'page_closed'), false);
  assert.deepEqual([f.store.sessionById(mine).endReason, f.ended.at(-1), f.ended.length], ['page_closed', mine, 4]);
});

test('a text session is only ever written by its own person, and both turns are saved together or not at all', () => {
  const f = fresh();
  const mine = f.text.sessionFor(f.user);
  const li = f.store.createUser({ email: 'li@example.com', passwordHash: 'scrypt$fake', role: 'user' });
  assert.throws(() => f.text.record(mine, { userId: li.id, userText: 'x', rawReply: 'y' }), /not_owner/);
  assert.throws(() => f.text.record('made-up', { userId: f.user.id, userText: 'x', rawReply: 'y' }), /not_owner/);
  const call = f.store.openSession({ userId: f.user.id, mode: 'quest', channel: 'live', persona: 'ali', storyId: null });
  assert.throws(() => f.text.record(call, { userId: f.user.id, userText: 'x', rawReply: 'y' }), /not_owner/);
  assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM turns').get().n, 0);

  // a reply that is only markers saves the person's line and the state, and no empty turn
  f.text.record(mine, { userId: f.user.id, userText: 'hello', rawReply: '@@EMO warm\n@@STATE {"step":3}' });
  assert.deepEqual(lines(f.store, mine), ['user: hello']);
  assert.equal(f.store.currentStory(f.user.id, 'quest').state.step, 3);

  // the session ended while the reply was being written (the page closed): the turns go to a new session, not into the ended one
  f.text.endFor(f.user.id, 'page_closed');
  const next = f.text.record(mine, { userId: f.user.id, userText: 'late', rawReply: 'Here.' });
  assert.notEqual(next, mine);
  assert.deepEqual(lines(f.store, mine), ['user: hello']);
  assert.deepEqual(lines(f.store, next), ['user: late', 'assistant: Here.']);

  // free chat has its own story
  const free = f.text.sessionFor(f.user, { mode: 'free' });
  assert.notEqual(free, next);
  assert.equal(f.store.sessionById(next).endReason, 'mode_switch');
  assert.equal(f.store.sessionById(free).storyId, f.store.currentStory(f.user.id, 'free').id);

  // an account that is gone: no_user, and nothing half-saved
  f.store.deleteUser(f.user.id);
  assert.throws(() => f.text.record(free, { userId: f.user.id, userText: 'x', rawReply: 'y' }), /not_owner|no_user/);
  assert.throws(() => f.text.sessionFor(f.user), /no_user/);
  assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM turns').get().n, 0);
});
