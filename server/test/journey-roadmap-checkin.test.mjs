// The weekly check-in and the monthly review (journey/roadmap/checkin.mjs, review.mjs), in the wording of the trial
// (version 1794966428-ef0b, lines 1222 to 1249, and the moment picker at 606 to 616). The fixtures were read against it
// on 2026-11-25.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { byClass, byTag, fire } from './helpers/fake-dom.mjs';
import { screen, NOW } from './helpers/roadmap-screen.mjs';
import { matches } from './helpers/journey-fixtures.mjs';
import { SAM_AREAS } from './journey-roadmap-kit.test.mjs';
import { SAM_RM } from './journey-roadmap.test.mjs';

const SAM = { name: 'Sam', now: NOW, created: 1, areas: SAM_AREAS };
const NEW = { name: 'Sam', now: NOW, created: 1, areas: {} };
const day = (y, m, d, h = 12, min = 0) => new Date(y, m - 1, d, h, min).getTime();
const chip = (s, name) => byClass(s.panel(), 'jr-chip').find((b) => b.textContent === name);

test('the check-in for Sam matches rm.checkin.sam.txt', () => {
  const s = screen('checkin', SAM_RM, SAM);
  s.press('Hard');
  matches('rm.checkin.sam.txt', s.text());
});

test('her greeting says "That’s progress." with any search or application this week, and "Every week starts somewhere." with none', () => {
  assert.match(screen('checkin', SAM_RM, SAM).text(), /^Hi Sam\. Here’s how it’s going since last time: 2 of 2 searches and 1 of 2 applications this week\. That’s progress\.\n/);
  assert.match(screen('checkin', {}, NEW).text(), /^Hi Sam\. Here’s how it’s going since last time: 0 searches and 0 applications this week\. Every week starts somewhere\.\n/);
});

test('"Hard" shows her question, with the voice and the reply when one was met, and the three choices', () => {
  const s = screen('checkin', {}, SAM);
  assert.ok(!s.text().includes('What got in the way?'));
  s.press('Hard');
  assert.match(s.text(), /What got in the way\? Was it your Nervous Ned\? Your reply: “Thanks for keeping me humble\. I don’t have to be perfect to have a go\.”\n\[ \] Keep my targets\n\[ \] Make them smaller\n\[ \] Ask someone to help\n/);
  s.press('Okay');
  assert.ok(!s.text().includes('What got in the way?'));
  const n = screen('checkin', {}, NEW);
  n.press('Hard');
  assert.match(n.text(), /What got in the way\? \n|What got in the way\?\n/);
  assert.deepEqual(n.answers().checkins, undefined, 'nothing is saved until "Save check-in"');
});

test('the picker holds one moment at a time: their C\'s, and their values when they have a top three', () => {
  const s = screen('checkin', {}, SAM).next();
  assert.match(s.text(), /Did you show one of your C’s or values since last time\?\nYour C’s\n\[ \] Calm\n\[ \] Curiosity\n\[ \] Clarity\n\[ \] Compassion\n\[ \] Confidence\n\[ \] Courage\n\[ \] Creativity\n\[ \] Connectedness\nYour values\n\[ \] Love\n\[ \] Honesty\n\[ \] Loyalty\nWhat happened\? \(optional\): \n/);
  fire(chip(s, 'Courage'), 'click');
  fire(chip(s, 'Honesty'), 'click');
  assert.deepEqual(byClass(s.panel(), 'jr-chip').filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.textContent), ['Honesty']);
  const none = screen('checkin', {}, NEW).next();
  assert.ok(none.text().includes('Your C’s') && !none.text().includes('Your values'));
});

test('"Save check-in" adds the check-in and the moment, says which, and opens the map; with nothing picked it adds no moment', () => {
  const s = screen('checkin', SAM_RM, SAM);
  s.press('Good');
  s.next();
  fire(chip(s, 'Courage'), 'click');
  s.type('What happened? (optional)', 'Rang the cafe back');
  s.press('Save check-in');
  assert.deepEqual(s.answers().checkins.at(-1), { date: '2026-11-25', feel: 'Good', searches: 2, apps: 1 });
  assert.deepEqual(s.answers().moments.at(-1), { kind: 'C', name: 'Courage', note: 'Rang the cafe back', at: NOW });
  assert.deepEqual([s.said, s.went], [['Saved. That moment is on your map.'], ['home']]);
  const plain = screen('checkin', {}, NEW).next();
  plain.press('Save check-in');
  assert.deepEqual([plain.answers().checkins, plain.answers().moments, plain.said], [[{ date: '2026-11-25', searches: 0, apps: 0 }], undefined, ['Check-in saved.']]);
  const value = screen('checkin', {}, SAM).next();
  fire(chip(value, 'Loyalty'), 'click');
  value.press('Save check-in');
  assert.deepEqual(value.answers().moments, [{ kind: 'V', name: 'Loyalty', note: '', at: NOW }]);
});

test('"Make them smaller" lowers both targets by one and never below 1', () => {
  const lower = (searches, apps) => {
    const s = screen('checkin', { plans: { '2026-11': { searches, apps, set: true } } }, NEW);
    s.press('Hard'); s.press('Make them smaller'); s.next(); s.press('Save check-in');
    const p = s.answers().plans['2026-11'];
    return [p.searches, p.apps, s.answers().checkins[0].adjust];
  };
  assert.deepEqual(lower(4, 3), [3, 2, 'Make them smaller']);
  assert.deepEqual(lower(1, 1), [1, 1, 'Make them smaller']);
  assert.deepEqual(lower(undefined, undefined), [1, 1, 'Make them smaller'], 'as her trial does: no target counts as two');
  const keep = screen('checkin', { plans: { '2026-11': { searches: 4, apps: 3 } } }, NEW);
  keep.press('Hard'); keep.press('Keep my targets'); keep.next(); keep.press('Save check-in');
  assert.deepEqual(keep.answers().plans['2026-11'], { searches: 4, apps: 3 });
});

test('the review for Sam matches rm.review.sam.txt', () => {
  matches('rm.review.sam.txt', screen('review', SAM_RM, SAM).text());
});

// Review focus 5.
test('the six stats count this month only; a search on the 1st at 12:05 am is the new month\'s', () => {
  const stats = (s) => byClass(s.panel(), 'jr-rm-big').map((n) => n.textContent);
  const s = screen('review', SAM_RM, SAM, { moments: [...SAM_RM.moments, { kind: 'C', name: 'Confidence', note: '', at: day(2026, 11, 2) }, { kind: 'C', name: 'Calm', note: '', at: day(2026, 10, 30) }] });
  assert.deepEqual(stats(s), ['3Searches', '2Applications', '2Replies', '1Interviews', '0Offers', '2C and V moments']);
  const dec = screen('review', { ...SAM_RM, searches: [...SAM_RM.searches, '2026-12-01'] }, SAM, { now: day(2026, 12, 1, 0, 5) });
  assert.match(dec.text(), /^That’s December\. Let’s look back before we plan the next one\.\n/);
  assert.deepEqual(stats(dec), ['1Searches', '0Applications', '0Replies', '0Interviews', '0Offers', '0C and V moments']);
});

test('the three boxes are saved under this month and come back; next month starts empty', () => {
  const s = screen('review', {}, NEW);
  s.type('What went well?', 'Two replies');
  s.type('What will you change next month?', 'Start earlier');
  assert.deepEqual(s.answers().reviews, [{ month: '2026-11', well: 'Two replies', change: 'Start earlier' }]);
  const again = screen('review', s.answers(), NEW);
  assert.equal(again.box('What went well?').value, 'Two replies');
  const next = screen('review', s.answers(), NEW, { now: day(2026, 12, 2) });
  assert.equal(next.box('What went well?').value, '');
  next.type('What got in the way?', 'Exams');
  assert.deepEqual(next.answers().reviews.map((r) => r.month), ['2026-11', '2026-12']);
  assert.equal(next.answers().reviews[0].well, 'Two replies');
});

test('her note asks about LinkedIn when they said "Not now"; the buttons go to the resume and the month; "Monthly confidence check" waits for Confidence Builder', () => {
  const s = screen('review', SAM_RM, SAM).next(4);
  assert.match(s.text(), /Anything new to add to your resume, like a shift, a course or a new skill\? And want another look at LinkedIn\?\n\[Update my resume\]\n\[Plan next month\]\n\[Back\]\n$/);
  assert.ok(!screen('review', {}, NEW).next(4).text().includes('LinkedIn'));
  s.press('Update my resume');
  assert.deepEqual(s.went, ['resume']);
  const r = screen('review', {}, NEW).next(4);
  r.press('Plan next month');
  assert.deepEqual(r.went, ['month']);
  const built = screen('review', {}, NEW, { built: { iv: false, cf: true, cfDone: true, cfCheck: true } }).next(4);
  assert.deepEqual(byTag(built.panel(), 'a').map((a) => [a.textContent, a.getAttribute('href'), a.hidden]), [['Monthly confidence check', '#/cf', false]]);
  assert.match(built.text(), /\[Update my resume\]\n\[Monthly confidence check\]\n\[Plan next month\]\n\[Back\]\n$/);
  assert.ok(!screen('review', {}, NEW, { built: { iv: false, cf: true, cfDone: false, cfCheck: true } }).next(4).text().includes('Monthly confidence check'), 'built, but not finished by this person');
  // Changed on purpose 2026-12-03 (plan 8): Confidence Builder is built, but its monthly check is not yet, so no button.
  assert.ok(!screen('review', {}, NEW, { built: { iv: false, cf: true, cfDone: true } }).next(4).text().includes('Monthly confidence check'));
});
