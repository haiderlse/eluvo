// The end-of-turn check (Smart Turn) with no browser: the Whisper features it feeds the model, checked against the
// official Python preprocessing, and the decision of when a speech segment ends, with a fake model.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';

const T = createRequire(import.meta.url)('../../live-turn.js');
const FIX = JSON.parse(fs.readFileSync(new URL('./fixtures/smart-turn-features.json', import.meta.url), 'utf8'));

// The fixture's signal: integer arithmetic only, so every sample is exactly k/32768 here and in Python.
function synth(n) {
  const out = new Float32Array(n); let s = 12345;
  for (let i = 0; i < n; i++) {
    const tri = Math.abs((i % 73) - 36) - 18, saw = (i % 11) - 5;
    s = (s * 1103515245 + 12345) % 2147483648;
    const noise = (s >> 20) - 1024, env = Math.min(i, n - i, 800);
    out[i] = Math.round(((tri * 400 + saw * 300 + noise) * env) / 800) / 32768;
  }
  return out;
}

test('features match the official Smart Turn preprocessing (WhisperFeatureExtractor, 8 s, normalised)', () => {
  const f = T.features(synth(4800));
  assert.equal(f.length, 80 * 800);
  const ref = new Int16Array(new Uint8Array(Buffer.from(FIX.values, 'base64')).buffer);
  assert.equal(ref.length, FIX.frames.length * 80);
  // 1e-4: the fixture is stored in steps of 1e-4 (half a step, 5e-5, of rounding), and the reference itself is float32
  // (its difference from this float64 code was 3.2e-6 on this signal and at most 2.4e-5 on eight speech clips)
  let worst = 0;
  FIX.frames.forEach((t, k) => {
    for (let m = 0; m < 80; m++) worst = Math.max(worst, Math.abs(f[m * 800 + t] - ref[k * 80 + m] / FIX.scale));
  });
  assert.ok(worst < 1e-4, `max difference ${worst}`);
});

test('the features of silence are the floor everywhere, as in Python', () => {
  const f = T.features(new Float32Array(1000));
  assert.ok(f.every((v) => v === -1.5));
});

test('the audio is zero-padded at the front to 8 s, and only the last 8 s of a longer one are kept', () => {
  const short = T.lastSeconds(Float32Array.from([0.1, 0.2, 0.3]));
  assert.equal(short.length, 128000);
  assert.deepEqual(Array.from(short.subarray(127997)), [0.1, 0.2, 0.3].map(Math.fround));
  assert.ok(short.subarray(0, 127997).every((v) => v === 0));
  const long = new Float32Array(130000).map((_, i) => (i % 1000) / 1000);
  const kept = T.lastSeconds(long);
  assert.equal(kept.length, 128000);
  assert.equal(kept[0], long[2000]);
  assert.equal(kept[127999], long[129999]);
  const exact = new Float32Array(128000).fill(0.5);
  assert.deepEqual(T.lastSeconds(exact), exact);
});

// ---------- the decision ----------
const FRAME = 512, FRAME_MS = 32;
const tick = () => new Promise((r) => setImmediate(r));
function rig(answers, { error, features } = {}) {
  const log = { asked: 0, ended: 0, delivered: 0, errors: [], inputs: [] };
  const t = T.createTurn({
    frameMs: FRAME_MS, checkMs: 200, doneP: 0.6, minSpeechMs: 250, preFrames: 9,
    features: features || ((samples) => { log.inputs.push(samples.length); return new Float32Array(64000); }),
    predict: (f) => {
      log.asked++;
      assert.equal(f.length, 64000);
      if (error) throw error;
      return Promise.resolve(answers.shift());
    },
    // the real detector, ended, at once calls its own speech end with the segment's audio
    endSegment: () => { log.ended++; if (t.speechEnd()) log.delivered++; },
    onError: (e) => log.errors.push(e)
  });
  const frames = (n, p) => { for (let i = 0; i < n; i++) t.frame(p, new Float32Array(FRAME)); };
  return { t, log, frames };
}
// a segment as the detector reports it: the first speech frame is processed, then speech starts
function speak(r, ms) { r.frames(1, 0.9); r.t.speechStart(); r.frames(Math.round(ms / FRAME_MS) - 1, 0.9); }

test('a 200 ms pause after a finished sentence (p 0.9) ends the turn there', async () => {
  const r = rig([0.9]);
  speak(r, 960);
  r.frames(6, 0.05);   // 192 ms of silence: too soon
  await tick();
  assert.equal(r.log.asked, 0);
  r.frames(1, 0.05);   // 224 ms
  assert.equal(r.log.asked, 1);
  await tick();
  assert.equal(r.log.ended, 1);
  assert.equal(r.log.delivered, 1);
});

test('one check per pause: an unfinished one (p 0.2) waits for the fallback, however long the silence', async () => {
  const r = rig([0.2, 0.99, 0.99]);
  speak(r, 960);
  r.frames(7, 0.05);
  await tick();
  assert.equal(r.log.asked, 1);
  assert.equal(r.log.ended, 0);
  r.frames(43, 0.05);  // on to 1.6 s of the same silence: the model is not asked again
  await tick();
  r.frames(3, 0.4); r.frames(5, 0.05);   // frames between the thresholds are not speech again
  await tick();
  assert.equal(r.log.asked, 1);
  assert.equal(r.log.ended, 0);
  assert.equal(r.t.speechEnd(), true);   // the detector's own end (the fallback) sends the turn
});

test('a second check happens only after speech resumes and a new pause begins', async () => {
  const r = rig([0.2, 0.9]);
  speak(r, 960);
  r.frames(7, 0.05);
  await tick();
  assert.equal(r.log.asked, 1);
  r.frames(20, 0.05);
  await tick();
  assert.equal(r.log.asked, 1);
  r.frames(5, 0.9);    // the person goes on
  r.frames(6, 0.05);   // 192 ms of the new pause
  await tick();
  assert.equal(r.log.asked, 1);
  r.frames(1, 0.05);   // 224 ms: the new pause gets its own check
  assert.equal(r.log.asked, 2);
  await tick();
  assert.equal(r.log.ended, 1);
});

test('a check still running from the last pause delays the next pause\'s check, and does not skip it', async () => {
  const release = [];
  const r = rig([]);
  r.t.setModel(() => { r.log.asked++; return new Promise((res) => { release.push(res); }); });
  speak(r, 960);
  r.frames(7, 0.05);
  assert.equal(r.log.asked, 1);
  r.frames(3, 0.9);
  r.frames(7, 0.05);   // the new pause is due, but one check at a time
  assert.equal(r.log.asked, 1);
  release[0](0.95);    // the old pause's answer: void, the person spoke since
  await tick();
  assert.equal(r.log.ended, 0);
  r.frames(1, 0.05);
  assert.equal(r.log.asked, 2);
  release[1](0.95);
  await tick();
  assert.equal(r.log.ended, 1);
});

test('speech again resets the pause count, and a check that was running is ignored', async () => {
  let release;
  const r = rig([]);
  r.t.setModel(() => { r.log.asked++; return new Promise((res) => { release = res; }); });
  speak(r, 960);
  r.frames(7, 0.05);
  assert.equal(r.log.asked, 1);
  r.frames(2, 0.9);    // the person goes on while the model runs
  release(0.95);
  await tick();
  assert.equal(r.log.ended, 0);
  r.frames(6, 0.05);
  assert.equal(r.log.asked, 1);   // 192 ms of the new pause
});

test('a short answer (0.3 s of speech) is checked at its first pause, and ends at once if complete', async () => {
  const r = rig([0.9]);
  speak(r, 300);
  r.frames(7, 0.05);
  assert.equal(r.log.asked, 1);
  await tick();
  assert.equal(r.log.ended, 1);
  assert.equal(r.log.delivered, 1);
});

test('every segment the detector would send is checked, and none it would drop (its minSpeechMs, in whole frames)', async () => {
  const sent = rig([0.9]);
  speak(sent, 224);    // 7 speech frames: floor(250 / 32), the detector's own minimum
  sent.frames(7, 0.05);
  assert.equal(sent.log.asked, 1);
  const dropped = rig([0.9]);
  speak(dropped, 192); // 6 speech frames: the detector calls this a misfire
  dropped.frames(40, 0.05);
  await tick();
  assert.equal(dropped.log.asked, 0);
  assert.equal(dropped.log.ended, 0);
});

test('frames between the two thresholds neither count as speech nor as silence', async () => {
  const r = rig([0.9]);
  speak(r, 960);
  r.frames(5, 0.05); r.frames(5, 0.4); r.frames(1, 0.05);
  assert.equal(r.log.asked, 0);
  r.frames(1, 0.05);
  assert.equal(r.log.asked, 1);
});

test('a model error turns the check off for the call, once, and nothing is ended', async () => {
  const r = rig([], { error: new Error('boom') });
  speak(r, 960);
  r.frames(8, 0.05);
  await tick();
  assert.equal(r.log.errors.length, 1);
  assert.equal(r.log.ended, 0);
  r.frames(20, 0.05);
  r.frames(1, 0.9); r.t.speechStart(); r.frames(20, 0.9); r.frames(20, 0.05);
  await tick();
  assert.equal(r.log.asked, 1);
  assert.equal(r.log.errors.length, 1);
  assert.equal(r.t.speechEnd(), true);   // the detector's own end still goes through
});

test('a rejected inference, or an answer that is not a probability, also falls back', async () => {
  for (const bad of [Promise.reject(new Error('run')), Promise.resolve(NaN), Promise.resolve(undefined), Promise.resolve(1.5)]) {
    const r = rig([]);
    r.t.setModel(() => { r.log.asked++; return bad; });
    speak(r, 960);
    r.frames(8, 0.05);
    await tick();
    assert.equal(r.log.errors.length, 1);
    assert.equal(r.log.ended, 0);
  }
});

test('a segment ended by Smart Turn does not also send the detector\'s late clip', async () => {
  const r = rig([0.9]);
  speak(r, 960);
  r.frames(8, 0.05);
  await tick();
  assert.equal(r.log.delivered, 1);
  assert.equal(r.t.speechEnd(), false);   // the detector's own end of the same segment, later
  speak(r, 960);                           // a new segment is sent as usual
  assert.equal(r.t.speechEnd(), true);
});

test('without a model nothing is checked and every detector end goes through', async () => {
  const r = rig([]);
  r.t.setModel(null);
  speak(r, 960);
  r.frames(60, 0.05);
  await tick();
  assert.equal(r.log.asked, 0);
  assert.equal(r.t.speechEnd(), true);
  const off = rig([0.9]);
  off.t.off();
  speak(off, 960);
  off.frames(20, 0.05);
  await tick();
  assert.equal(off.log.asked, 0);
  assert.equal(off.t.speechEnd(), true);
});

test('a reset (mute, pause) or a misfire drops the segment and any check still running', async () => {
  for (const how of ['reset', 'misfire']) {
    let release;
    const r = rig([]);
    r.t.setModel(() => { r.log.asked++; return new Promise((res) => { release = res; }); });
    speak(r, 960);
    r.frames(8, 0.05);
    r.t[how]();
    release(0.99);
    await tick();
    assert.equal(r.log.ended, 0, how);
    r.frames(20, 0.05);
    assert.equal(r.log.asked, 1, how);
  }
});

test('the model hears the segment with the detector\'s pre-speech pad, up to the last 8 s', async () => {
  const r = rig([0.1, 0.1]);
  r.frames(30, 0.05);   // before the segment
  speak(r, 960);
  r.frames(8, 0.05);
  await tick();
  assert.deepEqual(r.log.inputs, [(9 + 30 + 7) * FRAME]);
  const long = rig([0.1]);
  speak(long, 9600);
  long.frames(8, 0.05);
  await tick();
  assert.deepEqual(long.log.inputs, [128000]);
});

test('the audio given to the model is the real segment audio, in order', async () => {
  let got = null;
  const r = rig([0.1], { features: (s) => { got = Float32Array.from(s); return new Float32Array(64000); } });
  let n = 0;
  const frame = (p) => { r.t.frame(p, new Float32Array(FRAME).map(() => (n++ % 7) / 7)); };
  frame(0.9); r.t.speechStart();
  for (let i = 0; i < 29; i++) frame(0.9);
  for (let i = 0; i < 8; i++) frame(0.05);
  await tick();
  assert.equal(got.length, 37 * FRAME);
  for (let i = 0; i < got.length; i++) assert.equal(got[i], Math.fround((i % 7) / 7));
});

// ---------- the settings, in live-media.js ----------
const M = createRequire(import.meta.url)('../../live-media.js');

test('the end-of-turn settings: check after 200 ms, end at P 0.6, wait 1.6 s otherwise, 0.7 s without the model', () => {
  assert.equal(M.TURN_CHECK_MS, 200);
  assert.equal(M.TURN_DONE_P, 0.6);
  assert.equal(M.REDEMPTION_MS, 1600);
  assert.equal(M.PLAIN_REDEMPTION_MS, 700);
  assert.equal(M.MIN_SPEECH_MS, 250);       // the check's floor is the detector's own minimum, no longer 0.4 s
  assert.equal(M.TURN_SPEECH_MS, undefined);
  assert.equal(M.BARGE_MS, 400);            // barge-in is a different rule, unchanged
});

test('the clip keeps 500 ms before the first frame called speech, so a soft first sound is not cut', () => {
  assert.equal(M.PRE_SPEECH_MS, 500);
});

// The detector reports the frame that starts a segment before its start, so that frame is counted by start() itself.
test('createVoiced counts the speech frames of a segment (p 0.5 or more), the starting frame included', () => {
  const v = M.createVoiced({ frameMs: 32 });
  v.start();
  assert.equal(v.ms(), 32);
  for (const p of [0.9, 0.6, 0.5, 0.49, 0.2, 0.95]) v.frame(p);
  assert.equal(v.ms(), 160);
  v.start();
  assert.equal(v.ms(), 32);
  v.frame(0.7);
  assert.equal(v.ms(), 64);
});

test('?turn=off in the page address turns the check off, for A/B testing', () => {
  assert.equal(M.turnOn(''), true);
  assert.equal(M.turnOn('?code=1'), true);
  assert.equal(M.turnOn('?turn=on'), true);
  assert.equal(M.turnOn('?turn=offer'), true);
  assert.equal(M.turnOn('?turn=off'), false);
  assert.equal(M.turnOn('?a=1&turn=off'), false);
  assert.equal(M.turnOn('?turn=off&a=1'), false);
});

// ---------- barge-in: speech counted only within a plain 0.7 s window, however long the segment stays open ----------
function bursts(gapMs) {
  const b = M.createBarge({ frameMs: FRAME_MS, bargeMs: M.BARGE_MS, resetMs: M.PLAIN_REDEMPTION_MS });
  let real = 0;
  const run = (n, p) => { for (let i = 0; i < n; i++) if (b.frame(p)) real++; };
  b.start();
  run(8, 0.9);                          // "mm": 250 ms of speech
  run(Math.round(gapMs / FRAME_MS), 0.05);
  run(8, 0.9);                          // "right": 250 ms more
  run(20, 0.05);
  return real;
}

test('barge-in: two 250 ms bursts 1.0 s apart do not cut Ali; the same bursts 0.3 s apart (500 ms) do', () => {
  assert.equal(bursts(1000), 0);
  assert.equal(bursts(300), 1);
});

test('barge-in: one real start per segment, and a new segment starts the count again', () => {
  const b = M.createBarge({ frameMs: FRAME_MS, bargeMs: 400, resetMs: 700 });
  let real = 0;
  b.start();
  for (let i = 0; i < 40; i++) if (b.frame(0.9)) real++;
  assert.equal(real, 1);
  b.start();
  for (let i = 0; i < 12; i++) if (b.frame(0.9)) real++;   // 384 ms
  assert.equal(real, 1);
  for (let i = 0; i < 5; i++) b.frame(0.4);                // between the thresholds: neither speech nor silence
  if (b.frame(0.9)) real++;
  assert.equal(real, 2);
});

// ---------- an inference that hangs, and audio from before a mute ----------
test('a check that takes over 800 ms falls back like a failure, once, and its late answer is ignored', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let release;
  const r = rig([]);
  r.t.setModel(() => { r.log.asked++; return new Promise((res) => { release = res; }); });   // never answers by itself
  speak(r, 960);
  r.frames(7, 0.05);
  assert.equal(r.log.asked, 1);
  t.mock.timers.tick(799);
  await tick();
  assert.equal(r.log.errors.length, 0);
  t.mock.timers.tick(1);
  await tick();
  assert.equal(r.log.errors.length, 1);
  release(0.99);
  await tick();
  assert.equal(r.log.ended, 0);
  r.frames(5, 0.9); r.frames(20, 0.05);   // off for the rest of the call
  assert.equal(r.log.asked, 1);
  assert.equal(r.t.speechEnd(), true);    // the detector's own end still goes through
  t.mock.timers.tick(5000);
  await tick();
  assert.equal(r.log.errors.length, 1);
});

test('a check that answers in time is not timed out later', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const r = rig([0.2]);
  speak(r, 960);
  r.frames(7, 0.05);
  await tick();
  t.mock.timers.tick(5000);
  await tick();
  assert.equal(r.log.errors.length, 0);
  r.frames(5, 0.9); r.frames(7, 0.05);   // the next pause is still checked
  assert.equal(r.log.asked, 2);
});

test('a reset (mute, pause, end) forgets the audio heard before it', async () => {
  let got = null;
  const r = rig([0.1], { features: (s) => { got = Float32Array.from(s); return new Float32Array(64000); } });
  const f = (n, p, v) => { for (let i = 0; i < n; i++) r.t.frame(p, new Float32Array(FRAME).fill(v)); };
  f(30, 0.05, 0.7);    // before the mute
  r.t.reset();
  f(2, 0.05, 0.25);    // after it: less than the detector's pre-speech pad
  f(1, 0.9, 0.25); r.t.speechStart();
  f(29, 0.9, 0.25); f(7, 0.05, 0.25);
  await tick();
  assert.equal(got.length, (2 + 1 + 29 + 7) * FRAME);   // the pad reaches back only to the reset
  assert.ok(got.every((v) => v === 0.25));
});

test('the check\'s timeout setting is 800 ms', () => {
  assert.equal(M.TURN_TIMEOUT_MS, 800);
});

// ---------- diagnostics for a segment the page did not send (numbers only, never audio) ----------
test('createSegStats counts a segment: its length, frames at 0.5 or more and at 0.35 or more, and its peak', () => {
  const g = M.createSegStats({ frameMs: 32 });
  g.start(0.8);   // the frame that started it
  for (const p of [0.9, 0.4, 0.36, 0.2, 0.97]) g.frame(p);
  assert.deepEqual(g.info(), { lenMs: 192, n50: 3, n35: 5, peak: 0.97 });
  g.start(0.61);
  assert.deepEqual(g.info(), { lenMs: 32, n50: 1, n35: 1, peak: 0.61 });
  g.start(undefined);   // no probability known: the detector only starts a segment on a frame of 0.5 or more
  assert.deepEqual(g.info(), { lenMs: 32, n50: 1, n35: 1, peak: 0.5 });
});

// ---------- R3-2: a misfire that looks like speech is rescued (the detector heard it faintly) ----------
test('the detector is a little more sensitive (0.45 / 0.3), but barge-in still needs frames of 0.5 or more (BARGE_P)', () => {
  assert.equal(M.POSITIVE_P, 0.45);
  assert.equal(M.NEGATIVE_P, 0.3);
  assert.equal(M.BARGE_P, 0.5);
  const b = M.createBarge({ frameMs: FRAME_MS, bargeMs: M.BARGE_MS, resetMs: M.PLAIN_REDEMPTION_MS });
  let real = 0;
  b.start();
  for (let i = 0; i < 60; i++) if (b.frame(0.48)) real++;   // speech to the detector now, never a barge-in
  assert.equal(real, 0);
  for (let i = 0; i < 12; i++) if (b.frame(0.5)) real++;    // 384 ms at BARGE_P: not yet
  assert.equal(real, 0);
  if (b.frame(0.5)) real++;                                  // 416 ms: now
  assert.equal(real, 1);
});

test('rescuable: a faint misfire while the guide is quiet is rescued (the owner\'s numbers)', () => {
  assert.equal(M.rescuable({ lenMs: 2080, n50: 5, n35: 11, peak: 0.75 }, 'quiet'), true);
  // one-word answers ("retail", "supermarket") on the owner's microphone, 23 Nov: all were dropped as too_short
  for (const st of [{ lenMs: 1664, n50: 1, n35: 2, peak: 0.5 }, { lenMs: 1824, n50: 0, n35: 3, peak: 0.45 }, { lenMs: 1664, n50: 1, n35: 2, peak: 0.51 },
    { lenMs: 1760, n50: 2, n35: 5, peak: 0.63 }, { lenMs: 2304, n50: 2, n35: 7, peak: 0.55 }]) assert.equal(M.rescuable(st, 'quiet'), true, JSON.stringify(st));
});

test('rescuable: the same misfire while the guide is audible or owed is not rescued (her voice, R3-1)', () => {
  for (const g of ['audible', 'owed', undefined]) assert.equal(M.rescuable({ lenMs: 2080, n50: 5, n35: 11, peak: 0.75 }, g), false, String(g));
});

test('rescuable: a click, a breath or a weak noise is not rescued', () => {
  assert.equal(M.rescuable({ lenMs: 200, n50: 1, n35: 2, peak: 0.55 }, 'quiet'), false);    // a short click
  assert.equal(M.rescuable({ lenMs: 449, n50: 5, n35: 11, peak: 0.75 }, 'quiet'), false);   // too short
  assert.equal(M.rescuable({ lenMs: 2080, n50: 0, n35: 1, peak: 0.75 }, 'quiet'), false);   // one frame only
  assert.equal(M.rescuable({ lenMs: 2080, n50: 0, n35: 11, peak: 0.44 }, 'quiet'), false);  // too faint at its best
  assert.equal(M.rescuable(null, 'quiet'), false);
});

test('createSegStats and createVoiced count a starting frame under 0.5 (the detector now starts at 0.45) as it was', () => {
  const g = M.createSegStats({ frameMs: 32 });
  g.start(0.47);
  assert.deepEqual(g.info(), { lenMs: 32, n50: 0, n35: 1, peak: 0.47 });
  const v = M.createVoiced({ frameMs: 32 });
  v.start(0.47);
  assert.equal(v.ms(), 0);
  v.start(0.8);
  assert.equal(v.ms(), 32);
});

// The rescued clip's audio: kept in memory, from the segment's start (with the pre-speech pad) to its end
test('createClipRing gives the segment from its start, pad included, and nothing before a start or after a reset', () => {
  const r = M.createClipRing({ seconds: 1, preFrames: 2 });
  const f = (v) => r.push(new Float32Array(512).fill(v));
  assert.equal(r.clip(), null);   // no segment yet
  for (let i = 0; i < 5; i++) f(0.1);
  f(0.2); f(0.3); f(0.9); r.start();   // the speech frame, then the start
  f(0.8); f(0.05);
  const c = r.clip();
  assert.equal(c.length, 5 * 512);   // 2 pad frames, the starting frame, and 2 more
  assert.deepEqual([c[0], c[512], c[1024], c[1536], c[2048]].map((x) => Math.round(x * 100) / 100), [0.2, 0.3, 0.9, 0.8, 0.05]);
  for (let i = 0; i < 40; i++) f(0.5);   // longer than the ring: the last second only
  assert.equal(r.clip().length, 16000);
  r.reset();
  assert.equal(r.clip(), null);
  f(0.9); r.start();   // a start right after a reset reaches back only to it
  assert.equal(r.clip().length, 512);
});

test('the Smart Turn ring gives the same clip (clip()), and none once it is off', () => {
  const t = T.createTurn({ frameMs: 32, preFrames: 2, endSegment() {} });
  const f = (p, v) => t.frame(p, new Float32Array(512).fill(v));
  assert.equal(t.alive(), true);
  assert.equal(t.clip(), null);
  for (let i = 0; i < 5; i++) f(0.05, 0.1);
  f(0.05, 0.2); f(0.05, 0.3); f(0.9, 0.9); t.speechStart();
  f(0.9, 0.8); f(0.05, 0.05);
  t.misfire();   // the clip is read for the segment that has just ended
  const c = t.clip();
  assert.equal(c.length, 5 * 512);
  assert.equal(Math.round(c[0] * 100) / 100, 0.2);
  t.reset();
  assert.equal(t.clip(), null);
  t.off();
  assert.equal(t.alive(), false);
  assert.equal(t.clip(), null);
});

// ---------- adaptive listening: Kim says whether her question wants a short or a long answer ----------
test('LISTEN: a short answer is waited for less than a long one, untagged is in between, and the rescue bar is the same low one', () => {
  const L = M.LISTEN;
  assert.ok(L.short.redemptionMs < L.normal.redemptionMs && L.normal.redemptionMs < L.long.redemptionMs);
  assert.equal(L.normal.redemptionMs, M.REDEMPTION_MS);
  assert.ok(L.short.redemptionMs <= 700 && L.long.redemptionMs >= 2000);
  for (const m of ['short', 'normal', 'long']) assert.deepEqual(L[m].rescue, { lenMs: 450, n35: 2, peak: 0.45 }, m);
});

test('rescuable: a one-word answer is rescued whatever Kim asked (an open question gets one-word answers too)', () => {
  const word = { lenMs: 1664, n50: 1, n35: 2, peak: 0.5 };
  for (const m of ['short', 'normal', 'long', 'nonsense', undefined]) assert.equal(M.rescuable(word, 'quiet', m), true, String(m));
  assert.equal(M.rescuable(word, 'owed', 'short'), false);      // never over her voice
});

// 23 Nov 2026: the mode's wait now needs about 0.6 s of speech in the segment first (the third argument). Before, a
// bare "Yeah" after a question tagged long waited the whole 2 s.
test('listenFor: the pause the detector waits, by mode, once the segment holds about 0.6 s of speech, and only while the end-of-turn check runs', () => {
  assert.equal(M.WAIT_SPEECH_MS, 600);
  assert.equal(M.listenFor('short', true, 608), M.LISTEN.short.redemptionMs);
  assert.equal(M.listenFor('long', true, 608), M.LISTEN.long.redemptionMs);
  assert.equal(M.listenFor('normal', true, 608), M.REDEMPTION_MS);
  assert.equal(M.listenFor(undefined, true, 608), M.REDEMPTION_MS);
  assert.equal(M.listenFor('long', true, 9000), M.LISTEN.long.redemptionMs);
  for (const m of ['short', 'long', 'normal']) for (const ms of [0, 608, 9000]) assert.equal(M.listenFor(m, false, ms), M.PLAIN_REDEMPTION_MS, m);   // without it, the plain pause
});

test('listenFor: every segment starts on the short wait, whatever Kim asked (a bare "Yeah", a faint "Retail")', () => {
  const short = M.LISTEN.short.redemptionMs;
  for (const m of ['short', 'long', 'normal', undefined]) {
    assert.equal(M.listenFor(m, true, 0), short, String(m));
    assert.equal(M.listenFor(m, true, 576), short, String(m));   // 18 frames of speech: not yet
    assert.equal(M.listenFor(m, true), short, String(m));        // no count known: the short wait
  }
});

test('createDial: the detector is set only when a setting changes, and only with what changed', () => {
  const sets = [];
  const dial = M.createDial((d) => sets.push(d));
  for (let i = 0; i < 100; i++) dial({ redemptionMs: 700, positiveSpeechThreshold: 0.3 });
  assert.deepEqual(sets, [{ redemptionMs: 700, positiveSpeechThreshold: 0.3 }]);
  dial({ redemptionMs: 2000, positiveSpeechThreshold: 0.3 });
  dial({ redemptionMs: 2000, positiveSpeechThreshold: 0.3 });
  assert.deepEqual(sets.slice(1), [{ redemptionMs: 2000 }]);
  dial({ redemptionMs: 700, positiveSpeechThreshold: 0.45 });
  assert.deepEqual(sets.slice(2), [{ redemptionMs: 700, positiveSpeechThreshold: 0.45 }]);
});

test('createDial: a setting the detector refuses is not remembered, so it is tried again', () => {
  const taken = [];
  let refuse = true;
  const dial = M.createDial((d) => { if (refuse) throw new Error('not ready'); taken.push(d); });
  assert.equal(dial({ redemptionMs: 700 }), false);
  refuse = false;
  assert.equal(dial({ redemptionMs: 700 }), true);
  assert.equal(dial({ redemptionMs: 700 }), false);   // taken: nothing to set
  assert.deepEqual(taken, [{ redemptionMs: 700 }]);
});
