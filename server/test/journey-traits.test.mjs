// "How you tend to be" (the owner's go-ahead of 7 December 2026, after the wireframes): twenty statements, the short
// form of the International Personality Item Pool's five-factor markers (public domain; ipip.ori.org, the Mini-IPIP
// key), reworded plainly. Five traits, each from four statements, two of them turned round. No result is a bad one:
// every part of every trait names a strength. The words are ours and wait for the author (wording-changes, me.traits).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newJourney, reduce, areaOf } from '../../journey/engine.mjs';
import { traits, STATEMENTS, SCALE, TRAITS, scoresOf, readingOf } from '../../journey/content/traits.mjs';
import { DEFS } from '../../journey/areas.mjs';
import { walker } from './helpers/area-walk.mjs';

const sam = () => reduce(newJourney(0), { type: 'profile', name: 'Sam', age: '18 to 25' }, DEFS, 1);
const all = (pick) => Object.fromEntries(STATEMENTS.map((s, i) => ['q' + i, pick(s, i)]));

test('twenty statements, four for each of five traits, as the short form turns them round, in turn', () => {
  assert.equal(STATEMENTS.length, 20);
  assert.deepEqual(TRAITS.map((t) => t.id), ['people', 'warm', 'steady', 'calm', 'curious']);
  for (const t of TRAITS) {
    const mine = STATEMENTS.filter((s) => s.trait === t.id);
    assert.deepEqual([mine.length, mine.filter((s) => s.turned).length], [4, t.id === 'curious' ? 3 : 2], t.id);   // as in the short form
  }
  assert.deepEqual(STATEMENTS.slice(0, 5).map((s) => s.trait), ['people', 'warm', 'steady', 'calm', 'curious'], 'no two alike in a row');
  assert.equal(new Set(STATEMENTS.map((s) => s.text)).size, 20);
  assert.equal(SCALE.length, 5);
});

test('a score is the share of the way from one end to the other; a turned statement counts the other way', () => {
  assert.equal(scoresOf({}), null, 'not until every statement is answered');
  assert.equal(scoresOf(all((s, i) => (i === 7 ? undefined : SCALE[2]))), null);
  assert.deepEqual(scoresOf(all(() => SCALE[2])), { people: 50, warm: 50, steady: 50, calm: 50, curious: 50 });
  assert.deepEqual(scoresOf(all((s) => (s.turned ? SCALE[0] : SCALE[4]))), { people: 100, warm: 100, steady: 100, calm: 100, curious: 100 });
  assert.deepEqual(scoresOf(all((s) => (s.trait === 'calm' ? (s.turned ? SCALE[4] : SCALE[0]) : SCALE[2]))).calm, 0);
  assert.equal(scoresOf(all(() => 'nonsense')), null, 'an answer that is not on the scale is no answer');
});

test('every part of every trait has its own words and names a strength: no result is a bad one', () => {
  for (const t of TRAITS) {
    const parts = [0, 50, 100].map((n) => readingOf(t.id, n));
    assert.equal(new Set(parts.map((p) => p.line)).size, 3, t.id);
    for (const p of parts) assert.ok(p.name && p.line.length > 20 && p.strength.length > 20, t.id);
  }
  assert.deepEqual([readingOf('people', 37).name, readingOf('people', 38).name, readingOf('people', 62).name, readingOf('people', 63).name].map((n, i, a) => n === a[0]), [true, false, false, false]);
  assert.equal(readingOf('people', 38).name, readingOf('people', 62).name);
  assert.equal(readingOf('nothing', 50), null);
});

test('the session: it asks first, one statement a screen, then what it found and whether it sounds like them', () => {
  const W = walker(traits);
  const opening = W.view(W.begin(sam()));
  assert.deepEqual([opening.session.title, opening.session.minutes, opening.activity], ['How you tend to be', 4, 'watch']);
  const { j, seen, views } = W.walk(sam(), (v, jn, { answer }) => {
    const pick = v.blocks.find((b) => b.kind === 'choice');
    return pick ? answer(jn, pick.key, pick.key === 'fits' ? 'Mostly' : pick.options[3]) : jn;
  });
  assert.equal(seen.filter((s) => s.startsWith('tr.q/')).length, 20);
  const asked = views.filter((v) => v.stepId === 'tr.q');
  assert.deepEqual([asked[0].say, asked[0].blocks.filter((b) => b.kind === 'label').map((b) => b.text)], [[STATEMENTS[0].text], ['Statement 1 of 20']]);
  assert.deepEqual(asked[0].blocks.find((b) => b.kind === 'choice').options, SCALE);
  const result = views.find((v) => v.stepId === 'tr.found');
  assert.equal(result.blocks.find((b) => b.kind === 'bars').items.length, 5);
  assert.equal(result.blocks.filter((b) => b.kind === 'cards')[0].items.length, 5);
  assert.deepEqual(views.at(-1).blocks.find((b) => b.key === 'fits').options, ['Yes', 'Mostly', 'Not really']);
  assert.equal(areaOf(j, 'tr').done, true);
  assert.equal(traits.keep(areaOf(j, 'tr').answers).length, 5);
  assert.equal(DEFS.tr, traits, 'it can be opened by its address');
});

test('“Not really” is believed: the profile then says so, and the statements can be done again', () => {
  const a = { ...all(() => SCALE[4]), fits: 'Not really' };
  assert.match(traits.doneLine(a), /You know yourself best/);
  assert.equal(traits.summary(a, true), 'You said this doesn’t sound like you.');
  assert.match(traits.summary({ ...a, fits: 'Yes' }, true), / • /);
});
