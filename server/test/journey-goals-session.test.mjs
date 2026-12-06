// Goals as one session (plan 5; the sessions design, section 9): "Your next three months". Her nine steps are as they
// were (journey-goals.test.mjs and its fixtures): this file is how the player shows them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newJourney, areaOf, reduce, contextOf, blockScreens } from '../../journey/engine.mjs';
import { goals, IFTHEN } from '../../journey/content/goals.mjs';
import { DEFS } from '../../journey/areas.mjs';
import { ACTIVITY_NAMES, cardOf } from '../../journey/session.mjs';
import { captionsOf, watchTexts } from '../../journey/clip.mjs';
import { CLIPS } from '../../journey/clips/data.mjs';
import { drawSession } from '../../journey/screens/session.mjs';
import { drawEarned } from '../../journey/screens/earned.mjs';
import { nodeText } from '../../journey/text.mjs';
import { fakeDocument } from './helpers/fake-dom.mjs';
import { matches } from './helpers/journey-fixtures.mjs';
import { walker } from './helpers/area-walk.mjs';

const NOW = Date.UTC(2026, 10, 25, 1);   // 25 November 2026: three months on is 25 February 2027
const W = walker(goals, NOW);
const WHY = 'To help customers in a busy cafe, so that I can pay my own way.';
const THREE = ['Love', 'Honesty', 'Loyalty'];
const done = (answers) => ({ step: 0, hist: [], started: true, done: true, doneAt: 1, answers });
const person = () => reduce(newJourney(0), { type: 'profile', name: 'Sam', age: '18 to 25' }, DEFS, 1);
const sam = () => ({ ...person(), areas: { pp: done({ sentence: WHY }), vl: done({ coll: THREE, short: THREE, pairsFor: THREE.join('\n'), picks: ['Love', 'Love', 'Honesty'], top: THREE }) } });
const GOAL = { know: 'I have a rough idea', areas: ['Getting work'], g0pic: 'I got a job', g0hands: 'Yes', g0why: ['It moves me toward my why'], g0voice: 'Doubter',
  g0first: 'Ask at the cafe on King Street', g0when: 'Tomorrow', g0sure: 8, more: 'That’s enough for now', checkin: 'In a week' };
// On each screen, answer what it asks that these answers have.
const withAnswers = (answers) => (v, j, { answer }) => v.blocks.reduce((out, b) => (b.key && b.kind !== 'link' && b.kind !== 'text' && Object.hasOwn(answers, b.key) ? answer(out, b.key, answers[b.key])
  : b.kind === 'text' && Object.hasOwn(answers, b.key) ? answer(out, b.key, answers[b.key]) : out), j);

test('Sam goes through the session screen by screen and ends with his goal, first step and plan', () => {
  const { seen, j } = W.walk(sam(), withAnswers(GOAL));
  assert.deepEqual(seen, ['gl.start/0/watch', 'gl.start/1/one', 'gl.areas/0/few', 'gl.picture/0/one', 'gl.goal/0/build', 'gl.goal/1/one', 'gl.why/0/few',
    'gl.block/0/one', 'gl.block/1/build', 'gl.first/0/commit', 'gl.sure/0/dial', 'gl.more/0/one']);
  assert.equal(areaOf(j, 'gl').done, true);
  assert.deepEqual(goals.keep(areaOf(j, 'gl').answers).map((k) => k.text), ['Get a casual or part-time job by 25 February 2027', 'First step: Ask at the cafe on King Street (tomorrow)', IFTHEN.db]);
});

test('her nine steps are one session, and every screen names an activity the player draws', () => {
  assert.deepEqual(goals.sessions.map((s) => [s.id, s.title, s.minutes, s.leave, s.steps]), [['next', 'Your next three months', 12, 'a goal, a first step and a plan for when it gets hard', goals.steps.map((s) => s.id)]]);
  for (const step of goals.steps) for (const s of step.screens) assert.ok(ACTIVITY_NAMES.includes(s.activity), step.id + ': ' + s.activity);
  for (const v of W.walk(sam(), withAnswers(GOAL)).views) {
    const step = goals.steps.find((s) => s.id === v.stepId);
    for (const b of v.blocks) for (const n of blockScreens(b)) assert.ok(n < step.screens.length, v.stepId + ': a block on screen ' + n);
  }
  assert.deepEqual(cardOf(goals, areaOf(person(), 'gl')), { kicker: 'Goals', title: 'Your next three months', line: 'About 12 minutes. You’ll leave with a goal, a first step and a plan for when it gets hard.', button: 'Start' });
});

test('the opening: her two lines without her question, on the runway to the date; her question has the next screen', () => {
  const j = W.begin(sam()), v = W.view(j);
  assert.deepEqual([v.activity, v.opening, v.nextLabel, v.clip], ['watch', true, 'Start', 'gl']);
  assert.deepEqual(v.say, ['Today we’re working on your career goals for the next three months. Your goals are the smaller steps that connect you to your why: “' + WHY + '”.',
    'Not your whole life plan. Just what you’d like to be different with work, study or skills by around 25 February 2027.']);
  assert.deepEqual(v.look, { art: 'runway', date: '25 February 2027' });
  const q = W.view(W.next(j));
  assert.deepEqual([q.activity, q.say, q.blocks.map((b) => b.key)], ['one', ['Do you already have a goal in mind?'], ['know']]);
});

test('the clip says only what is the same for everyone: their why and the date are shown as theirs, in the pauses left for them', () => {
  const c = captionsOf(CLIPS.gl, watchTexts(W.view(W.begin(sam()))));
  assert.ok(c, 'the recording fits her lines');
  const theirs = c.beats.flatMap((b) => b.spans.filter((s) => s.theirs).map((s) => s.text));
  assert.deepEqual(theirs, [WHY.slice(0, -1), '25 February 2027'], 'the full stop of their sentence is with the marks after it');
  assert.deepEqual(c.skips, []);
  const said = c.beats.flatMap((b) => b.spans.filter((s) => !s.theirs && s.at[1] > s.at[0]).map((s) => s.text)).join(' ');
  assert.equal(said, 'Today we’re working on your career goals for the next three months. Your goals are the smaller steps that connect you to your why Not your whole life plan. Just what you’d like to be different with work, study or skills');
  for (const b of c.beats) for (const s of b.spans.filter((x) => x.theirs)) assert.ok(s.at[1] - s.at[0] > 2, 'held for ' + (s.at[1] - s.at[0]) + ' seconds');
});

test('a person with no why yet: her line ends at "your why.", and the pause kept for a why is passed over', () => {
  const v = W.view(W.begin(person()));
  assert.equal(v.say[0], 'Today we’re working on your career goals for the next three months. Your goals are the smaller steps that connect you to your why.');
  const c = captionsOf(CLIPS.gl, watchTexts(v));
  assert.deepEqual(c.beats.flatMap((b) => b.spans.filter((s) => s.theirs).map((s) => s.text)), ['25 February 2027']);
  assert.equal(c.skips.length, 1);
});

test('the goal is built on the runway, then "Is this in your hands?" has its own screen with the goal still above it', () => {
  const { j } = W.walk(sam(), withAnswers(GOAL), 'gl.goal');
  let v = W.view(j);
  assert.deepEqual([v.activity, v.blocks.map((b) => b.kind), v.canNext], ['build', ['text'], true]);
  assert.deepEqual(v.look, { art: 'runway', date: '25 February 2027', goal: 'Get a casual or part-time job by 25 February 2027', first: '' });
  assert.equal(W.view(W.answer(j, 'g0text', '  ')).canNext, false, 'a goal with no words cannot go on');
  v = W.view(W.next(j));
  assert.deepEqual([v.activity, v.screen, v.blocks.map((b) => b.kind)], ['one', 1, ['label', 'choice']]);
  assert.equal(v.look.goal, 'Get a casual or part-time job by 25 February 2027');
});

test('the voice first, then its if-then plan in a box of its own; the first step lands on the runway', () => {
  const { j } = W.walk(sam(), withAnswers(GOAL), 'gl.block');
  assert.deepEqual([W.view(j).activity, W.view(j).canNext], ['one', true], 'a voice is theirs to name or not (the owner, 6 December 2026)');
  const plan = W.view(W.next(W.answer(j, 'g0voice', 'Doubter')));
  assert.deepEqual([plan.activity, plan.blocks.map((b) => b.kind), plan.blocks[0].value], ['build', ['text', 'info'], IFTHEN.db]);
  const first = W.walk(sam(), withAnswers(GOAL), 'gl.sure');
  assert.deepEqual(W.view(first.j).look, { art: 'runway', date: '25 February 2027', goal: 'Get a casual or part-time job by 25 February 2027', first: 'Ask at the cafe on King Street' });
  assert.equal(first.views.at(-1).activity, 'commit');
});

test('a second goal goes round again from "Picture it", and its runway is its own', () => {
  const two = { ...GOAL, more: 'Add another goal' };
  const { j } = W.walk(sam(), withAnswers(two), 'gl.more');
  const again = W.next(withAnswers(two)(W.view(j), j, W));
  const v = W.view(again);
  assert.deepEqual([v.stepId, v.activity, v.opening], ['gl.picture', 'one', false]);
  assert.match(v.say[0], /\(Goal 2\)$/);
  const at = W.next(W.answer(again, 'g1pic', 'I’ve had some interviews'));
  assert.equal(W.view(at).look.goal, 'Get to at least two interviews by 25 February 2027');
});

// Every screen of the session for Sam, drawn as the player draws it, then the end. Her lines are hers, character for
// character (they are the step fixtures' lines); the lines that are not hers are in journey/wording-changes.json.
test('every screen of the Goals session for Sam, as text, matches the record', () => {
  const { j, views } = W.walk(sam(), withAnswers(GOAL));
  const none = { answer() {}, next() {}, back() {}, leave() {} };
  const screens = views.map((v) => nodeText(drawSession(fakeDocument(), v, none, { supportHref: '#/support/gl', now: () => 0, speak() {}, hush() {} }).node));
  const end = nodeText(drawEarned(fakeDocument(), goals, areaOf(j, 'gl'), contextOf(j, NOW), { copy() {}, download() {}, restart() {}, next: { id: 'st', name: 'Strengths', blurb: 'What you can do' } }));
  matches('gl.session.sam.txt', [...screens, end].join('---\n'));
});
