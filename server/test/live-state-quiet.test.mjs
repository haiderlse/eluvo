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
  reply(r.st, 'Hi, I am Kim. What is the best part of your week?');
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

test('any speech start cancels the check-in; a sound that came to nothing starts the wait again', () => {
  // The owner's calls, 23 Nov: a one-word answer the page dropped cancelled the check-in for good, so Kim listened on
  // and on. Now the wait starts again from the end of that sound, so she asks again.
  const r = rig();
  upWithGreeting(r);
  r.st.onSpeechStart();
  assert.deepEqual(r.pending(), []);   // while they make a sound: no check-in
  r.st.onMisfire();   // only a cough, or a word the detector missed
  assert.deepEqual(r.pending(), [5000]);
  r.fire();
  assert.equal(r.of('nudge').length, 1);
});

test('a segment the page dropped (a voice further away, too short) also starts the wait again', () => {
  const r = rig();
  upWithGreeting(r);
  r.st.onSpeechStart();
  r.st.speechEnded(); r.st.dropped();
  assert.deepEqual(r.pending(), [5000]);
});

test('a spoken turn that Whisper heard nothing in starts the wait again; a turn with words does not', () => {
  const r = rig();
  upWithGreeting(r);
  r.st.onSpeechStart(); r.st.speechEnded();
  r.st.turnSent(false);
  assert.deepEqual(r.pending(), []);   // the turn is out
  r.st.onServer({ type: 'state', state: 'thinking' });
  r.st.onServer({ type: 'state', state: 'listening', canRepeat: true });   // no transcript: it came to nothing
  assert.deepEqual(r.pending(), [5000]);
  r.fire();
  assert.equal(r.of('nudge').length, 1);
});

test('a turn that failed on the server\'s side starts no check-in wait: the person did speak', () => {
  const r = rig();
  upWithGreeting(r);
  r.st.onSpeechStart(); r.st.speechEnded();
  r.st.turnSent(false);
  r.st.onServer({ type: 'state', state: 'thinking' });
  r.st.onServer({ type: 'state', state: 'listening', canRepeat: true, failed: true });   // hearing or the brain failed
  assert.deepEqual(r.pending(), []);
});

test('no second check-in: a sound that came to nothing after the check-in itself starts no new wait', () => {
  const r = rig();
  upWithGreeting(r);
  r.fire();
  assert.equal(r.of('nudge').length, 1);
  r.st.onServer({ type: 'state', state: 'listening', canRepeat: true });
  r.st.onSpeechStart(); r.st.onMisfire();
  assert.deepEqual(r.pending(), []);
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

// ---------- fix round 1 (R3-1): a sound only cuts the guide when it is real speech ----------

// the person's turn is out and the guide is thinking about it (the window where a cough can start)
function thinkingAboutTurn(r) {
  upWithGreeting(r);
  r.st.turnSent(false);
  r.st.onServer({ type: 'transcript', text: 'The food' });
  r.st.onServer({ type: 'state', state: 'thinking' });
}
function voiceStarts(st, text = 'Oh nice, what kind of food?') {
  st.onServer({ type: 'state', state: 'speaking' });
  st.onServer({ type: 'reply_delta', text, piece: 2 });
  st.onAvatar({ type: 'utterance_start', text, audio_ms: 1500 });
}

test('a noise that starts while the guide thinks and ends over her voice is dropped, and she is not stopped', () => {
  const r = rig();
  thinkingAboutTurn(r);
  const interrupts = r.of('interrupt').length;
  r.st.onSpeechStart();   // a cough, an "mm"
  assert.equal(r.st.s.busyAtStart, false);
  voiceStarts(r.st);
  assert.equal(r.st.shouldSendClip(), false);
  assert.equal(r.st.barged(), false);
  r.st.speechEnded();
  assert.equal(r.of('interrupt').length, interrupts);
  assert.equal(r.st.s.audible, true);   // she goes on
  assert.equal(r.st.s.ignoring, false);
});

test('such a noise is dropped too when it ends between her pieces, with one still owed', () => {
  const r = rig();
  thinkingAboutTurn(r);
  r.st.onSpeechStart();
  voiceStarts(r.st, 'Oh nice.');
  r.st.onServer({ type: 'reply_delta', text: 'What kind of food?', piece: 3 });
  r.st.onAvatar({ type: 'utterance_end' });   // between pieces: not audible, one owed
  assert.equal(r.st.s.audible, false);
  assert.equal(r.st.shouldSendClip(), false);
  r.st.speechEnded();
});

test('real speech in the same window barges in, and its clip is sent as a barge', () => {
  const r = rig();
  thinkingAboutTurn(r);
  r.st.onSpeechStart();
  voiceStarts(r.st);
  r.st.onSpeechRealStart();   // 400 ms of speech
  assert.deepEqual(r.of('interrupt').at(-1), { type: 'interrupt', why: 'barge' });
  assert.equal(r.st.shouldSendClip(), true);
  assert.equal(r.st.barged(), true);
  r.st.speechEnded();
  // real speech that was already real when her voice began stops her at its start
  const r2 = rig();
  thinkingAboutTurn(r2);
  r2.st.onSpeechStart(); r2.st.onSpeechRealStart();
  assert.deepEqual(r2.of('interrupt').at(-1), { type: 'interrupt', why: 'speech' });
  assert.equal(r2.st.shouldSendClip(), true);
});

test('a sentence that goes on while she only thinks, before any voice, still merges', () => {
  const r = rig();
  thinkingAboutTurn(r);
  r.st.onSpeechStart();   // "at Google", half a second later
  assert.equal(r.st.shouldSendClip(), true);
  r.st.speechEnded();
  assert.equal(r.st.canMerge(), true);
  assert.equal(r.st.turnSent(true), true);
  assert.deepEqual(r.of('interrupt').at(-1), { type: 'interrupt', why: 'merge' });
});

// ---------- fix round 1: when the check-in is skipped ----------

test('no check-in after "take a moment", "no rush", "have a think" or "take your time"', () => {
  for (const said of ['Take a moment if you need it.', 'No rush, mate.', 'Have a think about it.', 'Take your time.', 'take   your time']) {
    const r = rig();
    r.st.helloSent(); r.st.listenReady(); r.st.setNudgeMs(5000);
    reply(r.st, 'That is a big one. ' + said);
    assert.deepEqual(r.pending(), [], said);
  }
});

test('no check-in after a reply that gave the helpline numbers, even without the support flag', () => {
  for (const said of ['You can call Lifeline on 13 11 14.', 'Kids Helpline is 1800 55 1800.', 'headspace is on 1800 650 890.', 'Call 000 if you are in danger.']) {
    const r = rig();
    r.st.helloSent(); r.st.listenReady(); r.st.setNudgeMs(5000);
    reply(r.st, said, { step: 2 });
    assert.deepEqual(r.pending(), [], said);
  }
});

// ---------- diagnostics: was the guide audible, or owed, when a segment was dropped ----------
test('guide() says whether her voice plays now, is still owed, or all is quiet', () => {
  const r = rig();
  r.st.helloSent(); r.st.listenReady();
  r.st.onServer({ type: 'state', state: 'listening' });
  assert.equal(r.st.guide(), 'quiet');
  r.st.onServer({ type: 'state', state: 'speaking' });
  r.st.onServer({ type: 'reply_delta', text: 'Alpha.', piece: 1 });
  assert.equal(r.st.guide(), 'owed');
  r.st.onAvatar({ type: 'utterance_start', text: 'Alpha.' });
  assert.equal(r.st.guide(), 'audible');
  r.st.onServer({ type: 'state', state: 'listening', canRepeat: true });
  r.st.onAvatar({ type: 'utterance_end' });
  assert.equal(r.st.guide(), 'quiet');
});

// ---------- the pill: she is speaking until her whole reply has been said ----------
// Measured (bug-background-report.md): the avatar pauses ~0.4-0.6 s between a reply's pieces, and the server says
// listening as soon as the reply is complete, so in that gap the pill said Listening while her next piece was still to
// come. An answer then started a moment before her next piece, and was (rightly) a barge-in over it.
test('speaking() holds between her pieces, and ends only when every piece has ended', () => {
  const r = rig();
  r.st.helloSent(); r.st.listenReady();
  assert.equal(r.st.speaking(), false);
  r.st.onServer({ type: 'state', state: 'thinking' });
  assert.equal(r.st.speaking(), false);   // thinking is not speaking
  r.st.onServer({ type: 'state', state: 'speaking' });
  r.st.onServer({ type: 'reply_delta', text: 'Alpha.', piece: 1 });
  r.st.onServer({ type: 'reply_delta', text: 'Beta.', piece: 2 });
  r.st.onAvatar({ type: 'utterance_start', text: 'Alpha.' });
  r.st.onServer({ type: 'state', state: 'listening', canRepeat: true });   // the reply is complete on the server
  assert.equal(r.st.speaking(), true);
  r.st.onAvatar({ type: 'utterance_end' });   // the pause between her pieces
  assert.equal(r.st.s.audible, false);
  assert.equal(r.st.s.srv, 'listening');
  assert.equal(r.st.speaking(), true, 'her second piece is still to come');
  r.st.onAvatar({ type: 'utterance_start', text: 'Beta.' });
  r.st.onAvatar({ type: 'utterance_end' });
  assert.equal(r.st.speaking(), false);
});

test('an answer after her whole reply has ended is a normal turn, not a barge-in', () => {
  const r = rig();
  r.st.helloSent(); r.st.listenReady();
  r.st.onServer({ type: 'state', state: 'speaking' });
  r.st.onServer({ type: 'reply_delta', text: 'Alpha.', piece: 1 });
  r.st.onServer({ type: 'reply_delta', text: 'Beta.', piece: 2 });
  r.st.onAvatar({ type: 'utterance_start', text: 'Alpha.' });
  r.st.onServer({ type: 'state', state: 'listening', canRepeat: true });
  r.st.onAvatar({ type: 'utterance_end' });
  r.st.onAvatar({ type: 'utterance_start', text: 'Beta.' });
  r.st.onAvatar({ type: 'utterance_end' });
  r.st.onSpeechStart(); r.st.onSpeechRealStart();
  assert.deepEqual(r.of('interrupt'), []);
  assert.equal(r.st.barged(), false);
  assert.equal(r.st.shouldSendClip(), true);
});

// ---------- a goodbye is not followed by "are you still there?" (2026-11-23) ----------
test('no check-in after a reply Kim marked as the end of the conversation', () => {
  const r = rig();
  r.st.helloSent(); r.st.listenReady(); r.st.setNudgeMs(5000);
  reply(r.st, 'It was lovely talking with you. Good luck on Friday.', { end: true });
  assert.deepEqual(r.pending(), []);
  r.fire();
  assert.equal(r.of('nudge').length, 0);
});

test('no check-in after a goodbye in her own words, even when the mark is missing', () => {
  for (const line of ['Bye for now, and good luck.', 'Take care, talk soon.', 'Goodbye, and well done today.', 'See you next time.']) {
    const r = rig();
    r.st.helloSent(); r.st.listenReady(); r.st.setNudgeMs(5000);
    reply(r.st, line);
    assert.deepEqual(r.pending(), [], line);
  }
});

test('words that only look like a goodbye still get the check-in', () => {
  for (const line of ['What did the buyer say?', 'Take care of the small things first. What comes to mind?', 'Did you see your manager about it?']) {
    const r = rig();
    r.st.helloSent(); r.st.listenReady(); r.st.setNudgeMs(5000);
    reply(r.st, line);
    assert.deepEqual(r.pending(), [5000], line);
  }
});

test('the end mark belongs to its reply: the next reply gets its check-in again', () => {
  const r = rig();
  r.st.helloSent(); r.st.listenReady(); r.st.setNudgeMs(5000);
  reply(r.st, 'Lovely talking with you.', { end: true });
  assert.deepEqual(r.pending(), []);
  r.st.onSpeechStart(); r.st.speechEnded(); r.st.turnSent(false);   // they came back with one more thing
  r.st.onServer({ type: 'state', state: 'thinking' });
  reply(r.st, 'Of course. What is on your mind?');
  assert.deepEqual(r.pending(), [5000]);
});
