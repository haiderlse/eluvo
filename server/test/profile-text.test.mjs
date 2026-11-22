// With accounts on there is no typed chat outside a call: /api/chat answers 410 "gone", and the code that
// saved typed chat (text sessions, their idle sweep, the page-close beacon) is removed. A person types to Kim
// inside a call, where the line is saved with the call (profile-live.test.mjs). With accounts off /api/chat
// is as it was (auth-routes.test.mjs, ws.test.mjs).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb } from '../profile/db.mjs';
import { createStore } from '../profile/store.mjs';
import { startServer, api, goodSignup, cookieOf } from './helpers/spawn-server.mjs';

const FAKE_CLAUDE = fileURLToPath(new URL('./fakes/fake-claude.mjs', import.meta.url));
const SETUP = 'setup-token-0123456789abcdef';
const read = (file) => fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');

const cleanups = [];
after(async () => { for (const fn of cleanups.reverse()) await fn(); });

test('with accounts on, /api/chat answers 410 gone with a plain message: no model is asked and nothing is saved', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'eluvo-text-'));
  const marks = path.join(tmp, 'claude-started');
  // both brains are there to be used: the owner's Claude Code and an API key
  const s = await startServer({ OWNER_EMAIL: 'owner@example.com', OWNER_SETUP_TOKEN: SETUP, TMPDIR: tmp, CLAUDE_BIN: process.execPath, CLAUDE_ARGS_PREFIX: FAKE_CLAUDE, FAKE_CLAUDE_MARK_FILE: marks, ANTHROPIC_API_KEY: 'sk-ant-never-used', ANTHROPIC_BASE_URL: 'http://127.0.0.1:9' });
  cleanups.push(async () => { await s.stop(); fs.rmSync(tmp, { recursive: true, force: true }); });
  const db = openDb(path.join(s.dataDir, 'cquest.db'));
  cleanups.push(() => db.close());
  const store = createStore(db);
  const join = async (overrides) => cookieOf(await api(s.base, '/api/auth/signup', { method: 'POST', body: goodSignup(overrides) }));
  const chat = (cookie, opts = {}) => api(s.base, '/api/chat', { method: 'POST', cookie, body: { turns: [{ role: 'user', content: 'I feel stuck' }], state: {} }, ...opts });
  const owner = await join({ email: 'owner@example.com', setup_token: SETUP });
  const sam = await join();
  for (const cookie of [owner, sam]) {
    const r = await chat(cookie);
    assert.equal(r.status, 410);
    assert.equal(r.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await r.json(), { error: 'gone', message: 'Typing to Kim happens inside a call now. Call Kim and type there.' });
  }
  // as for every route here: signed in, and from this site's own page
  assert.deepEqual([(await chat(undefined)).status, (await chat(sam, { origin: 'https://evil.example' })).status], [401, 403]);
  for (const email of ['owner@example.com', 'sam@example.com']) assert.deepEqual(store.sessionsOf(store.userByEmail(email).id), [], email);
  assert.ok(!fs.existsSync(marks), 'Claude Code was never started');
  // the page-close beacon's route went with it
  const end = await api(s.base, '/api/session/end', { method: 'POST', cookie: sam, body: { sessionId: '00000000-0000-4000-8000-000000000000' } });
  assert.deepEqual([end.status, (await end.json()).error], [404, 'not_found']);
  // /api/health still says whether Kim could answer this person at all (in a call): the owner yes, and before
  // sign-in yes (so the page gets as far as asking who it is)
  const health = async (c) => (await (await api(s.base, '/api/health', { cookie: c })).json()).chat;
  assert.deepEqual([await health(undefined), await health(owner), await health(sam)], [true, true, true]);
});

test('the typed-chat code is gone: no text sessions, no idle sweep for them, no end route, no "end" limit', () => {
  assert.ok(!fs.existsSync(new URL('../profile/text-sessions.mjs', import.meta.url)));
  for (const file of ['server.mjs', 'accounts-wiring.mjs', 'profile/routes.mjs']) {
    assert.doesNotMatch(read(file), /userChat|textSessions|text-sessions|\/api\/session\/end|idle sweep/, file);
  }
  assert.doesNotMatch(/const PER_WINDOW = \{[^}]*\}/.exec(read('server.mjs'))[0], /\bend:/);
  // what was already saved keeps its shape: the column for typed lines (migration 003) stays, a live call uses it
  assert.ok(fs.existsSync(new URL('../profile/migrations/003-typed-turns.sql', import.meta.url)));
});
