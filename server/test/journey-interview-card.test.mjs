// The interview they named at the front door (the owner's go-ahead of 6 December 2026, after the wireframes): it is put
// on their board at her "Interview" stage, so her countdown opens for it, and a card on the map counts down to the day
// and, the day after, asks how it went. Nothing is sent anywhere and no reminder is made: the card is on the map only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newJourney, reduce, areaOf } from '../../journey/engine.mjs';
import { jobRow, addInterview, interviewCard } from '../../journey/interview-card.mjs';
import { drawToday } from '../../journey/screens/today.mjs';
import { drawMap } from '../../journey/screens/map.mjs';
import { DEFS } from '../../journey/areas.mjs';
import { dayKey } from '../../journey/dates.mjs';
import { fakeDocument, byTag, byClass, fire } from './helpers/fake-dom.mjs';

const text = (n) => n.textContent;
const NOW = new Date(2026, 11, 8, 15, 0).getTime(), DAY = 86400000;
const sam = () => reduce(newJourney(0), { type: 'profile', name: 'Sam', age: '18 to 25' }, DEFS, 1);
function withJob(job, now = NOW) {
  let j = sam();
  addInterview((action) => { j = reduce(j, action, DEFS, now); }, () => j, job, now);
  return j;
}
const BARISTA = { title: ' Barista ', employer: 'Bean Street Cafe', day: dayKey(NOW + 2 * DAY), time: '10:00 am', place: '12 Bean St' };

test('a job needs a name; its row is at her Interview stage with the day, the time and the place kept for her countdown', () => {
  assert.equal(jobRow({ title: '  ', employer: ' ', time: '' }, NOW, 0), null, 'nothing at all: no row');
  // found on the live site, 7 December 2026: an employer and a time without the job's name were thrown away
  const partial = jobRow({ title: '  ', employer: 'Bean Street Cafe', time: '10:00 am' }, NOW, 0);
  assert.deepEqual([partial.title, partial.employer, partial.status, partial.iv], ['Interview', 'Bean Street Cafe', 'Interview', { date: '10:00 am' }]);
  assert.equal(jobRow(null, NOW, 0), null);
  const row = jobRow(BARISTA, NOW, 0);
  assert.deepEqual([row.title, row.employer, row.status, row.dates, row.iv], ['Barista', 'Bean Street Cafe', 'Interview', { Saved: '2026-12-08', Interview: '2026-12-08' }, { date: '10 December 2026, 10:00 am', place: '12 Bean St', on: '2026-12-10' }]);
  assert.deepEqual(jobRow({ title: 'Barista', day: 'next week', time: '' }, NOW, 0).iv, {}, 'a day that is not a day is not kept');
  assert.deepEqual(jobRow({ title: 'Barista', time: 'after lunch' }, NOW, 0).iv, { date: 'after lunch' });
});

test('naming the job puts it on their board, where the countdown finds it', () => {
  const j = withJob(BARISTA), jobs = areaOf(j, 'rm').answers.tracker;
  assert.equal(jobs.length, 1);
  assert.deepEqual([jobs[0].title, jobs[0].status, jobs[0].iv.on, jobs[0].iv.date, jobs[0].iv.place], ['Barista', 'Interview', '2026-12-10', '10 December 2026, 10:00 am', '12 Bean St']);
  assert.equal(areaOf(withJob({ title: '' }), 'rm').started, false, 'no name: nothing is added, and the Roadmap is not opened for them');
});

test('the card counts down to the day, and the day after asks how it went; once that is saved it is gone', () => {
  assert.equal(interviewCard(sam(), NOW), null);
  const j = withJob(BARISTA);
  const at = (days) => interviewCard(j, NOW + days * DAY);
  assert.deepEqual(at(0), { title: 'Interview in 2 days', line: 'Barista at Bean Street Cafe. 10 December 2026, 10:00 am.', button: 'Open my checklist', href: '#/rm/count' });
  assert.deepEqual([at(1).title, at(2).title], ['Interview tomorrow', 'Interview today']);
  assert.deepEqual(at(3), { title: 'How did it go?', line: 'Your interview for Barista at Bean Street Cafe. Two quick questions while it’s fresh.', button: 'Tell me how it went', href: '#/rm/count' });
  assert.equal(at(40).title, 'How did it go?');
  const saved = reduce(j, { type: 'put', area: 'rm', path: ['tracker', 0, 'iv', 'done'], value: '2026-12-11' }, DEFS, NOW);
  assert.equal(interviewCard(saved, NOW + 3 * DAY), null);
  const undated = withJob({ title: 'Barista' });
  assert.deepEqual(interviewCard(undated, NOW), { title: 'Your interview', line: 'Barista.', button: 'Open my checklist', href: '#/rm/count' });
  const moved = reduce(j, { type: 'put', area: 'rm', path: ['tracker', 0, 'status'], value: 'Offer' }, DEFS, NOW);
  assert.equal(interviewCard(moved, NOW), null, 'a job no longer at Interview has no card');
});

test('the map shows the card first, with its link to her countdown', () => {
  const doc = fakeDocument();
  const map = drawMap(doc, withJob(BARISTA), { now: NOW });
  const card = byClass(map, 'jr-interview')[0];
  assert.ok(card);
  assert.deepEqual(byTag(card, 'h2').map(text), ['Interview in 2 days']);
  assert.deepEqual(byTag(card, 'a').map((a) => [text(a), a.getAttribute('href')]), [['Open my checklist', '#/rm/count']]);
  assert.equal(byClass(drawMap(fakeDocument(), sam(), { now: NOW }), 'jr-interview').length, 0);
});

test('the door asks about the job after when it is; it can be skipped, and is not asked of someone with no date', () => {
  const draw = () => { const doc = fakeDocument(), chose = []; const node = drawToday(doc, sam(), { choose: (t) => chose.push(t) }); return { node, chose, stage: () => byClass(node, 'jr-stack').find((s) => !s.hidden), tap: (label) => fire(byTag(node, 'button').find((b) => text(b) === label && !byClass(node, 'jr-stack').find((s) => s.hidden && byTag(s, 'button').includes(b))), 'click') }; };
  const a = draw();
  a.tap('I have an interview coming up'); a.tap('In the next week');
  assert.deepEqual(a.chose, []);
  assert.equal(text(byTag(a.stage(), 'h2')[0]), 'Tell me a bit about it');
  assert.deepEqual(byTag(a.stage(), 'label').map(text), ['The job', 'Who it’s with', 'The day', 'The time', 'Where, or the link']);
  const [title, employer, day, time, place] = byTag(a.stage(), 'input');
  assert.equal(day.getAttribute('type'), 'date');
  title.value = 'Barista'; employer.value = 'Bean Street Cafe'; day.value = '2026-12-10'; time.value = '10:00 am'; place.value = '12 Bean St';
  a.tap('Next');
  assert.deepEqual(a.chose, [{ need: 'interview', when: 'week', job: { title: 'Barista', employer: 'Bean Street Cafe', day: '2026-12-10', time: '10:00 am', place: '12 Bean St' } }]);
  const p = draw();
  p.tap('I have an interview coming up'); p.tap('Today or tomorrow');
  byTag(p.stage(), 'input')[1].value = 'Bean Street Cafe';
  p.tap('Next');
  assert.deepEqual(p.chose, [{ need: 'interview', when: 'soon', job: { title: '', employer: 'Bean Street Cafe', day: '', time: '', place: '' } }], 'what they know is kept, without the job’s name');
  const b = draw();
  b.tap('I have an interview coming up'); b.tap('Today or tomorrow'); b.tap('Skip this');
  assert.deepEqual(b.chose, [{ need: 'interview', when: 'soon' }]);
  const c = draw();
  c.tap('I have an interview coming up'); c.tap('I don’t have a date yet');
  assert.deepEqual(c.chose, [{ need: 'interview', when: 'none' }]);
});
