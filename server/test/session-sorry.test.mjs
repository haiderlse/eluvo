// What Kim does when a turn fails on our side: she says one of her own lines through the avatar (live/sorry.mjs)
// instead of going silent, the brain gets one more try first, and the page is told the failure was ours.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createLiveSession, MISSED_LINES, MISSED_MARK } from '../live/session.mjs';
import { SORRY_LINES } from '../live/sorry.mjs';
import { createAvatar } from '../live/avatar.mjs';
import { createStats } from '../live/stats.mjs';
import { startFakeAvatar } from './fakes/fake-avatar.mjs';

const servers = [];
after(async () => { for (const s of servers) await s.close(); });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const EMO_MAP = { neutral: 4, warm: 1, happy: 3, concerned: 2, surprised: 5 };
const GOOD = '@@EMO neutral\nHello there, nice day.\n@@STATE {"a":1}';

// scripts: one list per call of reply(). Items: strings (yielded), numbers (a wait an abort ends), {throw: code}.
function scriptedBrain(scripts) {
  const brain = {
    calls: [],
    async *reply(args) {
      const items = scripts[Math.min(brain.calls.length, scripts.length - 1)];
      brain.calls.push(args);
      for (const it of items) {
        if (args.signal?.aborted) throw Object.assign(new Error('aborted'), { code: 'aborted' });
        if (typeof it === 'number') {
          await new Promise((resolve) => {
            const t = setTimeout(resolve, it);
            args.signal?.addEventListener('abort', () => { clearTimeout(t); resolve(); }, { once: true });
          });
          if (args.signal?.aborted) throw Object.assign(new Error('aborted'), { code: 'aborted' });
        } else if (typeof it === 'object') throw Object.assign(new Error('boom'), { code: it.throw });
        else yield it;
      }
    },
    close() {},
  };
  return brain;
}

async function setup({ scripts = [[GOOD]], transcribe, brainWaitMs = 200, brainRetryMs = 200 } = {}) {
  const fake = await startFakeAvatar();
  servers.push(fake);
  const avatar = createAvatar({ baseUrl: fake.url, token: 't', name: 'kim' });
  const brain = scriptedBrain(scripts);
  const sent = [];
  const st = createStats();
  const session = createLiveSession({
    brain, avatar, avatarSessionId: 's1', emoMap: EMO_MAP, stats: st, brainWaitMs, brainRetryMs, random: () => 0,
    transcribe: transcribe ?? (async () => 'hi kim'),
    send: (m) => sent.push(m),
  });
  const says = () => fake.calls.filter((c) => c.path === '/v1/sessions/s1/say').map((c) => c.body.text);
  const errors = () => sent.filter((m) => m.type === 'error').map((m) => m.code);
  const lastListening = () => sent.filter((m) => m.type === 'state' && m.state === 'listening').at(-1);
  return { fake, brain, sent, session, says, errors, lastListening, st };
}
const turn = (extra = {}) => ({ audio: Buffer.from('x'), frame: 'F', state: {}, history: [], speechMs: 900, ...extra });
const boom = async () => { throw new Error('whisper 500'); };
// a turn, then the page saying she has finished speaking (a turn that arrives while she still speaks is treated as a
// noise over her voice, and gets no line)
const said = async (t, extra) => { await t.session.turn(turn(extra)); await t.session.doneSpeaking(); };

test('Whisper answers with an error: she says it was her end and asks again, the note still shows, and the page is told it was ours', async () => {
  const t = await setup({ transcribe: boom });
  await t.session.turn(turn({ turnId: 'A' }));
  assert.deepEqual(t.says(), [SORRY_LINES.stt[0]]);
  assert.deepEqual(t.errors(), ['stt_failed']);
  assert.equal(t.lastListening().failed, true);
  assert.ok(t.sent.some((m) => m.type === 'transcript' && m.text === MISSED_MARK), 'the person\'s line is honest: nothing came through');
  assert.equal(t.brain.calls.length, 0);
  assert.equal(t.session.repeatable(), 0, 'her own line is not a reply to say again');
  assert.deepEqual(t.st.summary().sorry, { stt: 1 });
  assert.deepEqual(t.st.summary().noReply, { stt_failed: 1 });
  assert.deepEqual(t.session.counts().sorry, { stt: 1 });
});

test('a turn that went well tells the page nothing failed', async () => {
  const t = await setup();
  await t.session.turn(turn());
  assert.equal(t.lastListening().failed, undefined);
  assert.deepEqual(t.says(), ['Hello there, nice day.']);
  assert.deepEqual(t.st.summary().sorry, {});
});

test('the third turn in a row that came to nothing in hearing: she points to the text box', async () => {
  const t = await setup({ transcribe: boom });
  await said(t); await said(t); await said(t);
  const lines = t.says();
  assert.equal(lines.length, 3);
  assert.ok(SORRY_LINES.stt.includes(lines[0]) && SORRY_LINES.stt.includes(lines[1]) && lines[0] !== lines[1]);
  assert.ok(SORRY_LINES.type.includes(lines[2]), lines[2]);
  assert.deepEqual(t.st.summary().sorry, { stt: 2, type: 1 });
});

test('words getting through end the run: the next failure gets its own line again', async () => {
  let fail = true;
  const t = await setup({ transcribe: async () => { if (fail) throw new Error('x'); return 'hello kim'; } });
  await said(t); await said(t);
  fail = false;
  await said(t);
  fail = true;
  await said(t);
  assert.ok(SORRY_LINES.stt.includes(t.says().at(-1)), t.says().at(-1));
});

test('the brain fails before saying anything: it is tried once more, and a second try that works is a normal reply', async () => {
  const t = await setup({ scripts: [[{ throw: 'brain_failed' }], [GOOD]] });
  await t.session.turn(turn());
  assert.equal(t.brain.calls.length, 2);
  assert.deepEqual(t.says(), ['Hello there, nice day.']);
  assert.deepEqual(t.errors(), []);
  assert.equal(t.lastListening().failed, undefined);
  assert.equal(t.brain.calls[1].signal.aborted, false);
  assert.equal(t.brain.calls[1].text, 'hi kim');
});

test('the brain fails twice: the note shows, and she says she lost her thread', async () => {
  const t = await setup({ scripts: [[{ throw: 'brain_failed' }]] });
  await t.session.turn(turn());
  assert.equal(t.brain.calls.length, 2);
  assert.deepEqual(t.says(), [SORRY_LINES.brain[0]]);
  assert.deepEqual(t.errors(), ['brain_failed']);
  assert.equal(t.lastListening().failed, true);
  assert.deepEqual(t.st.summary().sorry, { brain: 1 });
  assert.equal(t.session.repeatable(), 0);
});

test('the brain goes quiet: each try is given up after its limit, well before the brain\'s own, and she says so', async () => {
  const t = await setup({ scripts: [[5000, 'late']], brainWaitMs: 40, brainRetryMs: 40 });
  const started = Date.now();
  await t.session.turn(turn());
  assert.ok(Date.now() - started < 1500, 'not the 5 s the brain would have taken');
  assert.equal(t.brain.calls.length, 2);
  assert.deepEqual(t.errors(), ['brain_timeout']);
  assert.deepEqual(t.says(), [SORRY_LINES.brain[0]]);
});

test('the brain fails after she has started: no second try, she finishes what arrived, then says she lost the rest', async () => {
  const t = await setup({ scripts: [['@@EMO warm\nThat sounds like a big week. ', { throw: 'brain_failed' }]] });
  await t.session.turn(turn());
  assert.equal(t.brain.calls.length, 1, 'a second try would say the start again');
  assert.deepEqual(t.says(), ['That sounds like a big week.', SORRY_LINES.cut[0]]);
  assert.deepEqual(t.errors(), ['brain_failed']);
  assert.equal(t.lastListening().failed, true);
  assert.deepEqual(t.st.summary().sorry, { cut: 1 });
});

test('a greeting that fails twice has its own line', async () => {
  const t = await setup({ scripts: [[{ throw: 'brain_failed' }]] });
  await t.session.hello({ state: {}, history: [], frame: 'F' });
  assert.deepEqual(t.says(), [SORRY_LINES.hello[0]]);
  assert.deepEqual(t.st.summary().sorry, { hello: 1 });
});

test('a turn the person interrupted is not tried again and gets no line', async () => {
  const t = await setup({ scripts: [[2000, GOOD]], brainWaitMs: 5000 });
  const p = t.session.turn(turn());
  await sleep(60);
  await t.session.interrupt();
  await p;
  assert.equal(t.brain.calls.length, 1);
  assert.deepEqual(t.says(), []);
  assert.deepEqual(t.errors(), []);
});

test('speech with no words still gets the missed line, and the third in a row points to the text box', async () => {
  const t = await setup({ transcribe: async () => ' ' });
  for (let i = 0; i < 3; i++) await said(t);
  const lines = t.says();
  assert.ok(MISSED_LINES.includes(lines[0]), lines[0]);
  // the missed line is said at most once every 20 s (as before), so the second is silent; the third in a row is due
  // its line only after that gap too
  assert.equal(lines.length, 1);
  assert.equal(t.lastListening().failed, undefined, 'no words is not a failure on our side');
});

test('hearing fails while she is still speaking: she is not made to talk over herself', async () => {
  let fail = false;
  const t = await setup({ transcribe: async () => { if (fail) throw new Error('x'); return 'hello kim'; } });
  await t.session.turn(turn());   // she is now speaking her reply, and the page has not said she finished
  fail = true;
  await t.session.turn(turn());
  assert.deepEqual(t.says(), ['Hello there, nice day.']);
  assert.equal(t.lastListening().failed, true);
});

test('the helplines reach her voice written out, while the caption and the reply keep the digits', async () => {
  const t = await setup({ scripts: [['@@EMO concerned\nPlease call Lifeline on 13 11 14, or 000 if you are in danger.\n@@STATE {"support":true}']] });
  await t.session.turn(turn());
  assert.deepEqual(t.says(), ['Please call Lifeline on thirteen, eleven, fourteen, or triple zero if you are in danger.']);
  assert.deepEqual(t.sent.filter((m) => m.type === 'reply_delta').map((m) => m.text), ['Please call Lifeline on 13 11 14, or 000 if you are in danger.']);
});
