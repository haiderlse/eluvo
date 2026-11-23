import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStats, NO_REPLY } from '../live/stats.mjs';

test('the reasons a turn can end with no reply are a fixed list', () => {
  assert.deepEqual(NO_REPLY, ['empty_transcript', 'stt_failed', 'interrupted_before_stt', 'interrupted_in_brain', 'too_short', 'merged', 'paused', 'ignored_noise', 'background', 'unheard']);
});

test('noReply counts each reason, and the turn line says why the turn got no reply', () => {
  const s = createStats();
  s.mark('a', 'vad_end', 1000);
  s.mark('a', 'stt_done', 1380);
  s.noReply('a', 'empty_transcript');
  s.noReply(null, 'too_short');   // a clip the page dropped: no turn on the server
  s.noReply(null, 'too_short');
  assert.equal(s.turnLine('a'), '[live] turn stt=380 no_reply=empty_transcript');
  assert.deepEqual(s.summary().noReply, { empty_transcript: 1, too_short: 2 });
});

test('noReply ignores a reason that is not on the list, and keeps the first reason of a turn', () => {
  const s = createStats();
  s.mark('a', 'ws_in', 1000);
  s.noReply('a', 'made_up');
  s.noReply(null, '<script>');
  assert.deepEqual(s.summary().noReply, {});
  s.noReply('a', 'merged');
  s.noReply('a', 'interrupted_in_brain');
  assert.equal(s.turnLine('a'), '[live] turn no_reply=merged');
  assert.deepEqual(s.summary().noReply, { merged: 1 });
});

test('barge-ins, and barge-ins whose turn had no words, are counted', () => {
  const s = createStats();
  s.bargeIn();
  s.bargeIn();
  s.falseBarge();
  const sum = s.summary();
  assert.equal(sum.bargeIns, 2);
  assert.equal(sum.bargeEmpty, 1);
});

test('the summary of a fresh stats has zero counts', () => {
  assert.deepEqual(createStats().summary(), { count: 0, p50: {}, p95: {}, noReply: {}, bargeIns: 0, bargeEmpty: 0, bargeEcho: 0, turnOverVoice: { empty: 0, words: 0 }, nudges: 0, missed: 0, rescued: 0, sorry: {} });
});

test('nudges and missed-line repeats are counted', () => {
  const s = createStats();
  s.nudge();
  s.missed();
  s.missed();
  assert.equal(s.summary().nudges, 1);
  assert.equal(s.summary().missed, 2);
});

test("barge-ins that heard the guide's own words, and turns that stopped her voice without a barge-in, are counted", () => {
  const s = createStats();
  s.bargeEcho();
  s.turnOverVoice(true);
  s.turnOverVoice(false);
  s.turnOverVoice(false);
  assert.equal(s.summary().bargeEcho, 1);
  assert.deepEqual(s.summary().turnOverVoice, { empty: 1, words: 2 });
  const sum = s.summary();
  sum.turnOverVoice.empty = 9;   // a copy: the counts cannot be changed from outside
  assert.deepEqual(s.summary().turnOverVoice, { empty: 1, words: 2 });
});

test('clips the page rescued from a detector misfire are counted', () => {
  const s = createStats();
  s.rescued();
  s.rescued();
  assert.equal(s.summary().rescued, 2);
});
