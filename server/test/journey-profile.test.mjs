// The profile, "Sam, so far" (the owner's go-ahead of 7 December 2026, after the wireframes): one page of what a person
// has worked out about themselves, made only from their own answers: their why, their values, how they tend to be,
// their strengths, and their loudest voice with their reply. Each part not yet done is a way in. It is the home of
// "Know myself". Nothing is sent anywhere: it is drawn from what is on the phone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newJourney, reduce } from '../../journey/engine.mjs';
import { partsOf, drawProfile } from '../../journey/screens/profile.mjs';
import { drawMap } from '../../journey/screens/map.mjs';
import { parseRoute, formatRoute, settle } from '../../journey/route.mjs';
import { STATEMENTS, SCALE } from '../../journey/content/traits.mjs';
import { DEFS } from '../../journey/areas.mjs';
import { fakeDocument, byTag, byClass } from './helpers/fake-dom.mjs';

const text = (n) => n.textContent;
const sam = () => reduce(newJourney(0), { type: 'profile', name: 'Sam', age: '18 to 25' }, DEFS, 1);
const done = (j, id, answers = {}) => ({ ...j, areas: { ...j.areas, [id]: { step: 0, hist: [], started: true, done: true, doneAt: 1, answers } } });
const TRAITS_DONE = { ...Object.fromEntries(STATEMENTS.map((s, i) => ['q' + i, s.turned ? SCALE[0] : SCALE[4]])), fits: 'Yes' };

test('five parts, each a way in until it is done', () => {
  const parts = partsOf(sam());
  assert.deepEqual(parts.map((p) => [p.title, p.href, p.filled]), [['My why', '#/pp', false], ['My values', '#/vl', false], ['How I tend to be', '#/tr', false], ['My strengths', '#/st', false], ['My loudest voice', '#/sx', false]]);
  const page = drawProfile(fakeDocument(), sam());
  assert.deepEqual(byTag(page, 'h1').map(text), ['Sam, so far']);
  assert.equal(byClass(page, 'jr-me-part').length, 5);
  assert.deepEqual(byTag(page, 'a').filter((a) => text(a).startsWith('Start')).map((a) => a.getAttribute('href')), ['#/pp', '#/vl', '#/tr', '#/st', '#/sx']);
  assert.ok(byTag(page, 'p').some((p) => text(p) === '0 of 5 parts of your profile are filled in. Do them in any order.'));
});

test('each part shows what they said, in their words, once its area is done', () => {
  let j = done(sam(), 'pp', { sentence: 'To help people have a good day.' });
  j = done(j, 'tr', TRAITS_DONE);
  const parts = partsOf(j);
  assert.deepEqual(parts[0].lines, ['To help people have a good day.']);
  assert.deepEqual(parts[2].lines, ['Energised by people', 'Warm and tuned in to others', 'Organised and steady', 'Calm under pressure', 'Curious and full of ideas']);
  assert.deepEqual(parts.map((p) => p.filled), [true, false, true, false, false]);
  const page = drawProfile(fakeDocument(), j);
  assert.ok(byTag(page, 'p').some((p) => text(p) === '2 of 5 parts of your profile are filled in. Do them in any order.'));
  assert.ok(byClass(page, 'jr-me-part')[0].textContent.includes('To help people have a good day.'));
  assert.deepEqual(byTag(byClass(page, 'jr-me-part')[0], 'a').map((a) => [text(a), a.getAttribute('href')]), [['Change', '#/pp']]);
});

test('“Not really” is believed: the profile does not claim how they tend to be', () => {
  const part = partsOf(done(sam(), 'tr', { ...TRAITS_DONE, fits: 'Not really' }))[2];
  assert.deepEqual([part.filled, part.lines], [false, []]);
  assert.equal(part.note, 'You said the result didn’t sound like you. You can do the statements again.');
});

test('a part begun and not finished is not shown as done, and says Carry on', () => {
  const j = { ...sam(), areas: { tr: { step: 1, hist: [0], started: true, done: false, doneAt: null, answers: { q0: SCALE[1] } } } };
  const page = drawProfile(fakeDocument(), j);
  assert.deepEqual(byTag(byClass(page, 'jr-me-part')[2], 'a').map((a) => [text(a), a.getAttribute('href')]), [['Carry on', '#/tr']]);
});

test('the profile has its address, needs the welcome first, and the map links to it', () => {
  assert.deepEqual(parseRoute('#/me'), { name: 'me' });
  assert.equal(formatRoute({ name: 'me' }), '#/me');
  assert.deepEqual(settle({ name: 'me' }, sam(), DEFS), { name: 'me' });
  assert.deepEqual(settle({ name: 'me' }, newJourney(0), DEFS), { name: 'welcome' });
  const map = drawMap(fakeDocument(), sam(), {});
  assert.ok(byTag(map, 'a').some((a) => text(a) === 'My profile' && a.getAttribute('href') === '#/me'));
});
