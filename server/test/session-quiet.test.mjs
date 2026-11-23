// Turns that end with no reply (why, counted), the "sorry, I missed that" line, barge-in counts, and the check-in
// after a silence (nudge).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createLiveSession, MISSED_LINES, NUDGE_TEXT, QUIET_MARK, MISSED_MARK } from '../live/session.mjs';
import { createAvatar } from '../live/avatar.mjs';
import { createStats } from '../live/stats.mjs';
import { startFakeAvatar } from './fakes/fake-avatar.mjs';

const servers = [];
after(async () => {
  for (const s of servers) await s.close();
});

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const EMO_MAP = { neutral: 4, warm: 1, happy: 3, concerned: 2, surprised: 5 };

function fakeBrain(items) {
  const brain = {
    calls: [],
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
        } else yield it;
      }
    },
    close() {},
  };
  return brain;
}

async function setup({ items, transcribe, now, missedGapMs } = {}) {
  const fake = await startFakeAvatar();
  servers.push(fake);
  const avatar = createAvatar({ baseUrl: fake.url, token: 't', name: 'ali' });
  const brain = fakeBrain(items ?? ['@@EMO neutral\nHello there, nice day.\n@@STATE {"a":1}']);
  const sent = [];
  const st = createStats();
  const session = createLiveSession({
    brain, avatar, avatarSessionId: 's1', emoMap: EMO_MAP, stats: st, now, missedGapMs,
    transcribe: transcribe ?? (async () => 'hi ali'),
    send: (m) => sent.push(m),
  });
  const says = () => fake.calls.filter((c) => c.path === '/v1/sessions/s1/say').map((c) => c.body.text);
  return { fake, brain, sent, session, says, st };
}
const turnArg = (extra = {}) => ({ audio: Buffer.from('x'), frame: 'F', state: { s: 1 }, history: [], ...extra });

// ---------- why a turn got no reply ----------

test('an empty transcript is counted as empty_transcript, on that turn', async () => {
  const t = await setup({ transcribe: async () => ' ' });
  await t.session.turn(turnArg({ turnId: 'A' }));
  assert.deepEqual(t.st.summary().noReply, { empty_transcript: 1 });
  t.st.mark('A', 'ws_in', 0);
  assert.match(t.st.turnLine('A'), /no_reply=empty_transcript$/);
});

test('a failed transcription is counted as stt_failed', async () => {
  const t = await setup({ transcribe: async () => { throw new Error('x'); } });
  await t.session.turn(turnArg({ turnId: 'A' }));
  assert.deepEqual(t.st.summary().noReply, { stt_failed: 1 });
});

test('a turn stopped while it is transcribed is interrupted_before_stt; while the brain thinks, interrupted_in_brain', async () => {
  const t = await setup({ transcribe: async () => { await sleep(60); return 'hi'; }, items: [200, '@@EMO neutral\nHi there, you.\n@@STATE null'] });
  let run = t.session.turn(turnArg({ turnId: 'A' }));
  await sleep(20);
  await t.session.interrupt();
  await run;
  run = t.session.turn(turnArg({ turnId: 'B' }));
  await sleep(120);
  await t.session.interrupt();
  await run;
  assert.deepEqual(t.st.summary().noReply, { interrupted_before_stt: 1, interrupted_in_brain: 1 });
});

test('a turn replaced by a merged one is counted as merged, whether the page stops it or the merged turn does', async () => {
  const t = await setup({ transcribe: async () => { await sleep(40); return 'hi'; }, items: [300, '@@EMO neutral\nHi there, you.\n@@STATE null'] });
  const a = t.session.turn(turnArg({ turnId: 'A' }));
  await sleep(80);
  await t.session.interrupt({ why: 'merge' });
  const b = t.session.turn(turnArg({ turnId: 'B', merged: true }));
  await sleep(80);
  const c = t.session.turn(turnArg({ turnId: 'C', merged: true }));   // no interrupt first: the merged turn stops B itself
  await Promise.all([a, b, c]);
  assert.deepEqual(t.st.summary().noReply, { merged: 2 });
});

test('a turn cut by a pause is counted as paused, and so is a turn refused while paused', async () => {
  const t = await setup({ items: [300, '@@EMO neutral\nHi there, you.\n@@STATE null'] });
  const a = t.session.turn(turnArg({ turnId: 'A' }));
  await sleep(40);
  await t.session.interrupt({ why: 'pause' });
  await t.session.pauseCall();
  await a;
  await t.session.turn(turnArg({ turnId: 'B' }));
  assert.deepEqual(t.st.summary().noReply, { paused: 2 });
});

test('a turn that was answered, or stopped after Ali started speaking, has no no-reply reason', async () => {
  const t = await setup({ items: ['@@EMO neutral\nThis is the first one here. ', 200, 'Second one.\n@@STATE null'] });
  await t.session.turn(turnArg({ turnId: 'A' }));
  const b = t.session.turn(turnArg({ turnId: 'B' }));
  await sleep(60);
  await t.session.interrupt({ why: 'barge' });
  await b;
  assert.deepEqual(t.st.summary().noReply, {});
});

// ---------- barge-ins ----------

test('barge-ins are counted from the page\'s reason, per call and in the stats; other stops are not', async () => {
  const t = await setup();
  await t.session.interrupt({ why: 'barge' });
  await t.session.interrupt({ why: 'merge' });
  await t.session.interrupt({ why: 'tap' });
  await t.session.interrupt();
  await t.session.interrupt({ why: 'barge' });
  assert.equal(t.st.summary().bargeIns, 2);
  assert.equal(t.session.counts().bargeIns, 2);
});

test('a barge-in turn with no words is counted as a false barge-in', async () => {
  const t = await setup({ transcribe: async () => '' });
  await t.session.turn(turnArg({ barge: true }));
  await t.session.turn(turnArg());
  assert.equal(t.st.summary().bargeEmpty, 1);
  assert.equal(t.session.counts().bargeEmpty, 1);
});

test('counts() gives this call\'s turns, barge-ins and no-reply reasons, numbers only', async () => {
  const t = await setup({ transcribe: async () => '' });
  await t.session.turn(turnArg());
  await t.session.turn({ text: 'Not really', state: {}, history: [] });
  t.session.dropped('too_short');
  t.session.dropped('ignored_noise');
  t.session.dropped('background');
  t.session.dropped('bogus');
  assert.deepEqual(t.session.counts(), { turns: 2, bargeIns: 0, bargeEmpty: 0, bargeEcho: 0, turnOverVoice: { empty: 0, words: 0 }, nudges: 0, missed: 0, rescued: 0, sorry: {}, noReply: { empty_transcript: 1, too_short: 1, ignored_noise: 1, background: 1 } });
  assert.deepEqual(t.st.summary().noReply, { empty_transcript: 1, too_short: 1, ignored_noise: 1, background: 1 });
});

// ---------- "sorry, I missed that" ----------

test('there are four short missed lines, and the history markers are fixed', () => {
  assert.equal(MISSED_LINES.length, 4);
  for (const l of MISSED_LINES) assert.ok(l.length < 60 && /\?$/.test(l));
  assert.equal(MISSED_MARK, '(inaudible)');
  assert.equal(QUIET_MARK, '(quiet)');
});

test('an empty transcript after 400 ms of speech gets a missed line through the avatar, not the brain, with an honest line for the person', async () => {
  const t = await setup({ transcribe: async () => '' });
  await t.session.turn(turnArg({ speechMs: 400 }));
  assert.equal(t.brain.calls.length, 0);
  assert.equal(t.says().length, 1);
  assert.ok(MISSED_LINES.includes(t.says()[0]));
  assert.deepEqual(t.sent.map((m) => m.type + (m.state ? ':' + m.state : '')), ['transcript', 'state:thinking', 'state:speaking', 'reply_delta', 'state:listening']);
  assert.deepEqual(t.sent[0], { type: 'transcript', text: MISSED_MARK });
  assert.equal(t.sent[3].text, t.says()[0]);
  assert.equal(t.sent.at(-1).canRepeat, false);   // nothing to say again: the line is not a reply
  assert.equal(t.st.summary().missed, 1);
  assert.deepEqual(t.st.summary().noReply, { empty_transcript: 1 });
});

test('no missed line for under 400 ms of speech (a cough), or when the page did not say how long the speech was', async () => {
  const t = await setup({ transcribe: async () => '' });
  await t.session.turn(turnArg({ speechMs: 399 }));
  await t.session.turn(turnArg());
  assert.equal(t.says().length, 0);
  assert.equal(t.st.summary().missed, 0);
});

test('the missed line is said at most once every 20 s, and varies', async () => {
  let clock = 0;
  const t = await setup({ transcribe: async () => '', now: () => clock });
  for (const at of [0, 5000, 19999, 20000, 40000, 60000]) {
    clock = at;
    await t.session.turn(turnArg({ speechMs: 400 }));
    await t.session.doneSpeaking();
  }
  const lines = t.says();
  assert.equal(lines.length, 4);   // at 0, 20000, 40000, 60000
  for (let i = 1; i < lines.length; i++) assert.notEqual(lines[i], lines[i - 1]);
});

test('missedGapMs can be set', async () => {
  let clock = 0;
  const t = await setup({ transcribe: async () => '', now: () => clock, missedGapMs: 1000 });
  await t.session.turn(turnArg({ speechMs: 400 }));
  await t.session.doneSpeaking();
  clock = 1000;
  await t.session.turn(turnArg({ speechMs: 400 }));
  assert.equal(t.says().length, 2);
});

test('a missed line is stopped like a reply when the person speaks again', async () => {
  const t = await setup({ transcribe: async () => '' });
  const a = t.session.turn(turnArg({ speechMs: 400 }));
  await sleep(1);
  await t.session.interrupt({ why: 'barge' });
  await a;
  assert.equal(t.sent.filter((m) => m.type === 'state').at(-1).state, 'listening');
});

// ---------- the check-in after a silence ----------

test('a nudge sends the brain the silence marker, records (quiet) for the person, and does not count as their turn', async () => {
  const t = await setup({ items: ['@@EMO warm\nNo rush, take your time.\n@@STATE {"step":2}'] });
  await t.session.nudge({ state: { s: 2 }, history: [{ role: 'assistant', content: 'What is the best part?' }], frame: 'F', turnId: 'N' });
  assert.equal(t.brain.calls.length, 1);
  assert.equal(t.brain.calls[0].text, NUDGE_TEXT);
  assert.equal(NUDGE_TEXT, '[The person has been quiet for a few seconds.]');
  assert.equal(t.brain.calls[0].frame, undefined);   // no picture with a nudge
  assert.deepEqual(t.brain.calls[0].state, { s: 2 });
  assert.deepEqual(t.sent[0], { type: 'transcript', text: QUIET_MARK });
  assert.deepEqual(t.sent.at(-1), { type: 'state', state: 'listening', canRepeat: true });
  assert.equal(t.st.summary().nudges, 1);
  assert.equal(t.session.counts().turns, 0);
});

test('one nudge per silence: a second is refused until the person has had a turn', async () => {
  const t = await setup();
  await t.session.nudge({ state: {}, history: [] });
  await t.session.doneSpeaking();
  await t.session.nudge({ state: {}, history: [] });
  assert.equal(t.brain.calls.length, 1);
  assert.deepEqual(t.sent.at(-1), { type: 'state', state: 'listening', canRepeat: true });   // the refusal hands the page back
  await t.session.turn({ text: 'Sorry, I was thinking', state: {}, history: [] });
  await t.session.doneSpeaking();
  await t.session.nudge({ state: {}, history: [] });
  assert.equal(t.brain.calls.length, 3);
});

test('a nudge is refused while paused, and during a turn', async () => {
  const t = await setup({ items: [100, '@@EMO neutral\nHi there, you.\n@@STATE null'] });
  await t.session.pauseCall();
  await t.session.nudge({ state: {}, history: [] });
  assert.equal(t.brain.calls.length, 0);
  await t.session.resumeCall();
  const a = t.session.turn(turnArg());
  await sleep(10);
  await t.session.nudge({ state: {}, history: [] });
  await a;
  assert.equal(t.brain.calls.length, 1);
});

// ---------- fix round 1 (R3-1): a turn that stopped her voice without a barge-in ----------

// transcripts in order, one per spoken turn
const inTurn = (...texts) => { let i = 0; return async () => texts[Math.min(i++, texts.length - 1)]; };

test('an empty transcript after a turn stopped her speaking reply (no barge-in) gets no missed line, and is counted', async () => {
  const t = await setup({ transcribe: inTurn('hi ali', '') });
  await t.session.turn(turnArg({ turnId: 'A' }));   // answered: her voice is still playing (no done_speaking yet)
  assert.equal(t.says().length, 1);
  t.sent.length = 0;
  await t.session.turn(turnArg({ turnId: 'B', speechMs: 900 }));
  assert.equal(t.says().length, 1, 'no missed line');
  assert.equal(t.brain.calls.length, 1);
  // her finished reply's tail is stopped quietly; then the honest line for the person, and listening with nothing to
  // say again
  assert.deepEqual(t.sent, [
    { type: 'transcript', text: MISSED_MARK },
    { type: 'state', state: 'listening', canRepeat: false },
  ]);
  assert.deepEqual(t.session.counts().turnOverVoice, { empty: 1, words: 0 });
  assert.equal(t.session.counts().missed, 0);
  assert.deepEqual(t.st.summary().turnOverVoice, { empty: 1, words: 0 });
  assert.deepEqual(t.st.summary().noReply, { empty_transcript: 1 });
});

test('a turn over her voice with words is answered as before, and counted as turn_over_voice with words', async () => {
  const t = await setup({ transcribe: inTurn('hi ali', 'yes') });
  await t.session.turn(turnArg());
  await t.session.turn(turnArg());
  assert.equal(t.brain.calls.length, 2);
  assert.deepEqual(t.session.counts().turnOverVoice, { empty: 0, words: 1 });
});

test('turn_over_voice leaves out barge-ins, merged turns, typed turns and turns after she has finished', async () => {
  const t = await setup({ transcribe: async () => 'yes' });
  await t.session.turn(turnArg());
  await t.session.interrupt({ why: 'barge' });
  await t.session.turn(turnArg({ barge: true }));   // she was stopped by the page first
  await t.session.turn(turnArg({ merged: true }));
  await t.session.turn({ text: 'Not really', state: {}, history: [] });
  await t.session.doneSpeaking();
  await t.session.turn(turnArg());   // she had finished
  assert.deepEqual(t.session.counts().turnOverVoice, { empty: 0, words: 0 });
});

test('an empty transcript over a reply still being made, with no barge-in, is stopped with listening and gets no missed line', async () => {
  const t = await setup({ items: ['@@EMO neutral\nThis is the first one here. ', 300, 'Second one.\n@@STATE null'], transcribe: inTurn('hi ali', '') });
  const a = t.session.turn(turnArg());
  await sleep(60);   // her first piece is out, the rest still coming
  t.sent.length = 0;
  await t.session.turn(turnArg({ speechMs: 900 }));
  await a;
  assert.deepEqual(t.sent, [
    { type: 'state', state: 'listening' },
    { type: 'transcript', text: MISSED_MARK },
    { type: 'state', state: 'listening', canRepeat: false },
  ]);
  assert.equal(t.session.counts().missed, 0);
  assert.deepEqual(t.session.counts().turnOverVoice, { empty: 1, words: 0 });
});

test('an empty barge-in transcript still gets the missed line (it was real speech that stopped her)', async () => {
  const t = await setup({ transcribe: inTurn('hi ali', '') });
  await t.session.turn(turnArg());
  await t.session.interrupt({ why: 'barge' });
  await t.session.turn(turnArg({ barge: true, speechMs: 600 }));
  assert.equal(t.session.counts().missed, 1);
});

// ---------- fix round 1: barge_echo, her own voice heard back ----------

test('barge_echo counts a barge-in whose words mostly (60% or more) were in the reply it stopped', async () => {
  const t = await setup({
    items: ['@@EMO neutral\nSo what is the best part of your week so far?\n@@STATE null'],
    transcribe: inTurn('hi', 'the best part of your week', 'hi', 'what about lunch today', 'hi', 'the best of times'),
  });
  for (let i = 0; i < 3; i++) {
    await t.session.turn(turnArg());   // her reply, still playing
    await t.session.interrupt({ why: 'barge' });
    await t.session.turn(turnArg({ barge: true }));
  }
  // 6/6 words in the reply, then 1/4, then 3/4
  assert.equal(t.session.counts().bargeEcho, 2);
  assert.equal(t.st.summary().bargeEcho, 2);
});

test('barge_echo is only asked of the turn after a barge-in', async () => {
  const t = await setup({ items: ['@@EMO neutral\nHello there, nice day.\n@@STATE null'], transcribe: async () => 'hello there nice day' });
  await t.session.turn(turnArg());
  await t.session.turn(turnArg());   // not a barge-in
  assert.equal(t.session.counts().bargeEcho, 0);
});

// ---------- fix round 1: the missed line, the nudge after a switch, canNudge, and no latency marks for a nudge ----------

test('after a missed line, "say that again" still says the reply before it', async () => {
  const t = await setup({ transcribe: inTurn('hi ali', '') });
  await t.session.turn(turnArg());
  await t.session.doneSpeaking();
  await t.session.turn(turnArg({ speechMs: 500 }));
  assert.equal(t.session.counts().missed, 1);
  assert.deepEqual(t.sent.at(-1), { type: 'state', state: 'listening', canRepeat: true });
  await t.session.doneSpeaking();
  assert.equal(t.session.repeatable(), 1);
  await t.session.repeat();
  assert.equal(t.says().at(-1), 'Hello there, nice day.');
});

test('a mode switch lets the next silence have its check-in', async () => {
  const t = await setup();
  await t.session.nudge({ state: {}, history: [] });
  await t.session.doneSpeaking();
  await t.session.switchTo({ mode: 'free', brain: t.brain, state: {}, history: [] });
  await t.session.doneSpeaking();
  assert.equal(t.session.canNudge(), true);
  await t.session.nudge({ state: {}, history: [] });
  assert.equal(t.brain.calls.length, 3);   // nudge, the greeting, nudge
});

test('canNudge says whether a nudge would go to the brain: not while paused, during a turn, or twice in a silence', async () => {
  const t = await setup({ items: [60, '@@EMO neutral\nHi there, you.\n@@STATE null'] });
  assert.equal(t.session.canNudge(), true);
  await t.session.pauseCall();
  assert.equal(t.session.canNudge(), false);
  await t.session.resumeCall();
  const a = t.session.turn(turnArg());
  await sleep(10);
  assert.equal(t.session.canNudge(), false);
  await a;
  assert.equal(t.session.canNudge(), true);
  await t.session.nudge({ state: {}, history: [] });
  assert.equal(t.session.canNudge(), false);
});

test('a nudge leaves no latency marks', async () => {
  const t = await setup();
  await t.session.nudge({ state: {}, history: [], turnId: 'N' });
  assert.equal(t.st.summary().count, 0);
  assert.equal(t.st.turnLine('N'), null);
});

// ---------- a clip the page rescued from a detector misfire (R3-2) ----------
test('a rescued clip is transcribed like any turn, and counted as rescued', async () => {
  const t = await setup();
  await t.session.turn(turnArg({ speechMs: 160, rescued: true }));
  assert.equal(t.brain.calls.length, 1);
  assert.deepEqual(t.sent[0], { type: 'transcript', text: 'hi ali' });
  assert.equal(t.session.counts().rescued, 1);
  assert.equal(t.st.summary().rescued, 1);
});

test('a rescued clip with an empty transcript gets no missed line: only empty_transcript is counted', async () => {
  const t = await setup({ transcribe: async () => '' });
  await t.session.turn(turnArg({ speechMs: 2000, rescued: true }));
  assert.equal(t.says().length, 0, 'no missed line');
  assert.equal(t.brain.calls.length, 0);
  assert.ok(!t.sent.some((m) => m.type === 'transcript'));
  assert.equal(t.sent.at(-1).state, 'listening');
  assert.equal(t.st.summary().missed, 0);
  assert.deepEqual(t.st.summary().noReply, { empty_transcript: 1 });
  assert.equal(t.session.counts().rescued, 1);
});
