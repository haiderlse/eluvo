import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SCRIPT = fileURLToPath(new URL('../../tools/live/bench-brain.mjs', import.meta.url));

test('bench-brain --dry prints a table and writes JSON of the same shape, with no reply text', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bench-test-'));
  try {
    const out = path.join(dir, 'bench.json');
    const r = spawnSync(process.execPath, [SCRIPT, '--dry', '--models', 'model-a,model-b', '--out', out], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    for (const m of ['model-a', 'model-b']) assert.ok(r.stdout.includes(m), m);
    for (const h of ['first-token', 'first-sentence', 'pass']) assert.ok(r.stdout.toLowerCase().includes(h), h);
    assert.ok(!r.stdout.includes('Nice to see you'), 'reply text must not be printed');

    const json = JSON.parse(fs.readFileSync(out, 'utf8'));
    assert.deepEqual(json.models.map((m) => m.model), ['model-a', 'model-b']);
    for (const m of json.models) {
      assert.equal(m.turns, 8);
      for (const k of ['firstTokenP50', 'firstTokenMin', 'firstTokenMax', 'firstSentenceP50', 'totalP50', 'passRate', 'avgWords', 'failedTurns']) {
        assert.equal(typeof m[k], 'number', k);
      }
      assert.equal(m.passRate, 1);
      assert.deepEqual(m.failures, []);
      assert.equal(m.error, null);
    }
    assert.ok(!fs.readFileSync(out, 'utf8').includes('Nice to see you'));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
