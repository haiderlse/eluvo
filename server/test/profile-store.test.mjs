import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { openDb, checkpoint } from '../profile/db.mjs';
import { createStore } from '../profile/store.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const USER_TABLES = ['consents', 'profile_fields', 'profile_records', 'stories', 'sessions', 'turns', 'auth_tokens', 'files'];

function fresh() {
  const db = openDb(':memory:');
  let t = Date.parse('2026-11-20T00:00:00.000Z');
  let n = 0;
  const clock = { advance: (ms) => { t += ms; } };
  const store = createStore(db, { now: () => (t += 1000), uuid: () => `id-${String((n += 1)).padStart(4, '0')}` });
  return { db, store, clock };
}
const count = (db, table, where = '', ...args) => db.prepare(`SELECT COUNT(*) AS n FROM ${table} ${where}`).get(...args).n;
const person = (store, email = 'sam@example.com') => store.createUser({ email, passwordHash: 'scrypt$fake', role: 'user' });

const MIGRATIONS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]; // every migration, in order

test('openDb makes the file 0600 and the folder 0700, and migrates once', (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cquest-db-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const dir = path.join(tmp, 'data', 'inner');
  const file = path.join(dir, 'cquest.db');
  const db = openDb(file);
  assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  assert.equal(fs.statSync(dir).mode & 0o777, 0o700);
  assert.equal(fs.statSync(path.dirname(dir)).mode & 0o777, 0o700);
  assert.equal(db.prepare('PRAGMA foreign_keys').get().foreign_keys, 1);
  assert.equal(db.prepare('PRAGMA journal_mode').get().journal_mode, 'wal');
  assert.equal(db.prepare('PRAGMA busy_timeout').get().timeout, 2000);
  assert.deepEqual(db.prepare('SELECT version FROM schema_migrations').all().map((r) => r.version), MIGRATIONS);
  const store = createStore(db);
  const u = person(store);
  db.close();

  const again = openDb(file); // a second open keeps the data and does not run the migration again
  assert.deepEqual(again.prepare('SELECT version FROM schema_migrations').all().map((r) => r.version), MIGRATIONS);
  assert.equal(createStore(again).userById(u.id).email, 'sam@example.com');
  for (const name of fs.readdirSync(dir)) assert.equal(fs.statSync(path.join(dir, name)).mode & 0o077, 0, `${name} is private`);
  again.close();

  const tables = openDb(':memory:').prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all().map((r) => r.name);
  assert.deepEqual(tables, ['access_log', 'auth_tokens', 'consents', 'deletions', 'extractions', 'files', 'journey_areas', 'profile_fields', 'profile_records', 'schema_migrations', 'sessions', 'stories', 'suppressed', 'turns', 'users']);
});

test('users, consents (latest per kind, history kept), fields and records round-trip', () => {
  const { db, store } = fresh();
  const u = store.createUser({ email: 'sam@example.com', passwordHash: 'scrypt$fake', role: 'user' });
  assert.deepEqual(u, { id: 'id-0001', email: 'sam@example.com', role: 'user', stage: 1, createdAt: '2026-11-20T00:00:01.000Z', lastActiveAt: '2026-11-20T00:00:01.000Z' });
  assert.deepEqual(store.userById(u.id), u);
  assert.deepEqual(store.userByEmail('sam@example.com'), u);
  assert.equal(store.userByEmail('Sam@example.com'), null); // stored as given; callers normalise
  assert.equal(store.userById('nope'), null);
  assert.equal(store.passwordHashOf(u.id), 'scrypt$fake');
  assert.equal(store.passwordHashOf('nope'), null);
  assert.throws(() => person(store), /email_taken/);
  const li = store.createUser({ email: 'li@example.com', passwordHash: null, role: 'owner' });
  assert.equal(store.passwordHashOf(li.id), null);
  assert.equal(li.role, 'owner');
  assert.throws(() => store.createUser({ email: 'x@example.com', passwordHash: null, role: 'king' }));
  store.setPassword(u.id, 'scrypt$new');
  assert.equal(store.passwordHashOf(u.id), 'scrypt$new');
  store.touchUser(u.id);
  store.setStage(u.id, 3);
  const after = store.userById(u.id);
  assert.equal(after.stage, 3);
  assert.ok(after.lastActiveAt > u.lastActiveAt);
  assert.deepEqual(store.listUsers().map((x) => x.email), ['sam@example.com', 'li@example.com']);
  assert.ok(!('passwordHash' in after) && !JSON.stringify(store.listUsers()).includes('scrypt'));

  assert.deepEqual(store.consentsOf(u.id), {});
  store.setConsent(u.id, { kind: 'terms', value: 'Yes', version: 'v1' });
  store.setConsent(u.id, { kind: 'ai', value: 'Yes' });
  store.setConsent(u.id, { kind: 'guardian', value: 'Yes', detail: { name: 'Pat' } });
  store.setConsent(u.id, { kind: 'ai', value: 'No' });
  const consents = store.consentsOf(u.id);
  assert.deepEqual(Object.keys(consents).sort(), ['ai', 'guardian', 'terms']);
  assert.equal(consents.ai.value, 'No');
  assert.deepEqual(consents.terms, { value: 'Yes', version: 'v1', at: consents.terms.at, detail: null, textSha256: null });
  // the words that were agreed to: the hash of the notice text is kept with the consent, and is in the export
  store.setConsent(u.id, { kind: 'privacy', value: 'Yes', version: 'v1', textSha256: 'a'.repeat(64) });
  assert.equal(store.consentsOf(u.id).privacy.textSha256, 'a'.repeat(64));
  assert.deepEqual(store.exportUser(u.id).consents.filter((c) => c.kind === 'privacy').map((c) => [c.value, c.version, c.textSha256]), [['Yes', 'v1', 'a'.repeat(64)]]);
  assert.deepEqual(consents.guardian.detail, { name: 'Pat' });
  assert.match(consents.ai.at, /^2026-11-20T/);
  assert.equal(count(db, 'consents', 'WHERE user_id = ? AND kind = ?', u.id, 'ai'), 2); // history kept
  assert.deepEqual(store.consentsOf(li.id), {});

  assert.deepEqual(store.getFields(u.id), {});
  store.setField(u.id, 'first_name', 'Sam', { source: 'form' });
  store.setField(u.id, 'accessibility_prefs', ['Larger text', 'Read aloud'], { source: 'form' });
  store.setField(u.id, 'foundation_status', { Values: 'Drafted' }, { source: 'session', sessionId: 's-1' });
  store.setField(u.id, 'first_name', 'Sammy', { source: 'person' });
  const fields = store.getFields(u.id);
  assert.deepEqual(fields.first_name, { value: 'Sammy', source: 'person', sessionId: null, updatedAt: fields.first_name.updatedAt });
  assert.deepEqual(fields.accessibility_prefs.value, ['Larger text', 'Read aloud']);
  assert.deepEqual(fields.foundation_status, { value: { Values: 'Drafted' }, source: 'session', sessionId: 's-1', updatedAt: fields.foundation_status.updatedAt });
  store.clearField(u.id, 'first_name');
  assert.deepEqual(Object.keys(store.getFields(u.id)).sort(), ['accessibility_prefs', 'foundation_status']);
  assert.throws(() => store.setField(u.id, 'first_name', 'Sam', { source: 'guess' }));
  assert.deepEqual(store.getFields(li.id), {});

  const taskId = store.addRecord(u.id, 'tasks', { type: 'Small action', description: 'Ask one question' }, { source: 'session', sessionId: 's-1' });
  const jobId = store.addRecord(u.id, 'work_history', { role: 'Barista' }, { source: 'upload', sessionId: null });
  assert.notEqual(taskId, jobId);
  assert.deepEqual(store.recordsOf(u.id).map((r) => r.type), ['tasks', 'work_history']);
  const [task] = store.recordsOf(u.id, 'tasks');
  assert.deepEqual(task, { id: taskId, type: 'tasks', data: { type: 'Small action', description: 'Ask one question' }, source: 'session', sessionId: 's-1', updatedAt: task.updatedAt });
  assert.equal(store.updateRecord(u.id, taskId, { type: 'Small action', description: 'Ask one question', status: 'done' }, { source: 'person' }), true);
  const [edited] = store.recordsOf(u.id, 'tasks');
  assert.deepEqual([edited.data.status, edited.source, edited.sessionId], ['done', 'person', 's-1']);
  assert.ok(edited.updatedAt > task.updatedAt);
  // another person can neither change nor delete it
  assert.equal(store.updateRecord(li.id, taskId, { type: 'Small action' }, { source: 'person' }), false);
  assert.equal(store.deleteRecord(li.id, taskId), false);
  assert.equal(store.recordsOf(u.id, 'tasks')[0].data.status, 'done');
  assert.deepEqual(store.recordsOf(li.id), []);
  assert.equal(store.deleteRecord(u.id, taskId), true);
  assert.deepEqual(store.recordsOf(u.id).map((r) => r.id), [jobId]);
});

test('turns are numbered per session and kept in order; storyTurns spans a story\'s sessions only', () => {
  const { store } = fresh();
  const u = person(store);
  const other = person(store, 'li@example.com');
  const quest = store.currentStory(u.id, 'quest');
  assert.deepEqual(quest, { id: quest.id, kind: 'quest', state: {}, startedAt: quest.startedAt });
  assert.deepEqual(store.currentStory(u.id, 'quest'), quest); // the same open story, not a second one
  const free = store.currentStory(u.id, 'free');
  assert.notEqual(free.id, quest.id);

  const a = store.openSession({ userId: u.id, mode: 'quest', channel: 'live', persona: 'ali', storyId: quest.id });
  const b = store.openSession({ userId: u.id, mode: 'quest', channel: 'text', persona: 'kim', storyId: quest.id });
  const f = store.openSession({ userId: u.id, mode: 'free', channel: 'live', persona: 'ali', storyId: free.id });
  const theirs = store.openSession({ userId: other.id, mode: 'quest', channel: 'live', persona: 'ali', storyId: store.currentStory(other.id, 'quest').id });
  assert.equal(store.addTurn(a, 'user', 'one'), 0);
  assert.equal(store.addTurn(a, 'assistant', 'two'), 1);
  assert.equal(store.addTurn(f, 'user', 'free one'), 0);
  assert.equal(store.addTurn(b, 'user', 'three'), 0);
  assert.equal(store.addTurn(theirs, 'user', 'not mine'), 0);
  assert.equal(store.addTurn(a, 'user', 'late one'), 2);
  assert.equal(store.addTurn(b, 'assistant', 'four'), 1);
  assert.throws(() => store.addTurn(a, 'system', 'x'));

  assert.deepEqual(store.turnsOf(a).map((t) => [t.index, t.role, t.text]), [[0, 'user', 'one'], [1, 'assistant', 'two'], [2, 'user', 'late one']]);
  assert.match(store.turnsOf(a)[0].createdAt, /^2026-11-20T/);
  assert.deepEqual(store.turnsOf('nope'), []);
  assert.deepEqual(store.storyTurns(quest.id), [
    { role: 'user', content: 'one' }, { role: 'assistant', content: 'two' }, { role: 'user', content: 'three' },
    { role: 'user', content: 'late one' }, { role: 'assistant', content: 'four' },
  ]);
  assert.deepEqual(store.storyTurns(quest.id, 2), [{ role: 'user', content: 'late one' }, { role: 'assistant', content: 'four' }]); // the latest, oldest first
  assert.deepEqual(store.storyTurns(free.id), [{ role: 'user', content: 'free one' }]);

  store.saveStoryState(quest.id, { step: 3, voice: 'Doubter' });
  assert.deepEqual(store.currentStory(u.id, 'quest').state, { step: 3, voice: 'Doubter' });
  store.setSessionState(a, { step: 3 });
  const session = store.sessionById(a);
  assert.deepEqual(session, {
    id: a, userId: u.id, storyId: quest.id, mode: 'quest', channel: 'live', persona: 'ali', state: { step: 3 },
    startedAt: session.startedAt, endedAt: null, endReason: null, summaryStatus: 'pending', attempts: 0, lastError: null,
  });
  assert.equal(store.sessionById('nope'), null);
  assert.deepEqual(store.sessionsOf(u.id).map((s) => s.id), [a, b, f]);
  assert.deepEqual(store.openSessions().map((s) => s.id), [a, b, f, theirs]);
  assert.deepEqual(store.openSessions({ channel: 'text' }).map((s) => s.id), [b]);
  store.endSession(a, 'ended');
  assert.deepEqual(store.openSessions({ channel: 'live' }).map((s) => s.id), [f, theirs]);
  assert.throws(() => store.openSession({ userId: u.id, mode: 'chat', channel: 'live', persona: 'ali', storyId: quest.id }));
  assert.throws(() => store.openSession({ userId: u.id, mode: 'quest', channel: 'fax', persona: 'ali', storyId: quest.id }));
});

test('closeStory starts a fresh story: old turns stay in the DB but not in storyTurns', () => {
  const { db, store } = fresh();
  const u = person(store);
  const first = store.currentStory(u.id, 'quest');
  const free = store.currentStory(u.id, 'free');
  const s = store.openSession({ userId: u.id, mode: 'quest', channel: 'text', persona: 'ali', storyId: first.id });
  store.addTurn(s, 'user', 'hello');
  store.saveStoryState(first.id, { step: 2 });
  store.closeStory(u.id, 'quest');
  const second = store.currentStory(u.id, 'quest');
  assert.notEqual(second.id, first.id);
  assert.deepEqual(second.state, {});
  assert.deepEqual(store.storyTurns(second.id), []);
  assert.equal(store.turnsOf(s).length, 1);
  assert.equal(count(db, 'stories', 'WHERE user_id = ? AND closed_at IS NOT NULL', u.id), 1);
  assert.equal(store.currentStory(u.id, 'free').id, free.id); // the other kind is untouched
  store.closeStory(u.id, 'quest');
  store.closeStory(u.id, 'quest'); // nothing open: a no-op
  assert.equal(count(db, 'stories', 'WHERE user_id = ?', u.id), 3);
  assert.throws(() => store.currentStory(u.id, 'saga'));
});

test('summaryQueue: ended pending sessions, and failed ones under 3 attempts', () => {
  const { store } = fresh();
  const u = person(store);
  const story = store.currentStory(u.id, 'quest');
  const open = () => store.openSession({ userId: u.id, mode: 'quest', channel: 'live', persona: 'ali', storyId: story.id });
  const [still, ended, done, failing, dead] = [open(), open(), open(), open(), open()];
  for (const id of [ended, done, failing, dead]) store.endSession(id, 'ended');
  assert.deepEqual(store.summaryQueue(), [ended, done, failing, dead]);
  assert.ok(!store.summaryQueue().includes(still)); // still open

  const before = store.sessionById(ended);
  store.endSession(ended, 'dropped'); // already ended: a no-op
  assert.deepEqual(store.sessionById(ended), before);
  assert.equal(before.endReason, 'ended');

  store.markSummary(done, 'done');
  store.markSummary(failing, 'failed', { error: 'bad_output' });
  for (let i = 0; i < 3; i += 1) store.markSummary(dead, 'failed', { error: 'timeout' });
  assert.deepEqual(store.summaryQueue(), [ended, failing]);
  assert.deepEqual([store.sessionById(failing).summaryStatus, store.sessionById(failing).attempts, store.sessionById(failing).lastError], ['failed', 1, 'bad_output']);
  assert.equal(store.sessionById(dead).attempts, 3);
  assert.equal(store.sessionById(done).attempts, 0);
  store.markSummary(failing, 'done');
  assert.deepEqual([store.sessionById(failing).summaryStatus, store.sessionById(failing).lastError], ['done', null]);
  store.markSummary(dead, 'pending', { attempts: 0 }); // the owner's "re-run"
  assert.deepEqual(store.summaryQueue(), [ended, dead]);
  // a try is counted when it begins; a failure of that try is not counted twice
  store.beginSummary(ended);
  assert.deepEqual([store.sessionById(ended).summaryStatus, store.sessionById(ended).attempts], ['pending', 1]);
  store.markSummary(ended, 'failed', { error: 'model_failed', counted: true });
  assert.deepEqual([store.sessionById(ended).summaryStatus, store.sessionById(ended).attempts], ['failed', 1]);
  // one that began three times and never came back is not in the queue any more: it is stranded
  store.markSummary(ended, 'pending', { attempts: 0 });
  for (let i = 0; i < 3; i += 1) store.beginSummary(ended);
  assert.deepEqual([store.summaryQueue(), store.summaryQueueOf(u.id), store.summaryStranded()], [[dead], [dead], [ended]]);
  assert.throws(() => store.markSummary(ended, 'maybe'));
});

test('auth tokens, files and the access log', () => {
  const { store } = fresh();
  const u = person(store);
  const owner = store.createUser({ email: 'owner@example.com', passwordHash: null, role: 'owner' });
  store.addToken({ userId: u.id, hash: 'h1', kind: 'session', expiresAt: '2026-12-20T00:00:00.000Z' });
  store.addToken({ userId: u.id, hash: 'h2', kind: 'reset', expiresAt: '2026-11-21T00:00:00.000Z' });
  store.addToken({ userId: owner.id, hash: 'h3', kind: 'session', expiresAt: '2026-12-20T00:00:00.000Z' });
  assert.deepEqual(store.tokenByHash('h1'), { userId: u.id, kind: 'session', expiresAt: '2026-12-20T00:00:00.000Z' });
  assert.equal(store.tokenByHash('nope'), null);
  store.extendToken('h1', '2026-12-25T00:00:00.000Z');
  assert.equal(store.tokenByHash('h1').expiresAt, '2026-12-25T00:00:00.000Z');
  store.deleteTokensOf(u.id, 'reset');
  assert.equal(store.tokenByHash('h2'), null);
  assert.ok(store.tokenByHash('h1'));
  store.addToken({ userId: u.id, hash: 'h4', kind: 'reset', expiresAt: '2026-11-21T00:00:00.000Z' });
  store.deleteTokensOf(u.id);
  assert.equal(store.tokenByHash('h1'), null);
  assert.equal(store.tokenByHash('h4'), null);
  assert.ok(store.tokenByHash('h3'));
  store.deleteToken('h3');
  assert.equal(store.tokenByHash('h3'), null);
  assert.throws(() => store.addToken({ userId: u.id, hash: 'h5', kind: 'api', expiresAt: 'x' }));

  const fileId = store.addFile(u.id, { kind: 'cv', name: 'cv.pdf', mime: 'application/pdf', size: 1234, path: '/data/files/u/abc' });
  const file = store.fileById(fileId);
  assert.deepEqual(file, { id: fileId, userId: u.id, kind: 'cv', name: 'cv.pdf', mime: 'application/pdf', size: 1234, path: '/data/files/u/abc', createdAt: file.createdAt });
  assert.deepEqual(store.filesOf(u.id), [file]);
  assert.deepEqual(store.filesOf(owner.id), []);
  store.deleteFile(fileId);
  assert.equal(store.fileById(fileId), null);

  store.logAccess({ actorId: owner.id, action: 'view_transcript', targetUserId: u.id, sessionId: 's-9' });
  store.logAccess({ actorId: owner.id, action: 'download_file', targetUserId: u.id });
  const log = store.accessLog(10);
  assert.deepEqual(log.map((r) => r.action), ['download_file', 'view_transcript']); // newest first
  assert.deepEqual(log[1], { actorId: owner.id, action: 'view_transcript', targetUserId: u.id, sessionId: 's-9', at: log[1].at });
  assert.equal(log[0].sessionId, null);
  assert.equal(store.accessLog(1).length, 1);
});

function seed(store, email) {
  const u = store.createUser({ email, passwordHash: 'scrypt$secret-hash', role: 'user' });
  store.setConsent(u.id, { kind: 'terms', value: 'Yes', version: 'v1' });
  store.setConsent(u.id, { kind: 'ai', value: 'Yes' });
  store.setField(u.id, 'first_name', email.split('@')[0], { source: 'form' });
  store.addRecord(u.id, 'tasks', { type: 'Small action', description: `task of ${email}` }, { source: 'session', sessionId: null });
  const story = store.currentStory(u.id, 'quest');
  const sessionId = store.openSession({ userId: u.id, mode: 'quest', channel: 'live', persona: 'ali', storyId: story.id });
  store.addTurn(sessionId, 'user', `hello from ${email}`);
  store.addTurn(sessionId, 'assistant', `hi ${email}`);
  store.addToken({ userId: u.id, hash: `token-hash-${email}`, kind: 'session', expiresAt: '2026-12-20T00:00:00.000Z' });
  store.addFile(u.id, { kind: 'cv', name: 'cv.pdf', mime: 'application/pdf', size: 10, path: `/secret/path/${email}` });
  return { u, sessionId, story };
}

test('exportUser holds every row of that user and nothing of another user, and no password hash', () => {
  const { store } = fresh();
  const { u, sessionId, story } = seed(store, 'sam@example.com');
  seed(store, 'li@example.com');
  store.endSession(sessionId, 'ended');
  const out = store.exportUser(u.id);
  assert.deepEqual(Object.keys(out), ['user', 'consents', 'fields', 'records', 'stories', 'sessions', 'files', 'cleared', 'journey']);
  assert.deepEqual(out.user, store.userById(u.id));
  assert.deepEqual(out.consents.map((c) => [c.kind, c.value, c.version]), [['terms', 'Yes', 'v1'], ['ai', 'Yes', null]]);
  assert.equal(out.fields.first_name.value, 'sam');
  assert.deepEqual(out.records.map((r) => r.data.description), ['task of sam@example.com']);
  assert.deepEqual(out.stories.map((s) => [s.id, s.kind, s.closedAt]), [[story.id, 'quest', null]]);
  assert.equal(out.sessions.length, 1);
  assert.equal(out.sessions[0].endReason, 'ended');
  assert.deepEqual(out.sessions[0].turns.map((t) => t.text), ['hello from sam@example.com', 'hi sam@example.com']);
  assert.deepEqual(out.files.map((f) => [f.kind, f.name, f.size]), [['cv', 'cv.pdf', 10]]);
  const text = JSON.stringify(out);
  for (const leak of ['li@example.com', 'secret-hash', 'token-hash', '/secret/path']) assert.ok(!text.includes(leak), leak);
  assert.equal(store.exportUser('nope'), null);
});

test('deleteUser removes every linked row in one go and keeps a content-free deletion row', () => {
  const { db, store } = fresh();
  const { u } = seed(store, 'sam@example.com');
  const { u: other } = seed(store, 'li@example.com');
  const owner = store.createUser({ email: 'owner@example.com', passwordHash: null, role: 'owner' });
  store.logAccess({ actorId: owner.id, action: 'view_transcript', targetUserId: u.id, sessionId: 's' });
  store.logAccess({ actorId: owner.id, action: 'view_transcript', targetUserId: other.id, sessionId: 's' });
  for (const table of USER_TABLES) assert.ok(count(db, table, 'WHERE user_id = ?', u.id) > 0, `${table} is seeded`);

  store.deleteUser(u.id);
  assert.equal(store.userById(u.id), null);
  assert.equal(store.userByEmail('sam@example.com'), null);
  for (const table of USER_TABLES) assert.equal(count(db, table, 'WHERE user_id = ?', u.id), 0, table);
  assert.equal(count(db, 'access_log', 'WHERE target_user_id = ? OR actor_id = ?', u.id, u.id), 0, 'the log no longer names the person');
  for (const table of USER_TABLES) assert.ok(count(db, table, 'WHERE user_id = ?', other.id) > 0, `${table} of the other person is kept`);
  // M-1: the log itself survives. That the owner looked, and when, stays; whose data it was is blanked.
  assert.deepEqual(store.accessLog(10).map((e) => [e.actorId, e.action, e.targetUserId]).reverse(), [[owner.id, 'view_transcript', null], [owner.id, 'view_transcript', other.id]]);

  const rows = db.prepare('SELECT * FROM deletions').all();
  assert.equal(rows.length, 1);
  assert.deepEqual(Object.keys(rows[0]).sort(), ['at', 'id']);
  assert.match(rows[0].at, /^2026-11-20T\d\d:\d\d:\d\d\.\d{3}Z$/);
  assert.ok(!JSON.stringify(rows).includes(u.id));
  const everything = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all()
    .map((t) => JSON.stringify(db.prepare(`SELECT * FROM ${t.name}`).all())).join('\n');
  assert.ok(!everything.includes(u.id) && !everything.includes('sam@example.com'));

  store.deleteUser(u.id); // already gone: nothing more is written
  assert.equal(count(db, 'deletions'), 1);
  person(store, 'sam@example.com'); // the email can sign up again
});

test('a write for a deleted user throws no_user', () => {
  const { db, store } = fresh();
  const { u, sessionId, story } = seed(store, 'sam@example.com');
  const recordId = store.recordsOf(u.id)[0].id;
  store.deleteUser(u.id);
  assert.throws(() => store.addTurn(sessionId, 'user', 'hi'), /no_user/);
  const writes = [
    () => store.setField(u.id, 'first_name', 'Sam', { source: 'session' }),
    () => store.addRecord(u.id, 'tasks', { type: 'Small action' }, { source: 'session', sessionId }),
    () => store.setConsent(u.id, { kind: 'ai', value: 'Yes' }),
    () => store.currentStory(u.id, 'quest'),
    () => store.openSession({ userId: u.id, mode: 'quest', channel: 'live', persona: 'ali', storyId: story.id }),
    () => store.setSessionState(sessionId, { step: 2 }),
    () => store.saveStoryState(story.id, { step: 2 }),
    () => store.addToken({ userId: u.id, hash: 'h', kind: 'session', expiresAt: 'x' }),
    () => store.addFile(u.id, { kind: 'cv', name: 'a', mime: 'b', size: 1, path: 'c' }),
    () => store.setPassword(u.id, 'x'),
    () => store.touchUser(u.id),
    () => store.setStage(u.id, 2),
  ];
  for (const write of writes) assert.throws(write, (e) => e.message === 'no_user', String(write));
  // these stay quiet: there is nothing to end, mark or change
  store.endSession(sessionId, 'dropped');
  store.markSummary(sessionId, 'done');
  store.clearField(u.id, 'first_name');
  store.closeStory(u.id, 'quest');
  assert.equal(store.updateRecord(u.id, recordId, { type: 'Small action' }, { source: 'session' }), false);
  for (const table of USER_TABLES) assert.equal(count(db, table, 'WHERE user_id = ?', u.id), 0, table);
});

test('transaction: all of it is saved or none of it, and transactions nest', () => {
  const { store } = fresh();
  const u = person(store);
  assert.throws(() => store.transaction(() => {
    store.setField(u.id, 'first_name', 'Sam', { source: 'session' });
    store.addRecord(u.id, 'tasks', { type: 'Small action' }, { source: 'session', sessionId: null });
    throw new Error('boom');
  }), /boom/);
  assert.deepEqual(store.getFields(u.id), {});
  assert.deepEqual(store.recordsOf(u.id), []);
  const result = store.transaction(() => {
    store.setField(u.id, 'first_name', 'Sam', { source: 'session' });
    assert.throws(() => store.transaction(() => {
      store.setField(u.id, 'purpose', 'x', { source: 'session' });
      throw new Error('inner');
    }), /inner/);
    return store.transaction(() => store.addRecord(u.id, 'tasks', { type: 'Small action' }, { source: 'session', sessionId: null }));
  });
  assert.equal(typeof result, 'string');
  assert.deepEqual(Object.keys(store.getFields(u.id)), ['first_name']); // the inner failure undid only itself
  assert.equal(store.recordsOf(u.id).length, 1);
});

test('queries are parameterised: text that looks like SQL is stored as text', () => {
  const { db, store } = fresh();
  const nasty = "x'); DROP TABLE users; --";
  const u = person(store, nasty);
  assert.equal(store.userByEmail(nasty).id, u.id);
  store.setField(u.id, nasty, nasty, { source: 'person' });
  const sessionId = store.openSession({ userId: u.id, mode: 'quest', channel: 'text', persona: nasty, storyId: store.currentStory(u.id, 'quest').id });
  store.addTurn(sessionId, 'user', nasty);
  assert.equal(store.getFields(u.id)[nasty].value, nasty);
  assert.equal(store.turnsOf(sessionId)[0].text, nasty);
  assert.equal(count(db, 'users'), 1);
});

test('loading node:sqlite prints no warning', () => {
  const r = spawnSync(process.execPath, ['-e', "import('./server/profile/db.mjs').then(m => m.openDb(':memory:'))"], { cwd: root, encoding: 'utf8' });
  assert.equal(r.status, 0);
  assert.equal(r.stderr, '');
  // other warnings still get through
  const other = spawnSync(process.execPath, ['-e', "import('./server/profile/db.mjs').then(() => process.emitWarning('still here'))"], { cwd: root, encoding: 'utf8' });
  assert.match(other.stderr, /still here/);
});

test('the data folder is ignored by git; Node 20 is the floor with accounts off, and 22.13 (node:sqlite) with accounts on', () => {
  assert.ok(fs.readFileSync(path.join(root, '.gitignore'), 'utf8').split('\n').includes('server/data/'));
  assert.equal(JSON.parse(fs.readFileSync(path.join(root, 'server', 'package.json'), 'utf8')).engines.node, '>=20');
  const start = fs.readFileSync(path.join(root, 'tools', 'start.mjs'), 'utf8');
  assert.match(start, /if \(major < 20\) stop\(`Eluvo needs Node\.js 20 or newer\./);
  // with accounts on (OWNER_EMAIL saved or in the environment) the start program stops an older Node before the server is started
  assert.match(start, /if \(has\("OWNER_EMAIL"\) && \(major < 22 \|\| \(major === 22 && minor < 13\)\)\) stop\(`Accounts need Node\.js 22\.13 or newer\./);
  assert.ok(start.indexOf('Accounts need Node.js 22.13') < start.indexOf('server.mjs'), 'before the server is loaded');
  const readme = fs.readFileSync(path.join(root, 'server', 'README.md'), 'utf8');
  assert.match(readme, /Node\.js 20 or newer with accounts off/);
  assert.match(readme, /Node\.js 22\.13 or newer with accounts on/);
});

test('a COMMIT that fails is rolled back and leaves the next transaction working', () => {
  const { db, store } = fresh();
  const u = person(store);
  // A deferred foreign key is only checked at COMMIT, so the callback succeeds and the COMMIT fails.
  db.exec('CREATE TABLE late_check (x TEXT REFERENCES users(id) DEFERRABLE INITIALLY DEFERRED)');
  assert.throws(() => store.transaction(() => {
    store.setField(u.id, 'purpose', 'x', { source: 'form' });
    db.prepare('INSERT INTO late_check VALUES (?)').run('nobody');
  }), /FOREIGN KEY constraint failed/); // the original error, not "no such savepoint"
  assert.equal(db.isTransaction, false, 'nothing is left open');
  assert.deepEqual(store.getFields(u.id), {}, 'the failed transaction saved nothing');
  assert.equal(store.transaction(() => store.transaction(() => 7)), 7); // the next ones work, nested too
  store.transaction(() => store.setField(u.id, 'purpose', 'y', { source: 'form' }));
  assert.equal(store.getFields(u.id).purpose.value, 'y');
  assert.equal(store.addTurn(store.openSession({ userId: u.id, mode: 'quest', channel: 'text' }), 'user', 'hi'), 0);
});

test('a transaction refuses an async callback and saves nothing from it', async () => {
  const { db, store } = fresh();
  const u = person(store);
  assert.throws(() => store.transaction(async () => {
    store.setField(u.id, 'purpose', 'x', { source: 'form' });
    throw new Error('late');
  }), /transaction must be synchronous/);
  assert.throws(() => store.transaction(() => store.transaction(() => Promise.resolve(1))), /transaction must be synchronous/);
  assert.throws(() => store.transaction(() => ({ then() {} })), /transaction must be synchronous/);
  await new Promise((resolve) => setImmediate(resolve)); // the late rejection must not surface as unhandled
  assert.equal(db.isTransaction, false);
  assert.deepEqual(store.getFields(u.id), {});
  assert.equal(store.transaction(() => 1), 1);
});

test('a session cannot be linked to another person\'s story, and storyTurns never crosses people', () => {
  const { db, store } = fresh();
  const u = person(store);
  const other = person(store, 'li@example.com');
  const mine = store.currentStory(u.id, 'quest');
  const theirs = store.currentStory(other.id, 'quest');
  assert.throws(() => store.openSession({ userId: u.id, mode: 'quest', channel: 'text', persona: 'ali', storyId: theirs.id }), /not_owner/);
  assert.equal(count(db, 'sessions'), 0);
  assert.throws(() => store.openSession({ userId: u.id, mode: 'quest', channel: 'text', storyId: 'no-such-story' }), /no_user/);
  const ok = store.openSession({ userId: u.id, mode: 'quest', channel: 'text', persona: 'ali', storyId: mine.id });
  store.addTurn(ok, 'user', 'mine');
  const loose = store.openSession({ userId: u.id, mode: 'free', channel: 'text' }); // no story is still allowed
  assert.equal(store.sessionById(loose).storyId, null);

  // A row linked the wrong way by any other route (an old bug, a hand edit) is still not read back.
  const theirSession = store.openSession({ userId: other.id, mode: 'quest', channel: 'text', storyId: theirs.id });
  store.addTurn(theirSession, 'user', 'theirs');
  db.prepare('UPDATE sessions SET story_id = ? WHERE id = ?').run(mine.id, theirSession);
  assert.deepEqual(store.storyTurns(mine.id), [{ role: 'user', content: 'mine' }]);
  assert.deepEqual(store.storyTurns(theirs.id), []);
});

test('openDb makes an existing data folder private too', (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cquest-db-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const dir = path.join(tmp, 'data');
  fs.mkdirSync(dir);
  fs.chmodSync(dir, 0o755);
  openDb(path.join(dir, 'cquest.db')).close();
  assert.equal(fs.statSync(dir).mode & 0o777, 0o700);
});

const MINUTE = 60_000;

test('five wrong passwords lock an account for 15 minutes; a right one clears the count', () => {
  const { store } = fresh();
  const u = person(store);
  const other = person(store, 'li@example.com');
  let t = Date.parse('2026-11-20T10:00:00.000Z');
  assert.equal(store.loginLock(u.id, t), null);
  for (let i = 0; i < 4; i += 1) assert.equal(store.recordLoginFailure(u.id, t + i), null);
  assert.equal(store.loginLock(u.id, t), null);
  const until = store.recordLoginFailure(u.id, t + 5);
  assert.equal(until, new Date(t + 5 + 15 * MINUTE).toISOString()); // the fifth locks, and says until when
  assert.equal(store.loginLock(u.id, t + 6), until);
  assert.equal(store.loginLock(other.id, t + 6), null); // nobody else is affected
  assert.equal(store.recordLoginFailure(u.id, t + 10 * MINUTE), until); // more failures while locked do not extend it
  assert.equal(store.loginLock(u.id, t + 5 + 15 * MINUTE - 1), until);
  assert.equal(store.loginLock(u.id, t + 5 + 15 * MINUTE), null); // over on time

  t += 60 * MINUTE; // after the lock the count starts again from nothing
  for (let i = 0; i < 4; i += 1) store.recordLoginFailure(u.id, t + i);
  store.clearLoginFailures(u.id);
  for (let i = 0; i < 4; i += 1) assert.equal(store.recordLoginFailure(u.id, t + 10 + i), null);
  assert.equal(store.loginLock(u.id, t + 20), null); // the right password wiped the earlier four

  // failures spread over more than the window do not add up
  store.clearLoginFailures(u.id);
  for (let i = 0; i < 12; i += 1) assert.equal(store.recordLoginFailure(u.id, t + i * 4 * MINUTE), null, `failure ${i}`);
  // clearing also ends a lock (a password reset by the owner)
  store.clearLoginFailures(other.id);
  for (let i = 0; i < 5; i += 1) store.recordLoginFailure(other.id, t);
  assert.ok(store.loginLock(other.id, t));
  store.clearLoginFailures(other.id);
  assert.equal(store.loginLock(other.id, t), null);

  // an account that is not there: nothing is kept, nothing throws
  assert.equal(store.recordLoginFailure('nobody', t), null);
  assert.equal(store.loginLock('nobody', t), null);
  store.clearLoginFailures('nobody');
  // none of this is part of what the person, or the page, is shown
  assert.deepEqual(Object.keys(store.userById(u.id)).sort(), ['createdAt', 'email', 'id', 'lastActiveAt', 'role', 'stage']);
});

test('a lock is kept in the database: it survives a restart, and goes with the account', (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cquest-db-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const file = path.join(tmp, 'cquest.db');
  const at = Date.parse('2026-11-20T10:00:00.000Z');
  const db = openDb(file);
  const store = createStore(db);
  const u = person(store);
  for (let i = 0; i < 3; i += 1) store.recordLoginFailure(u.id, at);
  db.close();

  const again = openDb(file); // the server starts again
  const restarted = createStore(again);
  assert.equal(restarted.loginLock(u.id, at + 1), null);
  restarted.recordLoginFailure(u.id, at + 1);
  const until = restarted.recordLoginFailure(u.id, at + 2); // the three from before still count
  assert.ok(until);
  again.close();
  const third = openDb(file);
  assert.equal(createStore(third).loginLock(u.id, at + 3), until);
  createStore(third).deleteUser(u.id);
  assert.equal(createStore(third).loginLock(u.id, at + 3), null);
  third.close();
});

test('an async function is refused before the transaction begins: it never runs, so nothing is written late', async () => {
  const { db, store } = fresh();
  const u = person(store);
  let ran = false;
  const begun = [];
  const exec = db.exec.bind(db);
  db.exec = (text) => { begun.push(text); return exec(text); };
  assert.throws(() => store.transaction(async () => {
    ran = true;
    await null;
    store.setField(u.id, 'purpose', 'late write', { source: 'form' }); // would land after the COMMIT
  }), /transaction must be synchronous/);
  assert.equal(ran, false);
  assert.deepEqual(begun, [], 'no BEGIN was sent');
  // nested too, and the outer transaction is undone
  assert.throws(() => store.transaction(() => {
    store.setField(u.id, 'purpose', 'x', { source: 'form' });
    return store.transaction(async () => { ran = true; });
  }), /transaction must be synchronous/);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(ran, false);
  assert.equal(db.isTransaction, false);
  assert.deepEqual(store.getFields(u.id), {});
  assert.equal(store.transaction(() => 1), 1);
});

test('deleted rows are overwritten on disk: secure_delete is on', (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cquest-secure-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  for (const file of [':memory:', path.join(tmp, 'cquest.db')]) {
    const db = openDb(file);
    assert.equal(db.prepare('PRAGMA secure_delete').get().secure_delete, 1, file);
    db.close();
  }
});

test('migration 002 brings a version-1 database with people in it up to date, and loses nothing', (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cquest-migrate-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const file = path.join(tmp, 'cquest.db');
  // a database as migration 001 alone left it, with two people and their rows
  const { DatabaseSync } = process.getBuiltinModule('node:sqlite');
  const old = new DatabaseSync(file);
  old.exec('PRAGMA foreign_keys = ON');
  old.exec('CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL)');
  old.exec(fs.readFileSync(path.join(root, 'server/profile/migrations/001-init.sql'), 'utf8'));
  old.prepare('INSERT INTO schema_migrations (version, applied_at) VALUES (1, ?)').run('2026-11-20T00:00:00.000Z');
  const at = '2026-11-20T01:00:00.000Z';
  for (const [id, email, role] of [['u1', 'sam@example.com', 'user'], ['u2', 'owner@example.com', 'owner']]) {
    old.prepare('INSERT INTO users (id, email, password_hash, role, stage, created_at, last_active_at) VALUES (?, ?, ?, ?, 2, ?, ?)').run(id, email, 'scrypt$fake', role, at, at);
  }
  old.prepare("INSERT INTO profile_fields (user_id, field, value, source, updated_at) VALUES ('u1', 'first_name', '\"Sam\"', 'form', ?)").run(at);
  old.prepare("INSERT INTO consents (user_id, kind, value, version, at) VALUES ('u1', 'ai', 'Yes', 'v1', ?)").run(at);
  old.prepare("INSERT INTO stories (id, user_id, kind, started_at) VALUES ('st1', 'u1', 'quest', ?)").run(at);
  old.prepare("INSERT INTO sessions (id, user_id, story_id, mode, channel, started_at) VALUES ('s1', 'u1', 'st1', 'quest', 'text', ?)").run(at);
  old.prepare("INSERT INTO turns (session_id, idx, user_id, role, text, created_at) VALUES ('s1', 0, 'u1', 'user', 'hello', ?)").run(at);
  old.prepare("INSERT INTO auth_tokens (hash, user_id, kind, expires_at, created_at) VALUES ('h1', 'u1', 'session', '2027-01-01T00:00:00.000Z', ?)").run(at);
  assert.ok(!old.prepare('PRAGMA table_info(users)').all().some((c) => c.name === 'locked_until'));
  old.close();

  const db = openDb(file);
  assert.deepEqual(db.prepare('SELECT version FROM schema_migrations ORDER BY version').all().map((r) => r.version), MIGRATIONS);
  const store = createStore(db);
  assert.deepEqual(store.listUsers().map((u) => [u.id, u.email, u.role, u.stage, u.createdAt]), [['u1', 'sam@example.com', 'user', 2, at], ['u2', 'owner@example.com', 'owner', 2, at]]);
  assert.deepEqual(db.prepare('SELECT id, failed_count, first_failed_at, locked_until FROM users ORDER BY id').all().map((r) => ({ ...r })), [
    { id: 'u1', failed_count: 0, first_failed_at: null, locked_until: null }, { id: 'u2', failed_count: 0, first_failed_at: null, locked_until: null }]);
  assert.equal(store.passwordHashOf('u1'), 'scrypt$fake');
  assert.equal(store.getFields('u1').first_name.value, 'Sam');
  assert.equal(store.consentsOf('u1').ai.value, 'Yes');
  assert.deepEqual(store.turnsOf('s1').map((x) => [x.text, x.typed]), [['hello', false]], 'a line saved before migration 003 was not typed');
  assert.deepEqual(store.storyTurns('st1'), [{ role: 'user', content: 'hello' }]);
  assert.equal(store.tokenByHash('h1').userId, 'u1');
  assert.equal(store.ownerExists(), true);
  // and the new columns work for the people who were already there
  const now = Date.parse('2026-11-21T00:00:00.000Z');
  for (let i = 0; i < 5; i += 1) store.recordLoginFailure('u1', now);
  assert.ok(store.loginLock('u1', now));
  assert.equal(store.loginLock('u2', now), null);
  // opening it again changes nothing
  db.close();
  const again = openDb(file);
  assert.deepEqual(again.prepare('SELECT version FROM schema_migrations ORDER BY version').all().map((r) => r.version), MIGRATIONS);
  assert.ok(createStore(again).loginLock('u1', now));
  again.close();
});

test('the connection that saves live calls never checkpoints on its own; the main one folds the log back when asked', (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cquest-wal-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const file = path.join(tmp, 'cquest.db');
  const main = openDb(file);
  const live = openDb(file, { busyTimeoutMs: 50, autoCheckpoint: false });
  t.after(() => { live.close(); main.close(); });
  assert.equal(main.prepare('PRAGMA wal_autocheckpoint').get().wal_autocheckpoint, 1000);
  assert.equal(live.prepare('PRAGMA wal_autocheckpoint').get().wal_autocheckpoint, 0);
  const store = createStore(live);
  const u = person(store);
  const session = store.openSession({ userId: u.id, mode: 'quest', channel: 'live' });
  for (let i = 0; i < 400; i += 1) store.addTurn(session, 'user', 'x'.repeat(4000)); // far more than 1000 pages of log
  const walBytes = fs.statSync(`${file}-wal`).size;
  assert.ok(walBytes > 1000 * 4096, 'nothing was folded back while the live connection wrote');
  const done = checkpoint(main);
  assert.equal(done.busy, 0);
  assert.ok(done.log > 1000 && done.checkpointed === done.log, 'the main connection folds all of it back');
  assert.equal(createStore(main).turnsOf(session).length, 400);
});

test('M-1: the owner account cannot be deleted, and the access log outlives every account (the reviewer\'s probe)', () => {
  const { db, store: s } = fresh();
  const owner = s.createUser({ email: 'o@example.com', passwordHash: null, role: 'owner' });
  const a = s.createUser({ email: 'a@example.com', passwordHash: null, role: 'user' });
  const b = s.createUser({ email: 'b@example.com', passwordHash: null, role: 'user' });
  s.logAccess({ actorId: owner.id, action: 'view_transcript', targetUserId: a.id });
  s.logAccess({ actorId: owner.id, action: 'view_transcript', targetUserId: b.id });
  s.deleteUser(a.id);
  assert.equal(s.countAccessLog(), 2, 'after A deletes: both rows are still there');
  assert.throws(() => s.deleteUser(owner.id), /owner_cannot_delete/);
  assert.deepEqual([s.countAccessLog(), s.ownerExists(), s.userById(owner.id)?.role], [2, true, 'owner']);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM deletions').get().n, 1, 'only A\'s deletion was recorded');
  // even an actor's row going (it cannot from the routes) would leave the log: the columns are blanked, not cascaded
  db.prepare("UPDATE users SET role = 'user' WHERE id = ?").run(owner.id);
  s.deleteUser(owner.id);
  assert.deepEqual(s.accessLog(10).map((e) => [e.actorId, e.action, e.targetUserId]).reverse(), [[null, 'view_transcript', null], [null, 'view_transcript', b.id]]);
  assert.equal(db.prepare('PRAGMA foreign_key_check').all().length, 0);
});

test('M-1: migration 007 rebuilds the access log in place: every row, id and time is kept, and new ids carry on', (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cquest-migrate-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const file = path.join(tmp, 'cquest.db');
  const { DatabaseSync } = process.getBuiltinModule('node:sqlite');
  const old = new DatabaseSync(file);
  old.exec('PRAGMA foreign_keys = ON');
  old.exec('CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL)');
  for (const [version, name] of [[1, '001-init'], [2, '002-login-lock'], [3, '003-typed-turns'], [4, '004-consent-text'], [5, '005-linkedin-sub'], [6, '006-extractions']]) {
    old.exec(fs.readFileSync(path.join(root, `server/profile/migrations/${name}.sql`), 'utf8'));
    old.prepare('INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)').run(version, '2026-11-20T00:00:00.000Z');
  }
  const user = (id, role) => old.prepare("INSERT INTO users (id, email, role, created_at, last_active_at) VALUES (?, ?, ?, 'c', 'c')").run(id, `${id}@example.com`, role);
  user('own', 'owner');
  user('sam', 'user');
  const add = old.prepare('INSERT INTO access_log (actor_id, action, target_user_id, session_id, at) VALUES (?, ?, ?, ?, ?)');
  add.run('own', 'view_person', 'sam', null, '2026-11-20T01:00:00.000Z');
  add.run('own', 'view_transcript', 'sam', 'sess-1', '2026-11-20T02:00:00.000Z');
  add.run('own', 'list_people', null, null, '2026-11-20T03:00:00.000Z');
  old.prepare('DELETE FROM access_log WHERE id = 2').run(); // a gap in the ids, to show they are kept as they are
  add.run('own', 'download_file', 'sam', null, '2026-11-20T04:00:00.000Z');
  const before = old.prepare('SELECT * FROM access_log ORDER BY id').all();
  old.close();

  const db = openDb(file);
  t.after(() => db.close());
  assert.deepEqual(db.prepare('SELECT version FROM schema_migrations ORDER BY version').all().map((r) => r.version), MIGRATIONS);
  assert.deepEqual(db.prepare('SELECT * FROM access_log ORDER BY id').all(), before);
  assert.deepEqual(before.map((r) => r.id), [1, 3, 4]);
  assert.deepEqual(db.prepare("SELECT name FROM sqlite_master WHERE name LIKE 'access_log%' ORDER BY name").all().map((r) => r.name), ['access_log'], 'no half-built table is left behind');
  assert.deepEqual(db.prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'access_log' ORDER BY name").all().map((r) => r.name), ['idx_access_log_actor', 'idx_access_log_target']);
  assert.equal(db.prepare('PRAGMA foreign_key_check').all().length, 0);
  const store = createStore(db);
  store.logAccess({ actorId: 'own', action: 'view_person', targetUserId: 'sam' });
  assert.equal(db.prepare('SELECT MAX(id) AS id FROM access_log').get().id, 5, 'ids carry on from where they were');
  assert.throws(() => store.logAccess({ actorId: 'nobody', action: 'x' }), /no_user/, 'a row still cannot name someone who does not exist');
  store.deleteUser('sam');
  assert.deepEqual(db.prepare('SELECT id, actor_id, target_user_id FROM access_log ORDER BY id').all().map((r) => [r.id, r.actor_id, r.target_user_id]), [[1, 'own', null], [3, 'own', null], [4, 'own', null], [5, 'own', null]]);
});
