// Answers that change the route (the owner's decision of 6 December 2026, after the independent review of that day).
// Her trial carries on from each of these as if "Yes" had been chosen; here the answer does what it says. No wording
// is changed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { areaOf, reduce, newJourney } from '../../journey/engine.mjs';
import { purposeSentence } from '../../journey/content/purpose.mjs';
import { goals } from '../../journey/content/goals.mjs';
import { DEFS } from '../../journey/areas.mjs';
import { SAM, NOT_SURE, view, answer, onward, sessionWalk } from './helpers/session-walk.mjs';
import { walker } from './helpers/area-walk.mjs';

const at = (j) => view(j).stepId + '/' + view(j).screen;

test('someone who answered "I’m not sure" four times is not shown an empty "What I’m noticing"', () => {
  const { seen } = sessionWalk(NOT_SURE);
  assert.equal(seen.some((s) => s.startsWith('pp.noticing')), false);
  assert.ok(seen.indexOf('pp.sentence/0/build') === seen.indexOf('pp.comefor/0/few') + 1, 'the sentence comes straight after');
  assert.ok(sessionWalk(SAM).seen.includes('pp.noticing/0/reveal'), 'someone with answers to play back still sees it');
  const one = sessionWalk({ ...NOT_SURE, help: ['Animals'], noticing: 'Yes, that’s me' });
  assert.ok(one.seen.includes('pp.noticing/0/reveal'), 'one real answer is enough');
});

test('"Mostly, let me change one thing" goes back to the reasons, as "Not really" does', () => {
  for (const said of ['Mostly, let me change one thing', 'Not really']) {
    const j = onward(answer(sessionWalk(SAM, 'pp.noticing').j, 'noticing', said));
    assert.equal(at(j), 'pp.reasons/0', said);
  }
  assert.equal(at(onward(answer(sessionWalk(SAM, 'pp.noticing').j, 'noticing', 'Yes, that’s me'))), 'pp.sentence/0');
});

test('"No, let me change it" goes back to the boxes of the sentence and asks again', () => {
  let j = onward(sessionWalk({ ...SAM, tests: undefined }, 'pp.spoke').j);   // on "Read it back"
  for (let n = 0; n < 3 && at(j) !== 'pp.sentence/1'; n += 1) j = onward(j);
  assert.equal(at(j), 'pp.sentence/1');
  j = onward(answer(j, 'tests', 'No, let me change it'));
  assert.equal(at(j), 'pp.sentence/0');
  assert.equal(areaOf(j, 'pp').answers.tests, undefined, 'the question is open again');
  assert.equal(areaOf(j, 'pp').answers.doWhat, SAM.doWhat, 'what they wrote is kept');
  j = onward(answer(onward(j), 'tests', 'Mostly'));
  assert.equal(at(j), 'pp.spoke/0');
});

test('a sentence that starts with "I" keeps its capital', () => {
  assert.equal(purposeSentence({ doWhat: 'I want my own money', why: 'I can pay my own way' }), 'To I want my own money, so that I can pay my own way.');
  assert.equal(purposeSentence({ doWhat: 'I’d like to help', why: 'x' }), 'To I’d like to help, so that x.');
  assert.equal(purposeSentence({ doWhat: 'Improve things', why: 'x' }), 'To improve things, so that x.');
});

const NOW = Date.UTC(2026, 10, 25, 1);
const W = walker(goals, NOW);
const person = () => reduce(newJourney(0), { type: 'profile', name: 'Sam', age: '18 to 25' }, DEFS, 1);
const GOAL = { know: 'I have a rough idea', areas: ['Getting work'], g0pic: 'I got a job', g0hands: 'Yes', g0why: ['It’ll make my life easier'], g0voice: 'Doubter',
  g0first: 'Ask at the cafe', g0when: 'Tomorrow', g0sure: 8, more: 'That’s enough for now', checkin: 'In a week' };
const fill = (answers) => (v, j, { answer: put }) => v.blocks.reduce((out, b) => (b.key && b.kind !== 'link' && Object.hasOwn(answers, b.key) ? put(out, b.key, answers[b.key]) : out), j);

test('a goal that is not in their hands goes back to the goal box once, then on', () => {
  for (const hands of ['Partly', 'No, it depends on others']) {
    const { seen, j } = W.walk(person(), fill({ ...GOAL, g0hands: hands }));
    const from = seen.indexOf('gl.goal/0/build');
    assert.deepEqual(seen.slice(from, from + 5), ['gl.goal/0/build', 'gl.goal/1/one', 'gl.goal/0/build', 'gl.goal/1/one', 'gl.why/0/few'], hands);
    assert.equal(areaOf(j, 'gl').done, true);
  }
  const yes = W.walk(person(), fill(GOAL)).seen;
  assert.deepEqual(yes.slice(yes.indexOf('gl.goal/0/build'), yes.indexOf('gl.goal/0/build') + 3), ['gl.goal/0/build', 'gl.goal/1/one', 'gl.why/0/few']);
});

test('Goals can be finished without naming a voice: Stretches has not asked about voices yet', () => {
  const { g0voice, ...rest } = GOAL;
  const { seen, j } = W.walk(person(), fill(rest));
  assert.ok(seen.includes('gl.block/0/one'));
  assert.equal(areaOf(j, 'gl').done, true);
  assert.equal(areaOf(j, 'gl').answers.g0ifthen, undefined, 'no plan is written for a voice they did not choose');
});
