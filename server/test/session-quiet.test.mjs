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
  t.session.dropped('bogus');
  assert.deepEqual(t.session.counts(), { turns: 2, bargeIns: 0, bargeEmpty: 0, nudges: 0, missed: 0, noReply: { empty_transcript: 1, too_short: 1, ignored_noise: 1 } });
  assert.deepEqual(t.st.summary().noReply, { empty_transcript: 1, too_short: 1, ignored_noise: 1 });
});

// ---------- "sorry, I missed that" ----------

test('there are four short missed lines, and the history markers are fixed', () => {
  assert.equal(MISSED_LINES.length, 4);
  for (const l of MISSED_LINES) assert.ok(l.length < 60 && /\?$/.test(l));
  assert.equal(MISSED_MARK, '(inaudible)');
  assert.equal(QUIET_MARK, '(quiet)');
});

test('an empty transcript after 250 ms of speech gets a missed line through the avatar, not the brain, with an honest line for the person', async () => {
  const t = await setup({ transcribe: async () => '' });
  await t.session.turn(turnArg({ speechMs: 300 }));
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

test('no missed line for under 250 ms of speech, or when the page did not say how long the speech was', async () => {
  const t = await setup({ transcribe: async () => '' });
  await t.session.turn(turnArg({ speechMs: 240 }));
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
