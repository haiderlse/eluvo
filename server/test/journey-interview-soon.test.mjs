// A shorter way through Interview Ready for an interview that is close (the owner's go-ahead of 6 December 2026, after
// the wireframes): the front door asks when the interview is, and that decides how much is done first. The steps are
// hers, unchanged; fewer of them are shown. The area is lit as before, after one full practice.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newJourney, reduce, areaOf, contextOf } from '../../journey/engine.mjs';
import { todayOf, WHEN } from '../../journey/today.mjs';
import { drawToday } from '../../journey/screens/today.mjs';
import { cardOf, sessionOf } from '../../journey/session.mjs';
import { interview } from '../../journey/content/interview.mjs';
import { DEFS } from '../../journey/areas.mjs';
import { walker } from './helpers/area-walk.mjs';
import { fakeDocument, byTag, byClass, fire } from './helpers/fake-dom.mjs';

const text = (n) => n.textContent;
const sam = () => reduce(newJourney(0), { type: 'profile', name: 'Sam', age: '18 to 25' }, DEFS, 1);
const today = (j, t) => reduce(j, { type: 'today', ...t }, DEFS, 2);
const done = (j, id, answers = {}) => ({ ...j, areas: { ...j.areas, [id]: { step: 0, hist: [], started: true, done: true, doneAt: 1, answers } } });
const iv = walker(interview);
// every screen answered just enough to go on (as in journey-interview-confidence.test.mjs)
function fill(v, j, { answer }) {
  const s = v.stepId;
  if (s === 'iv.start' && v.screen === 1) return answer(j, 'feel', 'I’ve never had one');
  if (s === 'iv.asking' && v.screen === 1) return answer(j, 'quiz0', 'Can you do the job?');
  if (s === 'iv.asking' && v.screen === 2) return answer(j, 'quiz1', 'Will you fit in with the team?');
  if (s === 'iv.about' && v.screen === 0) return answer(answer(answer(j, 'why', 'I want to help people.'), 'what', 'I’ve worked as a canteen volunteer.'), 'where', 'Now I’m looking for casual work.');
  if (s === 'iv.about' && v.screen === 1) return answer(j, 'close', 'That’s what brings me here today.');
  if (s === 'iv.whyjob' && v.screen === 1) return answer(j, 'whyKind', 'I want to help people have a good day.');
  if (s === 'iv.shapes' && v.screen === 1) return answer(answer(j, 'star0q', 'Tell me about a time you worked in a team'), 'star0a', 'I took the till so the others could cook.');
  if (s === 'iv.tricky' && v.screen === 0) return answer(j, 'tricky', ['What’s your availability?']);
  if (s === 'iv.tricky') return answer(j, 'trickyAns', 'Weekends and after 3 on weekdays.', v.blocks.find((b) => b.key === 'trickyAns').at);
  if (s === 'iv.myq') return answer(j, 'myq', ['What training do new staff get?']);
  if (s === 'iv.room' && v.screen === 1) return answer(answer(j, 'ptype', 'Phone'), 'plevel', 'Gentle');
  if (s === 'iv.practice' && v.screen === 0) return answer(answer(j, 'pans', 'I said my three points.', 0), 'pfb0', true);
  if (s === 'iv.after') return answer(j, 'pconf', 7);
  return j;
}
const stepsSeen = (j) => [...new Set(iv.walk(j, fill).seen.map((s) => s.split('/')[0]))];

test('when the interview is, is kept for an interview only, and only as one of the four answers', () => {
  assert.deepEqual(WHEN.map((w) => w[0]), ['soon', 'week', 'later', 'none']);
  assert.deepEqual(todayOf(today(sam(), { need: 'interview', when: 'soon' })), { need: 'interview', hard: null, practical: [], when: 'soon' });
  assert.deepEqual(todayOf(today(sam(), { need: 'interview', when: 'yesterday' })), { need: 'interview', hard: null, practical: [] });
  assert.deepEqual(todayOf(today(sam(), { need: 'resume', when: 'soon' })), { need: 'resume', hard: null, practical: [] });
  assert.equal(contextOf(today(sam(), { need: 'interview', when: 'week' }), 5).today.when, 'week', 'the steps are told');
});

test('the door asks when the interview is before it opens Interview Ready', () => {
  const doc = fakeDocument(), chose = [];
  const node = drawToday(doc, sam(), { choose: (t) => chose.push(t) });
  fire(byTag(node, 'button').find((b) => text(b) === 'I have an interview coming up'), 'click');
  assert.deepEqual(chose, [], 'nothing is chosen yet');
  const stage = byClass(node, 'jr-stack').find((s) => !s.hidden);
  assert.equal(text(byTag(stage, 'h2')[0]), 'When is your interview?');
  assert.deepEqual(byClass(stage, 'jr-opt').map(text), ['Today or tomorrow', 'In the next week', 'Later than that', 'I don’t have a date yet']);
  fire(byClass(stage, 'jr-opt')[3], 'click');
  assert.deepEqual(chose, [{ need: 'interview', when: 'none' }], 'with no date there is nothing more to ask (the job is asked of the others: journey-interview-card.test.mjs)');
});

test('today or tomorrow: her one-minute answer, her questions to ask, then the practice room; the rest is left for later', () => {
  assert.deepEqual(stepsSeen(today(sam(), { need: 'interview', when: 'soon' })), ['iv.start', 'iv.about', 'iv.myq', 'iv.room', 'iv.practice', 'iv.after']);
});

test('in the next week: also why this job, the stories and getting ready to practise', () => {
  assert.deepEqual(stepsSeen(today(sam(), { need: 'interview', when: 'week' })), ['iv.start', 'iv.about', 'iv.whyjob', 'iv.shapes', 'iv.myq', 'iv.ready', 'iv.room', 'iv.practice', 'iv.after']);
});

test('later, no date, or no answer at all: every step, as before', () => {
  const all = interview.steps.map((s) => s.id);
  for (const j of [sam(), today(sam(), { need: 'interview', when: 'later' }), today(sam(), { need: 'interview', when: 'none' }), today(sam(), { need: 'interview' }), today(sam(), { need: 'direction' })]) assert.deepEqual(stepsSeen(j), all);
});

test('a shortened session says its own length and holds only what is shown', () => {
  const soon = today(sam(), { need: 'interview', when: 'soon' });
  const first = iv.view(iv.begin(soon)).session;
  assert.deepEqual([first.minutes, first.holds, first.parts], [10, ['Interviews', 'Tell me about yourself: Why, What, Where'], 2]);
  assert.match(cardOf(interview, areaOf(soon, 'iv'), contextOf(soon, 2)).line, /^About 10 minutes\./);
  const second = sessionOf(interview, 'iv.myq', {}, contextOf(soon, 2));
  assert.deepEqual([second.minutes, second.holds], [3, ['Your questions for them']]);
  const usual = iv.view(iv.begin(sam())).session;
  assert.deepEqual([usual.minutes, usual.holds.length], [15, 4]);
  assert.match(cardOf(interview, areaOf(sam(), 'iv')).line, /^About 15 minutes\./, 'asked without the person, it is the whole session');
});

test('“You’ve already worked out your why, your strengths and your goals” is said only to someone who has', () => {
  const about = interview.steps.find((s) => s.id === 'iv.about');
  const say = (j) => (typeof about.say === 'function' ? about.say(areaOf(j, 'iv').answers, contextOf(j, 2)) : about.say);
  const short = 'Three points, about one minute, then land the plane with a closing line.';
  assert.equal(say(sam())[1], short);
  assert.equal(say(done(done(sam(), 'pp'), 'st'))[1], short, 'two of the three is not all three');
  assert.equal(say(['pp', 'st', 'gl'].reduce((j, id) => done(j, id), sam()))[1], 'You’ve already worked out your why, your strengths and your goals, so we’ll use all three. ' + short);
  assert.equal(say(sam()).length, 2);
});
