// A clip (plan 5): a sound file and the time of each word in it. captionsOf fits those times to the lines on screen,
// and gives nothing when they do not fit, so a clip never says words the screen does not show.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { captionsOf, watchTexts } from '../../journey/clip.mjs';
import { CLIPS } from '../../journey/clips/data.mjs';
import { purpose } from '../../journey/content/purpose.mjs';
import { begun, view } from './helpers/session-walk.mjs';

// "Hello there." then, on the same line, a pause for the person's own words; then a second line.
const clip = { src: 'x.mp3', seconds: 10, parts: [
  { line: 0, text: 'Hello there.', times: [[0.5, 0.9], [0.9, 1.4]] },
  { line: 0, text: 'It leads to your why', times: [[1.8, 2], [2, 2.2], [2.2, 2.4], [2.4, 2.6], [2.6, 3]], own: true },
  { line: 1, text: 'By then.', times: [[6, 6.4], [6.4, 7]] },
] };
const texts = (why) => ['Hello there. It leads to your why' + (why ? ': “' + why + '”' : '') + '.', 'By then.'];
const words = (beat) => beat.spans.map((s) => s.text);

test('each sentence is a beat, each word a span with its time, and a beat lasts until the next begins', () => {
  const c = captionsOf(clip, texts('To help'));
  assert.equal(c.seconds, 10);
  assert.deepEqual(c.beats.map((b) => b.at), [[0.5, 1.8], [1.8, 6], [6, 10]]);
  assert.deepEqual(c.beats[0].spans, [{ text: 'Hello', at: [0.5, 0.9], theirs: false }, { text: 'there.', at: [0.9, 1.4], theirs: false }]);
});

test('their own words are a span of the beat before, shown in its pause and marked as theirs; the marks around them are not', () => {
  const c = captionsOf(clip, texts('To help'));
  assert.deepEqual(words(c.beats[1]), ['It', 'leads', 'to', 'your', 'why', ': “', 'To help', '”.']);
  const [open, own, close] = c.beats[1].spans.slice(5);
  assert.deepEqual([open.theirs, own.theirs, close.theirs], [false, true, false]);
  assert.ok(own.at[0] >= 3 && own.at[0] < 3.5 && own.at[1] === 6, JSON.stringify(own.at));
  assert.deepEqual(c.skips, []);
});

test('with no words of their own the pause is skipped, and the full stop still shows', () => {
  const c = captionsOf(clip, texts(''));
  assert.deepEqual(words(c.beats[1]), ['It', 'leads', 'to', 'your', 'why', '.']);
  assert.equal(c.beats[1].spans.some((s) => s.theirs), false);
  assert.equal(c.skips.length, 1);
  assert.ok(c.skips[0][0] > 3 && c.skips[0][1] < 6 && c.skips[0][1] > 5, JSON.stringify(c.skips));
});

// Found in review (2026-12-01): the fit only looked for each sentence somewhere after the last, so words added to a
// line were shown as if said, or left off, and the clip was still offered.
test('words on screen that the voice does not say mean no clip: before a sentence, between two, after the last, or a line of their own', () => {
  const two = { src: 'x', seconds: 5, parts: [{ line: 0, text: 'One.', times: [[0, 1]] }, { line: 0, text: 'Two.', times: [[2, 3]] }] };
  assert.ok(captionsOf(two, ['One. Two.']));
  assert.equal(captionsOf(two, ['Hi Sam. One. Two.']), null, 'before');
  assert.equal(captionsOf(two, ['One. And more. Two.']), null, 'between');
  assert.equal(captionsOf(two, ['One. Two. Do you know?']), null, 'after');
  assert.equal(captionsOf(two, ['One. Two.', 'A new line.']), null, 'a line with nothing said');
});

test('a sentence is matched as whole words, never inside a longer word', () => {
  const one = { src: 'x', seconds: 2, parts: [{ line: 0, text: 'hurts.', times: [[0, 1]] }] };
  assert.equal(captionsOf(one, ['shurts.']), null);
  assert.ok(captionsOf(one, ['hurts.']));
});

test('her own words that come before theirs in a pause (“by around”) are shown plain, and only theirs are highlighted', () => {
  const c = captionsOf({ src: 'x', seconds: 6, parts: [{ line: 0, text: 'Done with work or skills', times: [[0, 0.4], [0.4, 0.8], [0.8, 1.2], [1.2, 1.6], [1.6, 2]], own: true, then: 'by around' }] }, ['Done with work or skills by around 1 March 2027.']);
  assert.deepEqual(c.beats[0].spans.slice(5).map((s) => [s.text, s.theirs]), [['by around', false], ['1 March 2027', true], ['.', false]]);
  assert.equal(captionsOf({ src: 'x', seconds: 6, parts: [{ line: 0, text: 'Done with work or skills', times: [[0, 0.4], [0.4, 0.8], [0.8, 1.2], [1.2, 1.6], [1.6, 2]], own: true, then: 'by around' }] }, ['Done with work or skills until 1 March 2027.']), null, 'her words there have changed');
});

test('a number before a sentence that the voice does not say is shown with that sentence', () => {
  const c = captionsOf({ src: 'x', seconds: 3, parts: [{ line: 0, text: 'You live it.', times: [[0, 1], [1, 2], [2, 3]] }] }, ['1. You live it.']);
  assert.deepEqual(c.beats[0].spans.map((s) => [s.text, s.at[0], s.theirs]), [['1.', 0, false], ['You', 0, false], ['live', 1, false], ['it.', 2, false]]);
});

test('a line that has changed since the recording, a missing line, or word times that do not match: no captions, so no clip', () => {
  assert.equal(captionsOf(clip, ['Hello there! It leads to your why.', 'By then.']), null);
  assert.equal(captionsOf(clip, ['Hello there. It leads to your why.']), null);
  assert.equal(captionsOf({ ...clip, parts: [{ line: 0, text: 'Hello there.', times: [[0, 1]] }] }, texts('')), null);
  assert.equal(captionsOf(null, texts('')), null);
  assert.equal(captionsOf({ src: 'x', seconds: 1, parts: [] }, texts('')), null);
});

test('the parts must come in the order of the line: a sentence said twice is found twice, not the same one again', () => {
  const twice = { src: 'x', seconds: 4, parts: [{ line: 0, text: 'Go.', times: [[0, 1]] }, { line: 0, text: 'Go.', times: [[2, 3]] }] };
  assert.equal(captionsOf(twice, ['Go.']), null);
  assert.equal(captionsOf(twice, ['Go. Go.']).beats.length, 2);
});

test('watchTexts: her lines, then her labels and notes on the screen, each as it reads', () => {
  assert.deepEqual(watchTexts({ say: ['A.', 'B.'], blocks: [{ kind: 'label', text: 'Three tests' }, { kind: 'info', lead: '1. Live it. ', text: 'You act on it.' }, { kind: 'choice', options: ['x'] }] }),
    ['A.', 'B.', 'Three tests', '1. Live it. You act on it.']);
});

// ---------- the recorded clips ----------
test('every clip: a sound file under 500 KB beside it, one time for each word, and times that only rise', () => {
  assert.deepEqual(Object.keys(CLIPS).sort(), ['cc', 'cf', 'cp', 'gl', 'ir', 'iv', 'iw', 'pp', 'sb', 'st', 'sx', 'vl']);
  for (const [id, c] of Object.entries(CLIPS)) {
    assert.equal(c.src, 'journey/clips/' + id + '.mp3');
    const size = fs.statSync(new URL('../../' + c.src, import.meta.url)).size;
    assert.ok(size > 20000 && size < 500000, id + ' is ' + size + ' bytes');
    // Kim's face (6 December 2026): the same recording as a film, in the two kinds a browser may want, and her picture
    assert.deepEqual(c.video, { mp4: 'journey/clips/' + id + '.mp4', webm: 'journey/clips/' + id + '.webm' });
    // the compass's opening is the kangaroo guide's (13 December 2026), every other clip Kim's
    assert.equal(c.poster, id === 'cc' ? 'journey/clips/roo.jpg' : 'journey/clips/kim.jpg');
    for (const file of [c.video.mp4, c.video.webm, c.poster]) {
      const bytes = fs.statSync(new URL('../../' + file, import.meta.url)).size;
      assert.ok(bytes > 5000 && bytes < 1000000, file + ' is ' + bytes + ' bytes');
    }
    let last = 0;
    for (const p of c.parts) {
      assert.equal(p.times.length, p.text.split(' ').length, id + ': ' + p.text);
      for (const [s, e] of p.times) { assert.ok(s >= last - 0.02 && e >= s, id + ': ' + p.text + ' at ' + s); last = e; }
    }
    assert.ok(c.seconds >= last && c.seconds < 70, id + ' lasts ' + c.seconds);
  }
});

test('the Purpose clip says her two opening lines, every word, and nothing else', () => {
  const v = view(begun());
  assert.equal(v.clip, 'pp');
  const c = captionsOf(CLIPS.pp, watchTexts(v));
  assert.equal(c.beats.flatMap((b) => b.spans.map((s) => s.text)).join(' '), purpose.steps[0].say.slice(0, 2).join(' '));
  assert.equal(c.beats.some((b) => b.spans.some((s) => s.theirs)), false);
  assert.deepEqual(c.skips, []);
});
