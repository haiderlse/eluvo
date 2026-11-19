import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSpeechChunker, AVATAR_TEXT_LIMIT, MAX_PIECE_CHARS } from '../live/speech-chunks.mjs';

// A fake clock: setTimeout records the timer, fire() runs it.
function rig(opts = {}) {
  const pieces = [];
  const timers = [];
  const clock = {
    setTimeout: (fn, ms) => { const t = { fn, ms, cleared: false }; timers.push(t); return t; },
    clearTimeout: (t) => { if (t) t.cleared = true; },
  };
  const c = createSpeechChunker({ onPiece: (sentences) => pieces.push(sentences), ...clock, ...opts });
  const live = () => timers.filter((t) => !t.cleared && !t.fired);
  const fire = () => { for (const t of live()) { t.fired = true; t.fn(); } };
  return { c, pieces, timers, live, fire };
}

test('a normal three-sentence reply gives two pieces: the first sentence, then the rest joined at the end', () => {
  const { c, pieces } = rig();
  c.sentence('That sounds like a lot to carry.');
  assert.deepEqual(pieces, [['That sounds like a lot to carry.']]);
  c.sentence('Work and study at once is heaps.');
  c.sentence('What is the hardest bit right now?');
  assert.equal(pieces.length, 1); // the rest waits for the end
  c.end();
  assert.deepEqual(pieces, [
    ['That sounds like a lot to carry.'],
    ['Work and study at once is heaps.', 'What is the hardest bit right now?'],
  ]);
});

test('a first sentence under four words is held and joined with the second; the rest goes at the end', () => {
  const { c, pieces, live } = rig();
  c.sentence('Oh, right.');
  assert.deepEqual(pieces, []);
  assert.equal(live().length, 1);
  assert.equal(live()[0].ms, 600);
  c.sentence('That makes a lot of sense.');
  assert.deepEqual(pieces, [['Oh, right.', 'That makes a lot of sense.']]);
  assert.equal(live().length, 0); // the hold timer was cleared
  c.sentence('Want to try something?');
  c.end();
  assert.deepEqual(pieces, [['Oh, right.', 'That makes a lot of sense.'], ['Want to try something?']]);
});

test('a short first sentence with nothing following within holdMs is sent alone', () => {
  const { c, pieces, fire } = rig();
  c.sentence('Yeah.');
  fire();
  assert.deepEqual(pieces, [['Yeah.']]);
  c.sentence('So what happened next at work?');
  c.end();
  assert.deepEqual(pieces, [['Yeah.'], ['So what happened next at work?']]);
});

test('a short first sentence is sent when the reply ends during the hold', () => {
  const { c, pieces, live } = rig();
  c.sentence('Fair enough.');
  c.end();
  assert.deepEqual(pieces, [['Fair enough.']]);
  assert.equal(live().length, 0);
});

test('a one-sentence reply gives one piece', () => {
  const { c, pieces } = rig();
  c.sentence('Good to see you again today.');
  c.end();
  assert.deepEqual(pieces, [['Good to see you again today.']]);
});

test('an empty reply gives no piece', () => {
  const { c, pieces } = rig();
  c.end();
  assert.deepEqual(pieces, []);
});

test('a long rest is flushed at the sentence boundary once it passes 220 characters, and accumulating goes on', () => {
  const { c, pieces } = rig();
  c.sentence('Want to try something here?');
  const s = 'You walk into the cafe at nine and the manager waves you over with a grin.'; // 74 chars
  c.sentence(s); c.sentence(s);
  assert.equal(pieces.length, 1); // 149 chars of rest: still held
  c.sentence(s); // 224: past 220, flushed now
  assert.equal(pieces.length, 2);
  assert.deepEqual(pieces[1], [s, s, s]);
  c.sentence('What goes through your head?');
  c.end();
  assert.deepEqual(pieces[2], ['What goes through your head?']);
});

test('cancel() sends nothing further and clears the hold timer', () => {
  const a = rig();
  a.c.sentence('Hmm, okay.');
  a.c.cancel();
  assert.equal(a.live().length, 0);
  a.fire();
  a.c.sentence('Something else entirely here.');
  a.c.end();
  assert.deepEqual(a.pieces, []);

  const b = rig();
  b.c.sentence('That sounds like a tough spot.');
  b.c.sentence('Tell me a bit more about it.');
  b.c.cancel();
  b.c.end();
  assert.deepEqual(b.pieces, [['That sounds like a tough spot.']]); // the accumulated rest is dropped
});

test('pieces never exceed the avatar text limit, even for one huge sentence', () => {
  assert.ok(MAX_PIECE_CHARS < AVATAR_TEXT_LIMIT / 2); // well under the service's 1000
  const { c, pieces } = rig();
  const word = 'really ';
  c.sentence('This is the first sentence here.');
  c.sentence('A medium sentence that is quite ordinary in every way.');
  c.sentence((word.repeat(200) + 'long.').trim()); // ~1400 chars, no sentence end inside
  c.sentence('And one more after that, to finish.');
  c.end();
  const texts = pieces.map((p) => p.join(' '));
  for (const t of texts) assert.ok(t.length <= MAX_PIECE_CHARS, `piece of ${t.length} chars`);
  assert.equal(texts.join(' ').replace(/\s+/g, ' '), [
    'This is the first sentence here.',
    'A medium sentence that is quite ordinary in every way.',
    (word.repeat(200) + 'long.').trim(),
    'And one more after that, to finish.',
  ].join(' '));
});

test('a first sentence over the limit is split too', () => {
  const { c, pieces } = rig();
  c.sentence(('word '.repeat(300)).trim() + '.');
  c.end();
  for (const p of pieces) assert.ok(p.join(' ').length <= MAX_PIECE_CHARS);
  assert.ok(pieces.length >= 2);
});

test('an over-long sentence is cut at the last comma before the cap, else at the last space, never mid-word', () => {
  const { c, pieces } = rig();
  const clause = 'and then we walked a bit further down the road'; // 46 chars
  const long = Array.from({ length: 8 }, () => clause).join(', ') + '.'; // 391 chars, commas every 48
  c.sentence(long);
  c.end();
  const texts = pieces.map((p) => p.join(' '));
  assert.ok(texts[0].length <= MAX_PIECE_CHARS);
  assert.ok(texts[0].endsWith(','), texts[0].slice(-12)); // a clause boundary, the comma kept
  assert.equal(texts.join(' '), long);

  const b = rig(); // no comma at all: between words
  const words = ('lovely '.repeat(60)).trim() + '.';
  b.c.sentence(words);
  b.c.end();
  const parts = b.pieces.map((p) => p.join(' '));
  for (const p of parts) assert.match(p, /^(lovely )*lovely\.?$/);
  assert.equal(parts.join(' '), words);
});
