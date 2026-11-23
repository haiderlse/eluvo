// What reaches Kim's voice (live/speakable.mjs). Measured 2026-11-23 with Kokoro then Whisper: "000" was read as a
// single "zero", "1800 55 1800" as "eighteen oh, fifty-five, eighteen oh", and "1800 650 890" came out garbled.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { speakable } from '../live/speakable.mjs';

test('the helplines are said the way Australians say them', () => {
  assert.equal(speakable('Call Lifeline on 13 11 14.'), 'Call Lifeline on thirteen, eleven, fourteen.');
  assert.equal(speakable('Kids Helpline is 1800 55 1800.'), 'Kids Helpline is one eight hundred, five five, one eight hundred.');
  assert.equal(speakable('headspace is 1800 650 890.'), 'headspace is one eight hundred, six five oh, eight nine oh.');
  assert.equal(speakable('Call 000 if you are in danger.'), 'Call triple zero if you are in danger.');
});

test('the whole crisis line, as the rules write it', () => {
  const line = 'Please reach out today: Lifeline 13 11 14, Kids Helpline 1800 55 1800, headspace 1800 650 890, and 000 if you are in danger.';
  assert.equal(speakable(line), 'Please reach out today: Lifeline thirteen, eleven, fourteen, Kids Helpline one eight hundred, five five, one eight hundred, headspace one eight hundred, six five oh, eight nine oh, and triple zero if you are in danger.');
});

test('other 1800 and 1300 numbers, and 13 numbers, are read group by group and digit by digit', () => {
  assert.equal(speakable('Ring 1300 22 4636.'), 'Ring one three hundred, two two, four six three six.');
  assert.equal(speakable('Ring 1800 737 732 today.'), 'Ring one eight hundred, seven three seven, seven three two today.');
  assert.equal(speakable('It is 13 14 50.'), 'It is thirteen, fourteen, fifty.');
});

test('triple zero only when it stands alone: not inside another number', () => {
  assert.equal(speakable('About 2000 people, or 10,000 at most.'), 'About 2000 people, or 10,000 at most.');
  assert.equal(speakable('In 000 cases'), 'In triple zero cases');
  assert.equal(speakable('Room 1000.'), 'Room 1000.');
});

test('signs the voice stumbles on are written out', () => {
  assert.equal(speakable('Pros & cons'), 'Pros and cons');
  assert.equal(speakable('About 50% of people'), 'About 50 percent of people');
  assert.equal(speakable('It costs $120.'), 'It costs 120 dollars.');
  assert.equal(speakable('Only $1 more'), 'Only 1 dollar more');
});

test('ordinary text, years and plain numbers are left alone; anything that is not text gives an empty string', () => {
  for (const t of ['Hello there, nice day.', 'Back in 2019 I had 3 jobs.', 'I was 13 then.', 'Take 11 or 14.']) assert.equal(speakable(t), t);
  for (const v of [undefined, null, 7]) assert.equal(speakable(v), '');
});
