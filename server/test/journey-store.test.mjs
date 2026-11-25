// The journey's store (journey/store.mjs): the journey is kept in the browser's storage, and a broken, blocked or full
// storage never stops a person finishing what they are doing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { KEY, createStore } from '../../journey/store.mjs';
import { newJourney } from '../../journey/engine.mjs';
import { DEFS } from '../../journey/areas.mjs';

function memory(initial = {}) {
  const data = new Map(Object.entries(initial));
  const writes = [];
  return {
    data, writes,
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => { writes.push(k); data.set(k, String(v)); },
    removeItem: (k) => { data.delete(k); },
  };
}
const PROFILE = { type: 'profile', name: 'Sam', age: '18 to 25' };
const make = (storage, now = () => 7) => createStore({ storage, defs: DEFS, now });

test('with nothing saved, get() is a new journey', () => {
  const s = make(memory());
  assert.deepEqual(s.get(), newJourney(7));
  assert.equal(s.saving(), true);
});

test('dispatch saves the new journey under KEY and tells subscribers once', () => {
  const storage = memory(), s = make(storage);
  const seen = [];
  s.subscribe((j) => seen.push(j));
  const j = s.dispatch(PROFILE);
  assert.equal(j.profile.name, 'Sam');
  assert.equal(s.get(), j);
  assert.deepEqual(seen, [j]);
  assert.deepEqual(JSON.parse(storage.data.get(KEY)), j);
  assert.equal(KEY, 'eluvo-journey-v1');
});

test('a second store on the same storage reads what the first saved', () => {
  const storage = memory();
  const first = make(storage);
  first.dispatch(PROFILE);
  first.dispatch({ type: 'answer', area: 'pp', key: 'know', value: 'Not yet' });
  assert.deepEqual(make(storage).get(), first.get());
});

test('saved text that is not JSON, or has no v: 1, or whose areas is not an object: a new journey, and the bad text kept once under KEY + ".bad"', () => {
  const bads = ['{not json', '"a string"', 'null', JSON.stringify({ v: 2, profile: { name: 'x', age: '' }, areas: {} }), JSON.stringify({ v: 1, profile: { name: 'x', age: '' }, areas: [] }),
    JSON.stringify({ v: 1, profile: 'x', areas: {} }), JSON.stringify({ v: 1, profile: { name: 5, age: '' }, areas: {} }),
    JSON.stringify({ v: 1, profile: { name: 'x', age: '' }, areas: { pp: { step: 'two', hist: [], answers: {} } } }),
    JSON.stringify({ v: 1, profile: { name: 'x', age: '' }, areas: { pp: { step: 99, hist: [], started: true, done: false, doneAt: null, answers: {} } } })];
  for (const bad of bads) {
    const storage = memory({ [KEY]: bad });
    const s = make(storage);
    assert.deepEqual(s.get(), newJourney(7), bad);
    assert.equal(storage.data.get(KEY + '.bad'), bad, bad);
  }
  const kept = memory({ [KEY]: '{again', [KEY + '.bad']: 'the first one' });
  make(kept);
  assert.equal(kept.data.get(KEY + '.bad'), 'the first one', 'an earlier kept copy is not written over');
});

test('an area the page no longer has is kept as it was saved, and does no harm', () => {
  const saved = { v: 1, created: 1, profile: { name: 'Sam', age: '18 to 25' }, areas: { zz: { step: 0, hist: [], started: true, done: false, doneAt: null, answers: { a: 'b' } } } };
  const s = make(memory({ [KEY]: JSON.stringify(saved) }));
  assert.deepEqual(s.get(), saved);
});

test('a storage whose setItem throws: dispatch still returns the new journey, saving() is false, nothing is thrown', () => {
  const storage = memory();
  let full = true;
  const set = storage.setItem;
  storage.setItem = (k, v) => { if (full) throw new Error('QuotaExceededError'); set(k, v); };
  const s = make(storage);
  const j = s.dispatch(PROFILE);
  assert.equal(j.profile.name, 'Sam');
  assert.equal(s.get(), j);
  assert.equal(s.saving(), false);
  full = false;
  s.dispatch({ type: 'answer', area: 'pp', key: 'know', value: 'Not yet' });
  assert.equal(s.saving(), true, 'saving again once a write works');
  assert.equal(JSON.parse(storage.data.get(KEY)).profile.name, 'Sam', 'the whole journey is written, not only the last change');
});

test('a storage whose getItem throws (blocked): the store still works in memory', () => {
  const s = createStore({ storage: { getItem() { throw new Error('SecurityError'); }, setItem() { throw new Error('SecurityError'); }, removeItem() { throw new Error('SecurityError'); } }, defs: DEFS, now: () => 7 });
  assert.deepEqual(s.get(), newJourney(7));
  assert.equal(s.dispatch(PROFILE).profile.name, 'Sam');
  assert.equal(s.saving(), false);
  s.clear();
  assert.deepEqual(s.get(), newJourney(7));
});

test('no storage at all: the store works in memory', () => {
  const s = createStore({ storage: null, defs: DEFS, now: () => 7 });
  assert.equal(s.dispatch(PROFILE).profile.name, 'Sam');
  assert.equal(s.saving(), false);
});

test('clear() removes KEY and KEY + ".bad", returns to a new journey and tells subscribers', () => {
  const storage = memory({ [KEY + '.bad']: 'x' }), s = make(storage);
  s.dispatch(PROFILE);
  let told = 0;
  s.subscribe(() => { told += 1; });
  s.clear();
  assert.deepEqual(s.get(), newJourney(7));
  assert.equal(storage.data.has(KEY), false);
  assert.equal(storage.data.has(KEY + '.bad'), false);
  assert.equal(told, 1);
});

test('an action that changes nothing does not write or notify', () => {
  const storage = memory(), s = make(storage);
  s.dispatch(PROFILE);
  const writes = storage.writes.length;
  let told = 0;
  s.subscribe(() => { told += 1; });
  s.dispatch(PROFILE);
  s.dispatch({ type: 'next', area: 'pp' });
  s.dispatch({ type: 'nonsense' });
  assert.equal(storage.writes.length, writes);
  assert.equal(told, 0);
});

test('unsubscribe stops the telling, and one subscriber throwing does not stop the others', () => {
  const s = make(memory());
  const seen = [];
  const off = s.subscribe(() => seen.push('a'));
  s.subscribe(() => { throw new Error('boom'); });
  s.subscribe(() => seen.push('c'));
  s.dispatch(PROFILE);
  off();
  s.dispatch({ type: 'answer', area: 'pp', key: 'know', value: 'Not yet' });
  assert.deepEqual(seen, ['a', 'c', 'c']);
});

// From the branch review, 2026-11-25.
test('a saved answer of the wrong kind (an object, a list holding anything but text) makes the saved journey unusable, not a broken screen', () => {
  const withAnswer = (value) => JSON.stringify({ v: 1, created: 1, profile: { name: 'Sam', age: '18 to 25' }, areas: { pp: { step: 0, hist: [], started: true, done: false, doneAt: null, answers: { reasons: value } } } });
  for (const bad of [{ a: 1 }, [1, 2], [['x']], [null]]) {
    const storage = memory({ [KEY]: withAnswer(bad) });
    assert.deepEqual(make(storage).get(), newJourney(7), JSON.stringify(bad));
    assert.ok(storage.data.has(KEY + '.bad'));
  }
  for (const good of ['text', true, null, 3, ['a', 'b'], []]) assert.equal(make(memory({ [KEY]: withAnswer(good) })).get().profile.name, 'Sam', JSON.stringify(good));
});

test('a saved name longer than 40 characters is cut on the way in', () => {
  const saved = JSON.stringify({ v: 1, created: 1, profile: { name: 'x'.repeat(5000), age: '18 to 25' }, areas: {} });
  assert.equal(make(memory({ [KEY]: saved })).get().profile.name.length, 40);
});

test('reload() reads the storage again: answers cleared elsewhere are gone here too, and subscribers are told', () => {
  const storage = memory(), s = make(storage);
  s.dispatch(PROFILE);
  let told = 0;
  s.subscribe(() => { told += 1; });
  storage.data.delete(KEY);   // what the More page's button, or another tab, does
  s.reload();
  assert.deepEqual(s.get(), newJourney(7));
  assert.equal(told, 1);
  s.reload();
  assert.equal(told, 1, 'nothing changed, nobody told');
});
