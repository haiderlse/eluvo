// The proof bank and the C and V moments (journey/proof.mjs): what her trial adds to two lists as it goes, worked out
// here from the saved answers, so nothing has to be kept twice.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { momentsOf, proofOf } from '../../journey/proof.mjs';
import { SAM_AREAS } from './journey-roadmap-kit.test.mjs';

const at = (y, m, d) => new Date(y, m - 1, d, 12).getTime();
const area = (answers, done = true, doneAt = at(2026, 11, 20)) => ({ step: 0, hist: [], started: true, done, doneAt: done ? doneAt : null, answers });
const journey = (areas) => ({ v: 1, created: 1, profile: { name: 'Sam', age: '18 to 25' }, areas });
const RM = { tracker: [{ id: 'a', title: 'Barista', employer: 'Bean There', status: 'Applied', dates: { Applied: '2026-11-22' } }, { id: 'b', title: 'Runner', status: 'Saved', dates: { Saved: '2026-11-23' } }, { id: 'c', title: 'Waiter', status: 'Interview', dates: { Applied: '2026-11-10', Interview: '2026-11-15' } }],
  moments: [{ kind: 'V', name: 'Honesty', note: 'Told my boss I was late', at: at(2026, 11, 24) }, { kind: 'C', name: 'Courage', note: '', at: at(2026, 11, 21) }] };

test('momentsOf: none for a new person; one for a Stretches finished with a voice; none for "Not now"; then each check-in\'s moment, oldest first', () => {
  assert.deepEqual(momentsOf(journey({})), []);
  assert.deepEqual(momentsOf(journey({ sx: area(SAM_AREAS.sx) })), [{ kind: 'C', name: 'Confidence', note: 'Answered my Doubter with a kind reply', at: at(2026, 11, 20) }]);
  assert.deepEqual(momentsOf(journey({ sx: area(SAM_AREAS.sx, false) })), [], 'not finished yet');
  assert.deepEqual(momentsOf(journey({ sx: area({ consent: 'Not now', skipped: true }) })), []);
  assert.deepEqual(momentsOf(journey({ sx: area(SAM_AREAS.sx), rm: area(RM, false) })).map((m) => m.name), ['Confidence', 'Courage', 'Honesty']);
});

test('proofOf: an SER example only once Strengths is done; a job only once it is Applied; each moment in her wording for a C and for a value', () => {
  assert.deepEqual(proofOf(journey({})), []);
  assert.deepEqual(proofOf(journey({ st: area(SAM_AREAS.st, false) })), []);
  assert.deepEqual(proofOf(journey({ st: area(SAM_AREAS.st) })), [{ text: 'Customer service: I kept the queue moving on busy Saturdays. My manager put me on our busiest shifts.', at: at(2026, 11, 20), auto: true }]);
  const all = proofOf(journey({ st: area(SAM_AREAS.st, true, at(2026, 11, 1)), sx: area(SAM_AREAS.sx, true, at(2026, 11, 5)), rm: area(RM, false) }));
  assert.deepEqual(all.map((p) => p.text), [
    'Customer service: I kept the queue moving on busy Saturdays. My manager put me on our busiest shifts.',
    'Confidence moment: Answered my Doubter with a kind reply',
    'Applied for Waiter',
    'Courage moment: ',
    'Applied for Barista at Bean There',
    'Lived my value of Honesty: Told my boss I was late']);
  assert.ok(all.every((p) => p.auto === true && Number.isFinite(p.at)));
  assert.deepEqual(all.map((p) => p.at), [...all.map((p) => p.at)].sort((x, y) => x - y), 'oldest first');
});
