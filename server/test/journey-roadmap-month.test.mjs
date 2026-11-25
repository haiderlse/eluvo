// This month's plan (journey/roadmap/month.mjs), in the wording of the trial (version 1794966428-ef0b, lines 1157 to
// 1174). The fixture was read against it on 2026-11-25.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { screen, NOW } from './helpers/roadmap-screen.mjs';
import { matches } from './helpers/journey-fixtures.mjs';
import { SAM_AREAS } from './journey-roadmap-kit.test.mjs';

const SAM = { name: 'Sam', now: NOW, created: 1, areas: SAM_AREAS };
const NEW = { name: 'Sam', now: NOW, created: 1, areas: {} };
const plan = (s) => (s.answers().plans || {})['2026-11'] || {};

test('this month for Sam matches rm.month.sam.txt', () => {
  const s = screen('month', {}, SAM);
  assert.match(s.text(), /^Let’s plan November\. How much time could you give to finding work each week\?\n/);
  s.press('3 to 5 hours');
  matches('rm.month.sam.txt', s.text());
});

test('her sentence names the two ranges for each of the four time choices', () => {
  const s = screen('month', {}, NEW);
  assert.ok(!s.text().includes('is a strong start'));
  const said = (time) => { s.press(time); return /With .*rushed ones\./.exec(s.text())[0]; };
  assert.equal(said('1 to 2 hours'), 'With 1 to 2 hours a week, 1 to 2 good applications and 1 to 2 job searches a week is a strong start. The numbers are yours to choose. A few good applications beat lots of rushed ones.');
  assert.match(said('3 to 5 hours'), /^With 3 to 5 hours a week, 2 to 3 good applications and 2 to 3 job searches a week/);
  assert.match(said('6 to 10 hours'), /^With 6 to 10 hours a week, 4 to 6 good applications and 3 to 5 job searches a week/);
  assert.match(said('More'), /^With More a week, 6 to 10 good applications and 5 or more job searches a week/);
});

test('the number boxes keep whole numbers from 0 to 99 and nothing else', () => {
  const s = screen('month', { plans: { '2026-11': { time: 'More' } } }, NEW);
  s.type('Job searches a week', '3');
  s.type('Applications a week', '12x');
  assert.deepEqual([plan(s).searches, plan(s).apps], [3, 12]);
  s.type('Applications a week', '');
  assert.equal(plan(s).apps, undefined);
  assert.deepEqual([s.box('Applications a week').getAttribute('maxlength'), s.box('Applications a week').getAttribute('inputmode')], ['2', 'numeric']);
});

test('a milestone box for each goal outside "Getting work", and none when there are none', () => {
  const s = screen('month', {}, SAM);
  assert.match(s.text(), /Your other goals this month\nGet my RSA by 25 February 2027\nThis month’s milestone: \n/);
  assert.ok(!s.text().includes('Get a casual job'));
  s.type('This month’s milestone', 'Book the course');
  assert.deepEqual(plan(s).milestones, ['Book the course']);
  assert.ok(!screen('month', {}, NEW).text().includes('Your other goals this month'));
  const three = { ...SAM_AREAS, gl: { count: 3, g0area: 'Skills for work', g0text: 'A', g1area: 'Getting work', g1text: 'B', g2area: 'Getting to work', g2text: 'C' } };
  const t = screen('month', {}, { ...SAM, areas: three });
  t.type('This month’s milestone', 'second', 1);
  assert.deepEqual(plan(t).milestones, ['', 'second']);
});

test('the voice card is shown only when a voice was met, with the name they gave it and their reply', () => {
  const s = screen('month', {}, SAM);
  assert.match(s.text(), /When is your Nervous Ned most likely to show up this month\?\n\[ \] Searching\n\[ \] Applying\n\[ \] Phone calls\n\[ \] Interviews\n\[ \] Hearing back\nYour reply: “Thanks for keeping me humble\. I don’t have to be perfect to have a go\.”\n/);
  s.press('Applying');
  assert.deepEqual(plan(s).voiceWhen, ['Applying']);
  const unnamed = { ...SAM_AREAS, sx: { ...SAM_AREAS.sx, vname: '' } };
  assert.match(screen('month', {}, { ...SAM, areas: unnamed }).text(), /When is your Doubter most likely/);
  const skipped = { ...SAM_AREAS, sx: { consent: 'Not now', skipped: true } };
  assert.ok(!screen('month', {}, { ...SAM, areas: skipped }).text().includes('most likely to show up'));
  assert.ok(!screen('month', {}, NEW).text().includes('most likely to show up'));
});

// Review focus 5.
test('"Save my plan" saves this month\'s plan, says so and opens the tracker; next month starts empty', () => {
  const s = screen('month', {}, NEW);
  s.press('1 to 2 hours'); s.type('Job searches a week', '2');
  s.type('Is there someone who could help this month', 'Aunty May');
  s.press('Every week');
  s.press('Save my plan');
  assert.deepEqual(plan(s), { time: '1 to 2 hours', searches: 2, helper: 'Aunty May', freq: 'Every week', set: true });
  assert.deepEqual([s.said, s.went], [['Plan saved for November.'], ['tracker']]);
  const next = screen('month', s.answers(), NEW, { now: new Date(2026, 11, 1, 0, 5).getTime() });
  assert.match(next.text(), /^Let’s plan December\./);
  assert.ok(!next.text().includes('[x]'), 'nothing chosen yet');
  next.press('More');
  assert.deepEqual(Object.keys(next.answers().plans), ['2026-11', '2026-12']);
});
