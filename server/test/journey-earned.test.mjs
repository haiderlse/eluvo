// The end of a session (journey/screens/earned.mjs) and the purpose card as an image (journey/card.mjs, laid out here,
// drawn by the page's canvas in journey/main.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { areaOf, contextOf } from '../../journey/engine.mjs';
import { purpose } from '../../journey/content/purpose.mjs';
import { fakeDocument, byClass, byTag, fire, tapIn } from './helpers/fake-dom.mjs';
import { SAM, NOT_SURE, sessionWalk } from './helpers/session-walk.mjs';
import { drawEarned } from '../../journey/screens/earned.mjs';
import { CARD, cardPlan } from '../../journey/card.mjs';

const text = (n) => n.textContent;
const button = (node, label) => byTag(node, 'button').find((b) => b.textContent === label);
const link = (node, label) => byTag(node, 'a').find((a) => a.textContent === label);
const measure = (s, size) => s.length * size * 0.5;
const SENTENCE = 'To help customers in a busy cafe, so that I can pay my own way.';
const NEXT_VALUES = { id: 'vl', name: 'Values', blurb: 'What matters to you, your top three' };

function earned(answers, opts = {}) {
  const { j } = sessionWalk(answers);
  const doc = fakeDocument(), calls = [];
  const actions = { copy: (t) => calls.push(['copy', t]), restart: () => calls.push(['restart']), next: NEXT_VALUES,
    saveImage: (t) => calls.push(['image', t]), ...opts };
  return { node: drawEarned(doc, purpose, areaOf(j, 'pp'), contextOf(j, 2), actions), calls };
}

// Changed on purpose 2026-11-27: the sentence and its heading sit in the middle of the space under the wordmark (a short
// sentence left the card's lower half empty); a sentence that fills the space starts at the top, as before.
test('cardPlan: Sam’s sentence at the largest size that fits, every line inside the card, in the middle of the space', () => {
  const plan = cardPlan(SENTENCE, measure);
  assert.equal(plan.size, 88);
  assert.deepEqual(plan.lines.map((l) => l.text), ['To help customers in', 'a busy cafe, so that', 'I can pay my own', 'way.']);
  // four lines of 104 px take 416 of the 830 px from 360 to 1190: 207 px above them and 207 below
  assert.deepEqual(plan.lines.map((l) => l.y), [567, 671, 775, 879]);
  assert.equal(plan.heading, 507, 'the heading moves with them, 60 px above the first line');
  assert.deepEqual(plan.lines.map((l) => [l.x, l.width]), [[80, 880], [80, 880], [80, 704], [80, 176]]);
});

test('cardPlan: 600 characters shrink and still fit; at 40 px a 1,000-character text is cut with …', () => {
  const long = (n) => { let t = ''; while (t.length < n) t += SENTENCE + ' '; return t.slice(0, t.lastIndexOf(' ', n)); };
  const fits = (plan) => {
    const height = Math.round(plan.size * 1.18);
    assert.ok(plan.lines.every((l) => l.width <= CARD.width - 2 * CARD.margin), 'no line wider than the card');
    assert.ok(plan.lines.at(-1).y + height <= CARD.bottom, 'the last line ends above the bottom');
  };
  const six = cardPlan(long(600), measure);
  assert.ok(six.size < 88 && six.size > 40, String(six.size));
  fits(six);
  assert.ok(!six.lines.at(-1).text.endsWith('…'), 'nothing cut while it fits');
  const thousand = cardPlan(long(1000), measure);
  assert.equal(thousand.size, 40);
  fits(thousand);
  // seventeen lines of 47 px fill 799 of the 830 px: it starts 16 px down, its heading 60 px above it
  assert.deepEqual([thousand.lines[0].y, thousand.heading], [376, 316]);
  assert.ok(thousand.lines.at(-1).text.endsWith('…'));
});

test('earned: lit up, her closing title, the sentence highlighted, Save as an image and Copy, her line, Next: Values with Start and That’s enough for today', () => {
  const e = earned(SAM);
  assert.deepEqual(byClass(e.node, 'jr-eyebrow').map(text), ['Purpose is lit up']);
  assert.deepEqual(byTag(e.node, 'h1').map(text), ['That’s your why, in your own words.']);
  assert.deepEqual(byClass(e.node, 'jr-mark').map(text), [SENTENCE]);
  assert.ok(byClass(e.node, 'jr-lede').some((p) => p.textContent === 'It’s yours to keep, and you can change it any time. Next up: your values.'));
  assert.deepEqual(byTag(e.node, 'h2').map(text), ['Next: Values']);
  assert.ok(byTag(e.node, 'p').some((p) => p.textContent === 'What matters to you, your top three'));
  const start = link(e.node, 'Start'), enough = link(e.node, 'That’s enough for today');
  assert.deepEqual([start.getAttribute('href'), enough.getAttribute('href')], ['#/vl', '#/']);
  assert.equal(start.className, enough.className, 'an equal choice');
  fire(button(e.node, 'Copy'), 'click');
  fire(button(e.node, 'Save as an image'), 'click');
  fire(button(e.node, 'Go through it again'), 'click');
  assert.deepEqual(e.calls, [['copy', SENTENCE], ['image', SENTENCE], ['restart']]);
});

test('earned: her line for their test this week is on the card and in the copy; no Save as an image without the hook; Back to my map when nothing is next', () => {
  const e = earned(NOT_SURE, { saveImage: null, next: null });
  assert.equal(button(e.node, 'Save as an image'), undefined);
  assert.equal(byTag(e.node, 'h2').length, 0);
  assert.equal(link(e.node, 'Back to my map').getAttribute('href'), '#/');
  fire(button(e.node, 'Copy'), 'click');
  assert.deepEqual(e.calls, [['copy', 'To make things for my family, so that I can learn.\nYour test this week: Tell someone you trust your sentence and ask what they think']]);
});

// Plan 4's final review: the second half of a double tap on Finish landed on "That’s enough for today", straight to the map.
test('Earned: a tap in its first moment does nothing, so a double tap on Finish cannot leave it', () => {
  const { j } = sessionWalk(SAM);
  const clock = { t: 5000 }, calls = [];
  const node = drawEarned(fakeDocument(), purpose, areaOf(j, 'pp'), contextOf(j, 2), {
    copy: () => calls.push('copy'), restart: () => calls.push('restart'), now: () => clock.t,
    next: { id: 'vl', name: 'Values', blurb: 'What matters to you, your top three' },
  });
  assert.equal(tapIn(node, link(node, 'That’s enough for today')).defaultPrevented, true, 'the link does not go');
  tapIn(node, button(node, 'Copy'));
  tapIn(node, button(node, 'Go through it again'));
  assert.deepEqual(calls, []);
  clock.t += 400;
  assert.notEqual(tapIn(node, link(node, 'That’s enough for today')).defaultPrevented, true);
  tapIn(node, button(node, 'Copy'));
  assert.deepEqual(calls, ['copy']);
});

// The pilot review's deferred point (2026-11-27): a single word wider than the card (a long link, names run together)
// ran off the saved picture. It is broken where the line ends, and nothing of it is lost.
test('cardPlan: a word too long for a line is broken where the line ends, so nothing runs off the card', () => {
  const sentence = 'To help ' + 'x'.repeat(120) + ' every day.';
  const plan = cardPlan(sentence, measure);
  assert.ok(plan.lines.every((l) => l.width <= CARD.width - 2 * CARD.margin), plan.lines.map((l) => l.width).join(', '));
  assert.equal(plan.lines.map((l) => l.text).join('').replace(/ /g, ''), sentence.replace(/ /g, ''), 'every letter is on the card, in order');
});
