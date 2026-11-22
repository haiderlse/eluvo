// The key a removed record is remembered by (profile/record-key.mjs). It is stored, as a hash, for
// as long as the person keeps it removed, so what makes it must never change under it. These hashes
// are pinned: if one of them changes, stored rows stop matching and removed records come back.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { openDb } from '../profile/db.mjs';
import { createStore } from '../profile/store.mjs';
import { createSummarizer } from '../profile/summary.mjs';
import { recordKey, recordKeyV1, normaliseV1, RECORD_KEY_VERSION } from '../profile/record-key.mjs';

const cleanups = [];
after(() => { for (const fn of cleanups.reverse()) fn(); });
const NOTHING = { fields: [], records: [], safety: { out_of_scope: false, support_reason: null } };

const PINNED = [
  ['work_history', { role: 'Barista' }, '39139ba788562f312f01242476a1049bc1456f1617dc05c3fe576d575a9a98e3'],
  ['work_history', { role: '  Barista’s   Helper!! ', how_long: 'two years' }, 'a82daec71e9d4999405154a38004cb441d97a9a2867c0db55c96aa1f1bb6ea42'],
  ['tasks', { type: 'Small action', description: 'Ask one café — today', status: 'to do' }, '4052696f13a848e4182d96349983e50d7e70aae85dded8c1f134b8a17be1e32d'],
  ['parts', { part_voice: 'The Doubter', part_name: 'Dee' }, '616d74a2bb3a63fad1edd34dbf4a157134281c57204ebdc0d48cc870fa3d915a'],
  ['roles_shared', { job_title: 'Ｆｕｌｌ-time Barista (Fitzroy)', employer: 'Corner Cafe' }, '474020a4fc5dbd1d7a66f1a3ea0eafe463a34271b006f27b6836a3543556ab05'],
];

test('recordKeyV1 is pinned: fixed records give fixed hashes, today and after any other change to the code', () => {
  for (const [type, data, hash] of PINNED) assert.equal(recordKeyV1(type, data), hash, `${type} ${JSON.stringify(data)}`);
  assert.equal(RECORD_KEY_VERSION, 1);
  for (const [type, data, hash] of PINNED) assert.equal(recordKey(type, data, 1), hash);
  for (const [type, data, hash] of PINNED) assert.equal(recordKey(type, data), hash, 'the version in use now is 1');
  // its own normalisation: NFKC, lower case, every apostrophe-like mark and all punctuation gone, white space collapsed
  assert.equal(normaliseV1('  Barista’s   Helper!! '), 'baristas helper');
  for (const same of ['barista\'s helper', 'BARISTA`S HELPER', 'Barista‘s\tHelper', 'baristaʼs\nhelper.', 'Baristas helper', 'Ｂarista＇s helper']) assert.equal(normaliseV1(same), 'baristas helper', same);
  assert.equal(normaliseV1('Ask one café — today'), 'ask one café today');
  assert.equal(normaliseV1('Ｆｕｌｌ-time Barista (Fitzroy)'), 'fulltime barista fitzroy');
  // what identifies a record: its required values, or the first it has of those it needs one of; the other details never count
  assert.equal(recordKeyV1('work_history', { role: 'barista', workplace_type: 'Cafe', main_tasks: 'coffee' }), PINNED[0][2]);
  assert.notEqual(recordKeyV1('work_history', { role: 'Waiter' }), PINNED[0][2]);
  assert.equal(recordKeyV1('parts', { part_voice: 'the doubter' }), PINNED[3][2]);
  assert.notEqual(recordKeyV1('tasks', { type: 'Small action', description: 'Ask two cafes' }), PINNED[2][2]);
  // a version this code does not know matches nothing, and neither does something that is not a record
  assert.equal(recordKey('work_history', { role: 'Barista' }, 2), null);
  assert.equal(recordKey('work_history', { role: 'Barista' }, 0), null);
  assert.equal(recordKeyV1('no_such_type', { role: 'Barista' }), null);
  assert.equal(recordKeyV1('work_history', null), null);
});

test('the key shares nothing with the citation fold: changing how quotes are matched cannot change a stored key', () => {
  const source = fs.readFileSync(new URL('../profile/record-key.mjs', import.meta.url), 'utf8');
  assert.deepEqual([...source.matchAll(/^import .* from '([^']+)';$/gm)].map((m) => m[1]).sort(), ['./schema.mjs', 'node:crypto'], 'it takes nothing from summary.mjs');
  const summary = fs.readFileSync(new URL('../profile/summary.mjs', import.meta.url), 'utf8');
  assert.ok(!/export function recordKey|const recordKey\b/.test(summary), 'and summary.mjs has no key of its own');
  assert.ok(!/fold\(|wordsOf\(/.test(source));
});

test('a stored mark is compared by its own version: a version-1 row with a pinned hash still keeps the record out, whatever apostrophes are used; an unknown version matches nothing and breaks nothing', async () => {
  const db = openDb(':memory:');
  cleanups.push(() => db.close());
  const store = createStore(db);
  const user = store.createUser({ email: 'sam@example.com', role: 'user' });
  store.setConsent(user.id, { kind: 'ai', value: 'Yes' });
  store.setConsent(user.id, { kind: 'parts_work', value: 'Yes' });
  assert.deepEqual(db.prepare('PRAGMA table_info(suppressed)').all().map((c) => c.name), ['user_id', 'kind', 'name', 'key', 'at', 'key_version']);
  // a row as it lies in the database: the pinned hash of "baristas helper", written as version 1
  db.prepare("INSERT INTO suppressed (user_id, kind, name, key, at, key_version) VALUES (?, 'record', 'work_history', ?, '2026-11-22T00:00:00.000Z', 1)").run(user.id, PINNED[1][2]);
  const session = (line) => {
    const id = store.openSession({ userId: user.id, mode: 'quest', channel: 'text', storyId: store.currentStory(user.id, 'quest').id });
    store.addTurn(id, 'user', line);
    store.endSession(id, 'ended');
    return id;
  };
  const propose = async (role) => {
    const summarizer = createSummarizer({ store, modelFor: () => ({ json: async () => ({ ...NOTHING, records: [{ type: 'work_history', data: [{ key: 'role', value: role }], turn: 0 }] }) }) });
    return summarizer.summarizeSession(session('I was a barista\'s helper, and a waiter.'));
  };
  for (const role of ['Barista\'s helper', 'barista’s helper', 'BARISTAS HELPER', 'Barista`s  helper.']) {
    const r = await propose(role);
    assert.deepEqual([r.saved, r.dropped.protected, store.recordsOf(user.id, 'work_history').length], [0, 1, 0], role);
  }
  assert.equal((await propose('Waiter')).saved, 1, 'another record is saved as ever');
  // the store writes the version with each mark, and takes a mark away by key and version
  store.suppress(user.id, 'record', 'work_history', PINNED[0][2], 1);
  assert.deepEqual(db.prepare("SELECT key_version AS v FROM suppressed WHERE key = ?").get(PINNED[0][2]).v, 1);
  assert.equal((await propose('barista')).dropped.protected, 1);
  store.unsuppress(user.id, 'record', 'work_history', PINNED[0][2], 1);
  assert.equal((await propose('barista')).saved, 1);
  // a row of a version this code does not know (or of none: one written before versions) matches nothing
  db.prepare('UPDATE suppressed SET key_version = 7 WHERE key = ?').run(PINNED[1][2]);
  assert.equal((await propose('Barista\'s helper')).saved, 1);
  db.prepare("INSERT INTO suppressed (user_id, kind, name, key, at) VALUES (?, 'record', 'work_history', 'an-old-hash', 'x')").run(user.id);
  assert.equal(db.prepare("SELECT key_version AS v FROM suppressed WHERE key = 'an-old-hash'").get().v, 0);
  assert.equal((await propose('Cleaner')).saved, 1);
});
