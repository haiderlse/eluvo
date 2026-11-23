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

// onSpokenEnd: the spoken part is complete, so the rest can be posted before the long @@STATE JSON has streamed
function runSpoken(chunks, { end = true } = {}) {
  const ev = [];
  const p = createReplyParser({
    onEmo: (e) => ev.push(['emo', e]),
    onSentence: (s) => ev.push(['s', s]),
    onState: (o) => ev.push(['st', o]),
    onSpokenEnd: () => ev.push(['spoken_end']),
  });
  for (const c of chunks) p.push(c);
  if (end) p.end();
  return ev;
}

test('onSpokenEnd fires once, as soon as the @@STATE marker arrives: after the last sentence, before onState', () => {
  const ev = runSpoken(['@@EMO warm\nThat sounds hard. What happened', ' next?\n@@STA', 'TE {"st'], { end: false });
  assert.deepEqual(ev, [['emo', 'warm'], ['s', 'That sounds hard.'], ['s', 'What happened next?'], ['spoken_end']]);
  const all = runSpoken(['@@EMO warm\nThat sounds hard. What happened next?\n@@STATE {"step":', '2}']);
  assert.deepEqual(all, [['emo', 'warm'], ['s', 'That sounds hard.'], ['s', 'What happened next?'], ['spoken_end'], ['st', { step: 2 }]]);
});

test('onSpokenEnd fires at end() when no @@STATE marker came, after the trailing text', () => {
  assert.deepEqual(runSpoken(['Hi there. Sounds good']), [['emo', 'neutral'], ['s', 'Hi there.'], ['s', 'Sounds good'], ['spoken_end'], ['st', null]]);
  assert.deepEqual(runSpoken([]), [['emo', 'neutral'], ['spoken_end'], ['st', null]]);
});

test('onSpokenEnd never fires twice, and is optional', () => {
  const ev = runSpoken(['Fine.@@STATE {"a":1}', ' more @@STATE again']);
  assert.equal(ev.filter((e) => e[0] === 'spoken_end').length, 1);
  assert.deepEqual(run(['Fine.@@STATE {"a":1}']), [['emo', 'neutral'], ['s', 'Fine.'], ['st', { a: 1 }]]);
});

// ---------- the markers on a line of their own (seen from the real model, 2026-11-23) ----------
// Claude wrote "@@EMO" and the mood on two lines, and "@@STATE" and its JSON on two lines. Read strictly, the mood
// word would have been spoken aloud.
const SPLIT = '@@EMO\nhappy\nOoh, fun choice to have. What pulls you more?\n@@STATE\n{"emo": "happy", "chips": ["On my feet"], "expect": "short"}';

test('the mood on the line after a bare @@EMO is the mood, and is never spoken', () => {
  const ev = run([SPLIT]);
  assert.deepEqual(emos(ev), ['happy']);
  assert.deepEqual(sentences(ev), ['Ooh, fun choice to have.', 'What pulls you more?']);
  assert.deepEqual(state(ev), { emo: 'happy', chips: ['On my feet'], expect: 'short' });
});

test('the same, arriving a few characters at a time', () => {
  const chunks = SPLIT.match(/[\s\S]{1,3}/g);
  const ev = run(chunks);
  assert.deepEqual(emos(ev), ['happy']);
  assert.deepEqual(sentences(ev), ['Ooh, fun choice to have.', 'What pulls you more?']);
  assert.deepEqual(state(ev), { emo: 'happy', chips: ['On my feet'], expect: 'short' });
});

test('a bare @@EMO followed by her message, not a mood: neutral, the marker is not spoken and her words are', () => {
  const ev = run(['@@EMO\nHello there, nice day.\n@@STATE {}']);
  assert.deepEqual(emos(ev), ['neutral']);
  assert.deepEqual(sentences(ev), ['Hello there, nice day.']);
});

test('a bare @@EMO and nothing else', () => {
  const ev = run(['@@EMO\n']);
  assert.deepEqual(emos(ev), ['neutral']);
  assert.deepEqual(sentences(ev), []);
});

test('spokenText drops a mood on the line after a bare @@EMO too', () => {
  assert.equal(spokenText(SPLIT), 'Ooh, fun choice to have. What pulls you more?');
  assert.equal(spokenText('@@EMO\nHello there.\n@@STATE {}'), 'Hello there.');
  assert.equal(spokenText('@@EMO warm\nhappy days are here.\n@@STATE {}'), 'happy days are here.');   // a mood word that starts her message stays
});
