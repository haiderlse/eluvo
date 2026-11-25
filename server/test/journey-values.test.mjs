// The Values area (journey/content/values-data.mjs, journey/content/values.mjs): her 134 values and her ten steps, in
// the wording of the trial (version 1794966428-ef0b).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { VALS, VALUE_DESC, VALUE_GROUP } from '../../journey/content/values-data.mjs';
import { values, pairsOf, topThree } from '../../journey/content/values.mjs';
import { newJourney, areaOf, reduce, viewStep, contextOf, statusOf } from '../../journey/engine.mjs';
import { createStore } from '../../journey/store.mjs';
import { areaText, screenText } from '../../journey/text.mjs';
import { DEFS } from '../../journey/areas.mjs';
import { matches } from './helpers/journey-fixtures.mjs';

const TRIAL = new URL('../../docs/journey/source/trial-1794966428-ef0b.html', import.meta.url);

test('the values data is the trial\'s', () => {
  assert.deepEqual(VALS.themes.map((t) => [t.id, t.v.length]), [['people', 19], ['difference', 11], ['achieve', 17], ['growth', 17], ['freedom', 12], ['stability', 16], ['character', 14], ['quality', 10], ['joy', 15], ['faith', 3]]);
  const names = VALS.themes.flatMap((t) => t.v);
  assert.equal(names.length, 134);
  assert.equal(new Set(names).size, 134);
  for (const n of names) {
    assert.ok(typeof VALUE_DESC[n] === 'string' && VALUE_DESC[n], n);
    assert.ok(VALS.themes.some((t) => t.id === VALUE_GROUP[n] && t.v.includes(n)), n);
  }
  assert.equal(Object.keys(VALUE_DESC).length, 134);
  assert.deepEqual([VALS.peak.length, VALS.upset.length, VALS.must.length], [8, 9, 12]);
  for (const m of [...VALS.peak, ...VALS.upset, ...VALS.must]) {
    assert.ok(m.t && (m.r || m.s), m.t);
    for (const v of m.v) assert.ok(names.includes(v), m.t + ': ' + v);
  }
  assert.equal(VALS.criteria.length, 3);
  assert.deepEqual(Object.keys(VALS.statements), VALS.themes.map((t) => t.id));
  assert.ok(Object.isFrozen(VALS) && Object.isFrozen(VALS.themes[0].v) && Object.isFrozen(VALUE_DESC) && Object.isFrozen(VALUE_GROUP));
  if (!fs.existsSync(TRIAL)) return;   // her copy is not in the repository until she agrees
  const line = fs.readFileSync(TRIAL, 'utf8').split('\n')[179];
  assert.deepEqual(JSON.parse(JSON.stringify(VALS)), JSON.parse(line.replace(/^const VALS = /, '').replace(/;\s*$/, '')));
});

// ---------- the area ----------
// The two fixture files are every screen of the area as text, for two fixed people. They were read line by line
// against the trial (lines 711 to 781) on 2026-11-25; a change to them is a change to her wording, and needs an entry
// in journey/wording-changes.json.
const begin = () => reduce(newJourney(0), { type: 'profile', name: 'Sam', age: '18 to 25' }, DEFS, 1);
const A = (j, key, value, where) => reduce(j, { type: 'answer', area: 'vl', key, value, ...(where === undefined ? {} : { at: where }) }, DEFS, 2);
const N = (j) => reduce(j, { type: 'next', area: 'vl' }, DEFS, 3);
const B = (j) => reduce(j, { type: 'back', area: 'vl' }, DEFS, 3);
const va = (j) => areaOf(j, 'vl');
const see = (j) => viewStep(values, va(j), contextOf(j, 5));
const tap = (j, value) => A(j, 'coll', (va(j).answers.coll || []).includes(value) ? va(j).answers.coll.filter((v) => v !== value) : [...(va(j).answers.coll || []), value]);
const moment = (list, t) => list.find((m) => m.t === t);

// Up to the shortlist: three moments, two values tapped in each, then the full list as it is.
function collected(extra = []) {
  let j = N(A(begin(), 'know', 'I have a rough idea'));
  for (const [key, list, t] of [['peak', VALS.peak, 'I helped someone'], ['upset', VALS.upset, 'I was treated unfairly'], ['must', VALS.must, 'Close family and friends']]) {
    j = A(j, key, [t]);
    for (const v of moment(list, t).v.slice(0, 2)) j = tap(j, v);
    j = N(j);
  }
  for (const v of extra) j = tap(j, v);
  return N(j);   // now on the shortlist
}
// Answer every pair: the first of the two each time, or what choose says ('' skips).
function compared(j, choose = (a) => a) {
  let out = N(j);
  for (;;) {
    const pick = see(out).blocks.find((b) => b.key === 'pick' && b.kind === 'choice');
    if (!pick) return out;
    out = A(out, 'pick', choose(pick.options[0][0], pick.options[1][0]));
  }
}
function finished(j) {
  let out = N(compared(j));                           // the top three
  out = N(out);                                       // make them yours
  for (const v of va(out).answers.top) out = A(out, 'phr', VALS.statements[VALUE_GROUP[v]][0], v);
  out = N(out);
  return N(A(out, 'review', 'Yes, these are mine'));
}
const MANY = VALS.themes.flatMap((t) => t.v.slice(0, 2));   // twenty more, two from each group

test('Values has her ten steps, in her order, with her titles and times', () => {
  assert.equal(values.id, 'vl');
  assert.equal(values.title, 'Values');
  assert.deepEqual(values.steps.map((s) => [s.id, s.title, s.time]), [
    ['vl.know', 'What we’re looking for', 'about 3 minutes'],
    ['vl.peak', 'A time you felt proud', 'about 3 minutes'],
    ['vl.upset', 'A time something bugged you', 'about 3 minutes'],
    ['vl.must', 'What you must have', 'about 3 minutes'],
    ['vl.all', 'Look through all the values', 'about 5 minutes'],
    ['vl.short', 'Your shortlist', 'about 3 minutes'],
    ['vl.compare', 'Compare them', 'about 4 minutes'],
    ['vl.top', 'Your top three', 'about 1 minute'],
    ['vl.yours', 'Make them yours', 'about 3 minutes'],
    ['vl.review', 'Review with fresh eyes', 'now or later'],
  ]);
  assert.equal(DEFS.vl, values);
});

test('every screen for Sam matches vl.sam.txt', () => {
  const j = finished(collected());
  assert.equal(statusOf(j, 'vl'), 'done');
  matches('vl.sam.txt', areaText(values, { name: 'Sam', answers: va(j).answers }));
});

test('every screen for a person who collected 20 values matches vl.many.txt', () => {
  const j = finished(collected(MANY));
  assert.ok(va(j).answers.coll.length >= 20);
  matches('vl.many.txt', areaText(values, { name: 'Sam', answers: va(j).answers }));
});

test('one pair on screen: its count as a status line, the two values with what they mean, and a way to skip', () => {
  const j = N(collected());
  assert.equal(screenText(see(j)).split('\n').slice(3, 7).join('\n'),
    ['i: Pair 1 of 15', '( ) Compassion — Caring when others are struggling, and wanting to help', '( ) Service — ' + VALUE_DESC.Service, '[Too hard to choose, skip this one]'].join('\n'));
  assert.equal(see(j).blocks[0].live, true);
  assert.equal(see(j).canNext, false);
  assert.deepEqual([see(j).blocks[2].key, see(j).blocks[2].value], ['pick', ''], 'the skip link answers with nothing, which counts for neither');
  assert.deepEqual(va(A(j, see(j).blocks[2].key, see(j).blocks[2].value)).answers.picks, ['']);
});

test('a value ticked in one moment shows as ticked in the full list, and the count is the same on both', () => {
  let j = N(A(begin(), 'know', 'Not yet'));
  j = tap(A(j, 'peak', ['I helped someone']), 'Compassion');
  const chips = see(j).blocks.find((b) => b.kind === 'chips' && b.key === 'coll');
  assert.deepEqual([chips.value, chips.other, chips.most], [['Compassion'], false, 134]);
  assert.equal(see(j).blocks.at(-1).text, '1 collected');
  j = N(A(N(A(N(j), 'upset', ['I was left out'])), 'must', ['My faith']));
  const all = see(j);
  assert.equal(all.stepId, 'vl.all');
  assert.equal(all.blocks[0].text, '1 collected');
  const people = all.blocks.find((b) => b.kind === 'picks' && b.summary === 'People and belonging');
  assert.ok(people.value.includes('Compassion') && people.options.includes('Compassion'));
  assert.equal(all.blocks.filter((b) => b.kind === 'picks').length, 10);
  assert.deepEqual([all.canNext, all.nextLabel], [false, 'Collect at least 3']);
  j = tap(tap(j, 'Love'), 'Honesty');
  assert.deepEqual([see(j).canNext, see(j).nextLabel, see(j).blocks[0].text], [true, 'Next', '3 collected']);
});

test('the shortlist starts as the first six collected, takes six at most, and needs three', () => {
  const j = collected(MANY);
  const v = see(j);
  assert.equal(v.stepId, 'vl.short');
  assert.match(v.say[0], /^You collected 2\d\. Let’s keep the six that pass the three tests best/);
  const picks = v.blocks[0];
  assert.deepEqual([picks.kind, picks.max, picks.value.length, picks.options.length], ['picks', 6, 6, va(j).answers.coll.length]);
  assert.deepEqual(picks.value, va(j).answers.coll.slice(0, 6));
  const two = A(j, 'short', picks.value.slice(0, 2));
  assert.deepEqual([see(two).canNext, see(two).nextLabel], [false, 'Keep at least 3']);
  assert.equal(see(collected()).say[0], 'Here are the values you collected. Untick any that don’t pass the three tests.');
});

test('six shortlisted values make 15 pairs, three make 3', () => {
  assert.equal(pairsOf(['a', 'b', 'c', 'd', 'e', 'f']).length, 15);
  assert.deepEqual(pairsOf(['a', 'b', 'c']), [['a', 'b'], ['a', 'c'], ['b', 'c']]);
  assert.deepEqual(pairsOf([]), []);
});

test('a pick is counted once and the next pair is shown; a skip counts for neither', () => {
  let j = N(A(collected(), 'short', ['Compassion', 'Service', 'Fairness']));
  assert.equal(see(j).blocks[0].text, 'Pair 1 of 3');
  j = A(j, 'pick', 'Service');
  assert.deepEqual([va(j).answers.picks, va(j).answers.pick, see(j).blocks[0].text], [['Service'], null, 'Pair 2 of 3']);
  assert.notEqual(see(j).blocks[1].id, 'pair0', 'a new block, so the page puts focus on it');
  const same = A(j, 'pick', 'Service');
  assert.deepEqual(va(same).answers.picks, ['Service'], 'a value that is not one of the two on screen counts for nothing');
  j = A(j, 'pick', '');
  assert.deepEqual(va(j).answers.picks, ['Service', '']);
  j = A(j, 'pick', 'Fairness');
  assert.deepEqual(see(j).blocks.map((b) => b.text), ['All done. Press Next to see your top three.']);
  assert.equal(see(j).canNext, true);
  assert.deepEqual(va(A(j, 'pick', 'Fairness')).answers.picks.length, 3, 'nothing is counted past the last pair');
  assert.deepEqual(va(N(j)).answers.top, ['Service', 'Fairness', 'Compassion']);
});

test('topThree puts the most wins first and keeps the shortlist\'s order between equals', () => {
  const short = ['a', 'b', 'c', 'd'];
  assert.deepEqual(topThree(short, ['b', 'c', 'd', 'c', 'b', 'c']), ['c', 'b', 'd']);
  assert.deepEqual(topThree(short, ['', '', '', '', '', '']), ['a', 'b', 'c']);
  assert.deepEqual(topThree(short, []), ['a', 'b', 'c']);
  assert.deepEqual(topThree(['a', 'b'], ['b']), ['b', 'a']);
  assert.deepEqual(topThree(short, ['zz', 'constructor', 'b']), ['b', 'a', 'c'], 'a name that is not on the shortlist wins nothing');
});

test('coming back to the pairs after a reload is at the same pair', () => {
  const data = new Map();
  const storage = { getItem: (k) => (data.has(k) ? data.get(k) : null), setItem: (k, v) => { data.set(k, String(v)); }, removeItem: (k) => { data.delete(k); } };
  const first = createStore({ storage, defs: DEFS, now: () => 7 });
  first.dispatch({ type: 'profile', name: 'Sam', age: '18 to 25' });
  const seeStore = (s) => viewStep(values, areaOf(s.get(), 'vl'), contextOf(s.get(), 7));
  const j = N(collected());
  data.set('eluvo-journey-v1', JSON.stringify(j));
  const store = createStore({ storage, defs: DEFS, now: () => 7 });
  for (let i = 0; i < 6; i += 1) store.dispatch({ type: 'answer', area: 'vl', key: 'pick', value: seeStore(store).blocks[1].options[0][0] });
  assert.equal(seeStore(store).blocks[0].text, 'Pair 7 of 15');
  const again = createStore({ storage, defs: DEFS, now: () => 7 });
  assert.equal(seeStore(again).blocks[0].text, 'Pair 7 of 15');
  again.dispatch({ type: 'goto', area: 'vl', step: 5 });
  again.dispatch({ type: 'next', area: 'vl' });
  assert.equal(seeStore(again).blocks[0].text, 'Pair 7 of 15', 'looking at the shortlist and coming back keeps the pairs done');
});

// Review focus 1: an earlier answer changed after later ones depend on it.
test('unticking a shortlisted value restarts the pairs and takes it out of the top three', () => {
  const done = finished(collected(MANY));
  const top = va(done).answers.top;
  let j = reduce(done, { type: 'goto', area: 'vl', step: 5 }, DEFS, 4);
  j = A(j, 'short', va(j).answers.short.filter((v) => v !== top[0]));
  j = N(j);
  assert.equal(see(j).blocks[0].text, 'Pair 1 of 10');
  assert.deepEqual(va(j).answers.picks, []);
  // and by the address, straight to the top three, without doing the pairs again
  const jumped = reduce(A(reduce(done, { type: 'goto', area: 'vl', step: 5 }, DEFS, 4), 'short', va(done).answers.short.filter((v) => v !== top[0])), { type: 'goto', area: 'vl', step: 7 }, DEFS, 4);
  const shown = see(jumped).blocks.map((b) => b.value);
  assert.equal(shown.length, 3);
  assert.ok(!shown.includes(top[0]));
  assert.equal(new Set(shown).size, 3);
  for (const v of shown) assert.ok(va(jumped).answers.short.includes(v));
  // unticked from the full list instead: gone from the shortlist, the top three and the keep card
  const gone = reduce(tap(reduce(done, { type: 'goto', area: 'vl', step: 4 }, DEFS, 4), top[1]), { type: 'goto', area: 'vl', step: 9 }, DEFS, 4);
  assert.ok(!values.keep(va(gone).answers).some((k) => k.text.includes(top[1])));
  assert.ok(!values.summary(va(gone).answers, true).includes(top[1]));
  for (let i = 0; i < 10; i += 1) assert.doesNotThrow(() => viewStep(values, { ...va(gone), step: i }, contextOf(gone, 5)));
});

test('the top three must differ before Next', () => {
  let j = N(compared(collected()));
  assert.equal(see(j).stepId, 'vl.top');
  assert.deepEqual(see(j).blocks.map((b) => [b.kind, b.label, b.at]), [['select', '1.', 0], ['select', '2.', 1], ['select', '3.', 2]]);
  assert.deepEqual(see(j).blocks[0].options, va(j).answers.short);
  assert.equal(see(j).canNext, true);
  j = A(j, 'top', va(j).answers.top[0], 1);
  assert.equal(see(j).canNext, false);
  assert.equal(N(j), j);
});

test('"Make them yours": a box for each of the three with what the value means, ideas to tap, and all three needed', () => {
  let j = N(N(compared(collected())));
  const v = see(j), top = va(j).answers.top;
  assert.deepEqual(v.blocks.map((b) => b.kind), ['text', 'suggest', 'text', 'suggest', 'text', 'suggest']);
  assert.equal(v.blocks[0].label, top[0] + ': ' + VALUE_DESC[top[0]]);
  assert.deepEqual(v.blocks[1].options, VALS.statements[VALUE_GROUP[top[0]]].slice(0, 4));
  assert.deepEqual([v.blocks[0].at, v.blocks[1].at], [top[0], top[0]]);
  j = A(A(j, 'phr', 'mine', top[0]), 'phr', '   ', top[1]);
  assert.equal(see(j).canNext, false);
  j = A(A(j, 'phr', 'two', top[1]), 'phr', 'three', top[2]);
  assert.equal(see(j).canNext, true);
});

test('"Let me change something" returns to the top three, and Next from there goes on to "Make them yours"', () => {
  let j = N(N(compared(collected())));
  for (const v of va(j).answers.top) j = A(j, 'phr', 'x', v);
  j = N(A(N(j), 'review', 'Let me change something'));
  assert.equal(see(j).stepId, 'vl.top');
  assert.equal(va(j).done, false);
  j = N(j);
  assert.equal(see(j).stepId, 'vl.yours');
  assert.equal(see(B(j)).stepId, 'vl.top');
});

test('the area walks from start to done by answers and Next alone, and the map row then reads the three values', () => {
  const j = finished(collected());
  const a = va(j);
  assert.equal(a.done, true);
  assert.deepEqual(a.answers.top, ['Compassion', 'Service', 'Fairness']);
  assert.equal(values.summary(a.answers, true), 'Compassion • Service • Fairness');
  assert.equal(values.summary(a.answers, false), '');
  assert.deepEqual(values.keep(a.answers).map((k) => [k.kind, k.text]), [
    ['strong', '1. Compassion'], ['small', VALS.statements.people[0]], ['strong', '2. Service'], ['small', VALS.statements[VALUE_GROUP.Service][0]], ['strong', '3. Fairness'], ['small', VALS.statements[VALUE_GROUP.Fairness][0]]]);
  assert.equal(values.doneTitle(a.answers), 'Your top three values.');
  assert.equal(values.doneLine(a.answers), 'These help you choose jobs that fit, and they become V moments on your map when you live them at work.');
});

test('a collected name that is not one of her values is never shown or counted', () => {
  let j = A(collected(), 'coll', ['constructor', '<b>', 'Love', 'Honesty', 'Loyalty']);
  j = reduce(reduce(j, { type: 'back', area: 'vl' }, DEFS, 3), { type: 'next', area: 'vl' }, DEFS, 3);
  assert.deepEqual(see(j).blocks[0].options, ['Love', 'Honesty', 'Loyalty']);
  assert.deepEqual(va(j).answers.short, ['Love'], 'the shortlist keeps only what is still collected');
  assert.deepEqual([see(j).canNext, see(j).nextLabel], [false, 'Keep at least 3']);
});
