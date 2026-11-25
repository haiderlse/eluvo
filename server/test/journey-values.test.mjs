// The Values area (journey/content/values-data.mjs, journey/content/values.mjs): her 134 values and her ten steps, in
// the wording of the trial (version 1794966428-ef0b).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { VALS, VALUE_DESC, VALUE_GROUP } from '../../journey/content/values-data.mjs';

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
