// The message and turn logic of a live call, with no browser: server messages and avatar events in,
// calls on a CQuest-shaped fake and a send function out.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { createCallState } = createRequire(import.meta.url)('../../live-state.js');

const OPENERS = [['I feel stuck', 'I feel stuck'], ['Interview coming up', 'I have got an interview coming up']];
function rig({ now, openers = OPENERS } = {}) {
  // subs: the captions (what Ali says). caps: every subtitle set, with its kind, the thinking placeholder included.
  const log = { order: [], user: [], guide: [], subs: [], caps: [], sent: [], notes: [], ended: [], shows: 0, support: 0, chips: [], controls: [] };
  const q = {
    showSupport: () => { log.support++; },
    addUser: (t) => { log.user.push(t); log.order.push(['user', t]); },
    addGuide: (t, st) => { log.guide.push([t, st]); log.order.push(['guide', t]); },
    setSubtitle: (t, kind = '') => { log.caps.push([t, kind]); if (kind !== 'thinking') log.subs.push(t); },
    getState: () => ({ step: 2 }),
    getHistory: () => [{ role: 'assistant', content: 'Hi.' }],
  };
  const ui = {
    note: (t) => log.notes.push(t), end: (m, needCode) => log.ended.push([m, needCode === 'signin' ? 'signin' : !!needCode]), show: () => { log.shows++; },
    chips: (list) => log.chips.push(list.map((c) => c.label)),
    controls: (c) => log.controls.push({ ...c }),
  };
  const st = createCallState({ q, send: (m) => log.sent.push(m), ui, now, openers: () => openers });
  const types = () => log.sent.map((m) => m.type);
  const chips = () => log.chips.at(-1) || [];   // what is showing now
  const controls = () => log.controls.at(-1);   // which call controls are enabled now
  return { st, log, types, chips, controls };
}
const say = (st, ...texts) => texts.forEach((text) => st.onServer({ type: 'reply_delta', text }));
const start = (st, text) => st.onAvatar({ type: 'utterance_start', text });

test('a normal turn gives one addUser and one addGuide with the joined sentences and the story', () => {
  const { st, log } = rig();
  st.onServer({ type: 'transcript', text: 'I feel stuck' });
  st.onServer({ type: 'state', state: 'thinking' });
  st.onServer({ type: 'state', state: 'speaking' });
  say(st, 'Hello there.', 'Nice to see you.');
  assert.deepEqual(log.subs, []);   // captions follow his voice, not the deltas
  start(st, 'Hello there.'); start(st, 'Nice to see you.');
  st.onServer({ type: 'story', state: { step: 1 } });
  st.onServer({ type: 'state', state: 'listening' });
  assert.deepEqual(log.user, ['I feel stuck']);
  assert.deepEqual(log.guide, [['Hello there. Nice to see you.', { step: 1 }]]);
  assert.deepEqual(log.subs, ['Hello there.', 'Nice to see you.']);
});

test('a turn with no story is committed on listening with null', () => {
  const { st, log } = rig();
  st.onServer({ type: 'transcript', text: 'hi' });
  say(st, 'One.', 'Two.');
  st.onServer({ type: 'state', state: 'listening' });
  st.onServer({ type: 'state', state: 'listening' });
  assert.deepEqual(log.guide, [['One. Two.', null]]);
});

test('a turn is never committed twice', () => {
  const { st, log } = rig();
  say(st, 'Hi.');
  st.onServer({ type: 'story', state: { step: 2 } });
  st.onServer({ type: 'story', state: { step: 3 } });
  st.onServer({ type: 'state', state: 'listening' });
  assert.equal(log.guide.length, 1);
});

test('barge-in: speech_start, then interrupt on the real start; late deltas and story are ignored; only what became audible is saved', () => {
  const { st, log, types } = rig();
  st.onServer({ type: 'transcript', text: 'tell me' });
  st.onServer({ type: 'state', state: 'speaking' });
  say(st, 'Alpha.', 'Beta.', 'Gamma.');
  start(st, 'Alpha.'); start(st, 'Beta.');
  st.onSpeechStart(); st.onSpeechRealStart();
  assert.deepEqual(types().slice(-2), ['speech_start', 'interrupt']);
  assert.deepEqual(log.guide, [['Alpha. Beta.', null]]);
  const subs = log.subs.length;
  say(st, 'Delta.');
  st.onServer({ type: 'story', state: { step: 9 } });
  st.onServer({ type: 'state', state: 'listening' });
  assert.equal(log.guide.length, 1);
  assert.equal(log.subs.length, subs);
  // the next transcript opens a fresh turn
  st.onServer({ type: 'transcript', text: 'sorry, go on' });
  say(st, 'Fresh.');
  st.onServer({ type: 'state', state: 'listening' });
  assert.deepEqual(log.guide[1], ['Fresh.', null]);
});

test('barge-in before anything was audible saves nothing', () => {
  const { st, log, types } = rig();
  st.onServer({ type: 'transcript', text: 'tell me' });
  st.onServer({ type: 'state', state: 'speaking' });
  say(st, 'Alpha.');
  st.onSpeechStart(); st.onSpeechRealStart();
  assert.deepEqual(types().slice(-2), ['speech_start', 'interrupt']);
  st.onServer({ type: 'story', state: { step: 4 } });
  st.onServer({ type: 'state', state: 'listening' });
  assert.equal(log.guide.length, 0);
});

test('speech while Ali is not speaking sends only speech_start', () => {
  const { st, types } = rig();
  st.onServer({ type: 'state', state: 'listening' });
  st.onSpeechStart();
  assert.deepEqual(types(), ['speech_start']);
});

test('spoke is sent once per turn, on the first utterance_start', () => {
  const { st, types } = rig();
  st.helloSent();
  say(st, 'Hi.', 'Again.');
  start(st, 'Hi.'); start(st, 'Again.');
  assert.deepEqual(types(), ['spoke']);
  st.onServer({ type: 'state', state: 'listening' });
  st.turnSent();
  st.onServer({ type: 'transcript', text: 'go on' });
  say(st, 'Reply.', 'More.');
  start(st, 'Reply.'); start(st, 'More.');
  assert.deepEqual(types(), ['spoke', 'spoke']);
});

test('call-ending error codes end the call with the right copy', () => {
  const problem = "Kim's live video had a problem.";
  const cases = [
    [{ code: 'busy' }, [['Kim is with someone right now. Try again in a few minutes.', false]]],
    [{ code: 'call_ended', message: 'That is the end of our time.' }, [['That is the end of our time.', false]]],
    [{ code: 'need_code' }, [['', true]]],
    [{ code: 'need_signin', message: 'You have been signed out.' }, [['', 'signin']]],
    [{ code: 'bad_session', message: 'That video session is not valid. Start again.' }, [['That video session is not valid. Start again.', false]]],
    [{ code: 'avatar_auth', message: "Kim's video service refused the server's key." }, [[problem, false]]],
    [{ code: 'unreachable' }, [[problem, false]]],
    [{ code: 'not_connected' }, [[problem, false]]],
    [{ code: 'bad_response' }, [[problem, false]]],
    [{ code: 'weird' }, [[problem, false]]],
  ];
  for (const [err, ended] of cases) {
    const { st, log } = rig();
    st.onServer({ type: 'error', ...err });
    assert.deepEqual(log.ended, ended, err.code);
    assert.deepEqual(log.notes, [], err.code);
  }
});

test('recoverable error codes show a short note and keep the call', () => {
  for (const code of ['stt_failed', 'brain_failed', 'brain_timeout', 'refused', 'bad_request', 'rate_limited', 'bad_audio', 'too_long']) {
    const { st, log } = rig();
    st.onServer({ type: 'error', code });
    assert.deepEqual(log.ended, [], code);
    assert.equal(log.notes.length, 1, code);
    assert.ok(log.notes[0].length > 10, code);
    const withMsg = rig();
    withMsg.st.onServer({ type: 'error', code, message: 'Server says try again.' });
    assert.deepEqual(withMsg.log.notes, ['Server says try again.'], code);
    assert.deepEqual(withMsg.log.ended, [], code);
  }
});

test('the next transcript clears the note', () => {
  const { st, log } = rig();
  st.onServer({ type: 'error', code: 'bad_audio' });
  st.onServer({ type: 'transcript', text: 'ok again' });
  assert.equal(log.notes.at(-1), '');
});

test('nothing happens after the call has ended', () => {
  const { st, log } = rig();
  st.end();
  st.onServer({ type: 'transcript', text: 'x' });
  say(st, 'late');
  st.onServer({ type: 'story', state: {} });
  st.onServer({ type: 'state', state: 'listening' });
  st.onServer({ type: 'error', code: 'busy' });
  start(st, 'late'); st.onSpeechStart(); st.turnSent();
  assert.deepEqual([log.user, log.guide, log.subs, log.sent, log.ended, log.notes], [[], [], [], [], [], []]);
});

test('listenReady does not overwrite a state the server already sent', () => {
  const a = rig(); a.st.listenReady(); assert.equal(a.st.s.srv, 'listening');
  const b = rig(); b.st.onServer({ type: 'state', state: 'thinking' }); b.st.listenReady(); assert.equal(b.st.s.srv, 'thinking');
});

test('ending the call saves what Ali had started to say, once', () => {
  const { st, log } = rig();
  st.onServer({ type: 'transcript', text: 'go' });
  say(st, 'One.', 'Two.');
  start(st, 'One.');
  st.end(); st.end();
  assert.deepEqual(log.guide, [['One.', null]]);
});

// the server sends story and listening once the sentences are queued, while the avatar is still speaking them
function committedTurn(st) {
  st.helloSent();
  st.onServer({ type: 'transcript', text: 'tell me' });
  st.onServer({ type: 'state', state: 'speaking' });
  say(st, 'One.', 'Two.');
  st.onServer({ type: 'story', state: { step: 1 } });
  st.onServer({ type: 'state', state: 'listening' });
}
test('barge-in after the turn was committed interrupts but saves nothing more', () => {
  const { st, log, types } = rig();
  committedTurn(st);
  start(st, 'One.'); start(st, 'Two.');
  st.onSpeechStart(); st.onSpeechRealStart();
  assert.equal(log.guide.length, 1);
  assert.deepEqual(types().filter((t) => t !== 'spoke'), ['speech_start', 'interrupt']);
});
test('utterances after the commit drive the pill but do not open a turn; the next turn commits only its own text', () => {
  const { st, log } = rig();
  committedTurn(st);
  const shows = log.shows;
  start(st, 'One.');
  assert.equal(st.s.audible, true);
  assert.ok(log.shows > shows);
  assert.equal(st.s.turn, null);
  st.onAvatar({ type: 'utterance_end' });
  assert.equal(st.s.audible, false);
  st.onServer({ type: 'transcript', text: 'next' });
  say(st, 'Fresh.');
  start(st, 'Fresh.');
  st.onServer({ type: 'story', state: { step: 2 } });
  assert.deepEqual(log.guide, [['One. Two.', { step: 1 }], ['Fresh.', { step: 2 }]]);
});
test('spoke is sent once for a turn even when the first utterance_start comes after the commit', () => {
  const { st, types } = rig();
  committedTurn(st);
  start(st, 'One.'); start(st, 'Two.');
  assert.deepEqual(types().filter((t) => t === 'spoke'), ['spoke']);
});

// ---------- turn-taking: when to interrupt, done_speaking, spoke ----------
const end = (st) => st.onAvatar({ type: 'utterance_end' });
const count = (types, t) => types().filter((x) => x === t).length;

test('barge-in in the gap between two tail utterances sends interrupt', () => {
  const { st, types } = rig();
  committedTurn(st);
  start(st, 'One.'); end(st);   // the gap: nothing audible, the server already said listening
  assert.equal(st.s.audible, false);
  st.onSpeechStart(); st.onSpeechRealStart();
  assert.deepEqual(types().filter((t) => t !== 'spoke'), ['speech_start', 'interrupt']);
});

test('speech while Ali is thinking sends interrupt', () => {
  const { st, types } = rig();
  st.onServer({ type: 'state', state: 'listening' });
  st.turnSent();
  st.onSpeechStart(); st.onSpeechRealStart();
  assert.deepEqual(types(), ['speech_start', 'interrupt']);
});

test('no interrupt once every sentence has been spoken', () => {
  const { st, types } = rig();
  committedTurn(st);
  start(st, 'One.'); end(st); start(st, 'Two.'); end(st);
  st.onSpeechStart(); st.onSpeechRealStart();
  assert.deepEqual(types().filter((t) => t !== 'spoke' && t !== 'done_speaking'), ['speech_start']);
});

test('done_speaking is sent once, when every sentence has ended and the reply is complete', () => {
  const { st, types } = rig();
  st.helloSent();
  st.onServer({ type: 'state', state: 'speaking' });
  say(st, 'One.', 'Two.');
  start(st, 'One.'); end(st); start(st, 'Two.'); end(st);
  assert.equal(count(types, 'done_speaking'), 0);   // the reply may still have more sentences
  st.onServer({ type: 'state', state: 'listening' });
  assert.equal(count(types, 'done_speaking'), 1);
  end(st);
  st.onServer({ type: 'state', state: 'listening' });
  assert.equal(count(types, 'done_speaking'), 1);
});

test('done_speaking after the reply is complete waits for the last utterance_end, cancelled ones included', () => {
  const { st, types } = rig();
  committedTurn(st);
  start(st, 'One.'); end(st);
  assert.equal(count(types, 'done_speaking'), 0);
  st.onAvatar({ type: 'utterance_end', cancelled: true });
  assert.equal(count(types, 'done_speaking'), 1);
});

test('done_speaking is never sent for a cut turn', () => {
  const { st, types } = rig();
  committedTurn(st);
  start(st, 'One.');
  st.onSpeechStart(); st.onSpeechRealStart();
  end(st); end(st);
  st.onServer({ type: 'state', state: 'listening' });
  assert.equal(count(types, 'done_speaking'), 0);
});

test("an old turn's utterance_start after turnSent does not use up spoke", () => {
  const { st, types } = rig();
  st.helloSent();
  say(st, 'One.', 'Two.');
  start(st, 'One.');
  st.onServer({ type: 'state', state: 'listening' });
  assert.equal(count(types, 'spoke'), 1);
  st.turnSent();
  start(st, 'Two.');   // the old tail, before the new transcript
  assert.equal(count(types, 'spoke'), 1);
  st.onServer({ type: 'transcript', text: 'next' });
  say(st, 'Fresh.');
  start(st, 'Fresh.');
  assert.equal(count(types, 'spoke'), 2);
});

test('when the person is mid-speech and Ali starts speaking, interrupt is sent at once', () => {
  const a = rig();
  a.st.onServer({ type: 'state', state: 'listening' });
  a.st.onSpeechStart(); a.st.onSpeechRealStart();
  assert.deepEqual(a.types(), ['speech_start']);
  a.st.onServer({ type: 'state', state: 'speaking' });
  assert.deepEqual(a.types(), ['speech_start', 'interrupt']);

  const b = rig();
  b.st.onServer({ type: 'state', state: 'listening' });
  b.st.onSpeechStart(); b.st.onSpeechRealStart();
  start(b.st, 'Hi.');
  assert.deepEqual(b.types(), ['speech_start', 'interrupt']);

  const c = rig();   // after the person stopped, Ali may speak
  c.st.onServer({ type: 'state', state: 'listening' });
  c.st.onSpeechStart(); c.st.onSpeechRealStart();
  c.st.speechEnded();
  c.st.onServer({ type: 'state', state: 'speaking' });
  start(c.st, 'Hi.');
  assert.deepEqual(c.types(), ['speech_start']);
});

test("a cut turn's story is dropped but still shows the support box when it asks for support", () => {
  const { st, log } = rig();
  st.onServer({ type: 'transcript', text: 'help' });
  st.onServer({ type: 'state', state: 'speaking' });
  say(st, 'Alpha.');
  st.onSpeechStart(); st.onSpeechRealStart();
  st.onServer({ type: 'story', state: { step: 2, support: false } });
  assert.equal(log.support, 0);
  st.onServer({ type: 'story', state: { step: 2, support: true } });
  assert.equal(log.support, 1);
  assert.equal(log.guide.length, 0);
});

test('a reply left owing ends (a quiet stop) does not take the next turn\'s ends: done_speaking after its last sentence, once', () => {
  const { st, types } = rig();
  st.helloSent();
  st.onServer({ type: 'state', state: 'speaking' });
  say(st, 'One.', 'Two.');
  start(st, 'One.'); end(st);
  st.onServer({ type: 'state', state: 'listening' });   // 'Two.' was stopped on the server; its end never comes
  assert.equal(count(types, 'done_speaking'), 0);
  st.turnSent();
  st.onServer({ type: 'transcript', text: 'next' });   // the server stopped the avatar before this turn began
  st.onServer({ type: 'state', state: 'thinking' });
  st.onServer({ type: 'state', state: 'speaking' });
  say(st, 'Fresh.', 'More.');
  st.onServer({ type: 'state', state: 'listening' });
  start(st, 'Fresh.'); end(st);
  assert.equal(count(types, 'done_speaking'), 0);   // only the first of the new reply's two sentences has ended
  start(st, 'More.'); end(st);
  assert.equal(count(types, 'done_speaking'), 1);
  end(st);
  st.onServer({ type: 'state', state: 'listening' });
  assert.equal(count(types, 'done_speaking'), 1);
});

test('a flicker (speech start then misfire) while Ali speaks sends speech_start, no interrupt, commits nothing', () => {
  const { st, log, types } = rig();
  st.onServer({ type: 'transcript', text: 'tell me' });
  st.onServer({ type: 'state', state: 'speaking' });
  say(st, 'Alpha.', 'Beta.');
  start(st, 'Alpha.');
  st.onSpeechStart();
  st.onMisfire();
  assert.deepEqual(types(), ['speech_start']);
  assert.equal(log.guide.length, 0);
  assert.equal(st.s.ignoring, false);
  say(st, 'Gamma.');
  st.onServer({ type: 'story', state: { step: 1 } });
  st.onServer({ type: 'state', state: 'listening' });
  assert.deepEqual(log.guide, [['Alpha. Beta. Gamma.', { step: 1 }]]);
});

test('a real start while Ali speaks sends interrupt and commits what was spoken', () => {
  const { st, log, types } = rig();
  st.onServer({ type: 'transcript', text: 'tell me' });
  st.onServer({ type: 'state', state: 'speaking' });
  say(st, 'Alpha.', 'Beta.');
  start(st, 'Alpha.');
  st.onSpeechStart();
  assert.deepEqual(types(), ['speech_start']);
  st.onSpeechRealStart();
  assert.deepEqual(types(), ['speech_start', 'interrupt']);
  assert.deepEqual(log.guide, [['Alpha.', null]]);
});

test('a flicker then an arriving utterance_start does not interrupt; a real start then one does', () => {
  const a = rig();
  a.st.onServer({ type: 'state', state: 'listening' });
  a.st.onSpeechStart();
  a.st.onServer({ type: 'state', state: 'speaking' });
  start(a.st, 'Hi.');
  assert.deepEqual(a.types(), ['speech_start']);
  a.st.onMisfire();
  start(a.st, 'Again.');
  assert.deepEqual(a.types(), ['speech_start']);

  const b = rig();
  b.st.onServer({ type: 'state', state: 'listening' });
  b.st.onSpeechStart();
  b.st.onSpeechRealStart();
  start(b.st, 'Hi.');
  assert.deepEqual(b.types(), ['speech_start', 'interrupt']);
});

test('a real start while Ali is silent with nothing owed sends no interrupt', () => {
  const { st, types } = rig();
  st.onServer({ type: 'state', state: 'listening' });
  st.onSpeechStart();
  st.onSpeechRealStart();
  assert.deepEqual(types(), ['speech_start']);
});

test('a real start, then a misfire, then Ali speaking gives no interrupt', () => {
  const { st, types } = rig();
  st.onServer({ type: 'state', state: 'listening' });
  st.onSpeechStart(); st.onSpeechRealStart();
  st.onMisfire();
  st.onServer({ type: 'state', state: 'speaking' });
  start(st, 'Hi.');
  assert.deepEqual(types(), ['speech_start']);
});

test('a flicker, then state speaking, then a real start gives interrupt', () => {
  const { st, types } = rig();
  st.onServer({ type: 'state', state: 'listening' });
  st.onSpeechStart();
  st.onServer({ type: 'state', state: 'speaking' });
  assert.deepEqual(types(), ['speech_start']);
  st.onSpeechRealStart();
  assert.deepEqual(types(), ['speech_start', 'interrupt']);
});

test('a short segment ending while Ali speaks: no interrupt, clip dropped, his turn still commits and finishes', () => {
  const { st, log, types } = rig();
  st.onServer({ type: 'transcript', text: 'tell me' });
  st.onServer({ type: 'state', state: 'speaking' });
  say(st, 'Alpha.', 'Beta.');
  st.turnSent();
  start(st, 'Alpha.');
  st.onSpeechStart();
  assert.equal(st.shouldSendClip(), false);
  st.speechEnded();   // a backchannel or a cough: it ends without a real start
  assert.deepEqual(types(), ['speech_start']);
  assert.equal(st.s.ignoring, false);
  st.onAvatar({ type: 'utterance_end' });
  start(st, 'Beta.');
  st.onServer({ type: 'state', state: 'listening' });
  st.onAvatar({ type: 'utterance_end' });
  assert.deepEqual(log.guide, [['Alpha. Beta.', null]]);
  assert.equal(count(types, 'done_speaking'), 1);
});

test('a short segment ending while Ali is silent with nothing owed is sent as a turn', () => {
  const { st } = rig();
  st.onServer({ type: 'state', state: 'listening' });
  st.onSpeechStart();
  assert.equal(st.shouldSendClip(), true);
});

test('a long segment (real start) while Ali speaks interrupts and its clip is sent', () => {
  const { st, types } = rig();
  st.onServer({ type: 'transcript', text: 'tell me' });
  st.onServer({ type: 'state', state: 'speaking' });
  say(st, 'Alpha.');
  start(st, 'Alpha.');
  st.onSpeechStart(); st.onSpeechRealStart();
  assert.deepEqual(types().slice(-1), ['interrupt']);
  assert.equal(st.shouldSendClip(), true);
  st.speechEnded();
  assert.equal(st.shouldSendClip(), true);   // Ali is silent now, nothing owed
});

// ---------- pieces: several sentences in one /say share a piece number; utterance_end counts pieces ----------
const piece = (st, n, ...texts) => texts.forEach((text) => st.onServer({ type: 'reply_delta', text, piece: n }));

test('done_speaking counts pieces, not sentences: once, and only when every piece has ended', () => {
  const { st, log, types } = rig();
  st.helloSent();
  st.onServer({ type: 'state', state: 'speaking' });
  piece(st, 1, 'That sounds like a lot.');
  piece(st, 2, 'Work and study at once.', 'What is the hardest bit?');
  st.onServer({ type: 'state', state: 'listening' });
  assert.deepEqual(log.subs, []);
  start(st, 'That sounds like a lot.'); end(st);
  assert.equal(count(types, 'done_speaking'), 0);   // piece 2 is still owed
  start(st, 'Work and study at once. What is the hardest bit?');
  assert.equal(count(types, 'spoke'), 1);
  end(st);
  assert.equal(count(types, 'done_speaking'), 1);
  end(st); st.onServer({ type: 'state', state: 'listening' });
  assert.equal(count(types, 'done_speaking'), 1);
  assert.equal(count(types, 'spoke'), 1);
  assert.deepEqual(log.subs, ['That sounds like a lot.', 'Work and study at once. What is the hardest bit?']);
});

test('a one-piece reply of several sentences is done after its single utterance_end', () => {
  const { st, log, types } = rig();
  st.helloSent();
  st.onServer({ type: 'state', state: 'speaking' });
  piece(st, 7, 'Oh, nice.', 'That is a great start.');
  start(st, 'Oh, nice. That is a great start.');
  st.onServer({ type: 'story', state: { step: 1 } });
  st.onServer({ type: 'state', state: 'listening' });
  end(st);
  assert.equal(count(types, 'done_speaking'), 1);
  assert.deepEqual(log.guide, [['Oh, nice. That is a great start.', { step: 1 }]]);
});

test('a piece that is still owed keeps Ali "with more to say", so a real start interrupts', () => {
  const { st, types } = rig();
  st.helloSent();
  st.onServer({ type: 'state', state: 'speaking' });
  piece(st, 1, 'This is the first piece.');
  piece(st, 2, 'One more.', 'And another.');
  st.onServer({ type: 'state', state: 'listening' });
  start(st, 'This is the first piece.'); end(st);   // the gap before piece 2
  st.onSpeechStart(); st.onSpeechRealStart();
  assert.deepEqual(types().filter((t) => t !== 'spoke'), ['speech_start', 'interrupt']);
});

test('barge-in during a multi-sentence piece saves the whole piece that started, and nothing after', () => {
  const { st, log, types } = rig();
  st.onServer({ type: 'transcript', text: 'tell me' });
  st.onServer({ type: 'state', state: 'speaking' });
  piece(st, 3, 'Alpha one.');
  piece(st, 4, 'Beta two.', 'Gamma three.');
  start(st, 'Alpha one.'); end(st);
  start(st, 'Beta two. Gamma three.');
  st.onSpeechStart(); st.onSpeechRealStart();
  assert.deepEqual(types().slice(-1), ['interrupt']);
  assert.deepEqual(log.guide, [['Alpha one. Beta two. Gamma three.', null]]);
  const subs = log.subs.length;
  piece(st, 5, 'Delta late.');   // the ignore window: late captions of the cut turn
  st.onServer({ type: 'story', state: { step: 9 } });
  st.onServer({ type: 'state', state: 'listening' });
  end(st);
  assert.equal(log.subs.length, subs);
  assert.equal(log.guide.length, 1);
  assert.equal(count(types, 'done_speaking'), 0);
});

test('a reply left owing a piece (a quiet stop) does not take the next reply\'s piece ends', () => {
  const { st, types } = rig();
  st.helloSent();
  st.onServer({ type: 'state', state: 'speaking' });
  piece(st, 1, 'Hi there, welcome in.');
  piece(st, 2, 'Good to see you.', 'How is it going?');
  start(st, 'Hi there, welcome in.'); end(st);
  st.onServer({ type: 'state', state: 'listening' });   // piece 2 was stopped on the server
  st.turnSent();
  st.onServer({ type: 'transcript', text: 'next' });
  st.onServer({ type: 'state', state: 'speaking' });
  piece(st, 3, 'Fresh reply here now.');
  piece(st, 4, 'More.', 'And more.');
  st.onServer({ type: 'state', state: 'listening' });
  start(st, 'Fresh reply here now.'); end(st);
  assert.equal(count(types, 'done_speaking'), 0);
  start(st, 'More. And more.'); end(st);
  assert.equal(count(types, 'done_speaking'), 1);
});

test('nothing happens after the call has ended, with pieces too', () => {
  const { st, log } = rig();
  st.end();
  piece(st, 1, 'late.', 'later.');
  start(st, 'late. later.'); end(st);
  st.onServer({ type: 'state', state: 'listening' });
  assert.deepEqual([log.guide, log.subs, log.sent], [[], [], []]);
});

// ---------- captions follow his voice: each piece's text is shown when the avatar starts saying it ----------
test('a two-piece turn shows each piece whole on its utterance_start, and nothing on the deltas', () => {
  const { st, log } = rig();
  st.onServer({ type: 'transcript', text: 'tell me' });
  st.onServer({ type: 'state', state: 'thinking' });
  st.onServer({ type: 'state', state: 'speaking' });
  piece(st, 1, 'That sounds like a lot to carry.');
  piece(st, 2, 'Work and study at once is heaps.', 'What is the hardest bit?');
  assert.deepEqual(log.subs, []);   // nothing early: the page keeps what it showed while thinking
  start(st, 'That sounds like a lot to carry.');
  assert.deepEqual(log.subs, ['That sounds like a lot to carry.']);
  end(st);
  start(st, 'Work and study at once is heaps. What is the hardest bit?');
  assert.deepEqual(log.subs, ['That sounds like a lot to carry.', 'Work and study at once is heaps. What is the hardest bit?']);
  st.onServer({ type: 'state', state: 'listening' });
  assert.deepEqual(log.guide, [['That sounds like a lot to carry. Work and study at once is heaps. What is the hardest bit?', null]]);
});

test('an utterance_start with no text shows the joined captions of that piece', () => {
  const { st, log } = rig();
  st.onServer({ type: 'state', state: 'speaking' });
  piece(st, 4, 'First piece here, all of it.');
  piece(st, 5, 'Second one.', 'And its other half.');
  st.onAvatar({ type: 'utterance_start' }); end(st);
  st.onAvatar({ type: 'utterance_start', text: '' });
  assert.deepEqual(log.subs, ['First piece here, all of it.', 'Second one. And its other half.']);
});

test('an old server (deltas with no piece) still shows each sentence when its utterance_start arrives', () => {
  const { st, log } = rig();
  st.onServer({ type: 'state', state: 'speaking' });
  say(st, 'One.', 'Two.');
  assert.deepEqual(log.subs, []);
  start(st, 'One.'); end(st);
  assert.deepEqual(log.subs, ['One.']);
  st.onAvatar({ type: 'utterance_start' });   // the fallback still finds the right sentence
  assert.deepEqual(log.subs, ['One.', 'Two.']);
});

// ---------- barge-in keeps only the sentences of the audible piece that had plausibly started ----------
function bargeRig() {
  let clock = 1000;
  const r = rig({ now: () => clock });
  const { st } = r;
  st.onServer({ type: 'transcript', text: 'tell me' });
  st.onServer({ type: 'state', state: 'speaking' });
  piece(st, 1, 'We start right here.');
  piece(st, 2, 'Alpha one is here.', 'Beta two is here.', 'Gamma three is here.');
  st.onAvatar({ type: 'utterance_start', text: 'We start right here.', audio_ms: 1500 });
  clock += 1500; end(st);
  return { ...r, tick: (ms) => { clock += ms; } };
}
const three = 'Alpha one is here. Beta two is here. Gamma three is here.';

test('a barge-in early in a three-sentence piece keeps its first sentence, and the ended piece whole', () => {
  const { st, log, tick } = bargeRig();
  st.onAvatar({ type: 'utterance_start', text: three, audio_ms: 3000 });
  tick(400);   // the first third of the audio is Alpha
  st.onSpeechStart(); st.onSpeechRealStart();
  assert.deepEqual(log.guide, [['We start right here. Alpha one is here.', null]]);
});

test('a barge-in late in a three-sentence piece keeps all three', () => {
  const { st, log, tick } = bargeRig();
  st.onAvatar({ type: 'utterance_start', text: three, audio_ms: 3000 });
  tick(2500);
  st.onSpeechStart(); st.onSpeechRealStart();
  assert.deepEqual(log.guide, [['We start right here. ' + three, null]]);
});

test('a barge-in in the middle keeps the sentences that had started', () => {
  const { st, log, tick } = bargeRig();
  st.onAvatar({ type: 'utterance_start', text: three, audio_ms: 3000 });
  tick(1200);   // Beta starts at about 1000 ms, Gamma at about 1950 ms
  st.onSpeechStart(); st.onSpeechRealStart();
  assert.deepEqual(log.guide, [['We start right here. Alpha one is here. Beta two is here.', null]]);
});

test('a barge-in with no audio_ms keeps the whole piece, as before', () => {
  const { st, log, tick } = bargeRig();
  start(st, three);
  tick(10);
  st.onSpeechStart(); st.onSpeechRealStart();
  assert.deepEqual(log.guide, [['We start right here. ' + three, null]]);
});

test('a barge-in in the gap after a piece ended keeps that piece whole', () => {
  const { st, log, tick } = bargeRig();
  st.onAvatar({ type: 'utterance_start', text: three, audio_ms: 3000 });
  tick(100); end(st);   // cancelled or short: it has ended, so it counts whole
  st.onSpeechStart(); st.onSpeechRealStart();
  assert.deepEqual(log.guide, [['We start right here. ' + three, null]]);
});

// ---------- reply buttons (chips) over the video ----------
// a spoken turn whose story carries chips, up to the point where Ali has said it all but the avatar has not finished
function chipTurn(st, chips = ['Yeah, that fits', 'Not really', "I'm not sure"]) {
  st.turnSent();
  st.onServer({ type: 'transcript', text: 'tell me' });
  st.onServer({ type: 'state', state: 'thinking' });
  st.onServer({ type: 'state', state: 'speaking' });
  piece(st, 1, 'That sounds like a lot.');
  piece(st, 2, 'Does that fit?');
  st.onServer({ type: 'story', state: { step: 4, chips } });
  st.onServer({ type: 'state', state: 'listening' });
}
const grab = () => Promise.resolve('JPEG');

test('chips from the story show only once Ali has finished speaking that reply (done_speaking)', () => {
  const { st, types, chips } = rig();
  chipTurn(st);
  assert.deepEqual(chips(), []);
  start(st, 'That sounds like a lot.'); end(st);
  assert.deepEqual(chips(), []);   // piece 2 is still to come: they would cover his face
  start(st, 'Does that fit?');
  assert.deepEqual(chips(), []);
  end(st);
  assert.equal(count(types, 'done_speaking'), 1);
  assert.deepEqual(chips(), ['Yeah, that fits', 'Not really', "I'm not sure"]);
});

test('chips show on listening when nothing was spoken; at most three short strings are kept', () => {
  const { st, chips } = rig();
  st.turnSent();
  st.onServer({ type: 'transcript', text: 'x' });
  st.onServer({ type: 'state', state: 'thinking' });
  st.onServer({ type: 'story', state: { step: 1, chips: ['One', 7, '', '  Two  ', 'Three', 'Four'] } });
  assert.deepEqual(chips(), []);
  st.onServer({ type: 'state', state: 'listening' });
  assert.deepEqual(chips(), ['One', 'Two', 'Three']);
});

test("the greeting shows the page's opening chips when its story has none, and its own when it has some", () => {
  const a = rig();
  a.st.helloSent();
  a.st.onServer({ type: 'state', state: 'thinking' });
  a.st.onServer({ type: 'state', state: 'speaking' });
  piece(a.st, 1, 'Hey, good to see you.');
  a.st.onServer({ type: 'story', state: { step: 0, chips: [] } });
  a.st.onServer({ type: 'state', state: 'listening' });
  start(a.st, 'Hey, good to see you.'); end(a.st);
  assert.deepEqual(a.chips(), ['I feel stuck', 'Interview coming up']);

  const b = rig();
  b.st.helloSent();
  b.st.onServer({ type: 'state', state: 'thinking' });
  b.st.onServer({ type: 'story', state: { chips: ['Hi Ali'] } });
  b.st.onServer({ type: 'state', state: 'listening' });
  assert.deepEqual(b.chips(), ['Hi Ali']);

  const c = rig();   // a later turn with no chips shows none (the openers are for the greeting only)
  chipTurn(c.st, []);
  start(c.st, 'x'); end(c.st); start(c.st, 'y'); end(c.st);
  assert.deepEqual(c.chips(), []);
});

function shown() {   // a rig where the chips of a finished reply are showing, on a call that is up
  const r = rig();
  r.st.listenReady();
  chipTurn(r.st);
  start(r.st, 'a'); end(r.st); start(r.st, 'b'); end(r.st);
  assert.equal(r.chips().length, 3);
  return r;
}

test('chips clear on real speech, not on a flicker', () => {
  const { st, chips } = shown();
  st.onSpeechStart();
  assert.equal(chips().length, 3);
  st.onSpeechRealStart();
  assert.deepEqual(chips(), []);
});

test('chips clear when a new reply starts, and when the call ends', () => {
  const a = shown();
  a.st.onServer({ type: 'transcript', text: 'something else' });   // e.g. a short spoken "yes"
  assert.deepEqual(a.chips(), []);
  const b = shown();
  b.st.end();
  assert.deepEqual(b.chips(), []);
});

test('a tap clears the chips and sends turn_text with a frame, the state and the history; the line is recorded once, from the transcript', async () => {
  const { st, log, chips, types } = shown();
  const before = log.sent.length;
  const going = st.chipTapped('  Not really ', grab);
  assert.deepEqual(chips(), []);
  await going;
  assert.deepEqual(log.sent.slice(before), [{ type: 'turn_text', text: 'Not really', frame: 'JPEG', state: { step: 2 }, history: [{ role: 'assistant', content: 'Hi.' }] }]);
  assert.equal(st.s.srv, 'thinking');
  assert.deepEqual(log.user, ['tell me']);   // nothing yet: the server's transcript is the one place the line is added
  st.onServer({ type: 'transcript', text: 'Not really' });
  assert.deepEqual(log.user, ['tell me', 'Not really']);
  st.onServer({ type: 'state', state: 'speaking' });
  piece(st, 3, 'Fair.');
  start(st, 'Fair.');
  assert.equal(count(types, 'spoke'), 2);   // the tapped turn gets its own spoke
});

test('a tap with no frame sends turn_text without one; an empty or over-long text, or a tap after the end, sends nothing', async () => {
  const a = shown();
  await a.st.chipTapped('Yeah', () => Promise.resolve(null));
  assert.deepEqual(a.log.sent.at(-1), { type: 'turn_text', text: 'Yeah', frame: undefined, state: { step: 2 }, history: [{ role: 'assistant', content: 'Hi.' }] });
  const b = shown();
  const n = b.log.sent.length;
  assert.equal(b.st.chipTapped('   ', grab), null);
  assert.equal(b.st.chipTapped('x'.repeat(301), grab), null);
  assert.equal(b.st.chipTapped(5, grab), null);
  b.st.end();
  assert.equal(b.st.chipTapped('Yeah', grab), null);
  const c = shown();
  const going = c.st.chipTapped('Yeah', grab);
  c.st.end();   // ended while the frame was being taken
  await going;
  assert.equal(b.log.sent.length, n);
  assert.ok(!c.types().includes('turn_text'));
});

test('a cut reply never shows its chips', () => {
  const { st, chips } = rig();
  chipTurn(st);
  start(st, 'That sounds like a lot.');
  st.onSpeechStart(); st.onSpeechRealStart();
  end(st); end(st);
  st.onServer({ type: 'state', state: 'listening' });
  assert.deepEqual(chips(), []);
});

test("the listening a server stop sends before the new turn does not use up that turn's chips; a late story of the old reply is not taken", () => {
  const { st, chips } = rig();
  st.turnSent();
  st.onServer({ type: 'story', state: { step: 3, chips: ['Old one'] } });   // the reply before, finishing as the clip went out
  st.onServer({ type: 'state', state: 'listening' });   // and the server stopping it before this turn
  assert.deepEqual(chips(), []);
  st.onServer({ type: 'transcript', text: 'yes' });
  st.onServer({ type: 'state', state: 'thinking' });
  st.onServer({ type: 'story', state: { step: 4, chips: ['New one'] } });
  st.onServer({ type: 'state', state: 'listening' });   // nothing spoken
  assert.deepEqual(chips(), ['New one']);
});

// ---------- call controls: say that again (replay), slower, pause ----------
const replayPiece = (st, n, ...texts) => texts.forEach((text) => st.onServer({ type: 'reply_delta', text, piece: n, replay: true }));
function replayed(r) {   // the server's replay of the reply chipTurn spoke
  r.st.onServer({ type: 'state', state: 'speaking' });
  replayPiece(r.st, 8, 'That sounds like a lot.');
  replayPiece(r.st, 9, 'Does that fit?');
  r.st.onServer({ type: 'state', state: 'listening' });
}

test('repeat is sent only when Ali has nothing more to say, and not after the end', () => {
  const a = shown();
  assert.equal(a.st.repeat(), true);
  assert.deepEqual(a.log.sent.at(-1), { type: 'repeat' });
  const b = rig();
  chipTurn(b.st);
  start(b.st, 'That sounds like a lot.');   // still speaking
  assert.equal(b.st.repeat(), false);
  assert.ok(!b.types().includes('repeat'));
  const c = shown();
  c.st.end();
  assert.equal(c.st.repeat(), false);
});

test('a replay drives the subtitle and the speaking state, commits nothing, sends no done_speaking and no spoke, and gives the chips back after', () => {
  const r = shown();
  const { st, log, types, chips } = r;
  const guide = log.guide.length, done = count(types, 'done_speaking'), spoke = count(types, 'spoke'), subs = log.subs.length;
  st.repeat();
  replayed(r);
  assert.deepEqual(chips(), []);   // hidden while he says it again
  start(st, 'That sounds like a lot.');
  assert.equal(st.s.audible, true);
  end(st);
  st.onAvatar({ type: 'utterance_start' });   // with no text: the replayed piece's own captions
  assert.deepEqual(log.subs.slice(subs), ['That sounds like a lot.', 'Does that fit?']);
  assert.deepEqual(chips(), []);
  end(st);
  assert.equal(log.guide.length, guide);
  assert.equal(count(types, 'done_speaking'), done);
  assert.equal(count(types, 'spoke'), spoke);
  assert.deepEqual(chips(), ['Yeah, that fits', 'Not really', "I'm not sure"]);
  st.end();
  assert.equal(log.guide.length, guide);   // ending the call does not save the replay either
});

test('talking over a replay stops it and saves nothing; the next turn is normal', () => {
  const r = shown();
  const { st, log, types, chips } = r;
  const guide = log.guide.length;
  st.repeat();
  replayed(r);
  start(st, 'That sounds like a lot.');
  st.onSpeechStart(); st.onSpeechRealStart();
  assert.deepEqual(types().slice(-1), ['interrupt']);
  assert.equal(log.guide.length, guide);
  replayPiece(st, 9, 'late');   // what was in flight is ignored
  end(st); end(st);
  assert.deepEqual(chips(), []);
  assert.equal(st.shouldSendClip(), true);
  st.speechEnded();   // their words go as a turn
  st.turnSent();
  st.onServer({ type: 'transcript', text: 'next' });
  st.onServer({ type: 'state', state: 'thinking' });
  piece(st, 10, 'Fresh.');
  start(st, 'Fresh.');
  st.onServer({ type: 'story', state: { step: 5 } });
  assert.deepEqual(log.guide.at(-1), ['Fresh.', { step: 5 }]);
});

test('pause stops Ali if he has more to say, hides the chips and sends pause_call; resume sends resume_call and gives them back', () => {
  const a = rig();
  a.st.listenReady();
  chipTurn(a.st);
  start(a.st, 'That sounds like a lot.');
  a.st.pause();
  assert.deepEqual(a.types().slice(-2), ['interrupt', 'pause_call']);
  assert.equal(a.st.s.paused, true);
  assert.equal(a.log.guide.length, 1);   // the reply was saved by its story; the cut adds nothing

  const b = shown();
  b.st.pause();
  assert.deepEqual(b.types().slice(-1), ['pause_call']);
  assert.ok(!b.types().includes('interrupt'));
  assert.deepEqual(b.chips(), []);
  assert.equal(b.st.chipTapped('Not really', grab), null);   // nothing is sent while paused
  assert.equal(b.st.repeat(), false);
  b.st.pause();
  assert.equal(count(b.types, 'pause_call'), 1);
  b.st.resume();
  assert.deepEqual(b.types().slice(-1), ['resume_call']);
  assert.equal(b.st.s.paused, false);
  assert.equal(b.chips().length, 3);
  b.st.resume();
  assert.equal(count(b.types, 'resume_call'), 1);
});

test('pace sends slow or normal, and remembers which', () => {
  const { st, log } = rig();
  st.listenReady();
  st.pace(true);
  assert.deepEqual(log.sent.at(-1), { type: 'pace', value: 'slow' });
  assert.equal(st.s.slow, true);
  st.pace(false);
  assert.deepEqual(log.sent.at(-1), { type: 'pace', value: 'normal' });
  st.end();
  st.pace(true);
  assert.equal(log.sent.length, 2);
});

// ---------- C1: muting or pausing mid-speech leaves no stale "the person is talking" ----------
test('a real start, then pause and resume, then Ali speaking gives no interrupt', () => {
  const { st, types } = rig();
  st.listenReady();
  st.onServer({ type: 'state', state: 'listening' });
  st.onSpeechStart(); st.onSpeechRealStart();   // Ali is silent: no cut
  st.pause(); st.resume();   // the detector was paused mid-segment, and fires nothing
  st.onServer({ type: 'state', state: 'speaking' });
  start(st, 'Hi.');
  assert.deepEqual(types(), ['speech_start', 'pause_call', 'resume_call']);
  assert.equal(st.s.talking, false);
  assert.equal(st.s.realTalking, false);
});

test('a real start, then mute (which ends the segment as a misfire), then Ali speaking gives no interrupt', () => {
  for (const arrives of ['state', 'utterance']) {
    const { st, types } = rig();
    st.onServer({ type: 'state', state: 'listening' });
    st.onSpeechStart(); st.onSpeechRealStart();
    st.onMisfire();   // what live.js does on mute, with the media counters reset
    if (arrives === 'state') st.onServer({ type: 'state', state: 'speaking' });
    start(st, 'Hi.');
    assert.deepEqual(types(), ['speech_start'], arrives);
  }
});

// ---------- C2: whether to send a short clip is decided when it starts ----------
// Round 3, fix round 1 (R3-1), a deliberate change: a short segment that ENDS over his voice is dropped wherever it
// started (it was sent when it started in a silence, and then stopped him with no barge-in: a cough cut him off).
test('a short segment that starts while Ali is silent but ends over his voice is dropped; real speech is sent', () => {
  const { st } = rig();
  st.onServer({ type: 'state', state: 'listening' });
  st.onSpeechStart();   // a short sound
  st.onServer({ type: 'state', state: 'speaking' });   // his next reply starts before it ends
  piece(st, 1, 'So, about that.');
  start(st, 'So, about that.');
  assert.equal(st.shouldSendClip(), false);
  st.speechEnded();
  st.onSpeechStart(); st.onSpeechRealStart();   // real speech over him barges in, and is sent
  assert.equal(st.shouldSendClip(), true);
  st.speechEnded();
});

test('a short segment that starts while Ali is still speaking is dropped if he is still speaking when it ends', () => {
  const { st } = rig();
  st.onServer({ type: 'transcript', text: 'tell me' });
  st.onServer({ type: 'state', state: 'speaking' });
  piece(st, 1, 'Alpha.');
  start(st, 'Alpha.');
  st.onSpeechStart();   // a backchannel over him
  st.onServer({ type: 'state', state: 'listening' });   // the server is done, but his last piece still plays
  assert.equal(st.shouldSendClip(), false);
  st.speechEnded();
});

test('a quick answer that starts as Ali finishes his last piece is sent, once he has finished by its end', () => {
  const { st } = rig();
  st.onServer({ type: 'transcript', text: 'tell me' });
  st.onServer({ type: 'state', state: 'speaking' });
  piece(st, 1, 'Ready?');
  start(st, 'Ready?');
  st.onServer({ type: 'state', state: 'listening' });
  st.onSpeechStart();   // "Yes." while his last piece is still owed
  end(st);              // its utterance_end: he has finished
  assert.equal(st.s.realTalking, false);   // under 400 ms voiced
  assert.equal(st.shouldSendClip(), true);
  st.speechEnded();
  assert.equal(st.shouldSendClip(), true);   // between segments: nothing more to say, so a clip would be sent
});

test('thinking alone is not Ali talking: a segment that starts while he thinks is a turn, not a backchannel', () => {
  const { st } = rig();
  st.turnSent();
  st.onServer({ type: 'transcript', text: "I've got an interview on Friday." });
  st.onServer({ type: 'state', state: 'thinking' });
  st.onSpeechStart();   // "At Google." half a second later
  assert.equal(st.s.busyAtStart, false);
  assert.equal(st.shouldSendClip(), true);
  st.speechEnded();
  st.onServer({ type: 'state', state: 'speaking' });   // speaking still counts
  st.onSpeechStart();
  assert.equal(st.s.busyAtStart, true);
  assert.equal(st.shouldSendClip(), false);
  st.speechEnded();
});

test('a chip over 60 characters is cut at a word, with an ellipsis on its label only', () => {
  const { st, log } = rig();
  st.turnSent();
  st.onServer({ type: 'transcript', text: 'x' });
  st.onServer({ type: 'state', state: 'thinking' });
  st.onServer({ type: 'story', state: { chips: ['Mostly study, honestly, and it has been weighing on me for weeks now'] } });
  st.onServer({ type: 'state', state: 'listening' });
  assert.deepEqual(st.s.chips, [{ label: 'Mostly study, honestly, and it has been weighing on me for…', text: 'Mostly study, honestly, and it has been weighing on me for' }]);
  assert.deepEqual(log.chips.at(-1), ['Mostly study, honestly, and it has been weighing on me for…']);
});

// ---------- fix round 1: the call controls wait for the call; a cough keeps the buttons; a paused call stays paused ----------
test('before the call is up, pause, pace and repeat send nothing and change nothing; the controls are disabled until then', () => {
  const { st, log, controls } = rig();
  assert.deepEqual(controls(), { pause: false, pace: false, repeat: false });   // drawn at once, before any message
  st.helloSent();
  st.onServer({ type: 'state', state: 'thinking' });
  st.pause(); st.pace(true);
  assert.equal(st.repeat(), false);
  assert.deepEqual(log.sent, []);
  assert.equal(st.s.paused, false);
  assert.equal(st.s.slow, false);
  assert.deepEqual(controls(), { pause: false, pace: false, repeat: false });
  st.listenReady();
  assert.deepEqual(controls(), { pause: true, pace: true, repeat: false });   // nothing to say again yet
  st.pace(true);
  st.pause();
  assert.deepEqual(log.sent.map((m) => m.type), ['pace', 'interrupt', 'pause_call']);   // he was thinking: pause cuts him
  assert.equal(st.s.slow, true);
  assert.equal(st.s.paused, true);
  st.end();
  assert.deepEqual(controls(), { pause: false, pace: false, repeat: false });
});

test('"say that again" is enabled only when a reply is stored on the server and Ali has nothing more to say', () => {
  const { st, controls } = rig();
  st.listenReady();
  st.turnSent();
  st.onServer({ type: 'transcript', text: 'tell me' });
  st.onServer({ type: 'state', state: 'thinking' });
  st.onServer({ type: 'state', state: 'speaking' });
  piece(st, 1, 'That sounds like a lot.');
  st.onServer({ type: 'story', state: { step: 4 } });
  st.onServer({ type: 'state', state: 'listening', canRepeat: true });
  assert.equal(controls().repeat, false);   // the piece is still to be said
  start(st, 'That sounds like a lot.');
  assert.equal(controls().repeat, false);
  end(st);
  assert.equal(controls().repeat, true);
  st.pause();
  assert.equal(controls().repeat, false);
  st.resume();
  assert.equal(controls().repeat, true);
  st.turnSent();   // a new turn clears what the server keeps
  assert.equal(controls().repeat, false);
  st.onServer({ type: 'transcript', text: 'x' });
  st.onServer({ type: 'state', state: 'thinking' });
  st.onServer({ type: 'state', state: 'listening', canRepeat: false });   // it failed: nothing stored
  assert.equal(controls().repeat, false);
});

test('a cough: the chips that were showing come back when the server returns to listening with no transcript', () => {
  for (const how of ['empty', 'refused']) {
    const { st, chips, log } = shown();
    st.onSpeechStart();
    assert.equal(st.shouldSendClip(), true);
    st.speechEnded();
    assert.equal(st.turnSent(), true);
    assert.deepEqual(chips(), []);
    if (how === 'refused') st.onServer({ type: 'error', code: 'bad_audio' });
    st.onServer({ type: 'state', state: 'listening', ...(how === 'empty' ? { canRepeat: false } : {}) });
    assert.deepEqual(chips(), ['Yeah, that fits', 'Not really', "I'm not sure"], how);
    assert.equal(log.user.length, 1, how);
  }
});

test('a real transcript discards the chips that were kept aside', () => {
  const { st, chips } = shown();
  st.turnSent();
  st.onServer({ type: 'transcript', text: 'something else' });
  st.onServer({ type: 'state', state: 'thinking' });
  st.onServer({ type: 'state', state: 'listening' });   // and the reply failed
  assert.deepEqual(chips(), []);
});

test('chips that real speech hid come back too, if that speech gave no transcript', () => {
  const { st, chips } = shown();
  st.onSpeechStart(); st.onSpeechRealStart();
  assert.deepEqual(chips(), []);
  st.speechEnded();
  st.turnSent();
  st.onServer({ type: 'state', state: 'listening' });
  assert.equal(chips().length, 3);
});

test('a refused tap gives its chips back', async () => {
  const { st, chips } = shown();
  await st.chipTapped('Not really', grab);
  assert.deepEqual(chips(), []);
  st.onServer({ type: 'error', code: 'rate_limited' });
  st.onServer({ type: 'state', state: 'listening' });
  assert.equal(chips().length, 3);
});

test('repeat after a pause that cut Ali keeps the ignore window: late messages of the cut turn commit nothing, and the replay still shows', () => {
  const { st, log, types } = rig();
  st.listenReady();
  st.turnSent();
  st.onServer({ type: 'transcript', text: 'tell me' });
  st.onServer({ type: 'state', state: 'thinking' });
  st.onServer({ type: 'state', state: 'speaking' });
  piece(st, 1, 'Alpha one.');
  start(st, 'Alpha one.');
  st.pause();   // cuts him: what was heard is saved
  assert.deepEqual(log.guide, [['Alpha one.', null]]);
  st.resume();
  assert.equal(st.repeat(), true);
  piece(st, 2, 'Beta late.');   // still in flight from the cut turn
  st.onServer({ type: 'story', state: { step: 9 } });
  st.onServer({ type: 'state', state: 'speaking' });   // the cut turn's, sent before the server stopped it
  assert.equal(st.s.ignoring, true);
  st.onServer({ type: 'state', state: 'listening' });   // the server's stop
  assert.deepEqual(log.guide, [['Alpha one.', null]]);
  st.onServer({ type: 'state', state: 'speaking' });   // the replay begins
  assert.equal(st.s.ignoring, false);
  replayPiece(st, 3, 'Alpha one.');
  st.onServer({ type: 'state', state: 'listening', canRepeat: true });
  const subs = log.subs.length;
  start(st, 'Alpha one.');
  assert.deepEqual(log.subs.slice(subs), ['Alpha one.']);
  end(st);
  assert.deepEqual(log.guide, [['Alpha one.', null]]);
  assert.equal(count(types, 'done_speaking'), 0);
});

test('a replay caption after the stop also ends the ignore window', () => {
  const { st } = rig();
  st.listenReady();
  st.turnSent();
  st.onServer({ type: 'transcript', text: 'tell me' });
  st.onServer({ type: 'state', state: 'speaking' });
  piece(st, 1, 'Alpha one.');
  start(st, 'Alpha one.');
  st.pause(); st.resume(); st.repeat();
  replayPiece(st, 2, 'too early');   // before the server's stop: not the new replay
  assert.equal(st.s.ignoring, true);
  st.onServer({ type: 'state', state: 'listening' });
  replayPiece(st, 3, 'Alpha one.');
  assert.equal(st.s.ignoring, false);
  assert.equal(st.s.replay.pieces, 1);
});

test('a turn is not sent while paused: turnSent refuses, and a paused error is a note that keeps the call', () => {
  const { st, log } = rig();
  st.listenReady();
  st.pause();
  assert.equal(st.turnSent(), false);
  assert.equal(st.s.srv, 'listening');
  st.onServer({ type: 'error', code: 'paused', message: 'The call is paused.' });
  assert.deepEqual(log.notes, ['The call is paused.']);
  assert.deepEqual(log.ended, []);
  const b = rig();
  b.st.onServer({ type: 'error', code: 'paused' });
  assert.equal(b.log.notes.length, 1);
  assert.deepEqual(b.log.ended, []);
});

// ---------- fix round 1: a thinking caption, and honest captions after an interruption ----------
const THINKING = ['…', 'thinking'];
const cap = (log) => log.caps.at(-1);   // the subtitle showing now

test('a sent turn, the greeting and a tap each show the thinking placeholder until his first utterance_start', async () => {
  const a = rig();
  a.st.helloSent();
  assert.deepEqual(cap(a.log), THINKING);
  a.st.onServer({ type: 'state', state: 'thinking' });
  a.st.onServer({ type: 'state', state: 'speaking' });
  piece(a.st, 1, 'Hey there.');
  a.st.onServer({ type: 'story', state: { step: 0 } });
  a.st.onServer({ type: 'state', state: 'listening', canRepeat: true });   // the server is done before his voice starts
  assert.deepEqual(cap(a.log), THINKING);
  start(a.st, 'Hey there.');
  assert.deepEqual(cap(a.log), ['Hey there.', '']);

  const b = rig();
  b.st.listenReady();
  b.st.turnSent();
  assert.deepEqual(cap(b.log), THINKING);
  b.st.onServer({ type: 'transcript', text: 'hi' });
  assert.deepEqual(cap(b.log), THINKING);
  assert.deepEqual(b.log.subs, []);   // the placeholder is not a caption

  const c = shown();
  const going = c.st.chipTapped('Not really', grab);
  await going;
  assert.deepEqual(cap(c.log), THINKING);
});

test('the thinking placeholder is cleared when the turn comes to nothing: refused, no transcript, or no reply', () => {
  const refused = rig();
  refused.st.turnSent();
  refused.st.onServer({ type: 'error', code: 'rate_limited' });
  refused.st.onServer({ type: 'state', state: 'listening' });
  assert.deepEqual(cap(refused.log), ['', '']);

  const cough = rig();
  cough.st.turnSent();
  cough.st.onServer({ type: 'state', state: 'listening', canRepeat: false });
  assert.deepEqual(cap(cough.log), ['', '']);

  const failed = rig();
  failed.st.turnSent();
  failed.st.onServer({ type: 'transcript', text: 'hi' });
  failed.st.onServer({ type: 'state', state: 'thinking' });
  failed.st.onServer({ type: 'error', code: 'brain_failed' });
  failed.st.onServer({ type: 'state', state: 'listening', canRepeat: false });
  assert.deepEqual(cap(failed.log), ['', '']);

  const hello = rig();   // a greeting over the daily limit gets an error and no listening
  hello.st.helloSent();
  hello.st.onServer({ type: 'error', code: 'rate_limited' });
  assert.deepEqual(cap(hello.log), ['', '']);
});

test('a barge-in sets the subtitle to the trimmed text of the piece that was saved', () => {
  const { st, log, tick } = bargeRig();
  st.onAvatar({ type: 'utterance_start', text: three, audio_ms: 3000 });
  assert.equal(log.subs.at(-1), three);
  tick(400);
  st.onSpeechStart(); st.onSpeechRealStart();
  assert.deepEqual(log.guide, [['We start right here. Alpha one is here.', null]]);
  assert.deepEqual(cap(log), ['Alpha one is here.', '']);
});

test('a barge-in in the gap after a piece ended keeps that piece whole as the subtitle', () => {
  const { st, log } = bargeRig();
  st.onSpeechStart(); st.onSpeechRealStart();
  assert.deepEqual(log.guide, [['We start right here.', null]]);
  assert.deepEqual(cap(log), ['We start right here.', '']);
});

test('a barge-in that saves nothing clears the subtitle', () => {
  const a = rig();   // captions arrived, but none had become audible
  a.st.onServer({ type: 'transcript', text: 'tell me' });
  a.st.onServer({ type: 'state', state: 'speaking' });
  say(a.st, 'Alpha.');
  a.st.onSpeechStart(); a.st.onSpeechRealStart();
  assert.equal(a.log.guide.length, 0);
  assert.deepEqual(cap(a.log), ['', '']);

  const b = rig();   // still thinking: the placeholder goes
  b.st.turnSent();
  b.st.onSpeechStart(); b.st.onSpeechRealStart();
  assert.deepEqual(b.types(), ['speech_start', 'interrupt']);
  assert.deepEqual(cap(b.log), ['', '']);
});

test('a barge-in on the tail of a reply already saved leaves the subtitle as it is', () => {
  const { st, log } = rig();
  committedTurn(st);
  start(st, 'One.');
  const n = log.caps.length;
  st.onSpeechStart(); st.onSpeechRealStart();
  assert.deepEqual(log.guide, [['One. Two.', { step: 1 }]]);
  assert.equal(log.caps.length, n);   // what is showing was saved, whole
});

// ---------- a sentence that goes on while Ali thinks joins the turn it continues (live.js merges the audio) ----------
// The person's line is held until his reply starts, so a merged turn replaces it: it is recorded once, and the
// merged turn's history does not carry the half it already contains.
function thinkingTurn(st, text) {
  st.turnSent();
  if (text) st.onServer({ type: 'transcript', text });
  st.onServer({ type: 'state', state: 'thinking' });
}
function replyStarts(st, text) {
  st.onServer({ type: 'state', state: 'speaking' });
  piece(st, 9, text);
  start(st, text);
}

test('a continuation while Ali thinks is one merged turn, and the person\'s line appears once', () => {
  const { st, log } = rig();
  thinkingTurn(st, "I've got an interview on Friday.");
  assert.equal(st.canMerge(), true);
  assert.deepEqual(log.user, []);   // held until his reply starts
  st.onSpeechStart();
  assert.equal(st.shouldSendClip(), true);
  st.speechEnded();
  assert.equal(st.turnSent(true), true);
  st.onServer({ type: 'state', state: 'listening' });   // the server drops the old turn
  st.onServer({ type: 'transcript', text: "I've got an interview on Friday. At Google." });
  st.onServer({ type: 'state', state: 'thinking' });
  assert.deepEqual(log.user, []);
  replyStarts(st, 'Good luck.');
  assert.deepEqual(log.user, ["I've got an interview on Friday. At Google."]);
  assert.equal(st.canMerge(), false);
  st.onServer({ type: 'state', state: 'listening', canRepeat: true });
  end(st);
  assert.deepEqual(log.order, [['user', "I've got an interview on Friday. At Google."], ['guide', 'Good luck.']]);
});

test('a merge sent before the old transcript, or crossing it, still gives one line', () => {
  const early = rig();   // the old turn was still being transcribed: its transcript never comes
  thinkingTurn(early.st, null);
  early.st.turnSent(true);
  early.st.onServer({ type: 'state', state: 'listening' });
  early.st.onServer({ type: 'transcript', text: 'A. B.' });
  replyStarts(early.st, 'Right.');
  assert.deepEqual(early.log.user, ['A. B.']);

  const crossed = rig();   // the old transcript was already on its way when the merge was sent
  thinkingTurn(crossed.st, null);
  crossed.st.turnSent(true);
  crossed.st.onServer({ type: 'transcript', text: 'A.' });
  crossed.st.onServer({ type: 'state', state: 'thinking' });
  crossed.st.onServer({ type: 'state', state: 'listening' });
  crossed.st.onServer({ type: 'transcript', text: 'A. B.' });
  replyStarts(crossed.st, 'Right.');
  assert.deepEqual(crossed.log.user, ['A. B.']);

  // the old turn had begun its reply too: its transcript and its sentences are the cut turn's, and nothing of them stays
  const late = rig();
  thinkingTurn(late.st, null);
  late.st.turnSent(true);
  late.st.onServer({ type: 'transcript', text: 'A.' });
  late.st.onServer({ type: 'state', state: 'thinking' });
  late.st.onServer({ type: 'state', state: 'speaking' });
  piece(late.st, 1, 'Old.');
  late.st.onServer({ type: 'state', state: 'listening' });
  late.st.onServer({ type: 'transcript', text: 'A. B.' });
  late.st.onServer({ type: 'state', state: 'thinking' });
  replyStarts(late.st, 'New.');
  late.st.onServer({ type: 'story', state: { step: 3, chips: ['Tell me more', 'Thanks'] } });
  late.st.onServer({ type: 'state', state: 'listening', canRepeat: true });
  end(late.st);
  assert.deepEqual(late.log.user, ['A. B.']);
  assert.deepEqual(late.log.guide, [['New.', { step: 3, chips: ['Tell me more', 'Thanks'] }]]);
  assert.deepEqual(late.chips(), ['Tell me more', 'Thanks']);
  assert.deepEqual(late.types(), ['interrupt', 'spoke', 'done_speaking']);

  const twice = rig();   // two continuations: one line, the last
  thinkingTurn(twice.st, 'A.');
  twice.st.turnSent(true);
  twice.st.onServer({ type: 'state', state: 'listening' });
  twice.st.onServer({ type: 'transcript', text: 'A. B.' });
  assert.equal(twice.st.canMerge(), true);
  twice.st.turnSent(true);
  twice.st.onServer({ type: 'state', state: 'listening' });
  twice.st.onServer({ type: 'transcript', text: 'A. B. C.' });
  replyStarts(twice.st, 'Right.');
  assert.deepEqual(twice.log.user, ['A. B. C.']);
});

test('after the reply has started speaking, a new segment is a normal barge-in and a new turn, as before', () => {
  const { st, log, types } = rig();
  thinkingTurn(st, 'Tell me.');
  replyStarts(st, 'Alpha.');
  assert.equal(st.canMerge(), false);
  assert.deepEqual(log.user, ['Tell me.']);
  st.onSpeechStart(); st.onSpeechRealStart();
  assert.deepEqual(types().slice(-2), ['speech_start', 'interrupt']);
  assert.equal(st.shouldSendClip(), true);
  st.speechEnded();
  assert.equal(st.canMerge(), false);
  st.turnSent();
  st.onServer({ type: 'transcript', text: 'Wait.' });
  replyStarts(st, 'Sure.');
  assert.deepEqual(log.user, ['Tell me.', 'Wait.']);
  assert.deepEqual(log.order.slice(0, 2), [['user', 'Tell me.'], ['guide', 'Alpha.']]);
});

test('a real barge-in while Ali only thinks keeps the turn open for the merge', () => {
  const { st, log, types } = rig();
  thinkingTurn(st, 'A.');
  st.onSpeechStart(); st.onSpeechRealStart();   // a long continuation: he is stopped, as before
  assert.deepEqual(types().slice(-1), ['interrupt']);
  assert.equal(st.canMerge(), true);
  st.speechEnded();
  st.turnSent(true);
  st.onServer({ type: 'state', state: 'listening' });
  st.onServer({ type: 'transcript', text: 'A. B.' });
  replyStarts(st, 'Right.');
  assert.deepEqual(log.user, ['A. B.']);
});

test('a merge stops the old turn itself, so the old reply that was on its way is not taken as the merged one\'s', () => {
  const { st, log, types } = rig();
  thinkingTurn(st, 'A.');
  st.turnSent(true);
  assert.deepEqual(types(), ['interrupt']);
  st.onServer({ type: 'state', state: 'speaking' });   // the old turn's reply, sent before the server had the merge
  piece(st, 1, 'Old.');
  st.onServer({ type: 'state', state: 'listening' });
  st.onServer({ type: 'transcript', text: 'A. B.' });
  st.onServer({ type: 'state', state: 'thinking' });
  replyStarts(st, 'New.');
  st.onServer({ type: 'state', state: 'listening', canRepeat: true });
  end(st);
  assert.deepEqual(log.user, ['A. B.']);
  assert.deepEqual(log.guide, [['New.', null]]);
});

test('a continuation that reaches real speech sends one interrupt, whether or not the stop has come back', () => {
  for (const stopFirst of [true, false]) {
    const { st, log, types } = rig();
    thinkingTurn(st, 'A.');
    st.onSpeechStart(); st.onSpeechRealStart();
    if (stopFirst) st.onServer({ type: 'state', state: 'listening' });
    st.speechEnded();
    st.turnSent(true);
    if (!stopFirst) st.onServer({ type: 'state', state: 'listening' });
    st.onServer({ type: 'transcript', text: 'A. B.' });
    st.onServer({ type: 'state', state: 'thinking' });
    replyStarts(st, 'Right.');
    assert.equal(types().filter((t) => t === 'interrupt').length, 1, `stop first: ${stopFirst}`);
    assert.deepEqual(log.user, ['A. B.']);
  }
});

test('a turn that ends with no transcript (a cough) closes the merge: the next sentence is a turn of its own', () => {
  const { st, log, types } = rig();
  st.onServer({ type: 'state', state: 'listening' });
  st.turnSent();
  assert.equal(st.canMerge(), true);
  st.onServer({ type: 'state', state: 'listening', canRepeat: false });   // Whisper heard nothing: no transcript, no thinking
  assert.equal(st.canMerge(), false);   // live.js lets the held clip go
  assert.equal(st.turnSent(true), true);
  assert.deepEqual(types(), []);   // not a merge: no stop of its own
  st.onServer({ type: 'transcript', text: 'B.' });
  st.onServer({ type: 'state', state: 'thinking' });
  replyStarts(st, 'Right.');
  assert.deepEqual(log.user, ['B.']);
});

test('the end of the reply before, crossing the turn just sent, does not close that turn\'s merge', () => {
  const { st, types } = rig();
  thinkingTurn(st, 'Tell me.');
  replyStarts(st, 'Alpha.');   // his reply is speaking; its finish has not come back yet
  st.onSpeechStart(); st.onSpeechRealStart();   // the person talks over him
  st.speechEnded();
  st.turnSent();
  assert.deepEqual(types().filter((t) => t === 'interrupt'), ['interrupt']);
  st.onServer({ type: 'state', state: 'listening', canRepeat: true });   // the reply before's finish, crossing the stop
  assert.equal(st.canMerge(), true);
  st.onServer({ type: 'state', state: 'listening' });   // the stop
  assert.equal(st.canMerge(), true);
  st.onServer({ type: 'state', state: 'listening', canRepeat: false });   // this turn's own finish, with no transcript
  assert.equal(st.canMerge(), false);
});

test('a turn sent alone while the last still thinks (the merge would pass 30 s) keeps both lines, in order', () => {
  const { st, log } = rig();
  thinkingTurn(st, 'A.');
  st.turnSent(false);
  assert.deepEqual(log.user, ['A.']);   // recorded before the new turn reads the history
  st.onServer({ type: 'state', state: 'listening' });
  st.onServer({ type: 'transcript', text: 'B.' });
  replyStarts(st, 'Right.');
  assert.deepEqual(log.user, ['A.', 'B.']);
});

test('the held line is recorded when the turn ends without a voice: no reply, an error, a chip, a pause, or the end', async () => {
  const none = rig();   // the reply came to nothing: the server's finish says listening, with canRepeat
  thinkingTurn(none.st, 'A.');
  none.st.onServer({ type: 'state', state: 'listening', canRepeat: false });
  assert.deepEqual(none.log.user, ['A.']);
  assert.equal(none.st.canMerge(), false);

  const failed = rig();
  thinkingTurn(failed.st, 'A.');
  failed.st.onServer({ type: 'error', code: 'brain_failed' });
  assert.deepEqual(failed.log.user, ['A.']);
  assert.equal(failed.st.canMerge(), false);

  const chip = rig();
  chip.st.listenReady();
  thinkingTurn(chip.st, 'A.');
  await chip.st.chipTapped('Yes', null);
  assert.deepEqual(chip.log.user, ['A.']);
  assert.equal(chip.st.canMerge(), false);

  const paused = rig();
  paused.st.listenReady();
  thinkingTurn(paused.st, 'A.');
  paused.st.pause();
  assert.deepEqual(paused.log.user, ['A.']);
  assert.equal(paused.st.canMerge(), false);

  const ended = rig();
  thinkingTurn(ended.st, 'A.');
  ended.st.end();
  assert.deepEqual(ended.log.user, ['A.']);
  assert.equal(ended.st.canMerge(), false);
});

test('only a spoken turn can be merged into: not the greeting, not a tapped reply, not before any turn', async () => {
  const a = rig();
  assert.equal(a.st.canMerge(), false);
  a.st.helloSent();
  a.st.onServer({ type: 'state', state: 'thinking' });
  assert.equal(a.st.canMerge(), false);
  const b = rig();
  b.st.listenReady();
  await b.st.chipTapped('Yes', null);
  assert.equal(b.st.canMerge(), false);
});

test('the tail of the last reply starting after the turn was sent does not close the merge', () => {
  const { st } = rig();
  st.onServer({ type: 'transcript', text: 'tell me' });
  st.onServer({ type: 'state', state: 'speaking' });
  piece(st, 1, 'Alpha.'); piece(st, 2, 'Beta.');
  start(st, 'Alpha.');
  st.turnSent();
  start(st, 'Beta.');   // the old reply's queued piece, before the server stops it
  assert.equal(st.canMerge(), true);
});

// ---------- free chat: switching mode during a call ----------
// A CQuest-shaped fake that keeps a history per mode, as the page does, and records which mode each line went to.
function modeRig({ mode = 'quest', name } = {}) {
  const log = { lines: [], subs: [], caps: [], sent: [], notes: [], ended: [], chips: [], modes: [], ui: [], kept: [], support: 0 };
  let cur = mode;
  const q = {
    showSupport: () => { log.support++; },
    setMode: (m) => { cur = m; log.modes.push(m); },
    addUser: (t, m) => log.lines.push([m || cur, 'user', t]),
    keepState: (st, m) => log.kept.push([m, st]),
    addGuide: (t, st) => log.lines.push([cur, 'guide', t, st]),
    setSubtitle: (t, kind = '') => { log.caps.push([t, kind]); if (kind !== 'thinking') log.subs.push(t); },
    getState: () => ({ mode: cur }),
    getHistory: () => [{ role: 'assistant', content: 'history of ' + cur }],
  };
  const ui = {
    note: (t) => log.notes.push(t), end: (m, nc) => log.ended.push([m, !!nc]), show: () => {},
    chips: (list) => log.chips.push(list.map((c) => c.label)), controls: () => {}, mode: (m) => log.ui.push({ ...m }),
  };
  const openers = () => (cur === 'quest' ? OPENERS : []);
  const st = createCallState({ q, send: (m) => log.sent.push(m), ui, openers, mode, name });
  return { st, log, q, chips: () => log.chips.at(-1) || [], ui: () => log.ui.at(-1), types: () => log.sent.map((m) => m.type) };
}
const tick = () => new Promise((r) => setImmediate(r));
async function upAndGreeted(r) {   // the call is up and the greeting has been said
  r.st.listenReady();
  r.st.helloSent();
  r.st.onServer({ type: 'state', state: 'thinking' });
  r.st.onServer({ type: 'state', state: 'speaking' });
  say(r.st, 'Hey there.');
  start(r.st, 'Hey there.');
  r.st.onServer({ type: 'story', state: { chips: ['Tell me more'] } });
  r.st.onServer({ type: 'state', state: 'listening', canRepeat: true });
  r.st.onAvatar({ type: 'utterance_end' });
}

test('the switch button is offered only once the call is up, and not while paused, switching or ended', async () => {
  const r = modeRig();
  assert.deepEqual(r.ui(), { mode: 'quest', switching: false, can: false });
  r.st.listenReady();
  assert.deepEqual(r.ui(), { mode: 'quest', switching: false, can: true });
  r.st.pause();
  assert.equal(r.ui().can, false);
  assert.equal(r.st.switchMode('free'), false);   // refused while paused: nothing sent
  r.st.resume();
  assert.equal(r.ui().can, true);
  assert.notEqual(r.st.switchMode('free'), false);
  assert.deepEqual(r.ui(), { mode: 'free', switching: true, can: false });
  r.st.end();
  assert.equal(r.ui().can, false);
});

test('a switch clears the reply buttons and the subtitle, sends mode with the new mode\'s state and history, and a frame', async () => {
  const r = modeRig();
  await upAndGreeted(r);
  assert.deepEqual(r.chips(), ['Tell me more']);
  await r.st.switchMode('free', () => 'FRAME');
  assert.deepEqual(r.chips(), []);
  assert.deepEqual(r.log.caps.at(-1), ['', '']);
  assert.deepEqual(r.log.modes, ['free']);
  assert.deepEqual(r.log.sent.at(-1), { type: 'mode', value: 'free', state: { mode: 'free' }, history: [{ role: 'assistant', content: 'history of free' }], frame: 'FRAME' });
  assert.equal(r.st.switchMode('quest'), false);   // one switch at a time
  assert.equal(r.st.switchMode('free'), false);
});

test('the switch greeting is treated like the hello: thinking, its own caption, saved in the new mode, then its chips', async () => {
  const r = modeRig();
  await upAndGreeted(r);
  await r.st.switchMode('free', () => null);
  r.st.onServer({ type: 'state', state: 'listening' });   // the server stopped nothing, or stopped him
  r.st.onServer({ type: 'mode', value: 'free' });
  assert.deepEqual(r.log.caps.at(-1), ['…', 'thinking']);
  r.st.onServer({ type: 'state', state: 'thinking' });
  r.st.onServer({ type: 'state', state: 'speaking' });
  say(r.st, 'Hi, what is on your mind?');
  start(r.st, 'Hi, what is on your mind?');
  r.st.onServer({ type: 'story', state: { emo: 'happy', support: false, chips: ['My weekend'] } });
  r.st.onServer({ type: 'state', state: 'listening', canRepeat: true });
  r.st.onAvatar({ type: 'utterance_end' });
  assert.deepEqual(r.log.lines.at(-1), ['free', 'guide', 'Hi, what is on your mind?', { emo: 'happy', support: false, chips: ['My weekend'] }]);
  assert.deepEqual(r.chips(), ['My weekend']);
  assert.deepEqual(r.ui(), { mode: 'free', switching: false, can: true });
  assert.equal(r.types().filter((t) => t === 'done_speaking').length, 2);
});

test('a greeting into free chat with no chips offers no openers; back in C-Quest it offers them, as hello does', async () => {
  const r = modeRig();
  r.st.listenReady();
  await r.st.switchMode('free');
  r.st.onServer({ type: 'mode', value: 'free' });
  r.st.onServer({ type: 'state', state: 'thinking' });
  say(r.st, 'Hi.'); start(r.st, 'Hi.');
  r.st.onServer({ type: 'state', state: 'listening', canRepeat: true });
  r.st.onAvatar({ type: 'utterance_end' });
  assert.deepEqual(r.chips(), []);
  await r.st.switchMode('quest');
  r.st.onServer({ type: 'mode', value: 'quest' });
  r.st.onServer({ type: 'state', state: 'thinking' });
  say(r.st, 'Welcome back.'); start(r.st, 'Welcome back.');
  r.st.onServer({ type: 'state', state: 'listening', canRepeat: true });
  r.st.onAvatar({ type: 'utterance_end' });
  assert.deepEqual(r.chips(), ['I feel stuck', 'Interview coming up']);
});

test('nothing is committed across modes: the held line and what Ali had said go to the old mode; his late reply is dropped', async () => {
  const r = modeRig();
  await upAndGreeted(r);
  assert.equal(r.st.turnSent(false), true);
  r.st.onServer({ type: 'transcript', text: 'I have an interview' });   // held: a sentence could still join it
  r.st.onServer({ type: 'state', state: 'thinking' });
  r.st.onServer({ type: 'state', state: 'speaking' });
  say(r.st, 'Oh nice.', 'When is it?');
  start(r.st, 'Oh nice.');
  const switching = r.st.switchMode('free');
  assert.deepEqual(r.types().slice(-1), ['interrupt']);   // he is stopped, as for a barge-in
  await switching;
  // the old turn's tail crossing the switch: dropped, its story too
  say(r.st, 'When is it?');
  start(r.st, 'When is it?');
  r.st.onServer({ type: 'story', state: { step: 2, chips: ['Friday'] } });   // its state is the story's: kept there
  r.st.onServer({ type: 'state', state: 'listening' });
  assert.deepEqual(r.log.kept, [['quest', { step: 2, chips: ['Friday'] }]]);
  r.st.onServer({ type: 'mode', value: 'free' });
  say(r.st, 'Hey, free chat now.'); start(r.st, 'Hey, free chat now.');
  r.st.onServer({ type: 'story', state: { emo: 'warm', support: false, chips: [] } });
  r.st.onServer({ type: 'state', state: 'listening', canRepeat: true });
  assert.deepEqual(r.log.lines.slice(-3).map((l) => l.slice(0, 3)), [
    ['quest', 'user', 'I have an interview'],
    ['quest', 'guide', 'Oh nice.'],
    ['free', 'guide', 'Hey, free chat now.'],
  ]);
});

test('a turn or a tap while the switch is on its way is not sent; a support story crossing it still shows', async () => {
  const r = modeRig();
  await upAndGreeted(r);
  const p = r.st.switchMode('free');
  assert.equal(r.st.turnSent(false), false);
  assert.equal(r.st.chipTapped('Tell me more'), null);
  assert.equal(r.st.repeat(), false);
  await p;
  r.st.onServer({ type: 'story', state: { support: true } });
  assert.equal(r.log.support, 1);
  assert.equal(r.log.sent.filter((m) => m.type === 'turn_text').length, 0);
});

test('a refused switch puts the mode back, with a note, and nothing was saved in the other mode', async () => {
  for (const code of ['rate_limited', 'paused', 'bad_request', 'brain_failed']) {
    const r = modeRig();
    await upAndGreeted(r);
    const before = r.log.lines.length;
    await r.st.switchMode('free');
    r.st.onServer({ type: 'error', code, message: 'No.' });
    r.st.onServer({ type: 'state', state: 'listening' });
    assert.deepEqual(r.ui(), { mode: 'free', switching: true, can: false }, code + ': an error alone is not the answer');
    r.st.onServer({ type: 'mode', value: 'quest', ok: false });
    assert.deepEqual(r.log.modes, ['free', 'quest'], code);
    assert.deepEqual(r.ui(), { mode: 'quest', switching: false, can: true }, code);
    assert.equal(r.log.notes.at(-1), 'No.', code);
    assert.equal(r.log.lines.length, before, code);
    assert.deepEqual(r.log.ended, [], code);
    assert.equal(r.st.turnSent(false), true, code);   // the call goes on in C-Quest
  }
});

test('the call copy uses the guide\'s name', () => {
  const r = modeRig({ name: 'Kim' });
  assert.equal(r.st.COPY.busy, 'Kim is with someone right now. Try again in a few minutes.');
  assert.equal(r.st.COPY.problem, "Kim's live video had a problem.");
  // 7 December 2026: a video that never connected says so, and what to try, where before the page went back with nothing said
  assert.equal(r.st.COPY.unreachable, "Kim's video could not connect on this network. Try switching between Wi-Fi and mobile data, then call again.");
  assert.equal(modeRig().st.COPY.busy, 'Kim is with someone right now. Try again in a few minutes.');
});

test('a call that starts in free chat knows its mode, and a switch to it is refused', () => {
  const r = modeRig({ mode: 'free' });
  r.st.listenReady();
  assert.deepEqual(r.ui(), { mode: 'free', switching: false, can: true });
  assert.equal(r.st.switchMode('free'), false);
  assert.equal(r.st.switchMode('chat'), false);
  assert.deepEqual(r.log.sent, []);
});

// ---------- the page and the server always agree on the mode ----------
test('an error from the earlier turn crossing a switch is only a note: the server\'s mode ok:true decides, and the greeting goes to free chat', async () => {
  const r = modeRig();
  await upAndGreeted(r);
  await r.st.switchMode('free');
  r.st.onServer({ type: 'error', code: 'stt_failed', message: 'I could not hear that. Try again.' });   // the turn before the switch
  assert.equal(r.log.notes.at(-1), 'I could not hear that. Try again.');
  assert.deepEqual(r.log.modes, ['free'], 'the page did not go back');
  assert.deepEqual(r.ui(), { mode: 'free', switching: true, can: false });
  r.st.onServer({ type: 'state', state: 'listening' });
  r.st.onServer({ type: 'mode', value: 'free', ok: true });
  r.st.onServer({ type: 'state', state: 'thinking' });
  r.st.onServer({ type: 'state', state: 'speaking' });
  say(r.st, 'Hey, free chat now.'); start(r.st, 'Hey, free chat now.');
  r.st.onServer({ type: 'story', state: { emo: 'warm', support: false, chips: [] } });
  r.st.onServer({ type: 'state', state: 'listening', canRepeat: true });
  assert.deepEqual(r.log.lines.at(-1).slice(0, 3), ['free', 'guide', 'Hey, free chat now.']);
  assert.ok(!r.log.lines.some((l) => l[0] === 'quest' && /free chat now/.test(l[2])));
  assert.deepEqual(r.ui(), { mode: 'free', switching: false, can: true });
  assert.deepEqual(r.log.ended, []);
});

test('a refusal puts the page in the mode the server names, which is the truth', async () => {
  const r = modeRig();
  await upAndGreeted(r);
  await r.st.switchMode('free');
  r.st.onServer({ type: 'mode', value: 'free', ok: false });   // the server was already in free chat
  assert.equal(r.st.s.mode, 'free');
  assert.deepEqual(r.log.modes, ['free']);
  assert.deepEqual(r.ui(), { mode: 'free', switching: false, can: true });
});

test('a mode message with no switch on its way still sets the page\'s mode; one that changes nothing does nothing', async () => {
  const r = modeRig();
  await upAndGreeted(r);
  r.st.onServer({ type: 'mode', value: 'quest', ok: false });
  assert.deepEqual(r.log.modes, []);
  r.st.onServer({ type: 'mode', value: 'free', ok: true });
  assert.deepEqual(r.log.modes, ['free']);
  assert.equal(r.st.s.mode, 'free');
  r.st.onServer({ type: 'state', state: 'thinking' });
  say(r.st, 'Hi there.'); start(r.st, 'Hi there.');
  r.st.onServer({ type: 'state', state: 'listening', canRepeat: true });
  assert.deepEqual(r.log.lines.at(-1).slice(0, 3), ['free', 'guide', 'Hi there.']);
  r.st.onServer({ type: 'mode', value: 'chat', ok: true });   // not a mode: ignored
  assert.equal(r.st.s.mode, 'free');
});

test('a call-ending error during a switch still ends the call', async () => {
  const r = modeRig();
  await upAndGreeted(r);
  await r.st.switchMode('free');
  r.st.onServer({ type: 'error', code: 'call_ended', message: 'That is the end of this call.' });
  assert.deepEqual(r.log.ended, [['That is the end of this call.', false]]);
});

// ---------- what the mode that was left still sends during a switch is kept there, never dropped ----------
test('a transcript from the old mode during a switch is recorded in the old mode; the greeting after goes to the new one', async () => {
  const r = modeRig();
  await upAndGreeted(r);
  assert.equal(r.st.turnSent(false), true);   // a spoken turn is on its way
  await r.st.switchMode('free');
  r.st.onServer({ type: 'transcript', text: 'I have an interview on Friday' });   // it crossed the switch
  r.st.onServer({ type: 'state', state: 'listening' });
  r.st.onServer({ type: 'mode', value: 'free', ok: true });
  r.st.onServer({ type: 'state', state: 'thinking' });
  say(r.st, 'Hi, free chat.'); start(r.st, 'Hi, free chat.');
  r.st.onServer({ type: 'state', state: 'listening', canRepeat: true });
  assert.deepEqual(r.log.lines.slice(-2).map((l) => l.slice(0, 3)), [['quest', 'user', 'I have an interview on Friday'], ['free', 'guide', 'Hi, free chat.']]);
});

test('a story from the old mode during a switch keeps its state in the old mode, and a support story still shows', async () => {
  const r = modeRig({ mode: 'free' });
  await upAndGreeted(r);
  await r.st.switchMode('quest');
  r.st.onServer({ type: 'story', state: { emo: 'concerned', support: true, chips: [] } });
  assert.deepEqual(r.log.kept, [['free', { emo: 'concerned', support: true, chips: [] }]]);
  assert.equal(r.log.support, 1);
  r.st.onServer({ type: 'mode', value: 'free', ok: false });   // refused: nothing more is kept
  assert.equal(r.log.kept.length, 1);
  assert.ok(!r.log.lines.some((l) => l[0] === 'quest'));
});

// ---------- adaptive listening: what kind of answer Kim's last reply asked for ----------
const { expectOf } = createRequire(import.meta.url)('../../live-state.js');
test('expectOf: her own tag wins; without one, reply buttons mean a short answer, and nothing means untagged', () => {
  assert.equal(expectOf({ expect: 'short', chips: [] }), 'short');
  assert.equal(expectOf({ expect: 'long', chips: ['Retail', 'Office'] }), 'long');
  assert.equal(expectOf({ chips: ['Retail', 'Office'] }), 'short');
  assert.equal(expectOf({ expect: 'tiny', chips: ['Retail'] }), 'short');
  assert.equal(expectOf({ expect: 'tiny', chips: [] }), 'normal');
  assert.equal(expectOf({ chips: [' ', 7] }), 'normal');
  for (const v of [null, undefined, 'short', {}]) assert.equal(expectOf(v), 'normal');
});

test('the call tells the page how to listen after each reply, and goes back to untagged when a reply has no story', () => {
  const seen = [];
  const { st } = rig();
  const q = { showSupport() {}, addUser() {}, addGuide() {}, setSubtitle() {}, getState: () => ({}), getHistory: () => [] };
  const call = createCallState({ q, send() {}, ui: { note() {}, end() {}, show() {}, expect: (m) => seen.push(m) }, openers: () => [] });
  assert.equal(call.expect(), 'normal');
  call.onServer({ type: 'story', state: { step: 1, expect: 'short', chips: [] } });
  assert.equal(call.expect(), 'short');
  call.onServer({ type: 'story', state: { step: 2, expect: 'long', chips: [] } });
  assert.equal(call.expect(), 'long');
  call.onServer({ type: 'story', state: null });
  assert.equal(call.expect(), 'normal');
  assert.deepEqual(seen, ['short', 'long', 'normal']);
  assert.equal(st.expect(), 'normal');   // the usual rig has no ui.expect: nothing breaks
});

test('a reply that was cut off does not leave the last question\'s wait in place: the page listens as untagged again', () => {
  const seen = [];
  const q = { showSupport() {}, addUser() {}, addGuide() {}, setSubtitle() {}, getState: () => ({}), getHistory: () => [] };
  const call = createCallState({ q, send() {}, ui: { note() {}, end() {}, show() {}, expect: (m) => seen.push(m) }, openers: () => [] });
  call.onServer({ type: 'story', state: { expect: 'long', chips: [] } });
  call.s.ignoring = true;   // she was cut off mid-reply: the story of that reply is dropped on purpose
  call.onServer({ type: 'story', state: { expect: 'short', chips: [] } });
  assert.equal(call.expect(), 'normal');
  assert.deepEqual(seen, ['long', 'normal']);
});
