import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createLiveSession, wantsLook, parseFrameEvery, HELLO_TEXTS } from '../live/session.mjs';
import { createAvatar, parseSpeedMap } from '../live/avatar.mjs';
import { createStats } from '../live/stats.mjs';
import { startFakeAvatar } from './fakes/fake-avatar.mjs';

const servers = [];
after(async () => {
  for (const s of servers) await s.close();
});

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFor(cond, ms = 1000) {
  const end = Date.now() + ms;
  while (!cond()) {
    if (Date.now() > end) throw new Error('waitFor timed out');
    await sleep(5);
  }
}
const EMO_MAP = { neutral: 4, warm: 1, happy: 3, concerned: 2, surprised: 5 };
const SPEED_MAP = { neutral: 1.08, warm: 1.07, happy: 1.12, concerned: 1.02, surprised: 1.13 };

// Fake brain: items are strings (yielded), numbers (delay in ms) or {throw: code}.
function fakeBrain(items) {
  const brain = {
    calls: [],
    closed: 0,
    async *reply(args) {
      brain.calls.push(args);
      for (const it of items) {
        if (args.signal?.aborted) throw Object.assign(new Error('aborted'), { code: 'aborted' });
        if (typeof it === 'number') {
          await new Promise((resolve) => {
            const t = setTimeout(resolve, it);
            args.signal?.addEventListener('abort', () => { clearTimeout(t); resolve(); }, { once: true });
          });
          if (args.signal?.aborted) throw Object.assign(new Error('aborted'), { code: 'aborted' });
        } else if (typeof it === 'object') {
          throw Object.assign(new Error('boom'), { code: it.throw });
        } else {
          yield it;
        }
      }
    },
    close() { brain.closed += 1; },
  };
  return brain;
}

async function setup({ items, avatarOpts, transcribe, emoMap = EMO_MAP, speedMap = SPEED_MAP, now, doneSpeakingMs, holdMs, frameEvery, frameHello, mode } = {}) {
  const fake = await startFakeAvatar(avatarOpts);
  servers.push(fake);
  const avatar = createAvatar({ baseUrl: fake.url, token: 't', name: 'ali' });
  const brain = fakeBrain(items ?? ['@@EMO neutral\nHello there. Nice day.\n@@STATE {"a":1}']);
  const sent = [];
  const st = createStats();
  const session = createLiveSession({
    brain, avatar, avatarSessionId: 's1', emoMap, speedMap, stats: st, now, doneSpeakingMs, holdMs, frameEvery, frameHello, mode,
    transcribe: transcribe ?? (async () => 'hi ali'),
    send: (m) => sent.push(m),
  });
  const says = () => fake.calls.filter((c) => c.path === '/v1/sessions/s1/say');
  const states = () => fake.calls.filter((c) => c.path === '/v1/sessions/s1/state').map((c) => c.body.state);
  const stops = () => fake.calls.filter((c) => c.path === '/v1/sessions/s1/stop');
  return { fake, avatar, brain, sent, session, says, states, stops, st };
}

const turnArg = (extra = {}) => ({ audio: Buffer.from('x'), frame: 'FRAME', state: { s: 1 }, history: [], ...extra });

test('turn sends transcript, thinking, then one say per piece with mapped emo and speed', async () => {
  const t = await setup({
    items: ['@@EMO concerned\nThat sounds really hard to deal with. ', 'Exams on top of work is heaps. Want to talk it through?\n@@STATE {"step":1}'],
  });
  await t.session.turn(turnArg());
  const says = t.says();
  assert.deepEqual(says.map((c) => c.body), [
    { text: 'That sounds really hard to deal with.', emo: 2, speed: 1.02 },
    { text: 'Exams on top of work is heaps. Want to talk it through?', emo: 2, speed: 1.02 },
  ]);
  assert.deepEqual(t.sent, [
    { type: 'transcript', text: 'hi ali' },
    { type: 'state', state: 'thinking' },
    { type: 'state', state: 'speaking' },
    { type: 'reply_delta', text: 'That sounds really hard to deal with.', piece: 1 },
    { type: 'reply_delta', text: 'Exams on top of work is heaps.', piece: 2 },
    { type: 'reply_delta', text: 'Want to talk it through?', piece: 2 },
    { type: 'story', state: { step: 1 } },
    { type: 'state', state: 'listening', canRepeat: true },
  ]);
  const serialized = JSON.stringify(t.sent);
  assert.ok(!serialized.includes('@@'));
});

test('a short first sentence is joined with the next: one say, two captions sharing a piece', async () => {
  const t = await setup({ items: ['@@EMO happy\nOh, nice. ', 'That is a great start to the week.\n@@STATE null'] });
  await t.session.turn(turnArg());
  assert.deepEqual(t.says().map((c) => c.body), [{ text: 'Oh, nice. That is a great start to the week.', emo: 3, speed: 1.12 }]);
  assert.deepEqual(t.sent.filter((m) => m.type === 'reply_delta'), [
    { type: 'reply_delta', text: 'Oh, nice.', piece: 1 },
    { type: 'reply_delta', text: 'That is a great start to the week.', piece: 1 },
  ]);
});

test('a short first sentence with nothing after it within holdMs is said alone, then the rest', async () => {
  const t = await setup({ holdMs: 30, items: ['@@EMO neutral\nYeah. ', 120, 'So what happened after that?\n@@STATE null'] });
  await t.session.turn(turnArg());
  assert.deepEqual(t.says().map((c) => c.body.text), ['Yeah.', 'So what happened after that?']);
  assert.deepEqual(t.sent.filter((m) => m.type === 'reply_delta').map((m) => m.piece), [1, 2]);
});

test('the rest of the reply is posted as soon as the @@STATE marker arrives, before the JSON has finished', async () => {
  const t = await setup({
    items: ['@@EMO neutral\nThat sounds really hard to deal with. ', 'Exams on top of work is heaps. Want to talk?\n@@STATE {"step":', 300, '1}'],
  });
  const running = t.session.turn(turnArg());
  await waitFor(() => t.says().length === 2, 250); // well inside the 300 ms stall
  assert.ok(!t.sent.some((m) => m.type === 'story'));
  assert.equal(t.sent.at(-1).type, 'reply_delta'); // listening comes only after the stream has ended
  await running;
  assert.deepEqual(t.says().map((c) => c.body.text), ['That sounds really hard to deal with.', 'Exams on top of work is heaps. Want to talk?']);
  assert.deepEqual(t.sent.slice(-2), [{ type: 'story', state: { step: 1 } }, { type: 'state', state: 'listening', canRepeat: true }]);
});

test('a long reply flushes its rest past 220 characters: three says, captions in pieces 1, 2 and 3 in order', async () => {
  const s = 'You walk into the cafe at nine and the manager waves you over with a grin.'; // 74 chars
  const t = await setup({ items: [`@@EMO neutral\nWant to try something here? ${s} ${s} ${s} What goes through your head?\n@@STATE null`] });
  await t.session.turn(turnArg());
  assert.deepEqual(t.says().map((c) => c.body.text), ['Want to try something here?', `${s} ${s} ${s}`, 'What goes through your head?']);
  assert.deepEqual(t.sent.filter((m) => m.type === 'reply_delta').map((m) => [m.piece, m.text]), [
    [1, 'Want to try something here?'], [2, s], [2, s], [2, s], [3, 'What goes through your head?'],
  ]);
});

test('piece numbers keep counting up across turns', async () => {
  const t = await setup({ items: ['@@EMO neutral\nThis is one whole piece. And the rest.\n@@STATE null'] });
  await t.session.turn(turnArg());
  await t.session.turn(turnArg());
  assert.deepEqual(t.sent.filter((m) => m.type === 'reply_delta').map((m) => m.piece), [1, 2, 3, 4]);
});

test('an interrupt during the hold window sends nothing more, and the hold timer is cleared', async () => {
  const t = await setup({ holdMs: 100, items: ['@@EMO neutral\nHmm, okay. ', 300, 'Tell me more about it.\n@@STATE null'] });
  const running = t.session.turn(turnArg());
  await sleep(30);
  await t.session.interrupt();
  await running;
  await sleep(150);
  assert.equal(t.says().length, 0);
  assert.ok(!t.sent.some((m) => m.type === 'reply_delta'));
});

test('a new turn and close during the hold window send nothing of the held fragment', async () => {
  const a = await setup({ holdMs: 80, items: ['@@EMO neutral\nRight. ', 300, 'Next bit of the reply here.\n@@STATE null'] });
  const first = a.session.turn(turnArg());
  await sleep(20);
  const second = a.session.turn(turnArg());
  await sleep(20);
  await a.session.close();
  await Promise.all([first, second]);
  await sleep(120);
  assert.equal(a.says().length, 0);
});

test('the speed table defaults to the brief and can be overridden per mood', () => {
  assert.deepEqual(parseSpeedMap(''), { neutral: 1.08, warm: 1.08, happy: 1.12, concerned: 1.02, surprised: 1.12 });
  assert.deepEqual(parseSpeedMap(undefined), parseSpeedMap(''));
  assert.deepEqual(parseSpeedMap('concerned:0.95, happy:1.2,bogus:1.1,warm:fast,neutral:1.5,surprised:0.7'),
    { neutral: 1.08, warm: 1.08, happy: 1.2, concerned: 0.95, surprised: 1.12 });
  assert.deepEqual(parseSpeedMap('neutral:0.8,warm:1.3'), { neutral: 0.8, warm: 1.3, happy: 1.12, concerned: 1.02, surprised: 1.12 });
});

test('stage marks are recorded for stt_done, first_token and first_sentence', async () => {
  const t = await setup();
  await t.session.turn(turnArg({ turnId: 'T1' }));
  t.st.mark('T1', 'vad_end', 0);
  const sum = t.st.summary();
  assert.equal(sum.count, 1);
  for (const k of ['stt_done', 'first_token', 'first_sentence']) assert.ok(k in sum.p50, k);
});

test('avatar gestures: silent_thinking before the brain call, listening once Ali has finished speaking', async () => {
  const t = await setup();
  await t.session.turn(turnArg());
  assert.ok(!t.states().includes('listening')); // the avatar may still be speaking its queued sentences
  await t.session.doneSpeaking();
  const order = t.fake.calls.map((c) => c.path.split('/').pop() + (c.body?.state ? ':' + c.body.state : ''));
  assert.ok(order.indexOf('state:silent_thinking') < order.indexOf('say'));
  assert.equal(order.at(-1), 'state:listening');
  assert.equal(t.brain.calls.length, 1);
});

test('warm or happy turn ends with wrap_up, neutral does not', async () => {
  const w = await setup({ items: ['@@EMO warm\nSo glad you came.\n@@STATE null'] });
  await w.session.turn(turnArg());
  await w.session.doneSpeaking();
  assert.deepEqual(w.states().slice(-2), ['wrap_up', 'listening']);
  const paths = w.fake.calls.map((c) => c.path.split('/').pop() + (c.body?.state ?? ''));
  assert.ok(paths.lastIndexOf('say') < paths.indexOf('statewrap_up'));

  const n = await setup({ items: ['@@EMO neutral\nOkay then.\n@@STATE null'] });
  await n.session.turn(turnArg());
  await n.session.doneSpeaking();
  assert.deepEqual(n.states().slice(-1), ['listening']);
  assert.ok(!n.states().includes('wrap_up'));
  assert.ok(!n.sent.some((m) => m.type === 'story'));
});

test('the greeting ends with hint then listening, once Ali has finished speaking', async () => {
  for (const emo of ['neutral', 'warm', 'concerned']) {
    const t = await setup({ items: [`@@EMO ${emo}\nHi, welcome in. Good to see you.\n@@STATE null`] });
    await t.session.hello({ state: {}, history: [], frame: null });
    assert.ok(!t.states().includes('hint'), emo); // Ali may still be speaking the greeting
    await t.session.doneSpeaking();
    assert.deepEqual(t.states().slice(-2), ['hint', 'listening'], emo);
    assert.ok(!t.states().includes('wrap_up'), emo); // the hint smile replaces wrap_up on the greeting
    const kinds = t.fake.calls.map((c) => c.path.split('/').pop() + (c.body?.state ? ':' + c.body.state : ''));
    assert.ok(kinds.lastIndexOf('say') < kinds.indexOf('state:hint'), emo);
  }
});

test('an ordinary turn gets no hint', async () => {
  const t = await setup();
  await t.session.turn(turnArg());
  await t.session.doneSpeaking();
  assert.ok(!t.states().includes('hint'));
});

test('a transcript ending in ? sends probe once, before silent_thinking; one without ? does not', async () => {
  const q = await setup({ transcribe: async () => 'what do you think?  ' });
  await q.session.turn(turnArg());
  await waitFor(() => q.states().includes('silent_thinking')); // sent once the probe settles, without holding up the turn
  const s = q.states();
  assert.equal(s.filter((x) => x === 'probe').length, 1);
  assert.ok(s.indexOf('probe') < s.indexOf('silent_thinking'));
  const order = q.fake.calls.map((c) => c.path.split('/').pop() + (c.body?.state ? ':' + c.body.state : ''));
  assert.ok(order.indexOf('state:probe') < order.indexOf('say'));

  const n = await setup({ transcribe: async () => 'I think so.' });
  await n.session.turn(turnArg());
  await waitFor(() => n.states().includes('silent_thinking'));
  assert.ok(!n.states().includes('probe'));
  assert.ok(n.states().includes('silent_thinking'));
});

test('a failing probe gesture does not delay or break the turn', async () => {
  const t = await setup({ transcribe: async () => 'really?' });
  const orig = t.avatar.state.bind(t.avatar);
  t.avatar.state = async (id, state) => { if (state === 'probe') throw new Error('down'); return orig(id, state); };
  await t.session.turn(turnArg());
  assert.ok(!t.sent.some((m) => m.type === 'error'));
  assert.equal(t.says().length, 1); // 'Hello there.' is short, so it is joined with 'Nice day.'
  await waitFor(() => t.states().includes('silent_thinking'));
});

test('pause sends backchannel at most once per 4 s', async () => {
  let clock = 1000;
  const t = await setup({ now: () => clock });
  await t.session.pause();
  clock += 1000;
  await t.session.pause();
  assert.equal(t.states().filter((s) => s === 'backchannel').length, 1);
  clock += 4000;
  await t.session.pause();
  assert.equal(t.states().filter((s) => s === 'backchannel').length, 2);
});

test('speechStart sends listening to the avatar', async () => {
  const t = await setup();
  await t.session.speechStart();
  assert.deepEqual(t.states(), ['listening']);
});

test('interrupt mid-stream drops later sentences', async () => {
  const t = await setup({ items: ['@@EMO neutral\nThis is the first one here. ', 200, 'Second one here. Third.\n@@STATE null'] });
  const running = t.session.turn(turnArg());
  await sleep(50);
  await t.session.interrupt();
  await running;
  await sleep(250);
  assert.equal(t.stops().length, 1);
  assert.equal(t.brain.calls[0].signal.aborted, true);
  assert.equal(t.says().length, 1);
  assert.equal(t.sent.filter((m) => m.type === 'reply_delta').length, 1);
  assert.ok(!t.sent.some((m) => m.type === 'story' || m.type === 'error'));
  const last = t.sent.filter((m) => m.type === 'state').at(-1);
  assert.equal(last.state, 'listening');
});

test('interrupt with no active turn still stops the avatar', async () => {
  const t = await setup();
  await t.session.interrupt();
  assert.equal(t.stops().length, 1);
  assert.deepEqual(t.sent, [{ type: 'state', state: 'listening' }]);
});

test('a new turn interrupts the active one', async () => {
  const t = await setup({ items: ['@@EMO neutral\nFirst one here. ', 200, 'More text here.\n@@STATE null'] });
  const first = t.session.turn(turnArg());
  await sleep(50);
  const second = t.session.turn(turnArg());
  await sleep(30);
  assert.equal(t.brain.calls[0].signal.aborted, true);
  await Promise.all([first, second]);
  assert.equal(t.stops().length, 1);
  assert.equal(t.brain.calls.length, 2);
});

test('empty transcript ends the turn quietly', async () => {
  const t = await setup({ transcribe: async () => '   ' });
  await t.session.turn(turnArg());
  assert.equal(t.brain.calls.length, 0);
  assert.deepEqual(t.sent, [{ type: 'state', state: 'listening', canRepeat: false }]);
});

test('transcribe failure sends stt_failed and returns to listening', async () => {
  const t = await setup({ transcribe: async () => { throw new Error('x'); } });
  await t.session.turn(turnArg());
  // 2026-11-23: the note still comes first, and she now also says it was her end (live/sorry.mjs; session-sorry.test.mjs).
  // The listening that follows tells the page the failure was ours.
  assert.deepEqual(t.sent[0], { type: 'error', code: 'stt_failed', message: 'I could not hear that. Try again.' });
  assert.deepEqual(t.sent.at(-1), { type: 'state', state: 'listening', canRepeat: false, failed: true });
  assert.equal(t.says().length, 1);
  assert.match(t.says()[0].body.text, /my (end|side)/);
});

test('brain error sends error and returns to listening', async () => {
  const t = await setup({ items: [{ throw: 'brain_failed' }] });
  await t.session.turn(turnArg());
  // 2026-11-23: the brain gets one more try; when that fails too the note shows, and she says she lost her thread
  assert.equal(t.brain.calls.length, 2);
  assert.ok(t.sent.some((m) => m.type === 'error' && m.code === 'brain_failed' && m.message === 'Kim could not answer just then. Try again.'));
  assert.deepEqual(t.sent.at(-1), { type: 'state', state: 'listening', canRepeat: false, failed: true });
  assert.equal(t.says().length, 1);
  assert.match(t.says()[0].body.text, /lost my (thread|train of thought)/);
});

test('history passed to brain is text only and only the current turn has a frame', async () => {
  const t = await setup({ frameEvery: 1 });
  const history = [{ role: 'user', content: 'a' }, { role: 'assistant', content: 'b' }];
  await t.session.turn(turnArg({ history }));
  const args = t.brain.calls[0];
  assert.deepEqual(args.history, history);
  assert.ok(args.history.every((h) => !('frame' in h)));
  assert.equal(args.frame, 'FRAME');
  assert.equal(args.text, 'hi ali');
});

test('hello greets using the fixed text and mapped emotion', async () => {
  const t = await setup({ items: ['@@EMO happy\nHi, welcome in.\n@@STATE null'] });
  await t.session.hello({ state: {}, history: [], frame: 'F' });
  assert.equal(t.brain.calls[0].text, '(The person has just started a live video call. Greet them in one or two sentences.)');
  assert.deepEqual(t.says()[0].body, { text: 'Hi, welcome in.', emo: 3, speed: 1.12 });
  assert.ok(!t.sent.some((m) => m.type === 'transcript'));
});

test('avatar busy on say sends error busy and returns to listening', async () => {
  const t = await setup({ avatarOpts: { busy: true } });
  await t.session.turn(turnArg());
  assert.deepEqual(t.sent.slice(-2), [
    { type: 'error', code: 'busy', message: 'Kim is with someone right now. Try again in a few minutes.' },
    { type: 'state', state: 'listening', canRepeat: false },
  ]);
  assert.equal(t.sent.filter((m) => m.type === 'error').length, 1);
  assert.equal(t.says().length, 1);
});

test('other avatar errors send a generic video error', async () => {
  const t = await setup({ avatarOpts: { badBody: true } });
  await t.session.turn(turnArg());
  const err = t.sent.find((m) => m.type === 'error');
  assert.equal(err.code, 'bad_response');
  assert.equal(err.message, "Kim's video had a problem.");
  assert.equal(t.sent.at(-1).state, 'listening');
});

test('gesture failure does not break the turn', async () => {
  const t = await setup();
  t.avatar.state = async () => { throw new Error('gesture down'); };
  await t.session.turn(turnArg());
  assert.ok(!t.sent.some((m) => m.type === 'error'));
  assert.equal(t.says().length, 1);
  assert.equal(t.sent.at(-1).state, 'listening');
});

test('after close() calls are no-ops', async () => {
  const t = await setup();
  await t.session.close();
  assert.equal(t.brain.closed, 1);
  assert.equal(t.fake.calls.filter((c) => c.method === 'DELETE').length, 1);
  const before = t.fake.calls.length;
  await t.session.turn(turnArg());
  await t.session.hello({ state: {}, history: [], frame: null });
  await t.session.interrupt();
  await t.session.speechStart();
  await t.session.pause();
  await t.session.close();
  assert.equal(t.fake.calls.length, before);
  assert.equal(t.brain.calls.length, 0);
  assert.deepEqual(t.sent, []);
});

// Holds the first wrap_up gesture until release() is called.
function gateWrapUp(t) {
  const orig = t.avatar.state.bind(t.avatar);
  let release;
  const gate = new Promise((r) => { release = r; });
  const g = { entered: false, release: () => release() };
  let first = true;
  t.avatar.state = async (id, state) => {
    if (state === 'wrap_up' && first) {
      first = false;
      g.entered = true;
      await gate;
    }
    return orig(id, state);
  };
  return g;
}
const warmItems = ['@@EMO warm\nSo glad you came.\n@@STATE null'];

test('interrupt during wrap_up sends no stale listening', async () => {
  const t = await setup({ items: warmItems });
  const g = gateWrapUp(t);
  await t.session.turn(turnArg());
  const done = t.session.doneSpeaking();
  await waitFor(() => g.entered);
  await t.session.interrupt();
  g.release();
  await done;
  await sleep(30);
  assert.ok(!t.states().includes('listening'));
});

test('a new turn during wrap_up gets no stale listening', async () => {
  const t = await setup({ items: warmItems });
  const g = gateWrapUp(t);
  await t.session.turn(turnArg());
  const done = t.session.doneSpeaking();
  await waitFor(() => g.entered);
  const second = t.session.turn(turnArg());
  await waitFor(() => t.sent.filter((m) => m.state === 'thinking').length === 2);
  g.release();
  await Promise.all([done, second]);
  assert.ok(!t.states().includes('listening')); // the second turn has not finished speaking yet
  assert.equal(t.sent.at(-1).state, 'listening');
});

test('interrupt stops immediately and again after an in-flight say settles', async () => {
  const t = await setup({ items: ['@@EMO neutral\nOnly one here.\n@@STATE null'], avatarOpts: { sayDelayMs: 300 } });
  const running = t.session.turn(turnArg());
  await waitFor(() => t.says().length === 1);
  await sleep(50);
  const started = Date.now();
  const stopping = t.session.interrupt();
  await waitFor(() => t.stops().length === 1, 100);
  assert.ok(Date.now() - started < 100);
  await stopping;
  assert.equal(t.stops().length, 2);
  await running;
  assert.equal(t.says().length, 1);
});

test('interrupt with no say in flight sends exactly one stop', async () => {
  const t = await setup({ items: ['@@EMO neutral\nThis is the first one here. ', 200, 'Next.\n@@STATE null'], avatarOpts: { sayDelayMs: 0 } });
  const running = t.session.turn(turnArg());
  await waitFor(() => t.says().length === 1);
  await sleep(30);
  await t.session.interrupt();
  await running;
  assert.equal(t.stops().length, 1);
});

test('every stop precedes the new turn first say after interrupt then hello', async () => {
  const t = await setup({ items: ['@@EMO neutral\nOnly one here.\n@@STATE null'], avatarOpts: { sayDelayMs: 150 } });
  const running = t.session.turn(turnArg());
  await waitFor(() => t.says().length === 1);
  const i = t.session.interrupt();
  const h = t.session.hello({ state: {}, history: [], frame: null });
  await Promise.all([running, i, h]);
  const paths = t.fake.calls.map((c) => c.path.split('/').pop());
  assert.equal(paths.filter((p) => p === 'say').length, 2);
  const secondSay = paths.lastIndexOf('say');
  assert.ok(paths.lastIndexOf('stop') < secondSay);
  assert.equal(paths.filter((p) => p === 'stop').length, 2);
});

test('close is re-entrant and closes brain and avatar once', async () => {
  const t = await setup();
  const a = t.session.close();
  const b = t.session.close();
  const c = t.session.turn(turnArg());
  await Promise.all([a, b, c]);
  assert.equal(t.brain.closed, 1);
  assert.equal(t.fake.calls.filter((x) => x.method === 'DELETE').length, 1);
  assert.equal(t.brain.calls.length, 0);
});

test('no stt_done mark for a turn interrupted during transcription', async () => {
  const t = await setup({ transcribe: async () => { await sleep(80); return 'hi'; } });
  const running = t.session.turn(turnArg({ turnId: 'X' }));
  await sleep(20);
  await t.session.interrupt();
  await running;
  assert.equal(t.st.summary().count, 0);
});

// ---------- speaking since the last stop, and done_speaking ----------

const kinds = (t) => t.fake.calls.map((c) => c.path.split('/').pop());

test('a new turn stops the previous reply before its first say when Ali may still be speaking', async () => {
  const t = await setup({ items: ['@@EMO neutral\nFirst one. Second one.\n@@STATE null'] });
  await t.session.turn(turnArg());
  const before = kinds(t).length;
  await t.session.turn(turnArg());
  const after = kinds(t).slice(before);
  assert.ok(after.includes('stop'));
  assert.ok(after.indexOf('stop') < after.indexOf('say'));
  assert.equal(t.stops().length, 1);
});

test('after doneSpeaking a new turn does not stop the avatar', async () => {
  const t = await setup();
  await t.session.turn(turnArg());
  await t.session.doneSpeaking();
  await t.session.turn(turnArg());
  assert.equal(t.stops().length, 0);
});

test('doneSpeaking sends wrap_up then listening for a warm turn, once', async () => {
  const t = await setup({ items: warmItems });
  await t.session.turn(turnArg());
  assert.ok(!t.states().includes('wrap_up'));
  assert.equal(t.sent.at(-1).state, 'listening'); // the client still hears listening at the end of the reply
  await t.session.doneSpeaking();
  assert.deepEqual(t.states().slice(-2), ['wrap_up', 'listening']);
  const n = t.states().length;
  await t.session.doneSpeaking();
  assert.equal(t.states().length, n);
});

test('doneSpeaking sends nothing for a turn that was interrupted', async () => {
  const t = await setup({ items: warmItems });
  await t.session.turn(turnArg());
  await t.session.interrupt();
  const n = t.states().length;
  await t.session.doneSpeaking();
  assert.equal(t.states().length, n);
});

test('doneSpeaking does nothing while a newer turn is active', async () => {
  const t = await setup({ items: ['@@EMO warm\nThis is the first one here. ', 200, 'More.\n@@STATE null'] });
  await t.session.turn(turnArg());
  const second = t.session.turn(turnArg());
  await waitFor(() => t.says().length >= 3);
  const n = t.states().length;
  await t.session.doneSpeaking();
  assert.equal(t.states().length, n);
  await second;
});

test('with no done_speaking the turn is treated as done after the fallback delay', async () => {
  const t = await setup({ items: warmItems, doneSpeakingMs: 60 });
  await t.session.turn(turnArg());
  assert.ok(!t.states().includes('wrap_up'));
  await waitFor(() => t.states().includes('listening'), 1000);
  assert.deepEqual(t.states().slice(-2), ['wrap_up', 'listening']);
  await t.session.turn(turnArg()); // the fallback cleared the speaking flag
  assert.equal(t.stops().length, 0);
});

test('the fallback timer is cleared by close', async () => {
  const t = await setup({ items: warmItems, doneSpeakingMs: 60 });
  await t.session.turn(turnArg());
  await t.session.close();
  const n = t.states().length;
  await sleep(120);
  assert.equal(t.states().length, n);
});

// ---------- a tapped reply: turn({text}) ----------
test('a text turn skips transcription and sends the same messages as a spoken one', async () => {
  let asked = 0;
  const t = await setup({ frameEvery: 1, transcribe: async () => { asked += 1; return 'never'; } });
  await t.session.turn({ text: '  what now?  ', frame: 'FRAME', state: { s: 1 }, history: [] });
  assert.equal(asked, 0);
  assert.equal(t.brain.calls[0].text, 'what now?');
  assert.equal(t.brain.calls[0].frame, 'FRAME');
  assert.deepEqual(t.sent.slice(0, 3), [
    { type: 'transcript', text: 'what now?' },
    { type: 'state', state: 'thinking' },
    { type: 'state', state: 'speaking' },
  ]);
  assert.deepEqual(t.sent.at(-1), { type: 'state', state: 'listening', canRepeat: true });
  await waitFor(() => t.states().includes('silent_thinking'));
  assert.ok(t.states().indexOf('probe') >= 0 && t.states().indexOf('probe') < t.states().indexOf('silent_thinking')); // ends with ?
});

// ---------- call controls: say that again, slower, pause ----------
const twoPieces = ['@@EMO concerned\nThat sounds really hard to deal with. ', 'Exams on top of work is heaps. Want to talk it through?\n@@STATE {"step":1}'];

test('repeat replays the last reply\'s pieces with their emo and speed, with no brain call, no transcript and no story', async () => {
  let clock = 1000;
  const t = await setup({ items: twoPieces, now: () => clock });
  await t.session.turn(turnArg());
  await t.session.doneSpeaking();
  const said = t.says().map((c) => c.body);
  const sentBefore = t.sent.length;
  const statesBefore = t.states().length;
  clock += 5000;
  await t.session.repeat();
  assert.equal(t.brain.calls.length, 1);
  assert.deepEqual(t.says().slice(2).map((c) => c.body), said);
  assert.deepEqual(t.sent.slice(sentBefore), [
    { type: 'state', state: 'speaking' },
    { type: 'reply_delta', text: 'That sounds really hard to deal with.', piece: 3, replay: true },
    { type: 'reply_delta', text: 'Exams on top of work is heaps.', piece: 4, replay: true },
    { type: 'reply_delta', text: 'Want to talk it through?', piece: 4, replay: true },
    { type: 'state', state: 'listening', canRepeat: true },
  ]);
  // no done_speaking follows a replay, so the session puts the avatar back to listening itself
  assert.deepEqual(t.states().slice(statesBefore), ['listening']);
  assert.equal(t.st.summary().count, 1); // a replay is not a turn: no stage marks
});

test('repeat with nothing stored does nothing', async () => {
  const t = await setup();
  await t.session.repeat();
  assert.equal(t.fake.calls.length, 0);
  assert.deepEqual(t.sent, []);
});

test('repeat during an active turn is ignored', async () => {
  let clock = 1000;
  const t = await setup({ items: ['@@EMO neutral\nThis is the first one here. ', 150, 'More of it.\n@@STATE null'], now: () => clock });
  await t.session.turn(turnArg());
  clock += 5000;
  const second = t.session.turn(turnArg());
  await waitFor(() => t.sent.filter((m) => m.state === 'thinking').length === 2);
  await t.session.repeat();
  await second;
  assert.ok(!t.sent.some((m) => m.replay));
  assert.equal(t.says().length, 4); // two pieces for each turn, none replayed
});

test('repeat is allowed once every 3 s, and a reply that was cut, or a new turn, leaves nothing to repeat', async () => {
  let clock = 1000;
  const t = await setup({ now: () => clock });
  await t.session.turn(turnArg());
  clock += 100;
  await t.session.repeat();
  const n = t.says().length;
  clock += 2000;
  await t.session.repeat();
  assert.equal(t.says().length, n);
  clock += 1000;
  await t.session.repeat();
  assert.equal(t.says().length, n + 1);

  const c = await setup({ items: ['@@EMO neutral\nThis is the first one here. ', 200, 'More.\n@@STATE null'], now: () => clock });
  const running = c.session.turn(turnArg());
  await waitFor(() => c.says().length === 1);
  await c.session.interrupt();
  await running;
  clock += 5000;
  await c.session.repeat();
  assert.equal(c.says().length, 1);
  assert.equal(c.session.repeatable(), 0);
});

test('an interrupt stops a replay, and its remaining pieces are not said', async () => {
  let clock = 1000;
  const t = await setup({ items: twoPieces, now: () => clock, avatarOpts: { sayDelayMs: 60 } });
  await t.session.turn(turnArg());
  await t.session.doneSpeaking();
  clock += 5000;
  const replaying = t.session.repeat();
  await waitFor(() => t.says().length === 3);
  await t.session.interrupt();
  await replaying;
  await sleep(100);
  assert.equal(t.says().length, 3);
  assert.ok(t.stops().length >= 1);
  assert.equal(t.sent.at(-1).state, 'listening');
});

test('the stored pieces are cleared on close', async () => {
  const t = await setup();
  await t.session.turn(turnArg());
  assert.equal(t.session.repeatable(), 1);
  await t.session.close();
  assert.equal(t.session.repeatable(), 0);
});

test('pace slow multiplies every next say speed by 0.9, within 0.8 to 1.3; normal puts it back', async () => {
  const t = await setup({ items: ['@@EMO concerned\nThat sounds really hard to deal with.\n@@STATE null'], speedMap: { ...SPEED_MAP, concerned: 0.85 } });
  await t.session.turn(turnArg());
  await t.session.pace('slow');
  await t.session.turn(turnArg());
  await t.session.pace('normal');
  await t.session.turn(turnArg());
  assert.deepEqual(t.says().map((c) => c.body.speed), [0.85, 0.8, 0.85]); // 0.765 is clamped to 0.8
  const w = await setup({ items: ['@@EMO happy\nThat is a great start to the week.\n@@STATE null'] });
  await w.session.pace('slow');
  await w.session.turn(turnArg());
  assert.equal(w.says()[0].body.speed, 1.008); // 1.12 x 0.9
});

test('pauseCall sets the avatar paused, holds off listening gestures, and resumeCall sets listening', async () => {
  const t = await setup({ items: warmItems, doneSpeakingMs: 60 });
  await t.session.turn(turnArg());
  await t.session.pauseCall();
  assert.deepEqual(t.states().slice(-1), ['paused']);
  await sleep(120); // the done-speaking fallback would have sent wrap_up and listening
  await t.session.speechStart();
  await t.session.pause();
  assert.deepEqual(t.states().slice(-1), ['paused']);
  await t.session.repeat(); // nothing is replayed while paused
  assert.equal(t.says().length, 1);
  await t.session.resumeCall();
  assert.deepEqual(t.states().slice(-1), ['listening']);
});

// ---------- fix round 1 ----------
test('a turn while paused is refused with error paused, then listening; it does not un-pause or reach the brain', async () => {
  const t = await setup();
  await t.session.pauseCall();
  assert.equal(t.session.isPaused(), true);
  await t.session.turn(turnArg());
  await t.session.turn({ text: 'Not really', frame: 'F', state: {}, history: [] });
  assert.deepEqual(t.sent, [
    { type: 'error', code: 'paused', message: 'The call is paused.' },
    { type: 'state', state: 'listening' },
    { type: 'error', code: 'paused', message: 'The call is paused.' },
    { type: 'state', state: 'listening' },
  ]);
  assert.equal(t.brain.calls.length, 0);
  assert.equal(t.session.isPaused(), true);
  await t.session.speechStart(); // still paused: no listening gesture
  assert.deepEqual(t.states(), ['paused']);
  await t.session.resumeCall(); // only resume clears it
  assert.equal(t.session.isPaused(), false);
  await t.session.turn(turnArg());
  assert.equal(t.brain.calls.length, 1);
});

test('the listening after a reply says whether a reply is stored for "say that again"', async () => {
  let clock = 1000;
  const t = await setup({ now: () => clock });
  await t.session.turn(turnArg());
  assert.deepEqual(t.sent.at(-1), { type: 'state', state: 'listening', canRepeat: true });
  clock += 5000;
  await t.session.repeat();
  assert.deepEqual(t.sent.at(-1), { type: 'state', state: 'listening', canRepeat: true }); // still stored after a replay
  const f = await setup({ items: [{ throw: 'brain_failed' }] });
  await f.session.turn(turnArg());
  assert.deepEqual(f.sent.at(-1), { type: 'state', state: 'listening', canRepeat: false, failed: true }); // her own line is not a reply to say again
});

test('silent_thinking is not sent once the turn was cut while the probe tilt was still on its way', async () => {
  const t = await setup({ items: ['@@EMO neutral\nGood question. ', 300, 'Let me think.\n@@STATE null'] });
  const orig = t.avatar.state.bind(t.avatar);
  let release;
  const gate = new Promise((r) => { release = r; });
  let probing = false;
  t.avatar.state = async (id, state) => {
    if (state === 'probe') { probing = true; await gate; }
    return orig(id, state);
  };
  const running = t.session.turn({ text: 'what now?', frame: 'F', state: {}, history: [] });
  await waitFor(() => probing);
  await t.session.interrupt();
  release();
  await running;
  await sleep(50);
  assert.ok(t.states().includes('probe'));
  assert.ok(!t.states().includes('silent_thinking'));
});

// Which turns carry the camera picture to the brain
const framed = (t) => t.brain.calls.map((c) => c.frame !== undefined);
const turnN = async (t, n, extra = {}) => { for (let i = 0; i < n; i++) await t.session.turn(turnArg(extra)); };

test('the greeting passes its frame by default, and not with frameHello off', async () => {
  const a = await setup();
  await a.session.hello({ frame: 'F', state: {}, history: [] });
  assert.deepEqual(framed(a), [true]);
  const b = await setup({ frameHello: false });
  await b.session.hello({ frame: 'F', state: {}, history: [] });
  assert.deepEqual(framed(b), [false]);
});

test('by default every tenth turn carries the frame', async () => {
  const t = await setup();
  await turnN(t, 20);
  assert.deepEqual(framed(t).map((f, i) => f && i + 1), [...Array(20)].map((_, i) => ((i + 1) % 10 === 0 ? i + 1 : false)));
});

test('an empty transcript does not advance the count, a tapped turn does', async () => {
  let said = 'hello';
  const t = await setup({ frameEvery: 3, transcribe: async () => said });
  await turnN(t, 1);
  said = '   ';
  await turnN(t, 2);
  said = 'hello';
  await t.session.turn({ text: 'tapped', frame: 'F', state: {}, history: [] }); // 2nd counted turn
  await turnN(t, 1); // 3rd
  assert.deepEqual(framed(t), [false, false, true]);
});

test('a refused (paused) turn and a repeat do not advance the count', async () => {
  const t = await setup({ frameEvery: 2 });
  await turnN(t, 1);
  await t.session.pauseCall();
  await turnN(t, 3);
  await t.session.resumeCall();
  await t.session.repeat();
  assert.equal(t.brain.calls.length, 1);
  await turnN(t, 1);
  assert.deepEqual(framed(t), [false, true]);
});

test('asking Ali to look sends a frame; "I see what you mean" does not', async () => {
  const t = await setup();
  await turnN(t, 2);
  await t.session.turn(turnArg({ audio: undefined, text: 'what am I holding?' }));
  await t.session.turn(turnArg({ audio: undefined, text: 'I see what you mean' }));
  assert.deepEqual(framed(t), [false, false, true, false]);
});

test('frameEvery 1 frames every turn, 0 none but the greeting and look requests', async () => {
  const a = await setup({ frameEvery: 1 });
  await turnN(a, 3);
  assert.deepEqual(framed(a), [true, true, true]);
  const b = await setup({ frameEvery: 0 });
  await b.session.hello({ frame: 'F', state: {}, history: [] });
  await turnN(b, 12);
  await b.session.turn(turnArg({ audio: undefined, text: 'can you see this' }));
  assert.deepEqual(framed(b), [true, ...Array(12).fill(false), true]);
});

test('an invalid frame-every setting falls back to 10', () => {
  for (const v of [undefined, '', 'x', '-1', '101', '2.5', '1e1', ' ']) assert.equal(parseFrameEvery(v), 10, String(v));
  assert.equal(parseFrameEvery('0'), 0);
  assert.equal(parseFrameEvery('1'), 1);
  assert.equal(parseFrameEvery('100'), 100);
  assert.equal(parseFrameEvery(' 5 '), 5);
});

test('the look-request matcher takes whole phrases only', () => {
  for (const s of ['Can you see this?', 'look at that', 'What am I holding', "what's this", 'What is this?', 'what\u2019s this',
    'do you like my shirt', 'How do I look', 'something behind me', 'let me show you', 'am I on camera'])
    assert.equal(wantsLook(s), true, s);
  for (const s of ['I see what you mean', 'I see', 'overlook it', 'what is thistle', 'show your work', 'I am holding on', '', undefined])
    assert.equal(wantsLook(s), false, String(s));
});

// ---------- free chat: the greeting per mode, and a switch during the call ----------
test('the greeting text fits the mode: the C-Quest one by default, the free-chat one in free mode', async () => {
  assert.equal(HELLO_TEXTS.quest, '(The person has just started a live video call. Greet them in one or two sentences.)');
  assert.match(HELLO_TEXTS.free, /relaxed open chat/);
  assert.match(HELLO_TEXTS.free, /whatever they like/);
  const q = await setup();
  await q.session.hello({ state: {}, history: [] });
  assert.equal(q.brain.calls[0].text, HELLO_TEXTS.quest);
  const f = await setup({ mode: 'free' });
  await f.session.hello({ state: {}, history: [] });
  assert.equal(f.brain.calls[0].text, HELLO_TEXTS.free);
});

test('a switch closes the old brain, says mode, then greets in the new mode with the new brain, its state, history and frame', async () => {
  const t = await setup();
  await t.session.hello({ state: {}, history: [] });
  const next = fakeBrain(['@@EMO happy\nHey, what is on your mind?\n@@STATE {"emo":"happy","support":false,"chips":[]}']);
  t.sent.length = 0;
  const history = [{ role: 'user', content: 'earlier free line' }];
  await t.session.switchTo({ mode: 'free', brain: next, state: { emo: 'warm', support: false }, history, frame: 'F2' });
  assert.equal(t.brain.closed, 1);
  assert.equal(next.calls.length, 1);
  assert.equal(next.calls[0].text, HELLO_TEXTS.free);
  assert.deepEqual(next.calls[0].history, history);
  assert.deepEqual(next.calls[0].state, { emo: 'warm', support: false });
  assert.equal(next.calls[0].frame, 'F2');   // a greeting carries the picture, as hello does
  const types = t.sent.map((m) => m.type + (m.state ? ':' + m.state : '') + (m.value ? ':' + m.value : ''));
  assert.ok(types.indexOf('mode:free') >= 0 && types.indexOf('mode:free') < types.indexOf('state:thinking'), types.join(' '));
  assert.ok(!t.sent.some((m) => m.type === 'transcript'));
  assert.equal(t.session.mode(), 'free');
  await t.session.close();
  assert.equal(next.closed, 1);   // the brain in use is the one closed at the end
  assert.equal(t.brain.closed, 1);
});

test('a switch while Ali is answering stops him first: listening, then mode; nothing more of the old reply is said', async () => {
  const t = await setup({ items: ['@@EMO neutral\nOne two three four. ', 300, 'Five six seven eight.\n@@STATE {}'] });
  const turn = t.session.turn(turnArg());
  await waitFor(() => t.says().length === 1);
  const next = fakeBrain(['@@EMO warm\nHi again, what shall we talk about?\n@@STATE {}']);
  t.sent.length = 0;
  const sw = t.session.switchTo({ mode: 'free', brain: next, state: {}, history: [] });
  assert.deepEqual(t.sent.slice(0, 2), [{ type: 'state', state: 'listening' }, { type: 'mode', value: 'free', ok: true }]);
  await Promise.all([turn, sw]);
  assert.ok(!t.says().some((c) => /Five six/.test(c.body.text)));
  assert.ok(t.says().some((c) => /Hi again/.test(c.body.text)));
});

test('the camera policy count carries across a switch', async () => {
  const t = await setup({ frameEvery: 2 });
  await t.session.turn(turnArg());   // 1st counted turn: no picture
  await t.session.switchTo({ mode: 'free', brain: t.brain, state: {}, history: [], frame: 'F' });
  await t.session.turn(turnArg());   // 2nd counted turn, after the switch: the picture goes
  const turns = t.brain.calls.filter((c) => c.text === 'hi ali');
  assert.deepEqual(turns.map((c) => c.frame), [undefined, 'FRAME']);
});

test('a turn queued behind a switch is dropped: it belongs to the mode that was left', async () => {
  const t = await setup({ items: ['@@EMO neutral\nOne two three four. ', 200, 'Five.\n@@STATE {}'] });
  const first = t.session.turn(turnArg());
  await waitFor(() => t.says().length === 1);
  const queued = t.session.turn(turnArg());   // waits for the first to stop
  const next = fakeBrain(['@@EMO warm\nHello in free chat.\n@@STATE {}']);
  await Promise.all([first, queued, t.session.switchTo({ mode: 'free', brain: next, state: {}, history: [] })]);
  assert.equal(next.calls.length, 1);
  assert.equal(next.calls[0].text, HELLO_TEXTS.free);
  assert.equal(t.brain.calls.length, 1);
});

test('a call that ends while the person\'s last line is being turned into text still passes that line on, once, and says and asks nothing', async () => {
  let heard;
  const t = await setup({ transcribe: () => new Promise((resolve) => { heard = resolve; }) });
  const turn = t.session.turn(turnArg());
  await waitFor(() => heard);
  const closing = t.session.close(); // the page hung up
  heard('  and that is all I wanted to say  ');
  await Promise.all([turn, closing]);
  assert.deepEqual(t.sent.filter((m) => m.type === 'transcript'), [{ type: 'transcript', text: 'and that is all I wanted to say' }]);
  assert.deepEqual([t.brain.calls.length, t.says().length, t.sent.filter((m) => m.type === 'reply_delta' || m.type === 'story').length], [0, 0, 0]);

  // no words came back, or the listening failed: nothing is passed on
  for (const result of [async () => '   ', async () => { throw new Error('stt down'); }]) {
    let started;
    let finish;
    const u = await setup({ transcribe: () => new Promise((resolve, reject) => { started = true; finish = () => result().then(resolve, reject); }) });
    const going = u.session.turn(turnArg());
    await waitFor(() => started);
    const done = u.session.close();
    finish();
    await Promise.all([going, done]);
    assert.deepEqual(u.sent.filter((m) => m.type === 'transcript'), []);
  }

  // a line that was cut off by something else (the person carried on talking) is not passed on at the close
  let first;
  let calls = 0;
  const v = await setup({ transcribe: () => { calls += 1; return calls === 1 ? new Promise((resolve) => { first = resolve; }) : Promise.resolve('the whole sentence'); } });
  const cut = v.session.turn(turnArg());
  await waitFor(() => first);
  await v.session.interrupt({ why: 'merge' });
  first('half a sentence');
  await cut;
  await v.session.close();
  assert.deepEqual(v.sent.filter((m) => m.type === 'transcript'), []);
});
