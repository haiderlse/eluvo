// The call's text box: a typed message is a turn of its own, sent as turn_text with typed: true (up to 1000 characters;
// a tapped reply stays at 300). It needs no microphone, so it works while muted, and while the call is paused it resumes
// the call first. While she is speaking it behaves as a tapped reply does: she stops, and only what was heard is kept.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { createCallState, MAX_TYPED, MAX_TEXT, typedLeft, guideFor } = createRequire(import.meta.url)('../../live-state.js');

function rig() {
  const log = { user: [], guide: [], subs: [], sent: [], notes: [], chips: [], controls: [], typing: [] };
  const q = {
    showSupport() {}, addUser: (t) => log.user.push(t), addGuide: (t, st) => log.guide.push([t, st]),
    setSubtitle: (t, kind = '') => { if (kind !== 'thinking') log.subs.push(t); },
    getState: () => ({ step: 2 }), getHistory: () => [{ role: 'assistant', content: 'Hi.' }],
  };
  const ui = { note: (t) => log.notes.push(t), end() {}, show() {}, chips: (l) => log.chips.push(l.map((c) => c.label)), controls: (c) => log.controls.push({ ...c }), typing: (on) => log.typing.push(on) };
  const st = createCallState({ q, send: (m) => log.sent.push(m), ui, openers: () => [] });
  return { st, log, types: () => log.sent.map((m) => m.type), chips: () => log.chips.at(-1) || [], typing: () => log.typing.at(-1) };
}
const grab = () => Promise.resolve('JPEG');
const piece = (st, n, text) => st.onServer({ type: 'reply_delta', text, piece: n });
const start = (st, text) => st.onAvatar({ type: 'utterance_start', text });
const end = (st) => st.onAvatar({ type: 'utterance_end' });
// a call that is up, with a finished reply and its chips showing
function up() {
  const r = rig();
  r.st.helloSent();
  r.st.listenReady();
  r.st.onServer({ type: 'state', state: 'thinking' });
  r.st.onServer({ type: 'state', state: 'speaking' });
  piece(r.st, 1, 'Hey, good to see you.');
  r.st.onServer({ type: 'story', state: { step: 1, chips: ['Yeah', 'Not really'] } });
  r.st.onServer({ type: 'state', state: 'listening' });
  start(r.st, 'Hey, good to see you.'); end(r.st);
  assert.deepEqual(r.chips(), ['Yeah', 'Not really']);
  return r;
}

test('the limits: a typed message up to 1000 characters, a tapped reply up to 300', () => {
  assert.equal(MAX_TYPED, 1000);
  assert.equal(MAX_TEXT, 300);
});

test('a typed message is sent as turn_text with typed: true, a frame, the state and the history; the line is recorded once, from the transcript', async () => {
  const { st, log, chips } = up();
  const before = log.sent.length;
  const going = st.typed('  I keep putting it off ', grab);
  assert.ok(going, 'accepted');
  assert.deepEqual(chips(), [], 'the reply buttons go, as after a tap');
  await going;
  assert.deepEqual(log.sent.slice(before), [{ type: 'turn_text', text: 'I keep putting it off', typed: true, frame: 'JPEG', state: { step: 2 }, history: [{ role: 'assistant', content: 'Hi.' }] }]);
  assert.equal(st.s.srv, 'thinking');
  assert.deepEqual(log.user, [], 'nothing yet: the server\'s transcript is the one place the line is added');
  st.onServer({ type: 'transcript', text: 'I keep putting it off' });
  assert.deepEqual(log.user, ['I keep putting it off']);
});

test('a tapped reply is still sent without typed, and still stops at 300 characters', async () => {
  const { st, log } = up();
  await st.chipTapped('Yeah', grab);
  assert.equal('typed' in log.sent.at(-1), false);
  assert.equal(st.chipTapped('x'.repeat(301), grab), null);
});

test('a typed message of exactly 1000 characters is sent; an empty one, one over 1000, or one that is not text is not', async () => {
  const a = up();
  await a.st.typed('y'.repeat(1000), grab);
  assert.equal(a.log.sent.at(-1).text.length, 1000);
  const b = up(), n = b.log.sent.length;
  for (const bad of ['', '    ', 'x'.repeat(1001), 5, null, undefined]) assert.equal(b.st.typed(bad, grab), null, String(bad).slice(0, 12));
  assert.equal(b.log.sent.length, n);
  assert.deepEqual(b.chips(), ['Yeah', 'Not really'], 'a refused message leaves the reply buttons alone');
});

test('nothing is sent before the call is up, after it has ended, or while a mode switch is on its way', async () => {
  const a = rig();
  assert.equal(a.st.typed('hello', grab), null, 'not connected yet');
  a.st.helloSent();
  assert.equal(a.st.typed('hello', grab), null, 'the socket is open but the call is not up');
  const b = up();
  b.st.end();
  assert.equal(b.st.typed('hello', grab), null);
  const c = up();
  assert.ok(c.st.switchMode('free', grab));
  assert.equal(c.st.typed('hello', grab), null);
  const d = up();
  const going = d.st.typed('hello', grab);
  d.st.end();   // ended while the picture was being taken
  await going;
  assert.ok(!d.types().includes('turn_text'));
});

test('the text box is enabled only while the call is up and no switch is on its way', async () => {
  const r = rig();
  assert.equal(r.typing(), false, 'disabled at once, before the call is up');
  r.st.helloSent();
  assert.equal(r.typing(), false);
  r.st.listenReady();
  assert.equal(r.typing(), true);
  r.st.pause();
  assert.equal(r.typing(), true, 'typing works while the call is paused');
  r.st.resume();
  r.st.setMuted(true);
  assert.equal(r.typing(), true, 'and while the microphone is muted');
  r.st.switchMode('free', grab);
  assert.equal(r.typing(), false);
  r.st.onServer({ type: 'mode', value: 'free', ok: true });
  assert.equal(r.typing(), true);
  r.st.end();
  assert.equal(r.typing(), false);
  assert.equal(r.log.typing.filter((x, i, a) => i && a[i - 1] === x).length, 0, 'drawn only when it changes');
});

test('typing while muted sends the turn and leaves the call muted', async () => {
  const { st, log } = up();
  st.setMuted(true);
  await st.typed('Still here', grab);
  assert.equal(log.sent.at(-1).type, 'turn_text');
  assert.equal(st.s.muted, true);
});

test('typing while the call is paused resumes it first, then sends the turn', async () => {
  const { st, log, types } = up();
  st.pause();
  assert.equal(st.s.paused, true);
  const before = log.sent.length;
  await st.typed('Okay, I am back', grab);
  assert.deepEqual(types().slice(before), ['resume_call', 'turn_text']);
  assert.equal(st.s.paused, false);
  assert.equal(log.sent.at(-1).typed, true);
});

test('a typed message while she is speaking stops her as a tapped reply does: one interrupt (why: tap), and only what was heard is kept', async () => {
  const run = async (how) => {
    const { st, log, types } = up();
    st.turnSent();
    st.onServer({ type: 'transcript', text: 'tell me' });
    st.onServer({ type: 'state', state: 'speaking' });
    piece(st, 2, 'Alpha one two.'); piece(st, 3, 'Beta three four.');
    start(st, 'Alpha one two.'); end(st);
    start(st, 'Beta three four.');
    const before = log.sent.length;
    await (how === 'typed' ? st.typed('Wait', grab) : st.chipTapped('Wait', grab));
    return { sent: log.sent.slice(before).map((m) => (m.type === 'interrupt' ? `interrupt:${m.why}` : m.type)), guide: log.guide.map((g) => g[0]), user: log.user, types };
  };
  const typed = await run('typed'), tapped = await run('tap');
  assert.deepEqual(typed.sent, tapped.sent);
  assert.ok(typed.sent.includes('interrupt:tap') && typed.sent.at(-1) === 'turn_text');
  assert.deepEqual(typed.guide, tapped.guide);
  assert.deepEqual(typed.user, tapped.user);
});

test('typedLeft: the count shows only near the limit', () => {
  assert.equal(typedLeft(''), null);
  assert.equal(typedLeft('x'.repeat(899)), null);
  assert.equal(typedLeft('x'.repeat(900)), 100);
  assert.equal(typedLeft('x'.repeat(1000)), 0);
  assert.equal(typedLeft('x'.repeat(1200)), 0);
  assert.equal(typedLeft(7), null);
});

test('there is one AI professional: a saved choice of ali or kiran (or anything else) is Kim', () => {
  for (const saved of ['ali', 'kiran', 'kim', '', null, undefined, 'zed', 7]) assert.equal(guideFor(saved), 'kim', String(saved));
});
