// A session (journey/session.mjs): her steps shown screen by screen. Purpose is the first area drawn this way (plan 4):
// one session, "Your why", about 12 minutes, an activity on every screen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newJourney, areaOf, reduce, contextOf } from '../../journey/engine.mjs';
import { purpose } from '../../journey/content/purpose.mjs';
import { values } from '../../journey/content/values.mjs';
import { DEFS } from '../../journey/areas.mjs';
import { viewScreen, speechOf, cardOf } from '../../journey/session.mjs';

// The same two people as journey-purpose.test.mjs.
const SAM = {
  know: 'I have a rough idea', reasons: ['My own money, paying my own way', 'Helping my family'], top: 'My own money, paying my own way',
  energy: ['Helping someone with a problem'], drains: [], help: ['Customers and the public'], comefor: ['Cheering them up', 'Staying calm in a crisis'],
  noticing: 'Yes, that’s me', doWhat: 'help customers in a busy cafe', whom: '', why: 'I can pay my own way', tests: 'Yes',
  spoke: 'None, it felt fine', test: 'Not right now',
};
const NOT_SURE = {
  know: 'What does that mean?', reasons: ['I’m not sure'], energy: ['I’m not sure'], help: ['I’m not sure'], comefor: ['I’m not sure'],
  noticing: 'Mostly, let me change one thing', doWhat: 'Make things', whom: 'my family', why: 'I can learn.', tests: 'Mostly',
  spoke: 'Doubter', test: 'Tell someone you trust your sentence and ask what they think',
};
const HOLDS = ['Your why', 'Your why right now', 'What gives you energy', 'Who you’d like to help', 'What people come to you for',
  'What I’m noticing', 'Your purpose in a sentence', 'What spoke up', 'Test it in real life'];
const NEXT = { type: 'next', area: 'pp', screens: true };

const begun = () => reduce(reduce(newJourney(0), { type: 'profile', name: 'Sam', age: '18 to 25' }, DEFS, 1), { type: 'start', area: 'pp' }, DEFS, 1);
const view = (j) => viewScreen(purpose, areaOf(j, 'pp'), contextOf(j, 2));
// Through the session as a person would: on each screen, answer what it asks that these answers have, then Next.
// Stops before the step `until`, or when the area is done. views: each screen as shown once its answers are in.
function sessionWalk(answers, until = null) {
  let j = begun();
  const seen = [], views = [];
  for (let turn = 0; turn < 40 && !areaOf(j, 'pp').done; turn += 1) {
    if (view(j).stepId === until) break;
    for (const b of view(j).blocks) {
      if (b.key && b.kind !== 'starters' && Object.hasOwn(answers, b.key)) j = reduce(j, { type: 'answer', area: 'pp', key: b.key, value: answers[b.key] }, DEFS, 2);
    }
    const v = view(j);
    views.push(v);
    seen.push(v.stepId + '/' + v.screen + '/' + v.activity);
    j = reduce(j, NEXT, DEFS, 3);
  }
  return { j, seen, views };
}

test('Sam goes through the session screen by screen', () => {
  const { seen, j } = sessionWalk(SAM);
  assert.deepEqual(seen, ['pp.know/0/watch', 'pp.know/1/one', 'pp.reasons/0/few', 'pp.reasons/1/podium', 'pp.energy/0/few',
    'pp.energy/1/few', 'pp.help/0/few', 'pp.comefor/0/few', 'pp.noticing/0/reveal', 'pp.sentence/0/build', 'pp.sentence/1/one',
    'pp.spoke/0/one', 'pp.test/0/commit']);
  assert.equal(areaOf(j, 'pp').done, true);
  assert.equal(areaOf(j, 'pp').answers.sentence, 'To help customers in a busy cafe, so that I can pay my own way.');
});

test('not sure of any reason passes over the podium', () => {
  const { seen, j } = sessionWalk(NOT_SURE);
  assert.ok(seen.includes('pp.reasons/0/few'));
  assert.ok(!seen.includes('pp.reasons/1/podium'), seen.join(' '));
  assert.equal(areaOf(j, 'pp').done, true);
});

test('Not really on the reveal goes back to the reasons screen', () => {
  let { j } = sessionWalk(SAM, 'pp.noticing');
  assert.equal(view(j).stepId, 'pp.noticing');
  j = reduce(reduce(j, { type: 'answer', area: 'pp', key: 'noticing', value: 'Not really' }, DEFS, 4), NEXT, DEFS, 5);
  assert.equal(view(j).stepId, 'pp.reasons');
  assert.equal(view(j).screen, 0);
});

test('the opening screen carries the session and her two opening lines; the next has her question and the choice', () => {
  const opening = view(begun());
  assert.equal(opening.opening, true);
  assert.equal(opening.activity, 'watch');
  assert.deepEqual(opening.blocks, []);
  assert.equal(opening.nextLabel, 'Start');
  assert.equal(opening.canNext, true);
  assert.deepEqual(opening.say, ['Today we’re working on your purpose: why you want to work right now. It comes first, because your why is what keeps you going when things get hard.',
    'Lots of people your age don’t know theirs yet, and that’s completely normal. Four short questions, then we’ll put it into one sentence.']);
  assert.deepEqual(opening.session, { id: 'why', title: 'Your why', minutes: 12, leave: 'your purpose in one sentence', part: 1, parts: 9, holds: HOLDS });
  const question = view(reduce(begun(), NEXT, DEFS, 3));
  assert.equal(question.opening, false);
  assert.equal(question.activity, 'one');
  assert.deepEqual(question.say, ['Do you already know why you want to work?']);
  assert.deepEqual(question.blocks.map((b) => b.kind), ['choice']);
  assert.equal(question.canNext, false, 'the question waits for an answer');
  assert.deepEqual([question.first, question.last], [false, true]);
});

test('her why is on the first screen of a step only', () => {
  let { j } = sessionWalk(SAM, 'pp.reasons');
  assert.equal(view(j).why, 'Your reasons for working today are real and they matter. They’re the heart of your purpose for now.');
  j = reduce(reduce(j, { type: 'answer', area: 'pp', key: 'reasons', value: SAM.reasons }, DEFS, 4), NEXT, DEFS, 5);
  assert.equal(view(j).activity, 'podium');
  assert.equal(view(j).why, null);
  assert.deepEqual(view(j).say, [], 'her line is on the first screen; the podium asks with her label');
  assert.deepEqual(view(j).blocks.map((b) => b.text || b.key), ['Which matters most right now?', 'top']);
});

test('the last screen of the last step says Finish; the others say Next', () => {
  const { views } = sessionWalk(SAM);
  assert.equal(views.at(-1).stepId, 'pp.test');
  assert.equal(views.at(-1).nextLabel, 'Finish');
  assert.deepEqual([...new Set(views.slice(1, -1).map((v) => v.nextLabel))], ['Next']);
});

test('speechOf reads the title, her lines, her labels and the options', () => {
  const question = view(reduce(begun(), NEXT, DEFS, 3));
  assert.equal(speechOf(question), 'Your why\nDo you already know why you want to work?\nYes, I know it\nI have a rough idea\nNot yet\nWhat does that mean?');
  let { j } = sessionWalk(SAM, 'pp.reasons');
  j = reduce(reduce(j, { type: 'answer', area: 'pp', key: 'reasons', value: SAM.reasons }, DEFS, 4), NEXT, DEFS, 5);
  assert.equal(speechOf(view(j)), 'Your why right now\nWhich matters most right now?\nMy own money, paying my own way\nHelping my family');
});

test('cardOf: Start before Purpose begins, Carry on once it has, nothing once it is done or for an area without sessions', () => {
  const fresh = reduce(newJourney(0), { type: 'profile', name: 'Sam', age: '18 to 25' }, DEFS, 1);
  assert.deepEqual(cardOf(purpose, areaOf(fresh, 'pp')),
    { kicker: 'Purpose', title: 'Your why', line: 'About 12 minutes. You’ll leave with your purpose in one sentence.', button: 'Start' });
  assert.deepEqual(cardOf(purpose, areaOf(reduce(begun(), NEXT, DEFS, 3), 'pp')),
    { kicker: 'Purpose', title: 'Your why', line: 'Carry on where you left off. Your answers are kept.', button: 'Carry on' });
  assert.equal(cardOf(purpose, areaOf(sessionWalk(SAM).j, 'pp')), null);
  assert.equal(cardOf(values, areaOf(fresh, 'vl')), null);
});
