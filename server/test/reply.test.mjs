import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createReplyParser, spokenText } from '../live/reply.mjs';

function run(chunks) {
  const ev = [];
  const p = createReplyParser({
    onEmo: (e) => ev.push(['emo', e]),
    onSentence: (s) => ev.push(['s', s]),
    onState: (o) => ev.push(['st', o]),
  });
  for (const c of chunks) p.push(c);
  p.end();
  return ev;
}
const sentences = (ev) => ev.filter((e) => e[0] === 's').map((e) => e[1]);
const emos = (ev) => ev.filter((e) => e[0] === 'emo').map((e) => e[1]);
const state = (ev) => ev.find((e) => e[0] === 'st')[1];

test('emits emo then sentences across chunk boundaries', () => {
  const ev = run(['@@E', 'MO conc', 'erned\nYeah, that so', 'unds rough. What hap', 'pened?\n@@STATE {"step":2,"emo":"concerned"}']);
  assert.deepEqual(ev, [['emo', 'concerned'], ['s', 'Yeah, that sounds rough.'], ['s', 'What happened?'], ['st', { step: 2, emo: 'concerned' }]]);
});

test('missing or bad EMO falls back to neutral', () => {
  const a = run(['Hi there. How are you?']);
  assert.deepEqual(emos(a), ['neutral']);
  assert.deepEqual(sentences(a), ['Hi there.', 'How are you?']);
  const b = run(['@@EMO furious\nOk.']);
  assert.deepEqual(emos(b), ['neutral']);
  assert.deepEqual(sentences(b), ['Ok.']);
});

test('never speaks STATE text even without newline', () => {
  const ev = run(['Fine.@@STATE {"a":1}']);
  assert.deepEqual(sentences(ev), ['Fine.']);
  assert.deepEqual(state(ev), { a: 1 });
});

test('does not split on decimals or Mr.', () => {
  const ev = run(['It costs 2.50 dollars. Mr. Lee agreed.']);
  assert.deepEqual(sentences(ev), ['It costs 2.50 dollars.', 'Mr. Lee agreed.']);
});

test('flushes trailing text without punctuation at end()', () => {
  assert.deepEqual(sentences(run(['Sounds good'])), ['Sounds good']);
});

test('split EMO marker across many chunks still yields one onEmo before any sentence', () => {
  const ev = run([...'@@EMO happy\nGreat news. Really.\n@@STATE {"a":1}']);
  assert.equal(emos(ev).length, 1);
  assert.equal(ev[0][0], 'emo');
  assert.deepEqual(ev[0], ['emo', 'happy']);
  assert.deepEqual(sentences(ev), ['Great news.', 'Really.']);
});

test('partial @@STATE prefix at a chunk boundary is not spoken', () => {
  const ev = run(['Fine. @@STA', 'TE {"a":1}']);
  assert.deepEqual(sentences(ev), ['Fine.']);
  assert.deepEqual(state(ev), { a: 1 });
});

test('empty reply gives neutral, no sentences and null state', () => {
  assert.deepEqual(run([]), [['emo', 'neutral'], ['st', null]]);
});

test('invalid STATE json gives null', () => {
  assert.equal(state(run(['Hi.\n@@STATE {oops'])), null);
});

test('spokenText strips EMO line and STATE tail', () => {
  assert.equal(spokenText('@@EMO warm\nHello there. Nice.\n@@STATE {"a":1}'), 'Hello there. Nice.');
});

test('splits after a sentence ending in a number', () => {
  assert.deepEqual(sentences(run(["It's 5. Okay."])), ["It's 5.", 'Okay.']);
  assert.deepEqual(sentences(run(['That was in 2024. Then it changed.'])), ['That was in 2024.', 'Then it changed.']);
});

test('leading whitespace before EMO marker is skipped', () => {
  const input = '\n@@EMO warm\nHi there.';
  const ev = run([input]);
  assert.deepEqual(emos(ev), ['warm']);
  assert.deepEqual(sentences(ev), ['Hi there.']);
  assert.equal(spokenText(input), 'Hi there.');
  const ev2 = run([...'  \n @@EMO warm\nHi there.']);
  assert.deepEqual(emos(ev2), ['warm']);
  assert.deepEqual(sentences(ev2), ['Hi there.']);
});

test('non-object STATE json gives null', () => {
  for (const j of ['5', '"x"', '[1,2]', 'null', 'true']) {
    assert.equal(state(run(['Hi.\n@@STATE ' + j])), null, j);
  }
});
