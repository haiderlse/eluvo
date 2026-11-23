// Only the person in front of the screen counts (live-media.js createLevels, isPerson, dropReason, createBarge's gate):
// a segment acts as the person only when it is clearly louder than what the microphone hears around the person's own
// turns, voices further away included. Levels are numbers in memory only; no audio is kept.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs';

const M = createRequire(import.meta.url)('../../live-media.js');
const FRAME = 512, FRAME_MS = 32;
const S = (ms) => Math.round(ms / FRAME_MS);   // frames in ms

// a 32 ms frame of a tone whose level is db dBFS (RMS)
function tone(db) {
  const a = Math.SQRT2 * Math.pow(10, db / 20), f = new Float32Array(FRAME);
  for (let i = 0; i < FRAME; i++) f[i] = a * Math.sin((2 * Math.PI * 440 * i) / 16000);
  return f;
}
// a levels tracker with the guide's voice switched on and off by hand
function rig() {
  const g = { audible: false };
  const lv = M.createLevels({ frameMs: FRAME_MS, audible: () => g.audible });
  const feed = (db, p, n) => { const f = tone(db); for (let i = 0; i < n; i++) lv.frame(f, p); };
  // one segment of the detector: frames of db at p, then its level; kept: it was sent as the person's turn
  const segment = (db, p, n, kept, heard) => {
    lv.start(); feed(db, p, n);
    const level = lv.end();
    const person = M.isPerson(level);
    lv.settle(kept === undefined ? person : kept);
    if (heard) lv.heard();
    return { level, person };
  };
  return { g, lv, feed, segment };
}
// a room with voices further away: the TV at tvDb, heard while the guide speaks and between segments, and as segments
// of its own that were dropped, for about 12 s
function tvRoom(r, tvDb) {
  r.g.audible = true; r.feed(tvDb, 0.8, S(6000)); r.g.audible = false;
  r.feed(tvDb - 15, 0.1, S(1000));
  r.segment(tvDb, 0.8, S(3000));
  r.feed(tvDb - 15, 0.1, S(1000));
}

test('frameDb gives the level of a frame in dBFS (RMS)', () => {
  assert.ok(Math.abs(M.frameDb(tone(-20)) - -20) < 0.2);
  assert.ok(Math.abs(M.frameDb(tone(-45)) - -45) < 0.2);
  assert.ok(M.frameDb(new Float32Array(FRAME)) <= -100);
});

test('the rule: clearly above the background, and once the person is known (with voices around), not far below them', () => {
  const { margin, belowPerson } = M.LEVEL;
  assert.ok(margin >= 8 && margin <= 10, 'margin ' + margin);
  assert.equal(belowPerson, 10);
  assert.equal(M.isPerson(null), true);                                  // nothing measured: as before
  assert.equal(M.isPerson({ db: -30, bg: null }), true);                 // no background known yet
  assert.equal(M.isPerson({ db: -27 + margin, bg: -27 }), true);
  assert.equal(M.isPerson({ db: -27 + margin - 0.5, bg: -27 }), false);
  assert.equal(M.isPerson({ db: -26, bg: -27 }), false);
  // far below the person's own level only counts against a segment while other voices are about
  assert.equal(M.isPerson({ db: -35, bg: -50, bgSpeech: true, person: -15 }), false);
  assert.equal(M.isPerson({ db: -35, bg: -50, bgSpeech: false, person: -15 }), true);
  assert.equal(M.isPerson({ db: -24, bg: -50, bgSpeech: true, person: -15 }), true);
});

test('background at -27 with the person at -15: the background\'s segments are dropped, the person\'s are sent', () => {
  const r = rig();
  tvRoom(r, -27);
  const bg = r.lv.level().bg;
  assert.ok(bg > -30 && bg < -24, 'bg ' + bg);
  for (let i = 0; i < 3; i++) {
    const tv = r.segment(-27, 0.8, S(2500));
    assert.equal(tv.person, false, 'tv segment ' + i);
    assert.ok(Math.abs(tv.level.db - -27) < 0.5);
    const you = r.segment(-15, 0.9, S(1500), undefined, true);
    assert.equal(you.person, true, 'person segment ' + i);
    r.g.audible = true; r.feed(-27, 0.8, S(3000)); r.g.audible = false;   // her reply, the TV under it
  }
  assert.ok(Math.abs(r.lv.level().person - -15) < 0.5);
});

test('a quiet room: a faint answer is sent, even once the person\'s louder level is known', () => {
  const r = rig();
  r.g.audible = true; r.feed(-50, 0.05, S(6000)); r.g.audible = false;   // her greeting: only a little echo
  r.feed(-58, 0.02, S(2000));
  assert.equal(r.segment(-18, 0.9, S(1500), undefined, true).person, true);
  r.g.audible = true; r.feed(-50, 0.05, S(4000)); r.g.audible = false;
  const faint = r.segment(-36, 0.6, S(1200));
  assert.equal(faint.person, true, JSON.stringify(faint.level));
  assert.equal(faint.level.bgSpeech, false);
});

test('before the person\'s level is known, only the background margin applies', () => {
  const r = rig();
  tvRoom(r, -27);
  assert.equal(r.lv.level().person, null);
  assert.equal(r.segment(-27 + M.LEVEL.margin + 1, 0.9, S(1500), false).person, true);
  assert.equal(r.segment(-27 + 4, 0.9, S(1500), false).person, false);
});

test('the person\'s level is learned only from segments that became transcribed turns', () => {
  const r = rig();
  tvRoom(r, -27);
  r.segment(-14, 0.9, S(1500), true);   // sent, but no transcript yet
  assert.equal(r.lv.level().person, null);
  r.lv.heard();
  assert.ok(Math.abs(r.lv.level().person - -14) < 0.5);
  r.lv.heard();   // a tapped reply's transcript: nothing new to learn
  r.segment(-30, 0.9, S(1500), false);   // dropped: never the person's level
  r.lv.heard();
  assert.ok(Math.abs(r.lv.level().person - -14) < 0.5);
});

test('the person\'s own long turns never become the background; a dropped segment does', () => {
  const r = rig();
  r.g.audible = true; r.feed(-50, 0.05, S(4000)); r.g.audible = false;
  for (let i = 0; i < 4; i++) r.segment(-15, 0.9, S(3000), true, true);   // 12 s of the person talking, all sent
  const bg = r.lv.level().bg;
  assert.ok(bg === null || bg < -40, 'bg ' + bg);   // only the person was heard: no background known
  assert.equal(r.segment(-16, 0.9, S(1500)).person, true);
  for (let i = 0; i < 4; i++) r.segment(-25, 0.9, S(3000), false);   // segments that were dropped: the room
  assert.ok(r.lv.level().bg > -27, 'bg ' + r.lv.level().bg);
});

test('the background is the last ~12 s: a TV switched off is forgotten', () => {
  const r = rig();
  tvRoom(r, -27);
  r.g.audible = true; r.feed(-52, 0.02, S(13000)); r.g.audible = false;
  assert.ok(r.lv.level().bg < -45, 'bg ' + r.lv.level().bg);
  assert.equal(r.lv.level().bgSpeech, false);
  assert.equal(r.segment(-30, 0.8, S(1500)).person, true);
});

test('reset forgets a segment half-way (mute, pause): its frames go nowhere', () => {
  const r = rig();
  r.g.audible = true; r.feed(-50, 0.05, S(4000)); r.g.audible = false;
  r.lv.start(); r.feed(-10, 0.9, S(5000)); r.lv.reset();
  assert.ok(r.lv.level().bg < -45);
  assert.equal(r.lv.end(), null);
});

test('dropReason: background first, then the rules as before', () => {
  const bgLv = { db: -27, bg: -27 }, you = { db: -15, bg: -27 };
  assert.equal(M.dropReason({ wanted: true, samples: 16000, level: bgLv }), 'background');
  assert.equal(M.dropReason({ wanted: false, samples: 16000, level: bgLv }), 'background');
  assert.equal(M.dropReason({ wanted: false, samples: 16000, level: you }), 'ignored_noise');
  assert.equal(M.dropReason({ wanted: true, samples: 3199, level: you }), 'too_short');
  assert.equal(M.dropReason({ wanted: true, samples: 3200, level: you }), null);
  assert.equal(M.dropReason({ wanted: true, samples: 3200 }), null);   // nothing measured: as before
});

test('background never cancels a reply: a barge-in needs speech that counts as the person', () => {
  const r = rig();
  tvRoom(r, -27);
  const barge = M.createBarge({ frameMs: FRAME_MS, bargeMs: M.BARGE_MS, resetMs: M.PLAIN_REDEMPTION_MS, person: () => M.isPerson(r.lv.level()) });
  // the TV over her voice, for 3 s of steady speech: never real
  r.g.audible = true;
  r.lv.start(); barge.start();
  let fired = 0;
  const tvF = tone(-27);
  for (let i = 0; i < S(3000); i++) { r.lv.frame(tvF, 0.9); if (barge.frame(0.9)) fired++; }
  r.lv.end(); r.lv.settle(false);
  assert.equal(fired, 0);
  // the person over her voice: real after the usual 400 ms (BARGE_P 0.5)
  r.lv.start(); barge.start();
  const youF = tone(-15);
  let at = -1;
  for (let i = 0; i < S(1500); i++) { r.lv.frame(youF, 0.9); if (barge.frame(0.9) && at < 0) at = (i + 1) * FRAME_MS; }
  assert.equal(at, Math.ceil(M.BARGE_MS / FRAME_MS) * FRAME_MS);
  r.g.audible = false;
});

test('a segment that starts as background and then the person speaks up becomes real once it counts as the person', () => {
  const r = rig();
  tvRoom(r, -27);
  const barge = M.createBarge({ frameMs: FRAME_MS, bargeMs: M.BARGE_MS, resetMs: M.PLAIN_REDEMPTION_MS, person: () => M.isPerson(r.lv.level()) });
  r.lv.start(); barge.start();
  const tvF = tone(-27), youF = tone(-12);
  let fired = 0;
  for (let i = 0; i < S(1000); i++) { r.lv.frame(tvF, 0.9); if (barge.frame(0.9)) fired++; }
  assert.equal(fired, 0);
  for (let i = 0; i < S(1500); i++) { r.lv.frame(youF, 0.9); if (barge.frame(0.9)) fired++; }
  assert.equal(fired, 1);
});

test('createBarge without a gate is as strict as before (BARGE_P 0.5, 400 ms)', () => {
  const barge = M.createBarge({ frameMs: FRAME_MS, bargeMs: 400, resetMs: 700 });
  barge.start();
  let at = -1;
  for (let i = 0; i < 30; i++) if (barge.frame(0.49) && at < 0) at = i;
  assert.equal(at, -1);   // under BARGE_P is never speech to it
  barge.start();
  for (let i = 0; i < 30; i++) if (barge.frame(0.5) && at < 0) at = (i + 1) * 32;
  assert.equal(at, 416);
  assert.equal(M.BARGE_P, 0.5);
});

test('an answer inside a long segment of the TV still counts: the segment\'s level is its loudest half second', () => {
  const r = rig();
  tvRoom(r, -27);
  r.lv.start(); r.feed(-27, 0.8, S(6000)); r.feed(-15, 0.9, S(1500)); r.feed(-27, 0.8, S(1000));
  const lv = r.lv.end();
  assert.ok(Math.abs(lv.db - -15) < 0.5, JSON.stringify(lv));
  assert.equal(M.isPerson(lv), true);
});

test('a TV that keeps one segment open from the start is learned from what plays under her voice', () => {
  const r = rig();
  r.lv.start();
  r.g.audible = true; r.feed(-27, 0.8, S(6000)); r.g.audible = false;   // her greeting, the TV under it, one segment
  r.feed(-27, 0.8, S(2000));
  const lv = r.lv.level();
  assert.ok(Math.abs(lv.bg - -27) < 0.5, JSON.stringify(lv));
  assert.equal(M.isPerson(lv), false);
});

test('while the person talks for most of the last 12 s, the last known background is kept', () => {
  const r = rig();
  tvRoom(r, -27);
  const before = r.lv.level().bg;
  for (let i = 0; i < 5; i++) r.segment(-15, 0.9, S(3000), true, true);
  assert.equal(r.lv.level().bg, before);
  assert.equal(r.segment(-27, 0.8, S(2000)).person, false);
});

test('turns sent before the background was known never take the room out of it', () => {
  const r = rig();
  r.segment(-27, 0.8, S(3000), true, true);   // the TV, first thing in the call: nothing known, so sent
  r.feed(-45, 0.1, S(500));
  r.segment(-27, 0.8, S(3000), true, true);
  r.feed(-45, 0.1, S(500));
  assert.ok(r.lv.level().bg > -30, JSON.stringify(r.lv.level()));
  assert.equal(r.segment(-27, 0.8, S(2000)).person, false);
});

test('a voice that goes on for more than 4 s without a pause becomes the room as it goes', () => {
  const r = rig();
  r.feed(-50, 0.05, S(2000));
  r.lv.start(); r.feed(-27, 0.8, S(9000));
  const lv = r.lv.level();
  assert.ok(lv.bg > -30, JSON.stringify(lv));
  assert.equal(M.isPerson(lv), false);
  r.lv.end(); r.lv.settle(false);
  // a 3 s answer in a quiet room never counts against itself
  const q = rig();
  q.feed(-55, 0.02, S(4000));
  assert.equal(q.segment(-30, 0.9, S(3500)).person, true);
});

test('the person\'s level is the second loudest of their last turns: a room turn that slipped through does not pull it down', () => {
  const r = rig();
  tvRoom(r, -27);
  for (const db of [-9, -18, -8, -19, -10]) r.segment(db, 0.9, S(1500), true, true);
  assert.equal(r.lv.level().person, -9);
  r.lv.start(); r.feed(-18, 0.9, S(1500));
  assert.equal(M.isPerson(r.lv.end()), true);      // within 10 dB of the person
  r.lv.settle(true);
  r.lv.start(); r.feed(-19.5, 0.9, S(1500));
  assert.equal(M.isPerson(r.lv.end()), false);     // the TV's loud moment: 7.5 dB above the room
  r.lv.settle(false);
});

test('the microphone is asked for without automatic gain: it would lift a TV heard alone to the person\'s level', () => {
  const src = fs.readFileSync(new URL('../../live-media.js', import.meta.url), 'utf8');
  assert.match(src, /getUserMedia\(\{ audio: \{ echoCancellation: true, noiseSuppression: true, autoGainControl: false \}/);
});

// ---------- words the detector never hears (2026-11-23) ----------
// A word that scores under the start threshold on every frame never becomes a segment, so nothing showed it. A run
// at the person's level that started no segment is now counted, as numbers only.
const run = (u, frames) => frames.map(([db, bg, p, busy]) => u.frame(db, bg, p, !!busy)).filter(Boolean);
const loud = (n, p = 0.3) => Array.from({ length: n }, () => [-25, -60, p]);
const quietF = (n) => Array.from({ length: n }, () => [-60, -60, 0.01]);

test('createUnheard: a run clearly above the room that started no segment is reported once, when it ends', () => {
  const u = M.createUnheard({ frameMs: 32 });
  const out = run(u, [...quietF(5), ...loud(12, 0.38), ...quietF(6)]);
  assert.equal(out.length, 1);
  assert.equal(out[0].lenMs, 12 * 32);
  assert.equal(out[0].peak, 0.38);
  assert.equal(out[0].db, -25);
});

test('createUnheard: a click, a sound near the room\'s level, and silence are not reported', () => {
  const u = M.createUnheard({ frameMs: 32 });
  assert.deepEqual(run(u, [...loud(4), ...quietF(6)]), []);                                    // 128 ms: a click
  assert.deepEqual(run(u, [...Array.from({ length: 20 }, () => [-52, -60, 0.2]), ...quietF(6)]), []);   // 8 dB up: the room
  assert.deepEqual(run(u, quietF(40)), []);
});

test('createUnheard: a short dip inside a word does not split it', () => {
  const u = M.createUnheard({ frameMs: 32 });
  const out = run(u, [...loud(6), ...quietF(2), ...loud(6), ...quietF(6)]);
  assert.equal(out.length, 1);
  assert.equal(out[0].lenMs, 14 * 32);
});

test('createUnheard: nothing is counted while a segment is open, Kim is not quiet, or the room is not known yet', () => {
  const u = M.createUnheard({ frameMs: 32 });
  assert.deepEqual(run(u, [...loud(6), [-25, -60, 0.5, true], ...loud(6), ...quietF(6)]), []);   // a segment started: the detector heard it
  assert.deepEqual(run(u, [...Array.from({ length: 20 }, () => [-25, -60, 0.3, true]), ...quietF(6)]), []);
  assert.deepEqual(run(u, [...Array.from({ length: 20 }, () => [-25, null, 0.3]), ...quietF(6)]), []);
});
