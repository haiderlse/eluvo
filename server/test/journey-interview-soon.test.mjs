// A shorter way through Interview Ready for an interview that is close (the owner's go-ahead of 6 December 2026, after
// the wireframes): the front door asks when the interview is, and that decides how much is done first. The steps are
// hers, unchanged; fewer of them are shown. The area is lit as before, after one full practice.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newJourney, reduce, areaOf, contextOf } from '../../journey/engine.mjs';
import { todayOf, WHEN } from '../../journey/today.mjs';
import { drawToday } from '../../journey/screens/today.mjs';
import { cardOf, sessionOf } from '../../journey/session.mjs';
import { drawEarned } from '../../journey/screens/earned.mjs';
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
  assert.deepEqual(todayOf(today(sam(), { need: 'interview', when: 'soon' })), { need: 'interview', hard: null, practical: [], when: 'soon', at: 2 });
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

// ---------- the short way ends, and what was left out is offered (found in review, 6 December 2026) ----------
const DAY = 86400000, T0 = new Date(2026, 11, 8, 15, 0).getTime();
const at = (j, t, now) => reduce(j, { type: 'today', ...t }, DEFS, now);
const seenAt = (j, now) => [...new Set(walker(interview, now).walk(j, fill).seen.map((s) => s.split('/')[0]))];
const ALL = interview.steps.map((s) => s.id);

test('the short way lasts as long as the answer: three days for today or tomorrow, eight for the next week', () => {
  const soon = at(sam(), { need: 'interview', when: 'soon' }, T0), week = at(sam(), { need: 'interview', when: 'week' }, T0);
  assert.equal(todayOf(soon).at, T0, 'when they said it is kept');
  assert.equal(seenAt(soon, T0 + 2 * DAY).length, 6);
  assert.deepEqual(seenAt(soon, T0 + 4 * DAY), ALL, 'after that every step is there again');
  assert.equal(seenAt(week, T0 + 7 * DAY).length, 9);
  assert.deepEqual(seenAt(week, T0 + 9 * DAY), ALL);
  assert.deepEqual(seenAt({ ...sam(), today: { need: 'interview', hard: null, practical: [], when: 'soon' } }, T0), ALL, 'an answer kept without its time is not a short way');
});

test('once the day of the interview they named has passed, every step is there again', () => {
  const dayOf = (t) => { const d = new Date(t); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const withJob = (on) => { const j = at(sam(), { need: 'interview', when: 'soon' }, T0); return { ...j, areas: { ...j.areas, rm: { step: 0, hist: [], started: true, done: false, doneAt: null, answers: { tracker: [{ id: 'j1', title: 'Barista', status: 'Interview', iv: { on } }] } } } }; };
  assert.equal(seenAt(withJob(dayOf(T0 + DAY)), T0 + DAY).length, 6, 'on the day itself it is still the short way');
  assert.deepEqual(seenAt(withJob(dayOf(T0 + DAY)), T0 + 2 * DAY), ALL);
});

test('“Do all of Interview Ready” is on the opening screen of the short way, and ends it', () => {
  const soon = at(sam(), { need: 'interview', when: 'soon' }, T0), W = walker(interview, T0);
  const link = W.view(W.begin(soon)).blocks.find((b) => b.kind === 'link');
  assert.deepEqual([link.label, link.key, link.value], ['Do all of Interview Ready', 'all', true]);
  assert.equal(W.view(W.begin(sam())).blocks.some((b) => b.kind === 'link' && b.key === 'all'), false);
  const all = W.answer(W.begin(soon), 'all', true);
  assert.deepEqual([W.view(all).session.minutes, W.view(all).session.holds.length], [15, 4]);
  assert.equal(W.view(all).blocks.some((b) => b.key === 'all'), false);
});

test('what the short way left out is listed when Interview Ready is finished, each with its way in', () => {
  const soon = at(sam(), { need: 'interview', when: 'soon' }, T0), W = walker(interview, T0);
  const { j } = W.walk(soon, fill);
  assert.equal(areaOf(j, 'iv').done, true);
  assert.deepEqual(interview.later(areaOf(j, 'iv').answers), [['Types of interview', '#/iv/2'], ['What they’re really asking', '#/iv/3'], ['Why this job?', '#/iv/5'], ['Two shapes: SER and STAR', '#/iv/6'], ['Tricky questions', '#/iv/7'], ['Ready to practise', '#/iv/9']]);
  assert.deepEqual(interview.later(areaOf(walker(interview, T0).walk(sam(), fill).j, 'iv').answers), [], 'nothing was left out of the whole of it');
  const doc = fakeDocument();
  const page = drawEarned(doc, interview, areaOf(j, 'iv'), contextOf(j, T0), { restart() {}, copy() {} });
  const part = byClass(page, 'jr-later')[0];
  assert.deepEqual(byTag(part, 'h2').map(text), ['Lessons you left for later']);
  assert.deepEqual(byTag(part, 'a').map((a) => [text(a), a.getAttribute('href')]).slice(0, 2), [['Types of interview', '#/iv/2'], ['What they’re really asking', '#/iv/3']]);
});
