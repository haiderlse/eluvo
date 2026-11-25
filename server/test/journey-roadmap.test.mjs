// The Roadmap's document (journey/content/roadmap.mjs, roadmap-data.mjs) and the dates it counts by (journey/dates.mjs):
// what it may hold, her lists, and the week and month counts worked out from it. Her wording is the trial's (version
// 1794966428-ef0b, lines 969 to 1249).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { INDUSTRIES, C_PLAIN, V_PLAIN, TIME_RANGE, STATUSES, FIT, CHECKLIST } from '../../journey/content/roadmap-data.mjs';
import { roadmap, TABS, SECTIONS, kitStatus, planOf, weekCounts, knockbacks, monthCounts, shortTicket } from '../../journey/content/roadmap.mjs';
import { dayKey, monthKey, monthName, weekStart, daysBetween } from '../../journey/dates.mjs';
import { fits } from '../../journey/schema.mjs';

const TRIAL = new URL('../../docs/journey/source/trial-1794966428-ef0b.html', import.meta.url);
const at = (y, m, d, h = 12, min = 0) => new Date(y, m - 1, d, h, min).getTime();
const NOW = at(2026, 11, 25);   // a Wednesday
export const SAM_RM = {
  sec: 'resume', industries: ['Hospitality and food'], roles: ['Barista', 'Front of house'], workType: 'Casual', travel: 'Up to 30 minutes',
  linkedin: { has: 'Not now' }, cover: { text: 'Dear Hiring Manager,', ready: true },
  plans: { '2026-11': { time: '3 to 5 hours', searches: 2, apps: 2, milestones: ['Book my RSA'], voiceWhen: ['Applying'], helper: 'Aunty May', freq: 'Every week', set: true } },
  tracker: [
    { id: 'j5', title: 'Barista', employer: 'Bean There', link: 'https://example.com/ad', status: 'Saved', dates: { Saved: '2026-11-24' }, fit: ['Fits my values'], check: ['Find three things the ad asks for'] },
    { id: 'j4', title: 'Kitchen hand', employer: 'Cafe Uno', status: 'Applied', dates: { Saved: '2026-11-20', Applied: '2026-11-23' } },
    { id: 'j3', title: 'Front of house', status: 'Not this time', dates: { Saved: '2026-11-01', Applied: '2026-11-03', 'Not this time': '2026-11-18' } },
    { id: 'j2', title: 'Bar staff', status: 'Interview', dates: { Applied: '2026-10-20', 'Heard back': '2026-11-02', Interview: '2026-11-10' } },
    { id: 'j1', title: 'Waiter', status: 'Offer', dates: { Applied: '2026-10-01', Interview: '2026-10-15', Offer: '2026-10-28' }, accepted: false },
  ],
  searches: ['2026-10-30', '2026-11-22', '2026-11-23', '2026-11-25'],
  checkins: [{ date: '2026-11-18', feel: 'Okay', searches: 1, apps: 0 }],
  reviews: [{ month: '2026-10', well: 'Two interviews', way: 'Nerves', change: 'Practise' }],
  moments: [{ kind: 'C', name: 'Courage', note: 'Rang the cafe', at: at(2026, 11, 18) }],
};

test('her ten industries and their roles, the plain words for each C and value, the time ranges, the six statuses, the fit check and the checklist are the trial\'s', () => {
  assert.equal(Object.keys(INDUSTRIES).length, 10);
  assert.deepEqual(INDUSTRIES['Hospitality and food'], ['Barista', 'Kitchen hand', 'Front of house', 'Bar staff']);
  assert.deepEqual(Object.keys(C_PLAIN), ['Calm', 'Curiosity', 'Clarity', 'Compassion', 'Confidence', 'Courage', 'Creativity', 'Connectedness']);
  assert.equal(V_PLAIN.Reliability, 'Reliable and punctual');
  assert.deepEqual(Object.keys(TIME_RANGE), ['1 to 2 hours', '3 to 5 hours', '6 to 10 hours', 'More']);
  assert.deepEqual(STATUSES, ['Saved', 'Applied', 'Heard back', 'Interview', 'Offer', 'Not this time']);
  assert.deepEqual(FIT, ['Fits my values', 'Uses my strengths', 'I can get there']);
  assert.deepEqual(CHECKLIST, ['Find three things the ad asks for', 'Match an SER example to each', 'Change the first line of your cover letter', 'Check the employer’s name is right']);
  for (const o of [INDUSTRIES, C_PLAIN, V_PLAIN, TIME_RANGE, STATUSES, FIT, CHECKLIST]) assert.ok(Object.isFrozen(o));
  assert.deepEqual(TABS.map((t) => t[1]), ['Job-ready kit', 'This month', 'Tracker', 'Check-in', 'Monthly review']);
  assert.deepEqual(SECTIONS.map((s) => s[1]), ['What you’re aiming for', 'Your resume', 'LinkedIn (optional)', 'Cover letter starter']);
  if (!fs.existsSync(TRIAL)) return;   // her copy is not in the repository until she agrees
  const lines = fs.readFileSync(TRIAL, 'utf8').split('\n');
  const quoted = (text) => [...text.matchAll(/'([^']*)'/g)].map((m) => m[1]);
  assert.deepEqual(Object.entries(INDUSTRIES).flatMap(([k, v]) => [k, ...v]), quoted(lines.slice(969, 981).join('\n')));
  assert.deepEqual(Object.values(C_PLAIN).flat(), quoted(lines[981]));
  assert.deepEqual(Object.entries(V_PLAIN).flatMap(([k, v]) => (k === 'Hard work' ? [k, v] : [v])), quoted(lines[982]));
  assert.deepEqual(Object.entries(TIME_RANGE).flatMap(([k, v]) => [k, ...v]), quoted(lines[1157]));
  assert.deepEqual([...STATUSES], quoted(lines[1176]));
  for (const phrase of [...FIT, ...CHECKLIST]) assert.ok(lines.slice(1195, 1210).join('\n').includes("'" + phrase + "'"), phrase);
});

test('the Roadmap is a sheet, and its schema accepts an empty document and Sam\'s full one', () => {
  assert.deepEqual([roadmap.id, roadmap.title, roadmap.sheet], ['rm', 'Roadmap', true]);
  assert.equal(roadmap.steps, undefined);
  assert.equal(fits(roadmap.schema, {}), true);
  assert.equal(fits(roadmap.schema, SAM_RM), true);
  for (const bad of [{ tracker: [{ status: 'Hired' }] }, { tracker: [{ fit: ['Pays well'] }] }, { plans: { november: {} } }, { plans: { '2026-11': { searches: 100 } } }, { workType: 'Nights' }, { industries: ['a', 'b', 'c'] },
    { moments: [{ kind: 'X' }] }, { searches: ['x'.repeat(11)] }, { tracker: Array.from({ length: 101 }, () => ({})) }, { tracker: [{ link: 'x'.repeat(2001) }] }]) {
    assert.equal(fits(roadmap.schema, bad), false, JSON.stringify(bad).slice(0, 80));
  }
});

test('kitStatus: the aim needs an industry and a role; the resume and the cover letter need "ready"; LinkedIn never counts toward the three', () => {
  assert.deepEqual(kitStatus({}), { done: 0, total: 3, aim: false, resume: false, linkedin: false, cover: false });
  assert.deepEqual(kitStatus({ industries: ['Hospitality and food'] }).aim, false);
  assert.deepEqual(kitStatus(SAM_RM), { done: 2, total: 3, aim: true, resume: false, linkedin: false, cover: true });
  assert.deepEqual(kitStatus({ ...SAM_RM, resume: { ready: true }, linkedin: { status: 'done' } }), { done: 3, total: 3, aim: true, resume: true, linkedin: true, cover: true });
  assert.equal(kitStatus({ linkedin: { status: 'done' } }).done, 0);
});

test('lit and summary follow the kit, as her map does', () => {
  assert.equal(roadmap.lit({}), 'partial');
  assert.equal(roadmap.lit(SAM_RM), 'partial');
  assert.equal(roadmap.lit({ ...SAM_RM, resume: { ready: true } }), 'done');
  assert.equal(roadmap.summary({}), '');
  assert.equal(roadmap.summary({ tracker: SAM_RM.tracker }), '', 'nothing until a kit piece is ready');
  assert.equal(roadmap.summary(SAM_RM), '2 of 3 kit pieces ready • 5 jobs tracked');
  assert.equal(roadmap.summary({ cover: { ready: true } }), '1 of 3 kit pieces ready');
});

// Review focus 5.
test('dayKey, monthKey, monthName and weekStart use the phone\'s own day: 11:55 pm Sunday is that week, 12:05 am Monday the next; 31 January 11 pm is January', () => {
  assert.equal(dayKey(at(2026, 11, 25, 23, 55)), '2026-11-25');
  assert.equal(dayKey(at(2026, 1, 5, 0, 5)), '2026-01-05');
  assert.equal(monthKey(at(2026, 1, 31, 23)), '2026-01');
  assert.equal(monthKey(at(2026, 2, 1, 0, 5)), '2026-02');
  assert.deepEqual([monthName('2026-11'), monthName('2026-01'), monthName('2026-13'), monthName('x')], ['November', 'January', '', '']);
  const monday = at(2026, 11, 23, 0, 0);
  assert.equal(weekStart(at(2026, 11, 29, 23, 55)), monday, 'Sunday night');
  assert.equal(weekStart(at(2026, 11, 30, 0, 5)), at(2026, 11, 30, 0, 0), 'Monday morning');
  assert.equal(weekStart(monday), monday);
  assert.equal(weekStart(NOW), monday);
  assert.equal(dayKey(undefined), '');
});

test('daysBetween is whole days and never below 0', () => {
  assert.equal(daysBetween('2026-11-18', NOW), 7);
  assert.equal(daysBetween('2026-11-25', at(2026, 11, 25, 23, 59)), 0);
  assert.equal(daysBetween('2026-11-24', at(2026, 11, 25, 0, 1)), 1);
  assert.equal(daysBetween('2026-11-26', NOW), 0, 'a day still to come (the clock was set back)');
  assert.equal(daysBetween('nonsense', NOW), 0);
  assert.equal(daysBetween('2026-03-01', at(2026, 4, 10)), 40, 'across a change of clocks');
});

test('weekCounts counts this week\'s searches and jobs marked Applied this week', () => {
  assert.deepEqual(weekCounts(SAM_RM, NOW), { searches: 2, apps: 1 }, 'Sunday the 22nd was last week');
  assert.deepEqual(weekCounts(SAM_RM, at(2026, 11, 30, 0, 5)), { searches: 0, apps: 0 });
  assert.deepEqual(weekCounts({}, NOW), { searches: 0, apps: 0 });
});

test('knockbacks counts "Not this time" in a row and stops at an interview or an offer', () => {
  const no = (id, date) => ({ id, status: 'Not this time', dates: { 'Not this time': date } });
  assert.equal(knockbacks(SAM_RM), 1);
  assert.equal(knockbacks({ tracker: [no('a', '2026-11-20'), no('b', '2026-11-21'), no('c', '2026-11-22')] }), 3);
  assert.equal(knockbacks({ tracker: [no('a', '2026-11-20'), { id: 'i', status: 'Interview', dates: { Interview: '2026-11-21' } }, no('c', '2026-11-22')] }), 1);
  assert.equal(knockbacks({ tracker: [{ id: 's', status: 'Saved', dates: { Saved: '2026-11-25' } }] }), 0);
  assert.equal(knockbacks({}), 0);
});

test('monthCounts: replies are Heard back, Interview and Offer dated in the month', () => {
  assert.deepEqual(monthCounts(SAM_RM, '2026-11'), { searches: 3, apps: 2, replies: 2, interviews: 1, offers: 0, moments: 1 });
  assert.deepEqual(monthCounts(SAM_RM, '2026-10'), { searches: 1, apps: 2, replies: 2, interviews: 1, offers: 1, moments: 0 });
  assert.deepEqual(monthCounts({}, '2026-11'), { searches: 0, apps: 0, replies: 0, interviews: 0, offers: 0, moments: 0 });
  assert.equal(monthCounts(SAM_RM, '2026-11', [{ at: at(2026, 11, 1) }, { at: at(2026, 11, 2) }, { at: at(2026, 12, 1) }]).moments, 2, 'the moments may be handed in (the whole journey\'s)');
});

test('planOf is this month\'s plan, and shortTicket makes her two cuts', () => {
  assert.equal(planOf(SAM_RM, NOW).apps, 2);
  assert.deepEqual(planOf(SAM_RM, at(2026, 12, 1)), {});
  assert.deepEqual(planOf({}, NOW), {});
  assert.equal(shortTicket('Driver’s licence (learner, provisional or full)'), 'Driver Licence');
  assert.equal(shortTicket('RSA (Responsible Service of Alcohol)'), 'RSA');
  assert.equal(shortTicket('White Card'), 'White Card');
});

// From the review of plan 3, 2026-11-25.
test('three years of monthly plans: the 37th month is kept, the oldest goes, and the document still fits', async () => {
  const { reduce, newJourney, areaOf } = await import('../../journey/engine.mjs');
  let j = reduce(newJourney(1), { type: 'profile', name: 'Sam', age: '18 to 25' }, { rm: roadmap }, 2);
  for (let m = 0; m < 37; m += 1) j = reduce(j, { type: 'put', area: 'rm', path: ['plans', (2026 + Math.floor(m / 12)) + '-' + String(m % 12 + 1).padStart(2, '0'), 'time'], value: 'More' }, { rm: roadmap }, 3);
  const plans = areaOf(j, 'rm').answers.plans;
  assert.deepEqual([Object.keys(plans).length, Object.keys(plans)[0], Object.keys(plans).at(-1)], [36, '2026-02', '2029-01']);
  assert.equal(fits(roadmap.schema, areaOf(j, 'rm').answers), true);
});
