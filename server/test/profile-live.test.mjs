// Live calls are saved as they happen: the recorder, the story state, and the hooks in the live socket.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';
import { openDb } from '../profile/db.mjs';
import { createStore } from '../profile/store.mjs';
import { createRecorder } from '../profile/recorder.mjs';
import { spokenText, parseState, mergeStoryState } from '../profile/story.mjs';
import { attachLive } from '../live/ws.mjs';
import { parseEmoMap } from '../live/avatar.mjs';
import { startFakeAvatar } from './fakes/fake-avatar.mjs';
import { startFakeAnthropic } from './fakes/fake-anthropic.mjs';
import { startServer, api, goodSignup, cookieOf } from './helpers/spawn-server.mjs';

const FAKE_CLAUDE = fileURLToPath(new URL('./fakes/fake-claude.mjs', import.meta.url));
const PAGE = fs.readFileSync(new URL('../../artifact/c-quest.html', import.meta.url), 'utf8');
const SETUP = 'setup-token-0123456789abcdef';

const cleanups = [];
after(async () => { for (const fn of cleanups.reverse()) await fn(); });

function fresh() {
  const db = openDb(':memory:');
  cleanups.push(() => db.close());
  const store = createStore(db);
  const user = store.createUser({ email: 'sam@example.com', passwordHash: 'scrypt$fake', role: 'user' });
  return { db, store, user };
}
const LISTENING = { type: 'state', state: 'listening' };
const DONE = { type: 'state', state: 'listening', canRepeat: true }; // a turn's own finish
const said = (text, extra = {}) => ({ type: 'reply_delta', text, piece: 1, ...extra });
const heard = (text) => ({ type: 'transcript', text });
const lines = (store, sessionId) => store.turnsOf(sessionId).map((t) => `${t.role}: ${t.text}`);
function recorderFor(f, opts = {}) {
  const ended = [];
  const rec = createRecorder({ store: f.store, user: f.user, mode: 'quest', persona: 'ali', onEnded: (id) => ended.push(id), log() {}, ...opts });
  return { rec, ended, feed: (...msgs) => { for (const m of msgs) rec.observe(m); } };
}
const only = (store, user) => store.sessionsOf(user.id);

// ---------- the recorder ----------
test('recorder: a spoken turn and its reply are two turns; captions of a replay are not saved', () => {
  const f = fresh();
  const { rec, feed, ended } = recorderFor(f);
  const [session] = only(f.store, f.user);
  assert.deepEqual([session.mode, session.channel, session.persona, session.endedAt], ['quest', 'live', 'ali', null]);
  assert.equal(session.storyId, f.store.currentStory(f.user.id, 'quest').id);

  feed(heard('I feel stuck at work.'), { type: 'state', state: 'thinking' }, { type: 'state', state: 'speaking' });
  assert.deepEqual(lines(f.store, session.id), ['user: I feel stuck at work.'], 'the person\'s line is saved at once');
  feed(said('That sounds heavy.'), said('What happened?', { piece: 2 }), DONE);
  assert.deepEqual(lines(f.store, session.id), ['user: I feel stuck at work.', 'assistant: That sounds heavy. What happened?']);
  // "say that again": nothing new was said
  feed({ type: 'state', state: 'speaking' }, said('That sounds heavy.', { replay: true }), said('What happened?', { replay: true }), DONE);
  assert.equal(f.store.turnsOf(session.id).length, 2);
  // messages that are not words are ignored
  feed({ type: 'error', code: 'stt_failed', message: 'x' }, { type: 'ready' }, null, undefined, 'text', { type: 'transcript', text: '' }, { type: 'reply_delta', text: 7 });
  assert.equal(f.store.turnsOf(session.id).length, 2);

  rec.end('ended');
  rec.end('dropped'); // a second end changes nothing
  feed(heard('after the end'));
  const done = f.store.sessionById(session.id);
  assert.equal(done.endReason, 'ended');
  assert.ok(done.endedAt);
  assert.deepEqual(ended, [session.id]);
  assert.equal(f.store.turnsOf(session.id).length, 2);
});

test('recorder: a cut reply keeps what was said; the next transcript flushes it first', () => {
  const f = fresh();
  const { rec, feed } = recorderFor(f);
  const [session] = only(f.store, f.user);
  feed(said('Hello Sam.'), said('Good to see you.')); // the greeting: no line of the person's before it
  feed(heard('wait')); // the person spoke over it: no listening came first
  assert.deepEqual(lines(f.store, session.id), ['assistant: Hello Sam. Good to see you.', 'user: wait']);
  feed(said('Sure.'), LISTENING); // a stop: listening with no canRepeat
  assert.deepEqual(lines(f.store, session.id).slice(2), ['assistant: Sure.']);
  feed(said('One more thing'));
  rec.end('dropped'); // what was said before the socket dropped is kept
  assert.deepEqual(lines(f.store, session.id).slice(3), ['assistant: One more thing']);
  assert.equal(f.store.sessionById(session.id).endReason, 'dropped');
});

test('recorder: a mode switch ends the quest session (mode_switch) and opens a free one; each has only its own turns', () => {
  const f = fresh();
  const { rec, feed, ended } = recorderFor(f);
  feed(heard('hello'), said('Hi.'), DONE, said('unfinished'));
  feed({ type: 'mode', value: 'quest', ok: false }); // a refused switch changes nothing
  assert.equal(only(f.store, f.user).length, 1);
  feed({ type: 'mode', value: 'free', ok: true }, said('What is on your mind?'), DONE, heard('the footy'));
  const [quest, free] = only(f.store, f.user);
  assert.deepEqual([quest.mode, quest.endReason, free.mode, free.endedAt, free.persona, free.channel], ['quest', 'mode_switch', 'free', null, 'ali', 'live']);
  assert.deepEqual(ended, [quest.id]);
  assert.deepEqual(lines(f.store, quest.id), ['user: hello', 'assistant: Hi.', 'assistant: unfinished']);
  assert.deepEqual(lines(f.store, free.id), ['assistant: What is on your mind?', 'user: the footy']);
  assert.equal(free.storyId, f.store.currentStory(f.user.id, 'free').id);
  assert.notEqual(free.storyId, quest.storyId);
  rec.end('cap');
  assert.deepEqual(ended, [quest.id, free.id]);
  assert.equal(f.store.sessionById(free.id).endReason, 'cap');
});

test('recorder: story messages merge into the story and the session state, carrying earlier values forward', () => {
  const f = fresh();
  const { feed } = recorderFor(f);
  const [session] = only(f.store, f.user);
  feed({ type: 'story', state: { step: 3, setting: 'a job interview', voice: 'Doubter', emo: 'warm', chips: ['Yes'] } });
  feed({ type: 'story', state: { step: 4, voice: 'Nobody', fits: true, support: true } });
  const want = { step: 4, setting: 'a job interview', voice: 'Doubter', fits: true, reply: null, skill: null, action: null, prediction: null, sealed: false, support: true, emo: 'warm' };
  assert.deepEqual(f.store.currentStory(f.user.id, 'quest').state, want);
  assert.deepEqual(f.store.sessionById(session.id).state, want);
  feed({ type: 'story', state: 'nonsense' }, { type: 'story' });
  assert.deepEqual(f.store.currentStory(f.user.id, 'quest').state, want);

  // the next call of the same person carries on from the stored story, never from the page
  const again = recorderFor(f);
  again.feed({ type: 'story', state: { step: 5, support: false } });
  assert.deepEqual(f.store.currentStory(f.user.id, 'quest').state, { ...want, step: 5, support: false });
});

test('recorder: a merged turn replaces the line it joins, with no second turn', () => {
  const f = fresh();
  const { rec, feed } = recorderFor(f);
  const [session] = only(f.store, f.user);
  feed(said('Hello.'), DONE);
  // the person's sentence went on while the guide was only thinking: the page stops the old turn and sends both clips as one
  feed(heard('I want to'), { type: 'state', state: 'thinking' });
  rec.mergeStop(); // the page's interrupt, why: merge
  feed(LISTENING); // the old turn's stop
  rec.merge(); // the merged turn arrives, marked merged, and is accepted
  feed(heard('I want to change jobs'), { type: 'state', state: 'thinking' }, said('Tell me more.'), DONE);
  assert.deepEqual(lines(f.store, session.id), ['assistant: Hello.', 'user: I want to change jobs', 'assistant: Tell me more.']);

  // captions of the reply that the merge stopped are not kept: the person never heard them
  feed(heard('And then'), said('Mm, go'));
  rec.mergeStop();
  feed(LISTENING);
  rec.merge();
  feed(heard('And then I froze'), said('That happens.'), DONE);
  assert.deepEqual(lines(f.store, session.id).slice(3), ['user: And then I froze', 'assistant: That happens.']);

  // a merge whose words did not come through leaves the first line, and does not swallow the next turn
  feed(heard('So'));
  rec.mergeStop();
  feed(LISTENING);
  rec.merge();
  feed(DONE, heard('Anyway'), said('Yes?'), DONE);
  assert.deepEqual(lines(f.store, session.id).slice(5), ['user: So', 'user: Anyway', 'assistant: Yes?']);

  // a "merge" after the guide has answered joins nothing: it is a turn of its own
  rec.merge();
  feed(heard('a new thought'));
  assert.deepEqual(lines(f.store, session.id).slice(8), ['user: a new thought']);
});

test('recorder: a merged turn that is refused joins nothing, and the next line is a line of its own (I-1)', () => {
  const f = fresh();
  const { rec, feed } = recorderFor(f);
  const [session] = only(f.store, f.user);
  feed(heard('Hello'), said('Hi.'), DONE, heard('I want A'), { type: 'state', state: 'thinking' });
  rec.mergeStop(); // interrupt, why: merge
  feed(LISTENING);
  rec.cancelMerge(); // the merged turn was refused (rate_limited, too_long, bad_audio, bad_request, paused)
  feed(heard('Something else'), said('Ok.'), DONE);
  assert.deepEqual(lines(f.store, session.id), ['user: Hello', 'assistant: Hi.', 'user: I want A', 'user: Something else', 'assistant: Ok.']);

  // the interrupt alone never lets a line join: only an accepted merged turn does
  feed(heard('One'), said('Mm'));
  rec.mergeStop();
  feed(LISTENING, heard('Two'), said('Right.'), DONE);
  assert.deepEqual(lines(f.store, session.id).slice(5), ['user: One', 'user: Two', 'assistant: Right.'], 'the cut reply\'s captions are dropped, the line is kept');

  // an accepted merge that is then cancelled (a refusal after it) joins nothing either
  feed(heard('Three'));
  rec.merge();
  rec.cancelMerge();
  feed(heard('Four'));
  assert.deepEqual(lines(f.store, session.id).slice(8), ['user: Three', 'user: Four']);
});

test('recorder: a turn that ends with no reply text closes its line: a later merge cannot replace an older one (I-2)', () => {
  const f = fresh();
  const { rec, feed } = recorderFor(f);
  const [session] = only(f.store, f.user);
  // Z's reply fails (no captions). A is sent and is still being transcribed when the page merges A and B.
  feed(heard('Z line'), { type: 'state', state: 'listening', canRepeat: false });
  rec.mergeStop();
  feed(LISTENING);
  rec.merge();
  feed(heard('A B'), said('Sure.'), DONE);
  assert.deepEqual(lines(f.store, session.id), ['user: Z line', 'user: A B', 'assistant: Sure.']);
});

test('recorder: (quiet) and (inaudible) are saved as the history shows them, and a merge never replaces one', () => {
  const f = fresh();
  const { rec, feed } = recorderFor(f);
  const [session] = only(f.store, f.user);
  feed(heard('(quiet)'), { type: 'state', state: 'thinking' }, said('Still with me?'), DONE);
  feed(heard('(inaudible)'), { type: 'state', state: 'thinking' }, said('Sorry, I missed that. Say it again?'), DONE);
  feed(heard('(inaudible)'), { type: 'state', state: 'listening', canRepeat: false }); // stopped by a noise: no line of the guide's
  rec.merge();
  feed(heard('I said yes'));
  assert.deepEqual(lines(f.store, session.id), ['user: (quiet)', 'assistant: Still with me?', 'user: (inaudible)', 'assistant: Sorry, I missed that. Say it again?', 'user: (inaudible)', 'user: I said yes']);
});

test('recorder: a merged turn whose transcript is a mark never overwrites the real line (I-3)', () => {
  for (const mark of ['(inaudible)', '(quiet)']) {
    const f = fresh();
    const { rec, feed } = recorderFor(f);
    const [session] = only(f.store, f.user);
    feed(heard('I want to work in a cafe'), said('Nice,'));
    rec.mergeStop();
    feed(LISTENING);
    rec.merge(); // the joined clip was accepted...
    feed(heard(mark), said('Sorry, say that again?'), DONE); // ...but no words came back from it
    assert.deepEqual(lines(f.store, session.id), ['user: I want to work in a cafe', 'assistant: Sorry, say that again?'], mark);
    // the merge is over: the next line is a line of its own
    feed(heard('in a cafe near home'), said('Lovely.'), DONE);
    assert.deepEqual(lines(f.store, session.id).slice(2), ['user: in a cafe near home', 'assistant: Lovely.'], mark);
  }
});

test('recorder: a typed or tapped line is saved with its typed mark, and only that line (I-2)', () => {
  const f = fresh();
  const { rec, feed } = recorderFor(f);
  const [session] = only(f.store, f.user);
  rec.typed();
  feed(heard('I typed this'), said('Thanks.'), DONE, heard('I said this'), said('Good.'), DONE);
  rec.typed(); // a typed turn that was refused before it had a line
  rec.cancelMerge();
  feed(heard('spoken after a refusal'));
  rec.typed(); // one that ended with no line at all
  feed(DONE, heard('spoken after an empty turn'));
  assert.deepEqual(f.store.turnsOf(session.id).filter((t) => t.role === 'user').map((t) => [t.text, t.typed]), [['I typed this', true], ['I said this', false], ['spoken after a refusal', false], ['spoken after an empty turn', false]]);
});

test('recorder: a hang-up waits a short while for a line that is still on its way, saves it, then ends; with no line it ends when the wait is over', () => {
  const timers = [];
  const opts = { setTimer: (fn, ms) => { const t = { fn, ms, cleared: false }; timers.push(t); return t; }, clearTimer: (t) => { t.cleared = true; } };
  // the line comes
  const f = fresh();
  const a = recorderFor(f, opts);
  const [session] = only(f.store, f.user);
  a.feed(heard('First line.'), said('Go on.'), DONE);
  a.rec.expect(); // a spoken turn was accepted: it is being turned into text
  a.rec.end('ended'); // the page hung up
  assert.equal(f.store.sessionById(session.id).endedAt, null, 'not ended yet: the line is on its way');
  assert.deepEqual([timers.length, timers[0].ms, a.ended], [1, 3000, []]);
  a.rec.end('dropped'); // a second end changes nothing
  a.feed(heard('And that is all I wanted to say.'));
  const done = f.store.sessionById(session.id);
  assert.deepEqual([done.endReason, a.ended, timers[0].cleared], ['ended', [session.id], true]);
  assert.deepEqual(lines(f.store, session.id), ['user: First line.', 'assistant: Go on.', 'user: And that is all I wanted to say.']);
  a.feed(heard('after the end'));
  timers[0].fn(); // a late timer changes nothing
  assert.equal(f.store.turnsOf(session.id).length, 3);
  assert.deepEqual(a.ended, [session.id]);

  // no line comes: the call is ended when the wait is over, never sooner, and nothing is blocked meanwhile
  const g = fresh();
  const b = recorderFor(g, opts);
  const [other] = only(g.store, g.user);
  b.rec.expect();
  b.rec.end('dropped');
  assert.equal(g.store.sessionById(other.id).endedAt, null);
  timers[1].fn();
  assert.deepEqual([g.store.sessionById(other.id).endReason, b.ended], ['dropped', [other.id]]);

  // nothing on its way (the last turn finished, failed, or was refused): the end is at once, as before
  for (const settle of [(r) => r.feed(DONE), (r) => r.feed({ type: 'error', code: 'stt_failed', message: 'x' }), (r) => r.rec.cancelMerge(), (r) => r.feed(heard('(inaudible)'))]) {
    const h = fresh();
    const c = recorderFor(h, opts);
    const [s] = only(h.store, h.user);
    const before = timers.length;
    c.rec.expect();
    settle(c);
    c.rec.end('ended');
    assert.deepEqual([h.store.sessionById(s.id).endReason, timers.length], ['ended', before]);
  }
});

test('recorder: an account deleted during the call stops the saving quietly, with one line that has only a code', () => {
  const f = fresh();
  const logged = [];
  const { rec, feed, ended } = recorderFor(f, { log: (...a) => logged.push(a.join(' ')) });
  feed(heard('my secret words'));
  f.store.deleteUser(f.user.id);
  feed(heard('more secret words'), said('A secret reply.'), DONE, { type: 'story', state: { step: 2 } }, { type: 'mode', value: 'free', ok: true });
  rec.end('ended');
  assert.equal(logged.length, 1);
  assert.match(logged[0], /no_user/);
  assert.ok(!/secret/.test(logged[0]));
  assert.deepEqual(ended, []);
  assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM turns').get().n, 0);
  assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM sessions').get().n, 0);
  // and a recorder for someone who is already gone records nothing and throws nothing
  const gone = createRecorder({ store: f.store, user: f.user, mode: 'quest', persona: 'ali', log() {} });
  gone.observe(heard('x'));
  gone.end('ended');
  assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM sessions').get().n, 0);
});

// ---------- the recorder and a store that fails ----------
// A real store whose chosen calls throw while `failing()` says so.
function flaky(store, names, failing, error = () => Object.assign(new Error('disk I/O error'), { code: 'ERR_SQLITE_ERROR', errcode: 10 })) {
  const out = { ...store, calls: 0 };
  for (const name of names) out[name] = (...args) => { if (failing(name)) { out.calls += 1; throw error(); } return store[name](...args); };
  return out;
}

test('recorder: a store error that passes is retried at the next message, and nothing is lost or saved twice (I-6)', () => {
  const f = fresh();
  let left = 1;
  const logged = [];
  const store = flaky(f.store, ['addTurn'], () => left-- > 0);
  const { rec, feed, ended } = recorderFor({ ...f, store }, { log: (line) => logged.push(line) });
  const [session] = only(f.store, f.user);
  feed(said('Hello.'), heard('my private words')); // the reply's turn is written, then the person's line fails: both are undone
  assert.deepEqual(lines(f.store, session.id), [], 'the failed message saved nothing');
  feed(said('Go on.')); // the next message: the one before it is tried again first
  assert.deepEqual(lines(f.store, session.id), ['assistant: Hello.', 'user: my private words']);
  feed(DONE);
  rec.end('ended');
  assert.deepEqual(lines(f.store, session.id), ['assistant: Hello.', 'user: my private words', 'assistant: Go on.']);
  assert.deepEqual([logged.length, f.store.sessionById(session.id).endReason, ended.length], [0, 'ended', 1]);

  // the same at the very start: the session could not be opened, and is opened at the next message
  const g = fresh();
  let once = 1;
  const late = recorderFor({ ...g, store: flaky(g.store, ['openSession'], () => once-- > 0) });
  assert.equal(only(g.store, g.user).length, 0);
  late.feed(heard('hello'));
  assert.deepEqual(lines(g.store, only(g.store, g.user)[0].id), ['user: hello']);
});

test('recorder: a store error that stays ends the session as error, tells the summary, and logs one line with a code only (I-6)', async () => {
  const f = fresh();
  let broken = false;
  const logged = [];
  const store = flaky(f.store, ['addTurn', 'replaceTurn'], () => broken);
  const { rec, feed, ended } = recorderFor({ ...f, store }, { log: (line) => logged.push(line) });
  const [session] = only(f.store, f.user);
  feed(heard('before it broke'));
  broken = true;
  feed(heard('my private words')); // fails once: waits
  assert.equal(logged.length, 0);
  assert.equal(f.store.sessionById(session.id).endedAt, null);
  feed(said('A private reply.')); // the retry fails too: the saving is over
  feed(DONE, heard('more'), { type: 'story', state: { step: 2 } });
  rec.end('ended');
  assert.equal(logged.length, 1);
  assert.match(logged[0], /^\[profile\] a live call is no longer being saved: [a-z_]+$/);
  assert.ok(!/private|disk/.test(logged[0]));
  const done = f.store.sessionById(session.id);
  assert.deepEqual([done.endReason, lines(f.store, session.id), ended], ['error', ['user: before it broke'], [session.id]], 'what was saved is kept, and the session is not left open');

  // a store where nothing works at all: nothing is thrown, one line
  const g = fresh();
  const lines2 = [];
  const dead = flaky(g.store, ['transaction', 'currentStory', 'openSession', 'addTurn', 'endSession'], () => true);
  const all = recorderFor({ ...g, store: dead }, { log: (line) => lines2.push(line) });
  all.feed(heard('x'), said('y'), DONE);
  all.rec.end('ended');
  assert.equal(lines2.length, 1);
  assert.deepEqual(all.ended, []);

  // the last message of a call fails once: no next message will come, so it is tried again by itself
  const h = fresh();
  let once = false;
  const last = recorderFor({ ...h, store: flaky(h.store, ['endSession'], () => { const was = once; once = false; return was; }) });
  last.feed(heard('bye'));
  once = true;
  last.rec.end('ended');
  await until(() => last.ended.length === 1);
  assert.equal(only(h.store, h.user)[0].endReason, 'ended');
});

test('recorder: another writer holding the database never blocks a call for long; the line is saved once it lets go (I-3)', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eluvo-busy-'));
  const file = path.join(dir, 'x.db');
  const main = openDb(file);
  const quick = openDb(file, { busyTimeoutMs: 20 }); // the live recorder's own connection
  cleanups.push(() => { quick.close(); main.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  assert.equal(main.prepare('PRAGMA synchronous').get().synchronous, 1, 'NORMAL: safe with the write-ahead log, and no fsync per turn');
  assert.deepEqual([main.prepare('PRAGMA busy_timeout').get().timeout, quick.prepare('PRAGMA busy_timeout').get().timeout], [2000, 20]);
  const store = createStore(main);
  const user = store.createUser({ email: 'sam@example.com', passwordHash: 'scrypt$fake', role: 'user' });
  const logged = [];
  const { rec, feed, ended } = recorderFor({ store: createStore(quick), user }, { log: (line) => logged.push(line) });
  const [session] = store.sessionsOf(user.id);

  main.exec('BEGIN IMMEDIATE'); // another writer
  const t = Date.now();
  feed(heard('one'), said('Two.'), DONE, heard('three'));
  assert.ok(Date.now() - t < 400, `the call was held for ${Date.now() - t} ms`);
  assert.deepEqual(lines(store, session.id), []);
  main.exec('COMMIT');
  await until(() => store.turnsOf(session.id).length === 3);
  assert.deepEqual(lines(store, session.id), ['user: one', 'assistant: Two.', 'user: three'], 'in order, once each');
  assert.equal(logged.length, 0);

  // a writer that never lets go: the tries are bounded, then the saving stops with one line
  main.exec('BEGIN IMMEDIATE');
  feed(heard('four'));
  await new Promise((r) => setTimeout(r, 400));
  feed(heard('five'));
  await until(() => logged.length === 1);
  assert.match(logged[0], /: busy$/);
  main.exec('COMMIT');
  rec.end('ended');
  assert.deepEqual(ended, []);
  assert.equal(store.turnsOf(session.id).length, 3);
});

// ---------- the story state ----------
test('spokenText and parseState give what the page\'s shown() and parseState() give', () => {
  const shown = new Function(`${PAGE.match(/function shown\(t\)\{[^\n]*\}/)[0]}; return shown;`)();
  // The call page no longer reads @@STATE itself (it has no typed chat since the app shell: the server parses a reply).
  // This is the page's parseState() as it last was, word for word, so the server's still gives what pages gave.
  assert.ok(!/function parseState\(/.test(PAGE), 'the page has a parseState again: compare with it, not with this copy');
  const pageParse = new Function("function parseState(t){var i=t.lastIndexOf('@@STATE');if(i<0)return null;var a=t.indexOf('{',i),b=t.lastIndexOf('}');if(a<0||b<a)return null;try{return JSON.parse(t.slice(a,b+1))}catch(e){return null}}; return parseState;")();
  const raws = ['@@EMO warm\nThat sounds like a lot. What happened?\n@@STATE {"step":1}', 'Hi there.', '@@EMO happy\nYes!  \n\n@@STATE {"step":2,"reply":"I can {try}"}', 'Half a marker @',
    'Trailing @@', '@@STATE {broken', '  @@EMO warm', 'Text @@STATE {"a":1} and @@STATE {"b":{"c":2}}', '', '@@EMO sad\n@@STATE []'];
  for (const raw of raws) {
    assert.equal(spokenText(raw), shown(raw), raw);
    assert.deepEqual(parseState(raw), pageParse(raw), raw);
  }
  assert.equal(spokenText(undefined), '');
  assert.equal(parseState(undefined), null);
});

test('mergeStoryState matches the page\'s applyState on the same inputs', () => {
  const pick = (name) => PAGE.match(new RegExp(`\\n  (function ${name}\\([^\\n]*)\\n`))?.[1];
  const applyBody = PAGE.slice(PAGE.indexOf('function applyState(o){'), PAGE.indexOf('function node(tag,cls,text)'));
  const lists = PAGE.match(/var VOICES=\[[^\n]*\];/)[0] + PAGE.match(/var SKILLS=\[[^\n]*\];/)[0] + PAGE.match(/var EMOS=\[[^\n]*\];/)[0];
  const pageApply = new Function(`${lists}${pick('blank')};${pick('str')};var S={state:blank(),chips:[]};${applyBody};return function(o){applyState(o);return JSON.parse(JSON.stringify(S.state))};`);
  const sequences = [
    [{ step: 1, setting: 'a cafe', emo: 'warm' }, { step: 2, voice: 'Doubter', fits: true }, { step: 3, reply: 'I can try', skill: 'Courage' }, { step: 4, action: 'Ask one question', prediction: 'They will laugh', sealed: true }, { sealed: false, support: true }],
    [{ step: 0 }, { step: 12 }, { step: '3' }, { step: 2.6 }, { step: null, setting: '   ' }],
    [{ voice: 'Nobody', skill: 'Luck', emo: 'furious' }, { voice: ' Pleaser ', skill: 'Calm', emo: 'happy' }, { voice: 5, skill: null, emo: '' }, { fits: 'yes' }, { fits: false }],
    [{ setting: 's'.repeat(120), reply: 'r'.repeat(300), action: 'a'.repeat(300), prediction: 'p'.repeat(300) }, { support: true }, { support: 'true' }, {}, { chips: ['a', 'b'], extra: 'x' }],
    [null, 'text', 7, [], { sealed: true, step: 11 }],
  ];
  for (const sequence of sequences) {
    const apply = pageApply();
    let ours = {};
    for (const next of sequence) {
      const page = apply(next);
      ours = mergeStoryState(ours, next, 'quest');
      assert.deepEqual(ours, page, JSON.stringify(next));
    }
  }
  // inputs are never changed
  const prev = Object.freeze({ step: 2, sealed: true });
  const next = Object.freeze({ step: 3 });
  assert.equal(mergeStoryState(prev, next, 'quest').step, 3);
  // free chat keeps only a mood and the support flag
  assert.deepEqual(mergeStoryState({}, { step: 4, emo: 'happy', support: true, voice: 'Doubter' }, 'free'), { emo: 'happy', support: true });
  assert.deepEqual(mergeStoryState({ emo: 'happy', support: true }, { emo: 'cross' }, 'free'), { emo: 'happy', support: false });
  assert.deepEqual(mergeStoryState(null, null, 'free'), { emo: 'neutral', support: false });
});

// ---------- the live socket's hooks, in this process ----------
function connect(url, opts) {
  const ws = new WebSocket(url, opts);
  const q = { msgs: [], waiters: [] };
  const pump = () => {
    for (const w of [...q.waiters]) {
      const i = q.msgs.findIndex(w.pred);
      if (i >= 0) {
        q.waiters.splice(q.waiters.indexOf(w), 1);
        w.resolve(q.msgs.splice(i, 1)[0]);
      }
    }
  };
  ws.on('message', (d) => { q.msgs.push(JSON.parse(d.toString())); pump(); });
  const closed = new Promise((resolve) => ws.on('close', (code) => resolve(code)));
  ws.on('error', () => {});
  cleanups.push(() => ws.terminate());
  const opened = new Promise((resolve, reject) => {
    ws.once('open', () => resolve('open'));
    ws.once('unexpected-response', (req, res) => resolve(res.statusCode));
    ws.once('error', reject);
  });
  opened.catch(() => {});
  return {
    ws, opened, closed,
    send: (o) => ws.send(JSON.stringify(o)),
    next: (pred = () => true, ms = 5000) => new Promise((resolve, reject) => {
      q.waiters.push({ pred, resolve });
      pump();
      setTimeout(() => reject(new Error('timed out waiting for a message')), ms).unref();
    }),
  };
}
const ofType = (t) => (m) => m.type === t;
const finished = (m) => m.type === 'state' && m.state === 'listening' && typeof m.canRepeat === 'boolean';
const standInBrain = () => ({ async *reply() { yield '@@EMO neutral\nHi.\n@@STATE {"step":2}'; }, close() {} });
function makeWav(seconds, rate = 16000) {
  const data = Math.round(seconds * rate * 2);
  const b = Buffer.alloc(44 + data);
  b.write('RIFF', 0); b.writeUInt32LE(36 + data, 4); b.write('WAVE', 8);
  b.write('fmt ', 12); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34);
  b.write('data', 36); b.writeUInt32LE(data, 40);
  return b;
}
const AUDIO = makeWav(1).toString('base64');

async function inProcess(deps = {}) {
  const srv = http.createServer();
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const quiet = async () => {};
  const slots = { claimed: 0, released: 0 };
  const live = attachLive(srv, {
    log() {}, origins: ['*'], limitWindow() {}, countTurn() {}, checkCode: () => 'ok',
    cleanState: (v) => v ?? {}, cleanHistory: (v) => v ?? [], transcribe: async () => 'hi', createBrain: standInBrain,
    avatar: { say: async () => ({}), stop: quiet, state: quiet, close: quiet }, emoMap: parseEmoMap(''),
    claimSession: () => { slots.claimed += 1; return true; }, releaseSession() { slots.released += 1; }, avatarOf: () => undefined, isLive: () => true, switchMs: 1, nudgeMs: 0,
    ...deps,
  });
  cleanups.push(() => { live.close(); srv.closeAllConnections?.(); return new Promise((r) => srv.close(r)); });
  return { ws: `ws://127.0.0.1:${srv.address().port}/api/live`, slots, live };
}
async function begin(stack, opts, start = {}) {
  const c = connect(stack.ws, opts);
  assert.equal(await c.opened, 'open');
  c.send({ type: 'auth', code: 'x' });
  await c.next(ofType('ready'));
  c.send({ type: 'start', avatarSessionId: 'v1', ...start });
  return c;
}
async function until(check, ms = 3000) {
  const end = Date.now() + ms;
  while (!check() && Date.now() < end) await new Promise((r) => setTimeout(r, 5));
  assert.ok(check(), 'timed out waiting');
}

// M3: a browser is told nothing about a refused upgrade, so the page could only say "something went wrong".
async function signedOut(c) {
  assert.equal(await c.opened, 'open');
  assert.deepEqual(await c.next(), { type: 'error', code: 'need_signin', message: 'You are signed out. Sign in to carry on.' });
  assert.equal(await c.closed, 1000);
}
test('ws: with userOf, a socket with no user is opened only to be told need_signin and closed: nothing it sends is handled, nothing is taken or let go, and it is limited like any other', async () => {
  let brains = 0;
  let records = 0;
  let limited = 0;
  const nobody = await inProcess({ userOf: () => null, createBrain: () => { brains += 1; return standInBrain(); }, record: () => { records += 1; return { observe() {}, end() {} }; },
    limitWindow: () => { limited += 1; if (limited > 3) throw new Error('rate_limited'); } });
  const c = connect(nobody.ws);
  assert.equal(await c.opened, 'open');
  // whatever the page had ready to send is dropped: no ready, no call, no second message
  try { c.send({ type: 'auth', code: 'x' }); c.send({ type: 'start', avatarSessionId: 'v1' }); c.send({ type: 'hello', state: {}, history: [] }); } catch { /* already closing */ }
  assert.deepEqual(await c.next(), { type: 'error', code: 'need_signin', message: 'You are signed out. Sign in to carry on.' });
  assert.equal(await c.closed, 1000);
  await new Promise((r) => setTimeout(r, 30));
  assert.deepEqual([c.ws.readyState, brains, records, nobody.slots, nobody.live.hasUser(undefined)], [c.ws.CLOSED, 0, 0, { claimed: 0, released: 0 }, false]);
  assert.equal((await Promise.race([c.next(), new Promise((r) => setTimeout(() => r('nothing'), 30))])), 'nothing');
  // counted in the visitor's window like every upgrade: once it is full the answer is 429, before any socket is made
  await signedOut(connect(nobody.ws));
  await signedOut(connect(nobody.ws));
  assert.equal(await connect(nobody.ws).opened, 429);
  assert.equal(limited, 4);
});

test('ws: with userOf, an upgrade with no user is answered need_signin; without userOf nothing changes', async () => {
  const plain = await inProcess();
  assert.equal(await connect(plain.ws).opened, 'open'); // no Origin, no user: as before

  const seen = [];
  const user = { id: 'u1' };
  const stack = await inProcess({ userOf: (req) => { seen.push(req.headers.cookie ?? ''); return req.headers.cookie === 'sid=good' ? user : null; } });
  await signedOut(connect(stack.ws));
  await signedOut(connect(stack.ws, { headers: { cookie: 'sid=bad' } }));
  const good = connect(stack.ws, { headers: { cookie: 'sid=good' } });
  assert.equal(await good.opened, 'open');
  good.send({ type: 'auth', code: 'x' });
  assert.equal((await good.next()).type, 'ready', 'a signed-in socket is the call it always was');
  assert.deepEqual(seen, ['', 'sid=bad', 'sid=good']);

  // originOk, when given, replaces the socket's own origin rule, and is asked before anyone is looked up
  let asked = 0;
  const strict = await inProcess({ originOk: (req) => Boolean(req.headers.origin) && req.headers.origin !== 'https://evil.example', userOf: () => { asked += 1; return user; } });
  assert.equal(await connect(strict.ws).opened, 403, 'a missing Origin is refused');
  assert.equal(await connect(strict.ws, { origin: 'https://evil.example' }).opened, 403);
  assert.equal(asked, 0);
  assert.equal(await connect(strict.ws, { origin: 'http://localhost:8787' }).opened, 'open');
  assert.equal(asked, 1);
});

test('ws: canTalk refusal sends its code, and the video session is closed and released at once (I-5)', async () => {
  const user = { id: 'u1' };
  let allow = false;
  const made = [];
  const closed = [];
  const quiet = async () => {};
  const stack = await inProcess({
    userOf: () => user,
    canTalk: (u) => { assert.equal(u, user); return allow ? null : { code: 'no_ai_consent', message: 'You turned off AI replies.' }; },
    createBrain: (opts) => { made.push(opts); return standInBrain(); },
    avatar: { say: async () => ({}), stop: quiet, state: quiet, close: async (id) => { closed.push(id); } },
  });
  const c = await begin(stack);
  assert.deepEqual(await c.next(ofType('error')), { type: 'error', code: 'no_ai_consent', message: 'You turned off AI replies.' });
  assert.equal(await c.closed, 1000);
  assert.equal(made.length, 0, 'no brain was made');
  assert.deepEqual([closed, stack.slots.claimed, stack.slots.released], [['v1'], 1, 1], 'the video session does not wait for its time-out: it is closed and forgotten now');
  allow = true;
  const ok = await begin(stack); // the one live slot is free
  ok.send({ type: 'hello', state: {}, history: [] });
  await ok.next(finished);
  assert.equal(stack.slots.claimed, 2);

  // a video session that is not this server's own is never closed for a refusal
  allow = false;
  const other = await inProcess({ userOf: () => user, canTalk: () => ({ code: 'not_configured', message: 'x' }), claimSession: () => false,
    avatar: { say: async () => ({}), stop: quiet, state: quiet, close: async (id) => { closed.push(`other:${id}`); } } });
  const d = await begin(other);
  assert.equal((await d.next(ofType('error'))).code, 'not_configured');
  assert.equal(await d.closed, 1000);
  assert.deepEqual(closed, ['v1']);
});

test('ws: createBrain receives the user, at the start and at a mode switch', async () => {
  const user = { id: 'u1' };
  const made = [];
  const stack = await inProcess({ userOf: () => user, createBrain: (opts) => { made.push(opts); return standInBrain(); } });
  const c = await begin(stack, undefined, { avatar: 'kim' });
  c.send({ type: 'hello', state: {}, history: [] });
  await c.next(finished);
  c.send({ type: 'mode', value: 'free', state: {}, history: [] });
  await c.next((m) => m.type === 'mode' && m.ok === true);
  assert.deepEqual(made, [{ persona: 'kim', mode: 'quest', user }, { persona: 'kim', mode: 'free', user }]);
  // with no accounts the brain is asked for exactly as before
  const before = [];
  const plain = await inProcess({ createBrain: (opts) => { before.push(opts); return standInBrain(); } });
  await (await begin(plain)).next(() => true, 200).catch(() => {});
  assert.deepEqual(before, [{ persona: 'kim', mode: 'quest' }]); // Kim is the default guide
});

test('ws: the live sockets of one person can be closed from outside (sign-out, a deleted account, AI consent withdrawn) (m-2)', async () => {
  const sam = { id: 'sam' };
  const li = { id: 'li' };
  const reasons = [];
  const stack = await inProcess({
    userOf: (req) => (req.headers.cookie === 'who=li' ? li : sam),
    record: () => ({ observe() {}, end: (reason) => reasons.push(reason) }),
  });
  const call = await begin(stack, { headers: { cookie: 'who=sam' } });
  call.send({ type: 'hello', state: {}, history: [] });
  await call.next(finished);
  const idle = connect(stack.ws, { headers: { cookie: 'who=sam' } }); // a second tab: connected, not in a call
  assert.equal(await idle.opened, 'open');
  const other = connect(stack.ws, { headers: { cookie: 'who=li' } });
  assert.equal(await other.opened, 'open');
  other.send({ type: 'auth', code: 'x' });
  await other.next(ofType('ready'));

  assert.equal(stack.live.closeUser('nobody', 'signed_out'), 0);
  assert.equal(stack.live.closeUser('sam', 'signed_out'), 2);
  assert.deepEqual(await call.next(ofType('error')), { type: 'error', code: 'need_signin', message: 'You are signed out. Sign in to carry on.' });
  assert.deepEqual([await call.closed, await idle.closed], [1000, 1000]);
  await until(() => reasons.length === 1);
  assert.deepEqual(reasons, ['signed_out'], 'the call is saved as ended by the sign-out');
  // the other person is untouched, and the one live slot is free for them
  other.send({ type: 'start', avatarSessionId: 'v2' });
  other.send({ type: 'hello', state: {}, history: [] });
  await other.next(finished);
  assert.equal(stack.live.closeUser('sam', 'signed_out'), 0, 'closed sockets are forgotten');
  assert.equal(stack.live.closeUser('li', 'account_deleted'), 1);
  assert.equal(await other.closed, 1000);
  await until(() => reasons.length === 2);
  assert.equal(reasons[1], 'account_deleted');
  // with no accounts there is nobody to close
  const plain = await inProcess();
  await begin(plain);
  assert.equal(plain.live.closeUser(undefined, 'signed_out'), 0);
});

test('ws: canTalk is asked again at a mode switch; a refusal there ends the call (m-2)', async () => {
  let allow = true;
  const made = [];
  const reasons = [];
  const stack = await inProcess({
    userOf: () => ({ id: 'u1' }),
    canTalk: () => (allow ? null : { code: 'no_ai_consent', message: 'You turned off AI replies.' }),
    createBrain: (opts) => { made.push(opts.mode); return standInBrain(); },
    record: () => ({ observe() {}, end: (reason) => reasons.push(reason) }),
  });
  const c = await begin(stack);
  c.send({ type: 'hello', state: {}, history: [] });
  await c.next(finished);
  c.send({ type: 'mode', value: 'free', state: {}, history: [] });
  await c.next((m) => m.type === 'mode' && m.ok === true);
  await c.next(finished);
  allow = false; // AI replies were turned off during the call
  await new Promise((r) => setTimeout(r, 5));
  c.send({ type: 'mode', value: 'quest', state: {}, history: [] });
  assert.deepEqual(await c.next(ofType('error')), { type: 'error', code: 'no_ai_consent', message: 'You turned off AI replies.' });
  assert.deepEqual(await c.next(ofType('mode')), { type: 'mode', value: 'free', ok: false });
  assert.equal(await c.closed, 1000);
  assert.deepEqual(made, ['quest', 'free'], 'no brain was made for the refused switch');
  await until(() => reasons.length === 1);
  assert.deepEqual(reasons, ['refused']);
});

test('ws: a revoked socket is shut at once: later messages are dropped, no brain call starts, and the slot is free without waiting for the close', async () => {
  const sam = { id: 'sam' };
  const li = { id: 'li' };
  let allow = true;
  let replies = 0;
  const made = [];
  const reasons = [];
  const closedVideo = [];
  const quiet = async () => {};
  const stack = await inProcess({
    userOf: (req) => (req.headers.cookie === 'who=li' ? li : sam),
    canTalk: (u) => (allow || u === li ? null : { code: 'no_ai_consent', message: 'You turned off AI replies.' }),
    createBrain: (opts) => { made.push(opts.mode); return { async *reply() { replies += 1; yield '@@EMO neutral\nHi.\n@@STATE {}'; }, close() {} }; },
    record: () => ({ observe() {}, end: (reason) => reasons.push(reason) }),
    avatar: { say: async () => ({}), stop: quiet, state: quiet, close: async (id) => { closedVideo.push(id); } },
  });
  const c = await begin(stack, { headers: { cookie: 'who=sam' } });
  c.send({ type: 'hello', state: {}, history: [] });
  await c.next(finished);
  assert.equal(replies, 1);

  // signed out (or the account deleted): everything is let go in the same step, before the page has answered the close
  assert.equal(stack.live.closeUser('sam', 'signed_out'), 1);
  assert.deepEqual([stack.slots.released, reasons], [1, ['signed_out']], 'the slot and the saving are released in the same step');
  await until(() => closedVideo.includes('v1')); // the video session is closed as soon as the reply in progress has stopped
  c.send({ type: 'turn_text', text: 'still here', state: {}, history: [] }); // sent before the page has seen the close
  c.send({ type: 'turn', audio: AUDIO, state: {}, history: [] });
  c.send({ type: 'mode', value: 'free', state: {}, history: [] });
  const other = await begin(stack, { headers: { cookie: 'who=li' } }, { avatarSessionId: 'v2' }); // the one live slot is free already
  other.send({ type: 'hello', state: {}, history: [] });
  await other.next(finished);
  assert.equal((await c.next(ofType('error'))).code, 'need_signin');
  await c.closed;
  assert.deepEqual([replies, made], [2, ['quest', 'quest']], 'the revoked socket\'s turns never reached a brain');
  assert.deepEqual(reasons, ['signed_out'], 'and the call was ended once');
  other.ws.close(1000);
  await other.closed;
  await until(() => reasons.length === 2);

  // the same when the refusal comes at a mode switch: what follows the switch in the same breath is dropped
  const d = await begin(stack, { headers: { cookie: 'who=sam' } }, { avatarSessionId: 'v3' });
  d.send({ type: 'hello', state: {}, history: [] });
  await d.next(finished);
  const before = replies;
  allow = false;
  await new Promise((r) => setTimeout(r, 5));
  d.send({ type: 'mode', value: 'free', state: {}, history: [] });
  d.send({ type: 'turn_text', text: 'and another thing', state: {}, history: [] });
  assert.equal((await d.next(ofType('error'))).code, 'no_ai_consent');
  await d.closed;
  assert.equal(replies, before);
  assert.equal(reasons.at(-1), 'refused');
  assert.ok(closedVideo.includes('v3'));
});

test('ws: a revoked socket whose page never answers the close is cut off after a moment', async () => {
  const stack = await inProcess({ userOf: () => ({ id: 'sam' }), revokeMs: 30 });
  const c = await begin(stack);
  c.send({ type: 'hello', state: {}, history: [] });
  await c.next(finished);
  c.ws._socket.pause(); // a page that has stopped reading: the close handshake never finishes
  const t = Date.now();
  stack.live.closeUser('sam', 'account_deleted');
  await until(() => stack.live.clients() === 0, 2000);
  assert.ok(Date.now() - t < 1500);
});

// A stack whose calls are recorded in a real store.
async function recorded(deps = {}) {
  const f = fresh();
  const ended = [];
  const stack = await inProcess({
    userOf: () => f.user,
    record: ({ user, mode, persona }) => createRecorder({ store: f.store, user, mode, persona, onEnded: (id) => ended.push(id), log() {} }),
    ...deps,
  });
  return { ...f, ...stack, ended };
}

test('ws: a call is recorded turn by turn, a tapped reply too, and closing the page ends the session as ended', async () => {
  const stack = await recorded();
  const c = await begin(stack);
  c.send({ type: 'hello', state: { step: 9 }, history: [{ role: 'user', content: 'a line the page made up' }] });
  await c.next(finished);
  c.send({ type: 'turn_text', text: 'I feel stuck', state: {}, history: [] });
  await c.next(finished);
  const [session] = stack.store.sessionsOf(stack.user.id);
  assert.deepEqual(lines(stack.store, session.id), ['assistant: Hi.', 'user: I feel stuck', 'assistant: Hi.']);
  assert.equal(stack.store.currentStory(stack.user.id, 'quest').state.step, 2, 'the story state is the brain\'s, merged on the server');
  assert.equal(session.endedAt, null);
  c.ws.close(1000);
  await until(() => stack.ended.length === 1);
  assert.equal(stack.store.sessionById(session.id).endReason, 'ended');
  assert.deepEqual(stack.ended, [session.id]);
});

test('ws: a merged turn is saved once, as the joined line', async () => {
  let calls = 0;
  let release;
  const waiting = new Promise((r) => { release = r; });
  const texts = ['I want to', 'I want to change jobs'];
  const brain = {
    async *reply({ signal }) {
      calls += 1;
      if (calls === 1) { // the first turn's reply never comes: the person is still talking
        release();
        await new Promise((resolve, reject) => signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { code: 'aborted' }))));
      }
      yield '@@EMO neutral\nTell me more.\n@@STATE {}';
    },
    close() {},
  };
  const stack = await recorded({ createBrain: () => brain, transcribe: async () => texts.shift() });
  const c = await begin(stack);
  c.send({ type: 'turn', audio: AUDIO, state: {}, history: [] });
  assert.equal((await c.next(ofType('transcript'))).text, 'I want to');
  await waiting;
  c.send({ type: 'interrupt', why: 'merge' });
  c.send({ type: 'turn', audio: AUDIO, state: {}, history: [], merged: true });
  assert.equal((await c.next(ofType('transcript'))).text, 'I want to change jobs');
  await c.next(finished);
  const [session] = stack.store.sessionsOf(stack.user.id);
  assert.deepEqual(lines(stack.store, session.id), ['user: I want to change jobs', 'assistant: Tell me more.']);
});

test('ws: a merged turn that is refused leaves the line before it alone (I-1)', async () => {
  let calls = 0;
  let full = false;
  let release;
  const waiting = new Promise((r) => { release = r; });
  const texts = ['I want A'];
  const brain = {
    async *reply({ signal }) {
      calls += 1;
      if (calls === 1) {
        release();
        await new Promise((resolve, reject) => signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { code: 'aborted' }))));
      }
      yield '@@EMO neutral\nTell me more.\n@@STATE {}';
    },
    close() {},
  };
  const stack = await recorded({ createBrain: () => brain, transcribe: async () => texts.shift(), countTurn: () => { if (full) throw new Error('full'); } });
  const c = await begin(stack);
  c.send({ type: 'turn', audio: AUDIO, state: {}, history: [] });
  assert.equal((await c.next(ofType('transcript'))).text, 'I want A');
  await waiting;
  c.send({ type: 'interrupt', why: 'merge' });
  full = true;
  c.send({ type: 'turn', audio: AUDIO, state: {}, history: [], merged: true }); // refused: the daily limit
  assert.equal((await c.next(ofType('error'))).code, 'rate_limited');
  c.send({ type: 'turn', audio: makeWav(0.01).toString('base64'), state: {}, history: [], merged: true }); // refused: not a usable clip
  assert.match((await c.next(ofType('error'))).code, /bad_audio|too_long/);
  full = false;
  c.send({ type: 'turn_text', text: 'Something else', state: {}, history: [] });
  await c.next(finished);
  const [session] = stack.store.sessionsOf(stack.user.id);
  assert.deepEqual(lines(stack.store, session.id), ['user: I want A', 'user: Something else', 'assistant: Tell me more.']);
});

test('ws: the page is told first and the store is called after; a slow or a throwing store neither delays nor breaks the call (I-3)', async () => {
  // what the server socket sends, in order, beside what the recorder is given
  const order = [];
  const realSend = WebSocket.prototype.send;
  WebSocket.prototype.send = function send(data, ...rest) {
    if (this._isServer) { try { order.push(`send:${JSON.parse(data).type}`); } catch { /* not ours */ } }
    return realSend.call(this, data, ...rest);
  };
  cleanups.push(() => { WebSocket.prototype.send = realSend; });
  const slow = (ms) => { const end = Date.now() + ms; while (Date.now() < end) { /* a store that takes this long */ } };
  const stack = await inProcess({
    userOf: () => ({ id: 'u1' }),
    record: () => ({
      observe(msg) { order.push(`store:${msg.type}`); if (msg.type === 'transcript') slow(60); if (msg.type === 'reply_delta') throw new Error('the store broke'); },
      end() { order.push('store:end'); throw new Error('the store broke'); },
    }),
  });
  const c = await begin(stack);
  order.length = 0;
  c.send({ type: 'turn_text', text: 'I feel stuck', state: {}, history: [] });
  await c.next(finished);
  await new Promise((r) => setImmediate(r));
  for (const type of ['transcript', 'reply_delta', 'story', 'state']) {
    assert.ok(order.indexOf(`send:${type}`) >= 0 && order.indexOf(`store:${type}`) > order.indexOf(`send:${type}`), `${type}: sent, then stored (${order.join(' ')})`);
  }
  assert.deepEqual(order.filter((o) => o.startsWith('store:')), ['store:transcript', 'store:state', 'store:state', 'store:reply_delta', 'store:story', 'store:state'], 'the recorder sees every message, in the order it was sent');
  assert.ok(!order.includes('send:error'), 'a throwing store is not the call\'s problem');
  // the call carries on, and ends cleanly
  c.send({ type: 'turn_text', text: 'again', state: {}, history: [] });
  await c.next(finished);
  c.ws.close(1000);
  assert.equal(await c.closed, 1000);
  await until(() => order.includes('store:end'));
  const again = await begin(stack); // the one live slot was freed
  again.send({ type: 'hello', state: {}, history: [] });
  await again.next(finished);
});

test('ws: a typed message (turn_text with typed: true) may be 1000 characters and is saved like a spoken line; a tapped chip keeps 300', async () => {
  const stack = await recorded();
  const c = await begin(stack);
  const refused = async (msg, why) => {
    c.send({ type: 'turn_text', state: {}, history: [], ...msg });
    assert.equal((await c.next(ofType('error'))).code, 'bad_request', why);
    assert.deepEqual(await c.next(ofType('state')), { type: 'state', state: 'listening' }, why);
  };
  const long = 'I have been thinking about this for a while. '.repeat(30).slice(0, 1000);
  await refused({ text: 'x'.repeat(301) }, 'a chip over 300');
  await refused({ text: 'x'.repeat(301), typed: false }, 'typed false is a chip');
  await refused({ text: 'x'.repeat(1001), typed: true }, 'typed over 1000');
  await refused({ text: 'hello', typed: 'yes' }, 'typed must be true or false');
  await refused({ text: '   ', typed: true }, 'nothing typed');
  c.send({ type: 'turn_text', text: `  ${long}  `, typed: true, state: {}, history: [] });
  assert.equal((await c.next(ofType('transcript'))).text, long.trim());
  await c.next(finished);
  c.send({ type: 'turn_text', text: 'x'.repeat(300), state: {}, history: [] });
  await c.next(finished);
  const [session] = stack.store.sessionsOf(stack.user.id);
  assert.deepEqual(lines(stack.store, session.id), [`user: ${long.trim()}`, 'assistant: Hi.', `user: ${'x'.repeat(300)}`, 'assistant: Hi.']);
  // typed and tapped lines carry the typed mark; a spoken line does not (I-2)
  c.send({ type: 'turn', audio: AUDIO, state: {}, history: [] });
  await c.next(finished);
  assert.deepEqual(stack.store.turnsOf(session.id).filter((t) => t.role === 'user').map((t) => t.typed), [true, true, false]);
});

test('ws: the last thing the person said before hanging up is saved, though it was still being turned into text when the socket closed', async () => {
  let heardLast;
  let asked = 0;
  const stack = await recorded({ transcribe: () => { asked += 1; return new Promise((resolve) => { heardLast = () => resolve('and that is all I wanted to say'); }); } });
  const c = await begin(stack);
  c.send({ type: 'hello', state: {}, history: [] });
  await c.next(finished);
  c.send({ type: 'turn', audio: AUDIO, state: {}, history: [] });
  await until(() => asked === 1);
  c.ws.close(1000); // hung up while the line was being turned into text
  await c.closed;
  await new Promise((r) => setTimeout(r, 30));
  const [session] = stack.store.sessionsOf(stack.user.id);
  assert.equal(stack.store.sessionById(session.id).endedAt, null, 'the end waits for the line');
  assert.equal(stack.slots.released, 1, 'while the slot was let go at once: nothing else waits');
  heardLast();
  await until(() => stack.ended.length === 1);
  assert.deepEqual(lines(stack.store, session.id), ['assistant: Hi.', 'user: and that is all I wanted to say']);
  assert.equal(stack.store.sessionById(session.id).endReason, 'ended');
});

test('ws: once a socket is revoked nothing it sends is handled and nothing more is sent to it, even while its close has not taken hold yet (the revoked guard alone)', async () => {
  const sam = { id: 'sam' };
  let replies = 0;
  let brains = 0;
  let counted = 0;
  const seen = [];
  const stack = await inProcess({
    userOf: () => sam,
    countTurn: () => { counted += 1; },
    createBrain: () => {
      brains += 1;
      return {
        async *reply({ signal }) {
          replies += 1;
          if (replies === 2) await new Promise((resolve) => signal.addEventListener('abort', resolve)); // this reply is still being written when the socket is revoked
          yield '@@EMO neutral\nHi.\n@@STATE {}';
        },
        close() {},
      };
    },
    record: () => ({ observe: (m) => seen.push(m.type), end() {} }),
    revokeMs: 60_000,
  });
  const c = await begin(stack);
  c.send({ type: 'hello', state: {}, history: [] });
  await c.next(finished);
  c.send({ type: 'turn_text', text: 'tell me more', state: {}, history: [] });
  await c.next((m) => m.type === 'state' && m.state === 'thinking');
  await until(() => replies === 2);
  assert.equal(stack.live.hasUser('sam'), true);
  // the server's side of the socket is held open: its close() does nothing for now, so the socket still reads as open
  const realClose = WebSocket.prototype.close;
  let held = 0;
  WebSocket.prototype.close = function close(...args) { if (this === c.ws) return realClose.apply(this, args); held += 1; return undefined; };
  try {
    const before = [brains, counted];
    const got = [];
    c.ws.on('message', (d) => got.push(JSON.parse(d.toString()).code ?? 'other'));
    assert.equal(stack.live.closeUser('sam', 'signed_out'), 1);
    assert.equal(held, 1);
    assert.equal(stack.live.hasUser('sam'), false, 'the registry lets go at once');
    assert.equal((await c.next(ofType('error'))).code, 'need_signin');
    c.send({ type: 'turn_text', text: 'still here', state: {}, history: [] });
    c.send({ type: 'turn', audio: AUDIO, state: {}, history: [] });
    c.send({ type: 'mode', value: 'free', state: {}, history: [] });
    c.send({ type: 'nonsense' });
    await new Promise((r) => setTimeout(r, 80));
    assert.deepEqual([brains, counted], before, 'what it sent was dropped: no turn was counted and no brain was made for the mode switch');
    assert.deepEqual(got, ['need_signin'], 'the page was told why, and nothing more reached it: not the stop of the reply that was cut, nor an error for what it sent');
  } finally {
    WebSocket.prototype.close = realClose;
  }
});

test('ws: a nudge is saved as (quiet) and the check-in that answers it', async () => {
  const stack = await recorded();
  const c = await begin(stack);
  c.send({ type: 'nudge', state: {}, history: [] });
  await c.next(finished);
  const [session] = stack.store.sessionsOf(stack.user.id);
  assert.deepEqual(lines(stack.store, session.id), ['user: (quiet)', 'assistant: Hi.']);
});

test('ws: a heartbeat drop ends the session with reason heartbeat and calls onEnded once', async () => {
  const stack = await recorded({ pingMs: 40 });
  const c = await begin(stack, { autoPong: false });
  c.send({ type: 'hello', state: {}, history: [] });
  await c.next(finished);
  await until(() => stack.ended.length > 0);
  await new Promise((r) => setTimeout(r, 120));
  const [session] = stack.store.sessionsOf(stack.user.id);
  assert.deepEqual(stack.ended, [session.id]);
  assert.equal(session.endReason, 'heartbeat');
});

test('ws: the call cap ends the session as cap, and a socket that just goes away as dropped', async () => {
  const capped = await recorded({ maxCallMs: 60 });
  const c = await begin(capped);
  assert.equal(await c.closed, 1000);
  await until(() => capped.ended.length === 1);
  assert.equal(capped.store.sessionsOf(capped.user.id)[0].endReason, 'cap');

  const gone = await recorded();
  const d = await begin(gone);
  d.send({ type: 'hello', state: {}, history: [] });
  await d.next(finished);
  d.ws.terminate();
  await until(() => gone.ended.length === 1);
  assert.equal(gone.store.sessionsOf(gone.user.id)[0].endReason, 'dropped');
});

// ---------- m-9: the call's rougher moments, recorded through the live socket ----------
// A brain whose first reply says one sentence and then waits to be stopped; later replies are whole.
function haltingBrain() {
  let calls = 0;
  let started;
  const first = new Promise((r) => { started = r; });
  return {
    first,
    brain: {
      async *reply({ signal }) {
        calls += 1;
        if (calls === 1) {
          yield '@@EMO neutral\nThis is the first part of it. And';
          started();
          await new Promise((resolve, reject) => signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { code: 'aborted' }))));
        }
        yield '@@EMO neutral\nTell me more about that.\n@@STATE {"step":3}';
      },
      close() {},
    },
  };
}

test('ws: a barge-in keeps what the guide had said, then the person\'s line and the new reply', async () => {
  const { brain } = haltingBrain();
  const texts = ['No wait, something else'];
  const stack = await recorded({ createBrain: () => brain, transcribe: async () => texts.shift() });
  const c = await begin(stack);
  c.send({ type: 'turn_text', text: 'I feel stuck', state: {}, history: [] });
  assert.equal((await c.next(ofType('reply_delta'))).text, 'This is the first part of it.');
  c.send({ type: 'interrupt', why: 'barge' }); // the person spoke over the guide's voice
  c.send({ type: 'turn', audio: AUDIO, state: {}, history: [], barge: true });
  await c.next(finished);
  const [session] = stack.store.sessionsOf(stack.user.id);
  assert.deepEqual(lines(stack.store, session.id), ['user: I feel stuck', 'assistant: This is the first part of it.', 'user: No wait, something else', 'assistant: Tell me more about that.']);
});

test('ws: a rescued clip with words is a line like any other; one with no words saves nothing', async () => {
  const texts = ['', 'a quiet yes'];
  const stack = await recorded({ transcribe: async () => texts.shift() });
  const c = await begin(stack);
  c.send({ type: 'turn', audio: AUDIO, state: {}, history: [], rescued: true, speechMs: 900 });
  assert.deepEqual(await c.next(finished), { type: 'state', state: 'listening', canRepeat: false });
  const [session] = stack.store.sessionsOf(stack.user.id);
  assert.deepEqual(lines(stack.store, session.id), [], 'no line, and no "sorry, I missed that"');
  c.send({ type: 'turn', audio: AUDIO, state: {}, history: [], rescued: true, speechMs: 900 });
  await c.next(finished);
  assert.deepEqual(lines(stack.store, session.id), ['user: a quiet yes', 'assistant: Hi.']);
});

test('ws: a mode switch is recorded as two sessions, each with its own turns and story', async () => {
  const stack = await recorded();
  const c = await begin(stack);
  c.send({ type: 'hello', state: {}, history: [] });
  await c.next(finished);
  c.send({ type: 'turn_text', text: 'about work', state: {}, history: [] });
  await c.next(finished);
  c.send({ type: 'mode', value: 'free', state: {}, history: [] });
  await c.next((m) => m.type === 'mode' && m.ok === true);
  await c.next(finished);
  c.send({ type: 'turn_text', text: 'about the footy', state: {}, history: [] });
  await c.next(finished);
  c.ws.close(1000);
  await until(() => stack.ended.length === 2);
  const [quest, free] = stack.store.sessionsOf(stack.user.id);
  assert.deepEqual([quest.mode, quest.endReason, free.mode, free.endReason, quest.persona, free.persona], ['quest', 'mode_switch', 'free', 'ended', 'kim', 'kim']);
  assert.deepEqual(lines(stack.store, quest.id), ['assistant: Hi.', 'user: about work', 'assistant: Hi.']);
  assert.deepEqual(lines(stack.store, free.id), ['assistant: Hi.', 'user: about the footy', 'assistant: Hi.']);
  assert.deepEqual(stack.ended, [quest.id, free.id]);
  assert.notEqual(quest.storyId, free.storyId);
});

test('ws: a socket that goes away in the middle of a reply keeps what was said, and the session ends as dropped', async () => {
  const { brain } = haltingBrain();
  const stack = await recorded({ createBrain: () => brain });
  const c = await begin(stack);
  c.send({ type: 'turn_text', text: 'I feel stuck', state: {}, history: [] });
  await c.next(ofType('reply_delta'));
  c.ws.terminate();
  await until(() => stack.ended.length === 1);
  const [session] = stack.store.sessionsOf(stack.user.id);
  assert.equal(session.endReason, 'dropped');
  assert.deepEqual(lines(stack.store, session.id), ['user: I feel stuck', 'assistant: This is the first part of it.']);
  const next = await begin(stack); // the slot is free again
  next.send({ type: 'hello', state: {}, history: [] });
  await next.next(finished);
});

test('ws: a store that throws never reaches the call: every turn is answered, and the session is ended as error', async () => {
  const f = fresh();
  let broken = false;
  const logged = [];
  const store = flaky(f.store, ['addTurn', 'saveStoryState'], () => broken);
  const ended = [];
  const stack = await inProcess({ userOf: () => f.user, record: ({ user, mode, persona }) => createRecorder({ store, user, mode, persona, onEnded: (id) => ended.push(id), log: (line) => logged.push(line) }) });
  const c = await begin(stack);
  c.send({ type: 'turn_text', text: 'saved fine', state: {}, history: [] });
  await c.next(finished);
  broken = true;
  for (const text of ['not saved', 'nor this', 'nor this either']) {
    c.send({ type: 'turn_text', text, state: {}, history: [] });
    await c.next((m) => m.type === 'transcript' && m.text === text);
    assert.deepEqual(await c.next(finished), { type: 'state', state: 'listening', canRepeat: true });
  }
  await until(() => ended.length === 1);
  const [session] = f.store.sessionsOf(f.user.id);
  assert.deepEqual([session.endReason, lines(f.store, session.id), logged.length], ['error', ['user: saved fine', 'assistant: Hi.'], 1]);
  assert.match(logged[0], /: store_error$/);
  c.ws.close(1000);
  assert.equal(await c.closed, 1000);
});

// ---------- the real server, with accounts and Live on ----------
async function liveAccounts(env = {}) {
  const avatar = await startFakeAvatar();
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'eluvo-live-'));
  const s = await startServer({
    OWNER_EMAIL: 'owner@example.com', OWNER_SETUP_TOKEN: SETUP, LIVE: '1', TMPDIR: tmp,
    AVATAR_BASE_URL: avatar.url, AVATAR_API_TOKEN: 'tok', AVATAR_PORTRAITS_DIR: path.join(tmp, 'no-portraits'), AVATAR_THUMBS_DIR: path.join(tmp, 'thumbs'),
    CLAUDE_BIN: process.execPath, CLAUDE_ARGS_PREFIX: FAKE_CLAUDE, LIVE_NUDGE_MS: '0', ...env,
  });
  cleanups.push(async () => { await s.stop(); await avatar.close(); fs.rmSync(tmp, { recursive: true, force: true }); });
  const db = openDb(path.join(s.dataDir, 'cquest.db'));
  cleanups.push(() => db.close());
  const join = async (overrides) => cookieOf(await api(s.base, '/api/auth/signup', { method: 'POST', body: goodSignup(overrides) }));
  return { ...s, ws: `ws://127.0.0.1:${s.port}/api/live`, store: createStore(db), join, avatar };
}

test('with accounts on, the video routes and the live socket need a signed-in person and this site\'s own Origin', async () => {
  const s = await liveAccounts();
  let owner = await s.join({ email: 'owner@example.com', setup_token: SETUP });
  assert.ok(owner);
  // the video session routes
  for (const method of ['POST', 'DELETE']) {
    const p = method === 'POST' ? '/avatar/sessions' : '/avatar/sessions/none';
    const body = method === 'POST' ? {} : undefined;
    assert.equal((await api(s.base, p, { method, body })).status, 401, `${method} with no cookie`);
    assert.equal((await api(s.base, p, { method, body, cookie: owner, origin: 'https://evil.example' })).status, 403, `${method} from another site`);
    assert.equal((await api(s.base, p, { method, body, cookie: owner, origin: null })).status, 403, `${method} with no Origin`);
  }
  const made = await api(s.base, '/avatar/sessions', { method: 'POST', body: {}, cookie: owner });
  assert.equal(made.status, 200);
  const sid = (await made.json()).session_id;

  // the socket
  await signedOut(connect(s.ws, { origin: s.base })); // no cookie
  assert.equal(await connect(s.ws, { headers: { cookie: owner } }).opened, 403, 'no Origin');
  assert.equal(await connect(s.ws, { headers: { cookie: owner }, origin: 'https://haiderlse.github.io' }).opened, 403, 'a listed site is not this site');
  await signedOut(connect(s.ws, { headers: { cookie: 'eluvo_sid=made-up' }, origin: s.base }));

  // the owner's call runs on Claude Code (no API key is set), and is saved against the owner
  const c = connect(s.ws, { headers: { cookie: owner }, origin: s.base });
  assert.equal(await c.opened, 'open');
  c.send({ type: 'auth', code: '' });
  await c.next(ofType('ready'));
  c.send({ type: 'start', avatarSessionId: sid });
  c.send({ type: 'hello', state: {}, history: [] });
  await c.next(finished);
  c.send({ type: 'turn_text', text: 'I feel stuck', state: {}, history: [] });
  await c.next(finished);
  c.ws.close(1000);
  await c.closed;
  const ownerId = s.store.userByEmail('owner@example.com').id;
  await until(() => s.store.sessionsOf(ownerId)[0]?.endedAt);
  const [session] = s.store.sessionsOf(ownerId);
  assert.deepEqual([session.channel, session.mode, session.persona, session.endReason], ['live', 'quest', 'kim', 'ended']);
  assert.deepEqual(lines(s.store, session.id), ['assistant: Hello there. Nice to see you.', 'user: I feel stuck', 'assistant: Hello there. Nice to see you.']);
  assert.equal(s.store.currentStory(ownerId, 'quest').state.step, 1);
  assert.ok(!s.output().includes('I feel stuck') && !s.errors().includes('I feel stuck'), 'turn text is never logged');
  assert.ok(!s.output().includes('Nice to see you') && !s.errors().includes('Nice to see you'));

  // signing out ends that person's live call at once, and it is saved as ended by the sign-out
  const second = await (await api(s.base, '/avatar/sessions', { method: 'POST', body: {}, cookie: owner })).json();
  const e = connect(s.ws, { headers: { cookie: owner }, origin: s.base });
  assert.equal(await e.opened, 'open');
  e.send({ type: 'auth', code: '' });
  await e.next(ofType('ready'));
  e.send({ type: 'start', avatarSessionId: second.session_id });
  e.send({ type: 'hello', state: {}, history: [] });
  await e.next(finished);
  assert.equal((await api(s.base, '/api/auth/logout', { method: 'POST', body: {}, cookie: owner })).status, 200);
  assert.equal((await e.next(ofType('error'))).code, 'need_signin');
  assert.equal(await e.closed, 1000);
  await until(() => s.store.sessionsOf(ownerId)[1]?.endedAt);
  assert.equal(s.store.sessionsOf(ownerId)[1].endReason, 'signed_out');
  owner = cookieOf(await api(s.base, '/api/auth/login', { method: 'POST', body: { email: 'owner@example.com', password: 'correct horse battery' } }));
  assert.ok(owner);

  // someone who is not the owner never reaches the subscription: with no API key no video session is even made for them
  const sam = await s.join();
  const before = s.avatar.calls.filter((call) => call.method === 'POST' && call.path === '/v1/sessions').length;
  const theirs = await api(s.base, '/avatar/sessions', { method: 'POST', body: {}, cookie: sam });
  assert.deepEqual([theirs.status, (await theirs.json()).error], [503, 'not_configured']);
  assert.equal(s.avatar.calls.filter((call) => call.method === 'POST' && call.path === '/v1/sessions').length, before);
  assert.deepEqual(s.store.sessionsOf(s.store.userByEmail('sam@example.com').id), []);

  // AI replies turned off after the video session was made: the start is refused, and the video session is closed at once
  const mine = await (await api(s.base, '/avatar/sessions', { method: 'POST', body: {}, cookie: owner })).json();
  s.store.setConsent(ownerId, { kind: 'ai', value: 'No' });
  const off = await api(s.base, '/avatar/sessions', { method: 'POST', body: {}, cookie: owner });
  assert.deepEqual([off.status, (await off.json()).error], [403, 'no_ai_consent']);
  const d = connect(s.ws, { headers: { cookie: owner }, origin: s.base });
  assert.equal(await d.opened, 'open');
  d.send({ type: 'auth', code: '' });
  await d.next(ofType('ready'));
  d.send({ type: 'start', avatarSessionId: mine.session_id });
  assert.equal((await d.next(ofType('error'))).code, 'no_ai_consent');
  assert.equal(await d.closed, 1000);
  await until(() => s.avatar.calls.some((call) => call.method === 'DELETE' && call.path === `/v1/sessions/${mine.session_id}`));
  assert.equal(s.store.sessionsOf(ownerId).length, 2, 'nothing new was saved');
  // ending a video session is still allowed (the page tidies up), and the released one is gone
  assert.equal((await api(s.base, `/avatar/sessions/${mine.session_id}`, { method: 'DELETE', cookie: owner })).status, 404);
});

test('someone who is not the owner is always answered through the API key, never Claude Code: on a live start, at a mode switch and in typed chat (m-9)', async () => {
  // replies are streamed; a session's summary is one whole answer, and it goes the same way
  const summary = JSON.stringify({ fields: [{ name: 'target_industry', value: 'Hospitality', turn: 1 }], records: [], safety: { out_of_scope: false, support_reason: null } });
  const anthropic = await startFakeAnthropic({ reply: (body) => (body.stream ? '@@EMO warm\nThis came from the API.\n@@STATE {"step":1}' : summary) });
  cleanups.push(() => anthropic.close());
  const replies = () => anthropic.calls.filter((call) => call.stream);
  const marks = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'eluvo-mark-')), 'claude-started');
  cleanups.push(() => fs.rmSync(path.dirname(marks), { recursive: true, force: true }));
  const s = await liveAccounts({ ANTHROPIC_API_KEY: 'sk-ant-fake', ANTHROPIC_BASE_URL: anthropic.url, FAKE_CLAUDE_MARK_FILE: marks, LIVE_SWITCH_MS: '1',
    PROFILE_CLAUDE_BIN: process.execPath, PROFILE_CLAUDE_ARGS_PREFIX: fileURLToPath(new URL('./fakes/fake-claude-profile.mjs', import.meta.url)), FAKE_CLAUDE_PROFILE_LOG: marks });
  const owner = await s.join({ email: 'owner@example.com', setup_token: SETUP });
  const sam = await s.join();
  const samId = s.store.userByEmail('sam@example.com').id;

  // a live call: the start, a turn, and a mode switch
  const made = await (await api(s.base, '/avatar/sessions', { method: 'POST', body: {}, cookie: sam })).json();
  const c = connect(s.ws, { headers: { cookie: sam }, origin: s.base });
  assert.equal(await c.opened, 'open');
  c.send({ type: 'auth', code: '' });
  await c.next(ofType('ready'));
  c.send({ type: 'start', avatarSessionId: made.session_id });
  c.send({ type: 'hello', state: {}, history: [] });
  assert.equal((await c.next(ofType('reply_delta'))).text, 'This came from the API.');
  await c.next(finished);
  c.send({ type: 'turn_text', text: 'I want to work in hospitality', state: {}, history: [] });
  await c.next(finished);
  await new Promise((r) => setTimeout(r, 10));
  c.send({ type: 'mode', value: 'free', state: {}, history: [] });
  await c.next((m) => m.type === 'mode' && m.ok === true);
  assert.equal((await c.next(ofType('reply_delta'))).text, 'This came from the API.');
  await c.next(finished);
  c.ws.close(1000);
  await c.closed;
  assert.equal(replies().length, 3);
  assert.deepEqual([...new Set(anthropic.calls.map((call) => `${call.key} ${call.path}`))], ['sk-ant-fake /v1/messages']);
  assert.ok(!fs.existsSync(marks), 'Claude Code was never started for them');
  await until(() => s.store.sessionsOf(samId).filter((x) => x.endedAt).length === 2);
  assert.deepEqual(s.store.sessionsOf(samId).map((x) => `${x.channel}:${x.mode}`), ['live:quest', 'live:free']);
  // and so are the summaries of the two ended calls
  await until(() => s.store.sessionsOf(samId).filter((x) => x.summaryStatus === 'done').length === 2, 8000);
  const summaries = anthropic.calls.filter((call) => !call.stream);
  assert.equal(summaries.length, 1, 'one model call: the free chat had no line of theirs, so it was skipped');
  assert.ok(!fs.existsSync(marks), 'nor was it started for their summaries');
  // end to end: their live call, summarised by the API, filled their profile
  const call = s.store.sessionsOf(samId).find((x) => x.channel === 'live' && x.mode === 'quest');
  assert.deepEqual([call.summaryStatus, call.attempts, call.endReason], ['done', 1, 'mode_switch']);
  const filled = s.store.getFields(samId).target_industry;
  assert.deepEqual([filled.value, filled.source, filled.sessionId], ['Hospitality', 'session', call.id]);
  assert.deepEqual([summaries[0].model, summaries[0].output_config.effort, summaries[0].output_config.format.type, summaries[0].key], ['claude-haiku-5-5', 'low', 'json_schema', 'sk-ant-fake']);
  assert.match(summaries[0].messages[0].content, /\[0\] Kim: "This came from the API\."\n\[1\] Person: "I want to work in hospitality"/);
  assert.equal(s.store.turnsOf(call.id)[1].typed, true);

  // the owner, on the same server, is answered by Claude Code: the subscription is the owner's alone
  const mine = await (await api(s.base, '/avatar/sessions', { method: 'POST', body: {}, cookie: owner })).json();
  const o = connect(s.ws, { headers: { cookie: owner }, origin: s.base });
  assert.equal(await o.opened, 'open');
  o.send({ type: 'auth', code: '' });
  await o.next(ofType('ready'));
  o.send({ type: 'start', avatarSessionId: mine.session_id });
  o.send({ type: 'hello', state: {}, history: [] });
  assert.equal((await o.next(ofType('reply_delta'))).text, 'Hello there.');
  await o.next(finished);
  o.ws.close(1000);
  await o.closed;
  assert.equal(replies().length, 3);
  assert.ok(fs.existsSync(marks));
});

test('with no OWNER_EMAIL the live socket and the video routes are as before', async () => {
  const avatar = await startFakeAvatar();
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'eluvo-live-'));
  const s = await startServer({ LIVE: '1', TMPDIR: tmp, AVATAR_BASE_URL: avatar.url, AVATAR_API_TOKEN: 'tok', AVATAR_PORTRAITS_DIR: path.join(tmp, 'no-portraits'), AVATAR_THUMBS_DIR: path.join(tmp, 'thumbs'), CLAUDE_BIN: process.execPath, CLAUDE_ARGS_PREFIX: FAKE_CLAUDE });
  cleanups.push(async () => { await s.stop(); await avatar.close(); fs.rmSync(tmp, { recursive: true, force: true }); });
  const made = await api(s.base, '/avatar/sessions', { method: 'POST', body: {}, origin: null });
  assert.equal(made.status, 200);
  const c = connect(`ws://127.0.0.1:${s.port}/api/live`); // no Origin, no cookie
  assert.equal(await c.opened, 'open');
  c.send({ type: 'auth', code: '' });
  await c.next(ofType('ready'));
  c.send({ type: 'start', avatarSessionId: (await made.json()).session_id });
  c.send({ type: 'hello', state: {}, history: [] });
  await c.next(finished);
  assert.ok(!fs.existsSync(path.join(s.dataDir, 'cquest.db')), 'no database is made');
});

test('recorder: "Start over" during a call (the story is closed on the server) ends that session as story_reset and carries on in the fresh story', () => {
  const f = fresh();
  const { rec, feed, ended } = recorderFor(f);
  feed(heard('hello'), said('Hi.'), DONE, { type: 'story', state: { step: 3, setting: 'A cafe' } });
  const old = f.store.currentStory(f.user.id, 'quest');
  f.store.closeStory(f.user.id, 'quest'); // POST /api/story/reset, from the page, while the call is open
  feed(heard('a new start'), said('Sure.'), DONE, { type: 'story', state: { step: 1 } });
  const [first, second] = only(f.store, f.user);
  assert.deepEqual([first.endReason, first.storyId, second.endedAt, second.mode], ['story_reset', old.id, null, 'quest']);
  assert.deepEqual(ended, [first.id], 'the ended session goes to be summarised');
  const now = f.store.currentStory(f.user.id, 'quest');
  assert.notEqual(now.id, old.id);
  assert.equal(second.storyId, now.id);
  assert.deepEqual(lines(f.store, first.id), ['user: hello', 'assistant: Hi.']);
  assert.deepEqual(lines(f.store, second.id), ['user: a new start', 'assistant: Sure.']);
  // the page's history is the fresh story only, and its state did not inherit the old one's
  assert.deepEqual(f.store.storyTurns(now.id), [{ role: 'user', content: 'a new start' }, { role: 'assistant', content: 'Sure.' }]);
  assert.deepEqual([now.state.step, now.state.setting], [1, null]);
  // clearing the OTHER kind of story changes nothing for this call
  f.store.closeStory(f.user.id, 'free');
  feed(heard('still here'));
  assert.equal(only(f.store, f.user).length, 2);
  rec.end('ended');
});
