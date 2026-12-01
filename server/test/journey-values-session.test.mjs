// Values as two sessions (plan 5; the sessions design, section 9): "Collect what matters" and "Choose your top three".
// Her ten steps are as they were (journey-values.test.mjs and its fixtures): this file is how the player shows them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newJourney, areaOf, reduce, contextOf } from '../../journey/engine.mjs';
import { values } from '../../journey/content/values.mjs';
import { VALS, VALUE_DESC, VALUE_GROUP } from '../../journey/content/values-data.mjs';
import { DEFS } from '../../journey/areas.mjs';
import { ACTIVITY_NAMES, sessionOf, cardOf } from '../../journey/session.mjs';
import { captionsOf, watchTexts } from '../../journey/clip.mjs';
import { CLIPS } from '../../journey/clips/data.mjs';
import { blockScreens } from '../../journey/engine.mjs';
import { drawSession } from '../../journey/screens/session.mjs';
import { drawEarned } from '../../journey/screens/earned.mjs';
import { nodeText } from '../../journey/text.mjs';
import { fakeDocument } from './helpers/fake-dom.mjs';
import { matches } from './helpers/journey-fixtures.mjs';
import { walker } from './helpers/area-walk.mjs';

const W = walker(values);
const sam = () => reduce(newJourney(0), { type: 'profile', name: 'Sam', age: '18 to 25' }, DEFS, 1);
const MOMENTS = { 'vl.peak': ['peak', 'I helped someone'], 'vl.upset': ['upset', 'I was treated unfairly'], 'vl.must': ['must', 'Close family and friends'] };
// What Sam does on each screen: the same answers as journey-values.test.mjs gives him by step.
function asSam(v, j, { answer, view }) {
  let out = j;
  if (v.stepId === 'vl.know' && v.screen === 1) return answer(out, 'know', 'I have a rough idea');
  if (MOMENTS[v.stepId] && v.screen === 0) return answer(out, MOMENTS[v.stepId][0], [MOMENTS[v.stepId][1]]);
  if (MOMENTS[v.stepId] && v.screen === 1) {
    const list = v.blocks.find((b) => b.kind === 'chips' && b.key === 'coll');
    for (const value of list.options.slice(0, 2)) { const had = areaOf(out, 'vl').answers.coll || []; if (!had.includes(value)) out = answer(out, 'coll', [...had, value]); }
    return out;
  }
  if (v.stepId === 'vl.compare') {
    for (let n = 0; n < 20; n += 1) { const pick = view(out).blocks.find((b) => b.key === 'pick' && b.kind === 'choice'); if (!pick) break; out = answer(out, 'pick', pick.options[0][0]); }
    return out;
  }
  if (v.stepId === 'vl.yours') { for (const b of v.blocks.filter((x) => x.kind === 'text')) out = answer(out, 'phr', VALS.statements[VALUE_GROUP[b.at]][0], b.at); return out; }
  if (v.stepId === 'vl.review') return answer(out, 'review', 'Yes, these are mine');
  return out;
}

test('Sam goes through both sessions screen by screen, and ends with the same top three as by step', () => {
  const { seen, j } = W.walk(sam(), asSam);
  assert.deepEqual(seen, ['vl.know/0/watch', 'vl.know/1/one', 'vl.peak/0/few', 'vl.peak/1/deck', 'vl.upset/0/few', 'vl.upset/1/deck', 'vl.must/0/few', 'vl.must/1/deck',
    'vl.all/0/deck', 'vl.short/0/watch', 'vl.short/1/few', 'vl.compare/0/pair', 'vl.top/0/seats', 'vl.yours/0/build', 'vl.review/0/one']);
  assert.equal(areaOf(j, 'vl').done, true);
  assert.deepEqual(areaOf(j, 'vl').answers.top, ['Compassion', 'Service', 'Fairness']);
});

test('her ten steps are in two sessions, each step in one, in her order', () => {
  assert.deepEqual(values.sessions.map((s) => [s.id, s.title, s.minutes, s.leave]), [
    ['collect', 'Collect what matters', 10, 'the values that feel true for you'], ['top', 'Choose your top three', 10, 'your top three and what each means to you']]);
  assert.deepEqual(values.sessions.flatMap((s) => s.steps), values.steps.map((s) => s.id));
  assert.deepEqual(sessionOf(values, 'vl.all').part, 5);
  assert.deepEqual([sessionOf(values, 'vl.short').part, sessionOf(values, 'vl.short').parts], [1, 5]);
});

test('every block sits on a screen its step declares, and every screen names an activity the player draws', () => {
  const { views } = W.walk(sam(), asSam);
  for (const step of values.steps) {
    assert.ok(Array.isArray(step.screens) && step.screens.length, step.id);
    for (const s of step.screens) assert.ok(ACTIVITY_NAMES.includes(s.activity), step.id + ': ' + s.activity);
  }
  for (const v of views) {
    const step = values.steps.find((s) => s.id === v.stepId);
    for (const b of v.blocks) for (const n of blockScreens(b)) assert.ok(n < step.screens.length, v.stepId + ': a block on screen ' + n);
  }
});

test('the opening: her lines without her question, her three tests, and the clip, which says every word of them', () => {
  const v = W.view(W.begin(sam()));
  assert.deepEqual([v.activity, v.opening, v.nextLabel, v.clip, v.session.title], ['watch', true, 'Start', 'vl', 'Collect what matters']);
  assert.deepEqual(v.say, [values.steps[0].say[0], values.steps[0].say[1], 'There’s no good or bad set of values, and you can’t get this wrong.']);
  assert.deepEqual(v.blocks.map((b) => b.kind), ['label', 'info', 'info', 'info']);
  const texts = watchTexts(v), c = captionsOf(CLIPS.vl, texts);
  assert.ok(c, 'the recording fits her lines');
  assert.equal(c.beats.flatMap((b) => b.spans.map((s) => s.text)).join(' '), texts.join(' '), 'each test’s number is shown; everything else is said');
  assert.equal(c.beats.some((b) => b.spans.some((s) => s.theirs)), false);
  assert.deepEqual(c.skips, []);
});

test('her question has the next screen to itself, with her three answers', () => {
  const v = W.view(W.next(W.begin(sam())));
  assert.deepEqual([v.activity, v.say, v.title], ['one', ['Do you already know your values?'], 'What we’re looking for']);
  assert.deepEqual(v.blocks.map((b) => [b.kind, b.key]), [['choice', 'know']]);
});

test('a moment: pick the moments first; then their values as cards, each moment’s reply above its own', () => {
  let { j } = W.walk(sam(), asSam, 'vl.peak');
  let v = W.view(j);
  assert.deepEqual([v.activity, v.canNext, v.blocks.map((b) => b.key)], ['few', false, ['peak']]);
  j = W.next(W.answer(j, 'peak', ['I helped someone']));
  v = W.view(j);
  assert.deepEqual([v.activity, v.screen], ['deck', 1]);
  assert.deepEqual(v.blocks.map((b) => [b.kind, b.deck || '']), [['info', 'context'], ['label', 'list'], ['chips', ''], ['label', '']]);
  const cards = v.blocks.find((b) => b.kind === 'chips');
  assert.ok(cards.options.length > 0 && cards.options.every((o) => cards.desc[o] === VALUE_DESC[o]), 'each card can say what it means');
  assert.equal(v.blocks.at(-1).text, '0 collected');
});

test('the full list is her ten groups as a deck by group, and Next waits for three', () => {
  const { j } = W.walk(sam(), (v, jj, tools) => (v.stepId === 'vl.know' && v.screen === 1 ? tools.answer(jj, 'know', 'Not yet') : MOMENTS[v.stepId] && v.screen === 0 ? tools.answer(jj, MOMENTS[v.stepId][0], [MOMENTS[v.stepId][1]]) : jj), 'vl.all');
  const v = W.view(j);
  assert.deepEqual([v.activity, v.look, v.canNext, v.nextLabel], ['deck', { groups: true }, false, 'Collect at least 3']);
  assert.equal(v.blocks.filter((b) => b.kind === 'picks').length, 10);
});

test('the second session opens on its own screen, with Later, and the home card names it', () => {
  const { j } = W.walk(sam(), asSam, 'vl.short');
  const v = W.view(j);
  assert.deepEqual([v.stepId, v.screen, v.activity, v.opening, v.nextLabel, v.say, v.blocks.length], ['vl.short', 0, 'watch', true, 'Start', [], 0]);
  assert.deepEqual([v.session.title, v.session.minutes, v.session.leave], ['Choose your top three', 10, 'your top three and what each means to you']);
  assert.equal(v.clip, null);
  assert.deepEqual(cardOf(values, areaOf(j, 'vl')), { kicker: 'Values', title: 'Choose your top three', line: 'Carry on where you left off. Your answers are kept.', button: 'Carry on' });
  const list = W.view(W.next(j));
  assert.deepEqual([list.activity, list.say, list.blocks.map((b) => b.kind)], ['few', ['Here are the values you collected. Untick any that don’t pass the three tests.'], ['picks']]);
});

test('the pairs say how far along they are; the seats know what each value means', () => {
  const { j, views } = W.walk(sam(), asSam, 'vl.compare');
  assert.deepEqual(W.view(j).look, { done: 0, total: 15 });
  assert.deepEqual(W.view(W.answer(j, 'pick', W.view(j).blocks.find((b) => b.kind === 'choice').options[0][0])).look, { done: 1, total: 15 });
  const seats = W.walk(sam(), asSam).views.find((v) => v.activity === 'seats');
  assert.deepEqual(Object.keys(seats.look.means), areaOf(j, 'vl').answers.short);
  assert.equal(seats.look.means.Compassion, VALUE_DESC.Compassion);
  assert.ok(views.length > 0);
});

// Every screen of both sessions for Sam, drawn as the player draws it, then the end. Her lines are hers, character for
// character (they are the step fixtures' lines); the lines that are not hers are in journey/wording-changes.json.
test('every screen of the Values sessions for Sam, as text, matches the record', () => {
  const { j, views } = W.walk(sam(), asSam);
  const none = { answer() {}, next() {}, back() {}, leave() {} };
  const screens = views.map((v) => nodeText(drawSession(fakeDocument(), v, none, { supportHref: '#/support/vl', now: () => 0, speak() {}, hush() {} }).node));
  const end = nodeText(drawEarned(fakeDocument(), values, areaOf(j, 'vl'), contextOf(j, 2), { copy() {}, download() {}, restart() {}, next: { id: 'gl', name: 'Goals', blurb: 'Your next three months' } }));
  matches('vl.session.sam.txt', [...screens, end].join('---\n'));
});
