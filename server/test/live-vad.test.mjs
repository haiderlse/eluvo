// How the page drives the voice detector during a call (live-media.js startVad), with a stand-in detector that
// follows the library's own rules (helpers/fake-vad.mjs) and scripted scores. No browser, no audio kept.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startPage, FRAME_MS } from './helpers/fake-vad.mjs';

const W = (ms) => Math.floor(ms / FRAME_MS);   // the frames of quiet that make a wait of ms, as the detector counts them
const segs = (log) => log.events.filter((e) => e === 'start' || e === 'end' || e === 'misfire');   // the detector's segments, as the page was told
const waits = (log) => log.set.filter((s) => 'redemptionMs' in s).map((s) => s.redemptionMs);

// ---------- a short burst always gets the short wait ----------
test('with the end-of-turn check running, a one-word answer to a question tagged long ends after the short wait, not 2 s', async () => {
  const { det, v, log } = await startPage({ turn: 0.1 });
  v.setExpect('long');
  assert.equal(det.options().redemptionMs, 700);   // every segment starts short
  det.feedN(3, 0.9, -25);                            // "Yeah": three frames of speech
  det.feedN(W(700) - 1, 0.05);
  assert.deepEqual(segs(log), ['start']);
  det.feed(0.05);                                    // 0.7 s of quiet: it is over (a misfire here, which the page may rescue)
  assert.deepEqual(segs(log), ['start', 'misfire']);
});

test('the wait becomes the mode\'s once the segment holds about 0.6 s of speech, and the next segment starts short again', async () => {
  const { det, v, log } = await startPage({ turn: 0.1 });
  v.setExpect('long');
  det.feedN(18, 0.9, -25);
  assert.equal(det.options().redemptionMs, 700);    // 576 ms of speech: still short
  det.feed(0.9, -25);
  assert.equal(det.options().redemptionMs, 2000);   // 608 ms: the long wait
  det.feedN(W(2000) - 1, 0.05);
  assert.deepEqual(segs(log), ['start']);   // a pause to think does not end it
  det.feed(0.05);
  assert.deepEqual(segs(log), ['start', 'end']);
  assert.equal(det.options().redemptionMs, 700);    // the next one starts short
  det.feedN(3, 0.9, -25); det.feedN(W(700), 0.05);
  assert.deepEqual(segs(log).slice(2), ['start', 'misfire']);
});

test('the detector is set only when the wait changes, not on every frame', async () => {
  const { det, v, log } = await startPage({ turn: 0.1 });
  v.setExpect('long');
  for (let i = 0; i < 3; i++) { det.feedN(30, 0.9, -25); det.feedN(W(2000), 0.05); det.feedN(40, 0.05); }
  assert.deepEqual(waits(log), [700, 2000, 700, 2000, 700, 2000, 700]);
  assert.ok(log.set.length <= 10, 'setOptions calls: ' + log.set.length);
});

test('a short answer keeps the short wait however long it is, and an untagged one gets 1.6 s', async () => {
  const a = await startPage({ turn: 0.1 });
  a.v.setExpect('short');
  a.det.feedN(40, 0.9, -25);
  assert.equal(a.det.options().redemptionMs, 700);
  const b = await startPage({ turn: 0.1 });
  b.det.feedN(40, 0.9, -25);
  assert.equal(b.det.options().redemptionMs, 1600);
});

test('without the end-of-turn check the plain pause stays as it is, whatever was asked and however much was said', async () => {
  const { det, v, log } = await startPage({ turn: null });
  v.setExpect('long');
  det.feedN(40, 0.9, -25);
  assert.equal(det.options().redemptionMs, 700);
  det.feedN(W(700), 0.05);
  assert.deepEqual(segs(log), ['start', 'end']);
  assert.deepEqual(waits(log), [700]);
});

test('the end-of-turn check turned off in the page address (?turn=off) is the plain pause too', async () => {
  const { det, v } = await startPage({ turn: 0.1, search: '?turn=off' });
  v.setExpect('long');
  det.feedN(40, 0.9, -25);
  assert.equal(det.options().redemptionMs, 700);
});

test('muting or pausing half-way through a long answer puts the wait back to short', async () => {
  const { det, v } = await startPage({ turn: 0.1 });
  v.setExpect('long');
  det.feedN(30, 0.9, -25);
  assert.equal(det.options().redemptionMs, 2000);
  v.pause(); v.resetSpeech();   // as live.js applyMic does
  assert.equal(det.options().redemptionMs, 700);
});

// ---------- words the detector never hears ----------
test('a word at the person\'s level that never reaches the start score is reported as unheard, once, with numbers only', async () => {
  const { det, log } = await startPage({ turn: 0.1 });
  det.feedN(150, 0.02, -60);         // the room: a few seconds, so one word does not move its level (it is the 80th centile of the last 12 s)
  det.feedN(12, 0.38, -25);          // a clear word the detector scores under its start threshold
  det.feedN(6, 0.02, -60);
  assert.deepEqual(segs(log), []);   // no segment: the rules for segments never saw it
  assert.equal(log.unheard.length, 1);
  assert.equal(log.unheard[0].lenMs, 12 * FRAME_MS);
  assert.equal(log.unheard[0].peak, 0.38);
  assert.ok(log.unheard[0].level.db > -30 && log.unheard[0].level.bg < -50, JSON.stringify(log.unheard[0].level));
  assert.deepEqual(Object.keys(log.unheard[0]).sort(), ['lenMs', 'level', 'peak']);
});

test('a word the detector did hear, and a sound while Kim is speaking, are not reported as unheard', async () => {
  const heard = await startPage({ turn: 0.1 });
  heard.det.feedN(45, 0.02, -60);
  heard.det.feedN(12, 0.9, -25);     // it starts a segment
  heard.det.feedN(30, 0.02, -60);
  assert.equal(heard.log.unheard.length, 0);
  let guide = 'audible';
  const over = await startPage({ turn: 0.1, guide: () => guide });
  over.det.feedN(45, 0.02, -60);
  over.det.feedN(12, 0.38, -25);     // her own voice coming back, most likely
  over.det.feedN(6, 0.02, -60);
  assert.equal(over.log.unheard.length, 0);
});
