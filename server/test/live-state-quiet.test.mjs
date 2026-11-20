// The page side of round 3: why the guide was stopped (interrupt.why), the segment that barged in, and the check-in
// after a silence (nudge): when it is asked for, and when it is not.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { createCallState } = createRequire(import.meta.url)('../../live-state.js');

function rig() {
  const log = { user: [], guide: [], sent: [], caps: [] };
  const timers = new Map();
  let seq = 0;
  const q = {
    showSupport: () => {},
    addUser: (t) => log.user.push(t),
    addGuide: (t) => log.guide.push(t),
    setSubtitle: (t, kind = '') => log.caps.push([t, kind]),
    getState: () => ({ step: 2 }),
    getHistory: () => [{ role: 'assistant', content: 'Hi.' }],
  };
  const ui = { note: () => {}, end: () => {}, show: () => {}, chips: () => {}, controls: () => {}, mode: () => {} };
  const st = createCallState({
    q, send: (m) => log.sent.push(m), ui, openers: () => [],
    setTimeout: (fn, ms) => { seq += 1; timers.set(seq, { fn, ms }); return seq; },
    clearTimeout: (id) => { timers.delete(id); },
  });
  const fire = () => {   // runs every timer due now; returns the delays they had
    const due = [...timers.entries()];
    timers.clear();
    for (const [, t] of due) t.fn();
    return due.map(([, t]) => t.ms);
  };
  const pending = () => [...timers.values()].map((t) => t.ms);
  const of = (type) => log.sent.filter((m) => m.type === type);
  return { st, log, fire, pending, of };
}

// one whole reply from the guide: asked, spoken and finished, so the page sends done_speaking at its end
function reply(st, text = 'What is the best part?', story = { step: 2 }) {
  st.onServer({ type: 'state', state: 'thinking' });
  st.onServer({ type: 'state', state: 'speaking' });
  st.onServer({ type: 'reply_delta', text, piece: 1 });
  st.onAvatar({ type: 'utterance_start', text, audio_ms: 900 });
  st.onServer({ type: 'story', state: story });
  st.onServer({ type: 'state', state: 'listening', canRepeat: true });
  st.onAvatar({ type: 'utterance_end' });
}
function upWithGreeting(r, ms = 5000) {
  r.st.helloSent();
  r.st.listenReady();
  r.st.setNudgeMs(ms);
  reply(r.st, 'Hi, I am Kiran. What is the best part of your week?');
}

// ---------- why the guide was stopped ----------

test('interrupt says why: barge over his voice, speech while he only thinks, a tap, a pause, a switch', () => {
  const r = rig();
  r.st.helloSent(); r.st.listenReady();
  r.st.onServer({ type: 'state', state: 'speaking' });
  r.st.onServer({ type: 'reply_delta', text: 'Alpha.', piece: 1 });
  r.st.onAvatar({ type: 'utterance_start', text: 'Alpha.' });
  r.st.onSpeechStart(); r.st.onSpeechRealStart();
  assert.deepEqual(r.of('interrupt').at(-1), { type: 'interrupt', why: 'barge' });
  assert.equal(r.st.barged(), true);   // this segment stopped his voice
  r.st.speechEnded();
  assert.equal(r.st.barged(), false);
  r.st.turnSent(false);   // he thinks about it
  r.st.onSpeechStart(); r.st.onSpeechRealStart();
  assert.deepEqual(r.of('interrupt').at(-1), { type: 'interrupt', why: 'speech' });
  assert.equal(r.st.barged(), false);
  r.st.speechEnded();
  r.st.onServer({ type: 'transcript', text: 'x' });
  r.st.onServer({ type: 'state', state: 'speaking' });
  r.st.onServer({ type: 'reply_delta', text: 'Beta.', piece: 2 });
  r.st.chipTapped('Yes');
  assert.deepEqual(r.of('interrupt').at(-1), { type: 'interrupt', why: 'tap' });
});

test('a merged turn stops the old one with why merge; a turn sent while he only thinks with why turn', () => {
  const r = rig();
  r.st.helloSent(); r.st.listenReady();
  reply(r.st, 'Hi.');
  r.st.turnSent(false);
  r.st.onServer({ type: 'state', state: 'thinking' });
  r.st.turnSent(true);
  assert.deepEqual(r.of('interrupt').at(-1), { type: 'interrupt', why: 'merge' });
  const r2 = rig();
  r2.st.helloSent(); r2.st.listenReady();
  reply(r2.st, 'Hi.');
  r2.st.chipTapped('One');
  r2.st.onServer({ type: 'state', state: 'thinking' });
  r2.st.turnSent(false);
  assert.deepEqual(r2.of('interrupt').at(-1), { type: 'interrupt', why: 'turn' });
});

test('pause and a mode switch stop him with their own reasons', () => {
  const r = rig();
  r.st.helloSent(); r.st.listenReady();
  r.st.onServer({ type: 'state', state: 'speaking' });
  r.st.onServer({ type: 'reply_delta', text: 'Alpha.', piece: 1 });
  r.st.pause();
  assert.deepEqual(r.of('interrupt').at(-1), { type: 'interrupt', why: 'pause' });
  r.st.resume();
  r.st.onServer({ type: 'state', state: 'listening' });   // the server's stop
  r.st.turnSent(false);
  r.st.onServer({ type: 'transcript', text: 'Go on' });
  r.st.onServer({ type: 'state', state: 'speaking' });
  r.st.onServer({ type: 'reply_delta', text: 'Beta.', piece: 2 });
  r.st.switchMode('free');
  assert.deepEqual(r.of('interrupt').at(-1), { type: 'interrupt', why: 'switch' });
});

// ---------- the check-in after a silence ----------

test('after the guide has finished, a silence of nudgeMs asks for one check-in, with the state and history', () => {
  const r = rig();
  upWithGreeting(r);
  assert.equal(r.of('done_speaking').length, 1);
  assert.deepEqual(r.pending(), [5000]);
  r.fire();
  assert.deepEqual(r.of('nudge'), [{ type: 'nudge', state: { step: 2 }, history: [{ role: 'assistant', content: 'Hi.' }] }]);
  assert.equal(r.st.s.srv, 'thinking');
  assert.deepEqual(r.log.caps.at(-1), ['…', 'thinking']);
});

test('the check-in waits for done_speaking: none while the guide is still speaking', () => {
  const r = rig();
  r.st.helloSent(); r.st.listenReady(); r.st.setNudgeMs(5000);
  r.st.onServer({ type: 'state', state: 'speaking' });
  r.st.onServer({ type: 'reply_delta', text: 'Hi.', piece: 1 });
  r.st.onAvatar({ type: 'utterance_start', text: 'Hi.' });
  r.st.onServer({ type: 'state', state: 'listening', canRepeat: true });
  assert.deepEqual(r.pending(), []);
  r.st.onAvatar({ type: 'utterance_end' });
  assert.deepEqual(r.pending(), [5000]);
});

test('any speech start cancels the check-in, and it is not asked for later in that silence', () => {
  const r = rig();
  upWithGreeting(r);
  r.st.onSpeechStart();
  assert.deepEqual(r.pending(), []);
  r.st.onMisfire();   // only a cough
  r.fire();
  assert.equal(r.of('nudge').length, 0);
});

test('one check-in per silence: none after the check-in itself, until the person has had a turn', () => {
  const r = rig();
  upWithGreeting(r);
  r.fire();
  r.st.onServer({ type: 'transcript', text: '(quiet)' });
  reply(r.st, 'No rush at all, I can say it again if you like.');
  assert.deepEqual(r.pending(), []);
  assert.equal(r.of('nudge').length, 1);
  r.st.turnSent(false);   // the person speaks
  r.st.onServer({ type: 'transcript', text: 'The food' });
  reply(r.st, 'Oh nice, what kind of food?');
  assert.deepEqual(r.pending(), [5000]);
  r.fire();
  assert.equal(r.of('nudge').length, 2);
});

test('no check-in while paused or muted, during a switch, after a support reply, or after "take your time"', () => {
  const paused = rig(); upWithGreeting(paused); paused.st.pause();
  assert.deepEqual(paused.pending(), []);
  paused.fire(); assert.equal(paused.of('nudge').length, 0);

  const muted = rig(); upWithGreeting(muted); muted.st.setMuted(true);
  assert.deepEqual(muted.pending(), []);
  muted.st.setMuted(false);
  assert.deepEqual(muted.pending(), []);   // unmuting does not start a new wait

  const mutedFirst = rig(); mutedFirst.st.setMuted(true); upWithGreeting(mutedFirst);
  assert.deepEqual(mutedFirst.pending(), []);

  const support = rig();
  support.st.helloSent(); support.st.listenReady(); support.st.setNudgeMs(5000);
  reply(support.st, 'Please call Lifeline on 13 11 14.', { support: true });
  assert.deepEqual(support.pending(), []);

  const tyt = rig();
  tyt.st.helloSent(); tyt.st.listenReady(); tyt.st.setNudgeMs(5000);
  reply(tyt.st, 'That is a big one. Take your time.');
  assert.deepEqual(tyt.pending(), []);

  const sw = rig(); upWithGreeting(sw);
  sw.st.switchMode('free');
  assert.deepEqual(sw.pending(), []);
  sw.fire(); assert.equal(sw.of('nudge').length, 0);
});

test('a check-in that falls due while the person talks, or while a turn is out, is not sent', () => {
  const r = rig();
  upWithGreeting(r);
  r.st.chipTapped('I feel stuck');
  assert.deepEqual(r.pending(), []);
  const r2 = rig();
  upWithGreeting(r2);
  r2.st.repeat();
  assert.deepEqual(r2.pending(), []);
});

test('nudgeMs 0, or none from the server, means never', () => {
  const r = rig();
  upWithGreeting(r, 0);
  assert.deepEqual(r.pending(), []);
  const r2 = rig();
  r2.st.helloSent(); r2.st.listenReady();
  reply(r2.st, 'Hi.');
  assert.deepEqual(r2.pending(), []);
});

test('the end of the call clears a waiting check-in', () => {
  const r = rig();
  upWithGreeting(r);
  r.st.end();
  r.fire();
  assert.equal(r.of('nudge').length, 0);
});
