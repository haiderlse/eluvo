// The Goals area (journey/content/goals.mjs, journey/dates.mjs): her nine steps as data, in the wording of the trial
// (version 1794966428-ef0b, lines 783 to 842), with one to three goals walked through the same steps in a loop. The two
// fixture files were read line by line against the trial on 2026-11-25; a change to them is a change to her wording.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { goals, goalList, IFTHEN, GOAL_AREAS } from '../../journey/content/goals.mjs';
import { inThreeMonths, daysOn, longDate } from '../../journey/dates.mjs';
import { VOICE_ORDER } from '../../journey/content/voices.mjs';
import { newJourney, areaOf, reduce, viewStep, contextOf, statusOf } from '../../journey/engine.mjs';
import { areaText } from '../../journey/text.mjs';
import { DEFS } from '../../journey/areas.mjs';
import { matches } from './helpers/journey-fixtures.mjs';

const TRIAL = new URL('../../docs/journey/source/trial-1794966428-ef0b.html', import.meta.url);
const day = (y, m, d) => new Date(y, m - 1, d, 12).getTime();
const NOW = day(2026, 11, 25);
const R = (j, action) => reduce(j, { area: 'gl', ...action }, DEFS, NOW);
const A = (j, key, value) => R(j, { type: 'answer', key, value });
const N = (j) => R(j, { type: 'next' });
const B = (j) => R(j, { type: 'back' });
const ga = (j) => areaOf(j, 'gl');
const see = (j) => viewStep(goals, ga(j), contextOf(j, NOW));
const begin = () => reduce(newJourney(0), { type: 'profile', name: 'Sam', age: '18 to 25' }, DEFS, 1);
const done = (answers) => ({ step: 0, hist: [], started: true, done: true, doneAt: 1, answers });
const THREE = ['Love', 'Honesty', 'Loyalty'];
// Sam has a purpose sentence and a top three.
const withBoth = () => ({ ...begin(), areas: {
  pp: done({ sentence: 'To help customers in a busy cafe, so that I can pay my own way.' }),
  vl: done({ coll: THREE, short: THREE, pairsFor: THREE.join('\n'), picks: ['Love', 'Love', 'Honesty'], top: THREE }) } });

// From the start to "Picture it" for the first goal.
const toPicture = (j, areas = ['Getting work']) => N(A(N(A(j, 'know', 'I have a rough idea')), 'areas', areas));
// One goal, from "Picture it" to "Another goal?".
function oneGoal(j, n, g) {
  let out = j;
  if (g.area) out = A(out, 'g' + n + 'area', g.area);
  out = N(A(out, 'g' + n + 'pic', g.pic));
  if (g.text) out = A(out, 'g' + n + 'text', g.text);
  out = N(A(out, 'g' + n + 'hands', g.hands || 'Yes'));
  out = N(A(out, 'g' + n + 'why', g.why || ['It’ll make my life easier']));
  out = N(A(out, 'g' + n + 'voice', g.voice || 'Doubter'));
  out = N(A(A(out, 'g' + n + 'first', g.first || 'Ask at the cafe on King Street'), 'g' + n + 'when', g.when || 'Tomorrow'));
  return N(A(out, 'g' + n + 'sure', g.sure || 8));
}
const finish = (j, checkin = 'In a week', more = 'That’s enough for now') => N(A(ga(j).answers.count >= 3 ? j : A(j, 'more', more), 'checkin', checkin));
const samWalk = () => finish(oneGoal(toPicture(withBoth()), 0, { pic: 'I got a job', why: ['It moves me toward my why', 'It fits my values (Love, Honesty, Loyalty)'] }));
function threeGoals() {
  let j = oneGoal(toPicture(begin(), ['Study and training', 'Getting to work']), 0, { area: 'Study and training', pic: 'I got a ticket', hands: 'Partly', why: ['Someone else wants me to'], voice: 'Snooze Button', sure: 5 });
  j = oneGoal(N(A(A(j, 'more', 'Add another goal'), 'checkin', 'In a month')), 1, { area: 'Getting to work', pic: 'I have my learner licence', voice: 'Over-thinker', when: 'This week' });
  j = oneGoal(N(A(j, 'more', 'Add another goal')), 2, { area: 'Getting to work', pic: 'my own picture', text: 'Catch the 7:10 bus every day for a week', hands: 'No, it depends on others', why: ['I’m not sure'], voice: 'Alarm Bell', when: 'Today', sure: 9 });
  return j;   // at "Another goal?", with three
}

test('Goals has her nine steps, in her order, with her titles and times', () => {
  assert.equal(goals.id, 'gl');
  assert.equal(goals.title, 'Goals');
  assert.deepEqual(goals.steps.map((s) => [s.id, s.title, s.time]), [
    ['gl.start', 'Your goals for three months', 'about 2 minutes'],
    ['gl.areas', 'Pick your areas', 'about 2 minutes'],
    ['gl.picture', 'Picture it', 'about 2 minutes'],
    ['gl.goal', 'Your goal', 'about 3 minutes'],
    ['gl.why', 'Why it matters', 'about 1 minute'],
    ['gl.block', 'What might get in the way', 'about 2 minutes'],
    ['gl.first', 'Your first step', 'about 2 minutes'],
    ['gl.sure', 'How sure are you?', 'about 1 minute'],
    ['gl.more', 'Another goal?', 'about 1 minute'],
  ]);
  assert.equal(DEFS.gl, goals);
});

test('her six areas, and her seven if-then plans, are the trial\'s', () => {
  assert.deepEqual(Object.keys(GOAL_AREAS), ['Getting work', 'Study and training', 'Skills for work', 'Finding my direction', 'Getting work-ready', 'Getting to work']);
  assert.deepEqual(Object.values(GOAL_AREAS).map((x) => x.length), [3, 3, 3, 3, 3, 2]);
  assert.deepEqual(Object.keys(IFTHEN), VOICE_ORDER);
  if (!fs.existsSync(TRIAL)) return;   // her copy is not in the repository until she agrees
  const lines = fs.readFileSync(TRIAL, 'utf8').split('\n');
  const areas = lines.slice(783, 791).join('\n').replace(/^const AREAS6 = /, '').replace(/;\s*$/, '').replaceAll("'", '"').replace(/,\s*\}/, '}');
  assert.deepEqual(JSON.parse(JSON.stringify(GOAL_AREAS)), JSON.parse(areas));
  for (const k of VOICE_ORDER) assert.ok(lines.slice(621, 631).includes('  ' + k + ": '" + IFTHEN[k] + "',"), k);
});

test('inThreeMonths: 25 November 2026 gives 25 February 2027; 30 November 2026 gives 28 February 2027; 30 November 2027 gives 29 February 2028', () => {
  assert.equal(inThreeMonths(day(2026, 11, 25)), '25 February 2027');
  assert.equal(inThreeMonths(day(2026, 11, 30)), '28 February 2027');
  assert.equal(inThreeMonths(day(2027, 11, 30)), '29 February 2028');
  assert.equal(inThreeMonths(day(2026, 1, 31)), '30 April 2026');
  assert.equal(inThreeMonths(day(2026, 10, 1)), '1 January 2027');
  assert.equal(inThreeMonths(undefined), '', 'no time, no date');
  assert.equal(longDate(day(2026, 11, 25)), '25 November 2026');
  assert.equal(longDate('soon'), '');
});

test('daysOn is the same time of day, that many days on', () => {
  const at = new Date(2026, 10, 25, 9, 30).getTime();
  const on = new Date(daysOn(at, 7));
  assert.deepEqual([on.getFullYear(), on.getMonth(), on.getDate(), on.getHours(), on.getMinutes()], [2026, 11, 2, 9, 30]);
  assert.equal(new Date(daysOn(at, 30)).getDate(), 25);
});

test('every screen for Sam (one goal, with a purpose and values) matches gl.sam.txt', () => {
  const j = samWalk();
  assert.equal(statusOf(j, 'gl'), 'done');
  matches('gl.sam.txt', areaText(goals, { name: 'Sam', now: NOW, answers: ga(j).answers, areas: contextOf(j, NOW).areas }));
});

test('every screen for a person with three goals and no purpose or values matches gl.three.txt', () => {
  const j = N(A(threeGoals(), 'checkin', 'I’ll come back when I’m ready'));
  assert.equal(statusOf(j, 'gl'), 'done');
  matches('gl.three.txt', areaText(goals, { name: 'Sam', now: NOW, answers: ga(j).answers }));
});

test('the opening says their why when they have one, and the date three months on', () => {
  assert.deepEqual(see(withBoth()).say, [
    'Today we’re working on your career goals for the next three months. Your goals are the smaller steps that connect you to your why: “To help customers in a busy cafe, so that I can pay my own way.”.',
    'Not your whole life plan. Just what you’d like to be different with work, study or skills by around 25 February 2027. Do you already have a goal in mind?']);
  assert.equal(see(begin()).say[0], 'Today we’re working on your career goals for the next three months. Your goals are the smaller steps that connect you to your why.');
});

test('one area: no choice between areas; two: a choice first, and the pictures follow it', () => {
  const one = toPicture(begin());
  assert.deepEqual(see(one).blocks.map((b) => b.kind), ['label', 'chips']);
  assert.deepEqual([see(one).blocks[0].text, see(one).blocks[1].options, see(one).blocks[1].single], ['Getting work', ['I got a job', 'I’m getting more shifts', 'I’ve had some interviews'], true]);
  let two = toPicture(begin(), ['Study and training', 'Getting to work']);
  assert.deepEqual(see(two).blocks.map((b) => b.kind), ['choice', 'label', 'chips']);
  assert.equal(see(two).blocks[1].text, 'Study and training', 'the first one picked, to begin with');
  two = A(A(two, 'g0pic', 'I got a ticket'), 'g0area', 'Getting to work');
  assert.deepEqual(see(two).blocks[2].options, ['I have my learner licence', 'I know how I’ll get to work']);
  assert.equal(ga(two).answers.g0pic, null, 'a picture from the other area is let go');
  assert.equal(see(two).say[0], 'Imagine it’s 25 February 2027 and you’re pleased with how things went. What happened?');
});

test('the goal starts as her second phrase and the date, and a later change of picture does not write over what they typed', () => {
  let j = N(A(toPicture(begin()), 'g0pic', 'I got a job'));
  assert.equal(ga(j).answers.g0text, 'Get a casual or part-time job by 25 February 2027');
  // not touched yet: a new picture gives a new start
  j = N(A(B(j), 'g0pic', 'I’ve had some interviews'));
  assert.equal(ga(j).answers.g0text, 'Get to at least two interviews by 25 February 2027');
  // typed over: it is theirs now
  j = N(A(B(A(j, 'g0text', 'Hand out ten resumes')), 'g0pic', 'I got a job'));
  assert.equal(ga(j).answers.g0text, 'Hand out ten resumes');
  const own = N(A(toPicture(begin()), 'g0pic', 'I moved out'));
  assert.equal(ga(own).answers.g0text, 'I moved out by 25 February 2027', 'their own picture is used as it is');
});

test('"Partly" and "No, it depends on others" show her note on reshaping; "Yes" does not', () => {
  const j = N(A(toPicture(begin()), 'g0pic', 'I got a job'));
  const notes = (hands) => see(A(j, 'g0hands', hands)).blocks.filter((b) => b.kind === 'info').map((b) => b.text);
  assert.deepEqual(notes('Yes'), []);
  assert.equal(notes('Partly').length, 1);
  assert.match(notes('No, it depends on others')[0], /^Let’s reshape it\. For example, “Get a job” depends on employers/);
  assert.equal(see(A(j, 'g0hands', 'Partly')).canNext, true);
  assert.equal(see(A(A(j, 'g0hands', 'Partly'), 'g0text', '   ')).canNext, false);
});

test('why it matters offers their why and their values only when they have them', () => {
  const at = (j) => see(N(A(N(A(toPicture(j), 'g0pic', 'I got a job')), 'g0hands', 'Yes'))).blocks[0];
  assert.deepEqual(at(withBoth()).options, ['It moves me toward my why', 'It fits my values (Love, Honesty, Loyalty)', 'It’ll make my life easier', 'Someone else wants me to']);
  assert.deepEqual(at(begin()).options, ['It’ll make my life easier', 'Someone else wants me to']);
  assert.equal(at(begin()).notSure, true);
});

test('choosing a voice writes its if-then plan into the box', () => {
  let j = N(A(N(A(N(A(toPicture(begin()), 'g0pic', 'I got a job')), 'g0hands', 'Yes')), 'g0why', ['It’ll make my life easier']));
  assert.deepEqual(see(j).blocks.map((b) => b.kind), ['choice', 'info']);
  assert.equal(see(j).blocks[0].options.length, 7);
  j = A(j, 'g0voice', 'Doubter');
  assert.equal(ga(j).answers.g0ifthen, 'If I think I’m not good enough, then I’ll read my SER examples.');
  const box = see(j).blocks[1];
  assert.deepEqual([box.kind, box.label, box.multi, box.hint, box.value], ['text', 'Your if-then plan', true, 'If-then plans make it much more likely you’ll follow through.', IFTHEN.db]);
  j = A(A(j, 'g0ifthen', 'mine'), 'g0voice', 'Overwhelmed');
  assert.equal(ga(j).answers.g0ifthen, IFTHEN.ov, 'as her trial does: a new voice brings its own plan');
});

test('under 7, "Make it smaller" goes to the goal\'s wording and Back returns to the scale', () => {
  let j = oneGoal(toPicture(begin()), 0, { pic: 'I got a job' });
  j = A(B(j), 'g0sure', 7);
  assert.deepEqual(see(j).blocks.map((b) => b.kind), ['scale']);
  j = A(j, 'g0sure', 6);
  assert.deepEqual(see(j).blocks.map((b) => [b.kind, b.text || b.label]), [['scale', undefined], ['info', 'Under 7 often means the goal is a bit big. Want to make it smaller?'], ['link', 'Make it smaller']]);
  const smaller = R(j, { type: 'jump', to: 'gl.goal' });
  assert.equal(see(smaller).stepId, 'gl.goal');
  assert.equal(see(smaller).blocks[0].value, 'Get a casual or part-time job by 25 February 2027', 'what they wrote is still there');
  assert.equal(see(B(smaller)).stepId, 'gl.sure');
});

test('"Add another goal" opens a second goal at "Picture it" and the first keeps its answers', () => {
  const first = oneGoal(toPicture(begin()), 0, { pic: 'I got a job' });
  assert.deepEqual([see(first).stepId, see(first).nextLabel], ['gl.more', 'Finish']);
  const asked = A(A(first, 'more', 'Add another goal'), 'checkin', 'In a week');
  assert.equal(see(asked).nextLabel, 'Next');
  const second = N(asked);
  assert.equal(see(second).stepId, 'gl.picture');
  assert.equal(see(second).say[0], 'Imagine it’s 25 February 2027 and you’re pleased with how things went. What happened? (Goal 2)');
  assert.deepEqual([ga(second).answers.gi, ga(second).answers.count, ga(second).answers.more], [1, 2, null]);
  assert.equal(see(second).blocks.at(-1).value, undefined, 'the second goal starts empty');
  assert.equal(ga(second).answers.g0text, 'Get a casual or part-time job by 25 February 2027');
  assert.equal(ga(second).done, false);
  assert.equal(goalList(ga(second).answers).length, 1);
});

// Review focus 3: the goal loop.
test('Back from the second goal\'s first screen returns to "Another goal?" for the first, and "That’s enough for now" then finishes with one goal', () => {
  const second = N(A(A(oneGoal(toPicture(begin()), 0, { pic: 'I got a job', sure: 9 }), 'more', 'Add another goal'), 'checkin', 'In a week'));
  const back = B(second);
  assert.equal(see(back).stepId, 'gl.more');
  assert.deepEqual([ga(back).answers.gi, ga(back).answers.count], [0, 1]);
  assert.equal(see(B(back)).blocks[0].value, 9, 'Back again is the first goal\'s scale, with its answer');
  const end = N(A(back, 'more', 'That’s enough for now'));
  assert.equal(ga(end).done, true);
  assert.deepEqual(goalList(ga(end).answers).map((g) => g.text), ['Get a casual or part-time job by 25 February 2027']);
  // a second goal already begun is kept, and Back still returns to the first goal
  const begun = B(A(second, 'g1pic', 'I’m getting more shifts'));
  assert.deepEqual([ga(begun).answers.gi, ga(begun).answers.count], [0, 2]);
  assert.equal(see(N(A(begun, 'more', 'Add another goal'))).blocks.at(-1).value, 'I’m getting more shifts', 'and going on opens that same second goal, not a third');
});

test('a fourth goal cannot be added: by the choice, by Back and forth, or by two Next actions in a row', () => {
  const three = threeGoals();
  assert.equal(ga(three).answers.count, 3);
  assert.deepEqual(see(three).blocks.map((b) => [b.kind, b.text || b.key]), [['info', 'That’s three goals, the most we suggest.'], ['label', 'When would you like me to check in?'], ['choice', 'checkin']]);
  const forced = A(three, 'more', 'Add another goal');
  assert.equal(see(forced).nextLabel, 'Finish');
  const end = N(forced);
  assert.equal(ga(end).done, true);
  assert.equal(ga(end).answers.count, 3);
  assert.equal(goalList(ga(end).answers).length, 3);
  // back and forth at the third goal's start
  let j = oneGoal(toPicture(begin()), 0, { pic: 'I got a job' });
  j = oneGoal(N(A(A(j, 'more', 'Add another goal'), 'checkin', 'In a week')), 1, { pic: 'I’m getting more shifts' });
  for (let i = 0; i < 5; i += 1) j = B(N(A(j, 'more', 'Add another goal')));
  assert.deepEqual([ga(j).answers.count, ga(j).answers.gi], [2, 1]);
  // two Next actions in a row
  const twice = N(N(A(j, 'more', 'Add another goal')));
  assert.deepEqual([ga(twice).answers.count, ga(twice).answers.gi, see(twice).stepId], [3, 2, 'gl.picture']);
  assert.ok(!Object.keys(ga(twice).answers).some((k) => k.startsWith('g3')));
});

// Review focus 1.
test('unpicking a goal\'s area moves the goal to the area still picked', () => {
  let j = toPicture(begin(), ['Study and training', 'Getting to work']);
  j = A(j, 'g0area', 'Getting to work');
  j = A(R(j, { type: 'goto', step: 1 }), 'areas', ['Study and training']);
  j = N(j);
  assert.equal(ga(j).answers.g0area, 'Study and training');
  assert.deepEqual(see(j).blocks.map((b) => b.kind), ['label', 'chips']);
  assert.equal(see(j).blocks[0].text, 'Study and training');
});

test('the check-in is set 7, 14 or 30 days on, or to nothing', () => {
  const at = (checkin) => ga(finish(oneGoal(toPicture(begin()), 0, { pic: 'I got a job' }), checkin)).answers.checkinAt;
  assert.deepEqual([at('In a week'), at('In two weeks'), at('In a month'), at('I’ll come back when I’m ready')], [daysOn(NOW, 7), daysOn(NOW, 14), daysOn(NOW, 30), null]);
});

test('the closing line for "I’ll come back when I’m ready" is the recorded one, and the other three are hers', () => {
  const line = (checkin) => goals.doneLine({ checkin });
  assert.equal(line('In a week'), 'I’ll check in in a week. Your goals become your Roadmap later.');
  assert.equal(line('In two weeks'), 'I’ll check in in two weeks. Your goals become your Roadmap later.');
  assert.equal(line('In a month'), 'I’ll check in in a month. Your goals become your Roadmap later.');
  assert.equal(line('I’ll come back when I’m ready'), 'Come back when you’re ready. Your goals become your Roadmap later.');
  assert.equal(goals.doneTitle({}), 'Your goals are set.');
  const changes = JSON.parse(fs.readFileSync(new URL('../../journey/wording-changes.json', import.meta.url), 'utf8'));
  assert.ok(changes.some((c) => c.id === 'gl.done.line.ready' && c.now === line('I’ll come back when I’m ready')));
});

test('going through it again starts at the first goal, and "Add another goal" walks on to the goal that is already there', () => {
  const end = N(A(threeGoals(), 'checkin', 'In a week'));
  let j = R(end, { type: 'restart' });
  assert.equal(ga(j).answers.gi, 0);
  j = R(j, { type: 'goto', step: 8 });
  assert.deepEqual(see(j).blocks[0].kind, 'choice', 'with later goals to look at, the choice is offered');
  j = N(A(j, 'more', 'Add another goal'));
  assert.deepEqual([see(j).stepId, ga(j).answers.gi, ga(j).answers.count], ['gl.picture', 1, 3]);
});

test('the area walks from start to done, and the map row reads the goal', () => {
  const j = samWalk();
  const a = ga(j).answers;
  assert.equal(ga(j).done, true);
  assert.equal(goals.summary(a, true), 'Get a casual or part-time job by 25 February 2027');
  assert.equal(goals.summary(a, false), '');
  assert.deepEqual(goals.keep(a).map((k) => [k.kind, k.text]), [
    ['strong', 'Get a casual or part-time job by 25 February 2027'], ['small', 'First step: Ask at the cafe on King Street (tomorrow)'], ['small', 'If I think I’m not good enough, then I’ll read my SER examples.']]);
  assert.deepEqual(goalList(a), [{ area: 'Getting work', pic: 'I got a job', text: 'Get a casual or part-time job by 25 February 2027', hands: 'Yes', why: ['It moves me toward my why', 'It fits my values (Love, Honesty, Loyalty)'],
    voice: 'Doubter', ifthen: IFTHEN.db, first: 'Ask at the cafe on King Street', when: 'Tomorrow', sure: 8 }]);
  assert.equal(goals.summary(ga(N(A(threeGoals(), 'checkin', 'In a week'))).answers, true).split(' • ').length, 3);
});

// The phone's own Back button moves by address (a goto), not by the page's Back.
test('the phone\'s Back from a new goal\'s first screen to "Another goal?" also returns to the goal before it', () => {
  const second = N(A(A(oneGoal(toPicture(begin()), 0, { pic: 'I got a job' }), 'more', 'Add another goal'), 'checkin', 'In a week'));
  const back = R(second, { type: 'goto', step: 8 });
  assert.deepEqual([see(back).stepId, ga(back).answers.gi, ga(back).answers.count], ['gl.more', 0, 1]);
  const end = N(A(back, 'more', 'That’s enough for now'));
  assert.equal(ga(end).done, true);
  assert.equal(goalList(ga(end).answers).length, 1);
});

// ---------- from the review of plan 2, 2026-11-25 ----------
test('an area swapped on "Pick your areas" lets go of the old area\'s picture, and the goal starts again from the new one', () => {
  let j = N(A(toPicture(begin()), 'g0pic', 'I got a job'));
  assert.equal(ga(j).answers.g0text, 'Get a casual or part-time job by 25 February 2027');
  j = N(A(B(B(j)), 'areas', ['Getting to work']));
  assert.equal(see(j).stepId, 'gl.picture');
  assert.deepEqual(see(j).blocks.map((b) => [b.kind, b.text || b.options]), [['label', 'Getting to work'], ['chips', ['I have my learner licence', 'I know how I’ll get to work']]]);
  assert.equal(see(j).blocks[1].value, null);
  assert.equal(see(j).canNext, false);
  j = N(A(j, 'g0pic', 'I have my learner licence'));
  assert.equal(ga(j).answers.g0text, 'Get my learner licence by 25 February 2027');
  // a picture they typed themselves belongs to no area, and stays
  let own = N(A(toPicture(begin()), 'g0pic', 'I moved out'));
  own = N(A(B(B(own)), 'areas', ['Getting to work']));
  assert.equal(see(own).blocks[1].value, 'I moved out');
});

test('the phone\'s Back twice from the second goal\'s second screen reaches "Another goal?" for the first goal, and Back from there is the first goal', () => {
  let j = N(A(A(oneGoal(toPicture(begin()), 0, { pic: 'I got a job', sure: 9 }), 'more', 'Add another goal'), 'checkin', 'In a week'));
  j = N(A(j, 'g1pic', 'I’m getting more shifts'));
  assert.deepEqual([see(j).stepId, ga(j).answers.gi], ['gl.goal', 1]);
  j = R(j, { type: 'goto', step: 2 });
  assert.equal(see(j).say[0].endsWith('(Goal 2)'), true);
  j = R(j, { type: 'goto', step: 8 });
  assert.deepEqual([see(j).stepId, ga(j).answers.gi, ga(j).answers.count], ['gl.more', 0, 2]);
  j = B(j);
  assert.deepEqual([see(j).stepId, see(j).blocks[0].value], ['gl.sure', 9]);
  assert.equal(see(B(B(B(B(B(j)))))).stepId, 'gl.picture');
  assert.equal(see(B(B(B(B(B(j)))))).say[0].includes('(Goal'), false, 'and on back through the first goal');
});
