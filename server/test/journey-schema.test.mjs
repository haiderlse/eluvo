// Sheets (journey/schema.mjs, journey/sheet.mjs): an area that is one document, described by a schema and changed by
// put, add and drop. Nothing gets into the document, from a tap or from storage, that the schema does not allow.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { text, long, number, flag, choice, list, record, rows, table, fits, schemaAt, trimmed, setIn } from '../../journey/schema.mjs';
import { newJourney, areaOf, statusOf, reduce } from '../../journey/engine.mjs';
import { KEY, createStore } from '../../journey/store.mjs';

const JOB = { id: text(24), title: text(), status: choice(['Saved', 'Applied']), dates: record({ Saved: text(10), Applied: text(10) }), fit: list(choice(['a', 'b']), 2), ok: flag() };
const SCHEMA = record({
  name: text(10), about: long(20), n: number(0, 99), ready: flag(), type: choice(['Casual', 'Any']),
  skills: list(text(5), 3), resume: record({ name: text(10), exp: rows({ title: text(10), bullets: list(text(8), 3) }, 2) }),
  jobs: rows(JOB, 3), log: list(text(10), 3, true), plans: table(record({ apps: number(0, 99), set: flag() }), 2, /^\d{4}-\d{2}$/),
});
const freeze = (o) => { if (o && typeof o === 'object') { Object.values(o).forEach(freeze); Object.freeze(o); } return o; };

test('fits: each kind accepts what it should and refuses the wrong type, a value past its max, an unknown field and a row too many', () => {
  const good = { name: 'Sam', about: 'x'.repeat(20), n: 5, ready: true, type: 'Any', skills: ['a', 'b'], resume: { name: 'S', exp: [{ title: 't', bullets: ['one'] }] },
    jobs: [{ id: 'j1', title: 'Barista', status: 'Saved', dates: { Saved: '2026-11-25' }, fit: ['a'], ok: false }], log: ['x'], plans: { '2026-11': { apps: 2, set: true } } };
  assert.equal(fits(SCHEMA, good), true);
  assert.equal(fits(SCHEMA, {}), true, 'every field is optional');
  assert.equal(fits(SCHEMA, { type: null }), true, 'a choice may be nothing');
  const bad = [{ name: 5 }, { name: 'x'.repeat(11) }, { n: 1.5 }, { n: 100 }, { n: '5' }, { ready: 'yes' }, { type: 'Full' }, { skills: 'a' }, { skills: ['a', 'b', 'c', 'd'] }, { skills: [5] }, { skills: ['toolong'] },
    { nope: 1 }, { resume: 'text' }, { resume: { exp: 'text' } }, { resume: { exp: [{ title: 't' }, {}, {}] } }, { resume: { exp: [{ bullets: [{}] }] } }, { resume: { exp: [{ extra: 1 }] } },
    { jobs: [{ status: 'Hired' }] }, { jobs: [null] }, { jobs: {} }, { name: null }, { skills: null }];
  for (const b of bad) assert.equal(fits(SCHEMA, b), false, JSON.stringify(b));
  for (const b of [null, [], 'x', 5, undefined]) assert.equal(fits(SCHEMA, b), false, String(b));
});

test('fits: a table refuses a name that does not match, and the three refused names', () => {
  assert.equal(fits(SCHEMA, { plans: { '2026-11': {}, '2026-12': {} } }), true);
  assert.equal(fits(SCHEMA, { plans: { '2026-11': {}, '2026-12': {}, '2027-01': {} } }), false, 'one too many');
  assert.equal(fits(SCHEMA, { plans: { november: {} } }), false);
  assert.equal(fits(SCHEMA, JSON.parse('{"plans":{"__proto__":{}}}')), false);
  const anyName = record({ t: table(text(5), 5, /./) });
  for (const name of ['constructor', 'prototype']) assert.equal(fits(anyName, { t: { [name]: 'x' } }), false, name);
  assert.equal(fits(SCHEMA, JSON.parse('{"__proto__":{"name":"x"}}')), false, 'nor as a field of a record');
});

test('schemaAt walks names and numbers, and gives null off the edge', () => {
  assert.equal(schemaAt(SCHEMA, ['name']).max, 10);
  assert.equal(schemaAt(SCHEMA, ['resume', 'exp', 0, 'bullets', 2]).max, 8);
  assert.equal(schemaAt(SCHEMA, ['jobs', 1, 'dates', 'Applied']).max, 10);
  assert.equal(schemaAt(SCHEMA, ['plans', '2026-11', 'apps']).t, 'number');
  assert.equal(schemaAt(SCHEMA, []).t, 'record');
  for (const off of [['nope'], ['name', 'x'], ['jobs', 'x'], ['jobs', -1], ['jobs', 1.5], ['plans', 'november'], ['plans', '__proto__'], ['constructor'], ['toString'], ['skills', 0, 0], ['resume', 'exp', 0, 'bullets', 2, 'x']]) {
    assert.equal(schemaAt(SCHEMA, off), null, JSON.stringify(off));
  }
});

test('trimmed cuts text to its max and leaves the rest alone', () => {
  assert.equal(trimmed(text(5), 'abcdefgh'), 'abcde');
  assert.deepEqual(trimmed(list(text(3), 2), ['abcdef', 'x', 'y']), ['abc', 'x']);
  assert.deepEqual(trimmed(record({ title: text(3), n: number(0, 9) }), { title: 'abcdef', n: 4 }), { title: 'abc', n: 4 });
  assert.equal(trimmed(record({ title: text(3) }), { title: 'a', extra: 1 }), undefined, 'a field the schema does not have');
  assert.equal(trimmed(number(0, 9), 12), undefined);
  assert.equal(trimmed(text(5), 5), undefined);
  assert.equal(trimmed(choice(['a']), 'b'), undefined);
  assert.equal(trimmed(flag(), true), true);
  assert.deepEqual(trimmed(rows({ t: text(2) }, 1), [{ t: 'abc' }, { t: 'x' }]), [{ t: 'ab' }]);
});

test('setIn gives a new document and leaves the old one untouched, at every depth', () => {
  const doc = freeze({ name: 'Sam', resume: { exp: [{ title: 'a', bullets: ['x', 'y'] }] }, plans: { '2026-11': { apps: 1 } } });
  const a = setIn(doc, ['resume', 'exp', 0, 'bullets', 1], 'z');
  assert.deepEqual(a.resume.exp[0].bullets, ['x', 'z']);
  assert.deepEqual(doc.resume.exp[0].bullets, ['x', 'y']);
  assert.equal(a.plans, doc.plans, 'what was not on the path is the same object');
  assert.deepEqual(setIn(doc, ['plans', '2026-12', 'apps'], 3).plans, { '2026-11': { apps: 1 }, '2026-12': { apps: 3 } }, 'holders on the way are made');
  assert.deepEqual(setIn({}, ['skills', 0], 'a'), { skills: ['a'] });
  assert.deepEqual(setIn(doc, ['name'], undefined), { resume: doc.resume, plans: doc.plans }, 'undefined takes a field out');
  assert.equal(Object.getPrototypeOf(setIn({}, ['plans', '2026-11'], {}).plans), Object.prototype);
});

// ---------- the engine's sheet actions ----------
const sheet = { id: 'zz', title: 'Sheet', sheet: true, schema: SCHEMA, lit: (a) => (a.ready ? 'done' : 'partial'), seed: (a, ctx) => ({ name: a.name || ctx.name }), summary: () => '' };
const steps = { id: 'yy', title: 'Steps', steps: [{ id: 'yy.a', title: 'A', say: [], blocks: [], complete: () => true }] };
const DEFS = { zz: sheet, yy: steps };
const act = (j, action, now = 5) => reduce(freeze(j), { area: 'zz', ...action }, DEFS, now);
const sam = () => reduce(newJourney(0), { type: 'profile', name: 'Sam', age: '18 to 25' }, DEFS, 1);
const doc = (j) => areaOf(j, 'zz').answers;
const put = (j, path, value) => act(j, { type: 'put', path, value });

test('put sets a field, a field of a row, a place in a list and an entry of a table, and refuses a path the schema does not have', () => {
  let j = put(sam(), ['about'], 'x'.repeat(50));
  assert.equal(doc(j).about.length, 20, 'cut to its max');
  j = put(put(j, ['skills', 0], 'a'), ['skills', 1], 'b');
  assert.deepEqual(doc(j).skills, ['a', 'b']);
  j = put(j, ['plans', '2026-11', 'apps'], 3);
  assert.deepEqual(doc(j).plans, { '2026-11': { apps: 3 } });
  j = act(j, { type: 'add', path: ['jobs'], row: { id: 'j1', title: 'Barista' } });
  j = put(put(j, ['jobs', 0, 'status'], 'Applied'), ['jobs', 0, 'dates', 'Applied'], '2026-11-25');
  assert.deepEqual(doc(j).jobs, [{ id: 'j1', title: 'Barista', status: 'Applied', dates: { Applied: '2026-11-25' } }]);
  assert.deepEqual(doc(put(j, ['about'], null)).about, undefined, 'null clears a field');
  for (const path of [['nope'], ['name', 'x'], ['plans', 'november', 'apps'], ['__proto__'], ['plans', '__proto__', 'apps'], [], 'name', ['a', 'b', 'c', 'd', 'e', 'f', 'g'], [{}]]) {
    assert.equal(put(j, path, 'x'), j, JSON.stringify(path));
  }
});

test('put refuses a row that does not exist and a value of the wrong kind', () => {
  const j = sam();
  assert.equal(put(j, ['jobs', 0, 'title'], 'x'), j, 'no such row');
  assert.equal(put(j, ['skills', 1], 'x'), j, 'a list place past its end');
  assert.equal(put(j, ['skills', 3], 'x'), j);
  assert.equal(put(j, ['n'], 'five'), j);
  assert.equal(put(j, ['type'], 'Full'), j);
  assert.equal(put(j, ['jobs'], 'x'), j);
  assert.equal(put(j, ['resume', 'exp', 0, 'title'], 'x'), j);
  const named = put(j, ['name'], 'Sam');
  assert.equal(put(named, ['name'], 'Sam'), named, 'the same value changes nothing');
});

test('add appends until the rows are full, first: true puts it at the front, and a rolling list drops its oldest', () => {
  let j = sam();
  for (const id of ['a', 'b', 'c']) j = act(j, { type: 'add', path: ['jobs'], row: { id } });
  assert.deepEqual(doc(j).jobs.map((x) => x.id), ['a', 'b', 'c']);
  assert.equal(act(j, { type: 'add', path: ['jobs'], row: { id: 'd' } }), j, 'full');
  const front = act(act(sam(), { type: 'add', path: ['jobs'], row: { id: 'a' } }), { type: 'add', path: ['jobs'], row: { id: 'b' }, first: true });
  assert.deepEqual(doc(front).jobs.map((x) => x.id), ['b', 'a']);
  assert.equal(act(sam(), { type: 'add', path: ['jobs'], row: { id: 'a', extra: 1 } }).areas.zz, undefined, 'a row that does not fit is refused');
  assert.equal(act(sam(), { type: 'add', path: ['name'], row: 'x' }).areas.zz, undefined, 'only to rows and lists');
  let log = sam();
  for (const x of ['1', '2', '3', '4']) log = act(log, { type: 'add', path: ['log'], row: x });
  assert.deepEqual(doc(log).log, ['2', '3', '4']);
  const nested = act(act(sam(), { type: 'add', path: ['resume', 'exp'], row: { title: 't' } }), { type: 'add', path: ['resume', 'exp', 0, 'bullets'], row: 'did it' });
  assert.deepEqual(doc(nested).resume.exp, [{ title: 't', bullets: ['did it'] }]);
});

test('drop takes out one row and refuses an index that is not there', () => {
  let j = sam();
  for (const id of ['a', 'b', 'c']) j = act(j, { type: 'add', path: ['jobs'], row: { id } });
  assert.deepEqual(doc(act(j, { type: 'drop', path: ['jobs'], index: 1 })).jobs.map((x) => x.id), ['a', 'c']);
  for (const index of [3, -1, 1.5, '1', undefined]) assert.equal(act(j, { type: 'drop', path: ['jobs'], index }), j, String(index));
  assert.equal(act(j, { type: 'drop', path: ['name'], index: 0 }), j);
});

test('a step action on a sheet, and a sheet action on a step area, change nothing', () => {
  const j = put(sam(), ['name'], 'Sam');
  for (const type of ['answer', 'next', 'back', 'goto', 'jump', 'restart']) assert.equal(act(j, { type, key: 'name', value: 'x', step: 0, to: 'x' }), j, type);
  for (const type of ['put', 'add', 'drop']) assert.equal(reduce(j, { type, area: 'yy', path: ['name'], value: 'x', row: 'x', index: 0 }, DEFS, 1), j, type);
});

test('start applies seed once, and statusOf follows lit() for a sheet', () => {
  let j = sam();
  assert.equal(statusOf(j, 'zz'), 'none');
  j = act(j, { type: 'start' });
  assert.deepEqual([doc(j).name, statusOf(j, 'zz')], ['Sam', 'partial']);
  assert.equal(act(j, { type: 'start' }), j);
  j = act(put(j, ['name'], 'Else'), { type: 'start' });
  assert.equal(doc(j).name, 'Else');
  const done = put(j, ['ready'], true);
  assert.deepEqual([statusOf(done, 'zz'), areaOf(done, 'zz').doneAt], ['done', 5]);
  const undone = act(done, { type: 'put', path: ['ready'], value: false }, 9);
  assert.deepEqual([statusOf(undone, 'zz'), areaOf(undone, 'zz').doneAt], ['partial', 5], 'no longer done, and the first date is kept');
  assert.equal(areaOf(put(sam(), ['name'], 'x'), 'zz').started, true, 'a change starts it');
});

// Review focus 3.
test('a saved sheet that fits its schema loads; one with an unknown field, a row too many, or a step that is not 0 does not', () => {
  const memory = (text) => { const data = new Map([[KEY, text]]); return { data, getItem: (k) => (data.has(k) ? data.get(k) : null), setItem: (k, v) => { data.set(k, String(v)); }, removeItem: (k) => { data.delete(k); } }; };
  const saved = (answers, extra = {}) => JSON.stringify({ v: 1, created: 1, profile: { name: 'Sam', age: '18 to 25' }, areas: { zz: { step: 0, hist: [], started: true, done: false, doneAt: null, answers, ...extra } } });
  const load = (text) => createStore({ storage: memory(text), defs: DEFS, now: () => 7 }).get();
  const good = { name: 'Sam', jobs: [{ id: 'j1', dates: { Saved: '2026-11-25' } }], plans: { '2026-11': { apps: 2 } } };
  assert.deepEqual(load(saved(good)).areas.zz.answers, good);
  for (const bad of [saved({ nope: 1 }), saved({ jobs: [{}, {}, {}, {}] }), saved({ jobs: [{ title: { a: 1 } }] }), saved({ jobs: [{ status: 'Hired' }] }), saved({ resume: { exp: 'text' } }),
    saved({ name: 'Sam' }, { step: 3 }), saved({ name: 'Sam' }, { hist: [0] }), '{"v":1,"created":1,"profile":{"name":"Sam","age":"18 to 25"},"areas":{"zz":{"step":0,"hist":[],"started":true,"done":false,"doneAt":null,"answers":{"plans":{"__proto__":{}}}}}}']) {
    assert.deepEqual(load(bad), newJourney(7), bad.slice(120, 220));
  }
});

// ---------- from the review of plan 3, 2026-11-25 ----------
// A table had a most on load but not on write: the 37th month's plan was accepted, and the next load threw the whole
// journey away.
test('a table that is full lets its oldest entry go to take a new one, and what the reducer saves always loads again', () => {
  let j = sam();
  for (const key of ['2026-10', '2026-11', '2026-12']) j = put(j, ['plans', key, 'apps'], 1);
  assert.deepEqual(Object.keys(doc(j).plans), ['2026-11', '2026-12'], 'the table takes two: the oldest month went');
  assert.equal(fits(SCHEMA, doc(j)), true);
  assert.deepEqual(doc(put(j, ['plans', '2026-11', 'set'], true)).plans, { '2026-11': { apps: 1, set: true }, '2026-12': { apps: 1 } }, 'an entry already there changes in place');
  const memory = (text) => { const data = new Map([[KEY, text]]); return { getItem: (k) => (data.has(k) ? data.get(k) : null), setItem: (k, v) => { data.set(k, String(v)); }, removeItem: (k) => { data.delete(k); } }; };
  assert.deepEqual(createStore({ storage: memory(JSON.stringify(j)), defs: DEFS, now: () => 7 }).get(), j);
});
