// The page side of round 3: why the guide was stopped (interrupt.why), and the segment that barged in.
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
