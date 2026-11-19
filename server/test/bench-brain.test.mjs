import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { checkReply } from '../../tools/live/bench-brain.mjs';

const SCRIPT = fileURLToPath(new URL('../../tools/live/bench-brain.mjs', import.meta.url));

function runDry(extra) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bench-test-'));
  const out = path.join(dir, 'bench.json');
  const r = spawnSync(process.execPath, [SCRIPT, '--dry', '--out', out, ...extra], { encoding: 'utf8' });
  const json = fs.existsSync(out) ? JSON.parse(fs.readFileSync(out, 'utf8')) : null;
  const raw = fs.existsSync(out) ? fs.readFileSync(out, 'utf8') : '';
  fs.rmSync(dir, { recursive: true, force: true });
  return { r, json, raw };
}

const reply = (words, step) => `@@EMO warm\n${Array.from({ length: words }, () => 'word').join(' ')}.\n@@STATE ${JSON.stringify(step === undefined ? {} : { step })}`;

test('bench-brain --dry prints the new table and writes JSON of the same shape, with no reply text', () => {
  const { r, json, raw } = runDry(['--models', 'model-a,model-b']);
  assert.equal(r.status, 0, r.stderr);
  for (const m of ['model-a', 'model-b']) assert.ok(r.stdout.includes(m), m);
  const lower = r.stdout.toLowerCase();
  for (const h of ['first sentence', 'cold start', 'first chunk (hidden tag)', 'pass', 'over limit']) assert.ok(lower.includes(h), h);
  assert.ok(r.stdout.includes('Text-only turns on a warm process. With the camera on, the server starts a fresh process for each turn, so real first-word times will be somewhat higher.'));
  assert.ok(!r.stdout.includes('Nice to see you'), 'reply text must not be printed');
  assert.deepEqual(json.models.map((m) => m.model), ['model-a', 'model-b']);
  for (const m of json.models) {
    assert.equal(m.turns, 8);
    assert.equal(m.warmTurns, 7);
    for (const k of ['coldSentence', 'firstSentenceP50', 'firstSentenceMin', 'firstSentenceMax', 'firstChunkP50', 'totalP50', 'passRate', 'avgWordsNonScene', 'overLimit', 'failedTurns']) {
      assert.equal(typeof m[k], 'number', k);
    }
    assert.equal(m.passRate, 1);
    assert.deepEqual(m.failures, []);
    assert.equal(m.error, null);
    assert.deepEqual(m.perTurn.map((t) => t.cold), [true, false, false, false, false, false, false, false]);
    assert.ok(m.perTurn.every((t) => t.step === 1));
  }
  assert.ok(!raw.includes('Nice to see you'));
});

test('word limit depends on the arc step: 70 for the scene, 45 otherwise, missing step flagged', () => {
  assert.ok(!checkReply(reply(70, 3)).failed.includes('word-limit'));
  assert.ok(checkReply(reply(71, 3)).failed.includes('word-limit'));
  assert.ok(!checkReply(reply(45, 2)).failed.includes('word-limit'));
  assert.ok(checkReply(reply(46, 2)).failed.includes('word-limit'));
  const missing = checkReply(reply(45));
  assert.ok(missing.failed.includes('no_step'));
  assert.ok(!missing.failed.includes('word-limit'));
  assert.ok(checkReply(reply(46)).failed.includes('word-limit'));
  assert.equal(checkReply(reply(5, 3)).step, 3);
});

test('models are interleaved by turn: the sequence numbers alternate', () => {
  const { r, json } = runDry(['--models', 'model-a,model-b']);
  assert.equal(r.status, 0, r.stderr);
  const all = json.models.flatMap((m) => m.perTurn.map((t) => ({ model: m.model, seq: t.seq, turn: t.turn })));
  all.sort((x, y) => x.seq - y.seq);
  assert.equal(all.length, 16);
  assert.deepEqual(all.map((t) => t.model), Array.from({ length: 8 }, () => ['model-a', 'model-b']).flat());
  assert.deepEqual(all.map((t) => t.turn), [1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8]);
});

test('--runs 2 pools 14 warm turns per model', () => {
  const { r, json } = runDry(['--models', 'model-a,model-b', '--runs', '2']);
  assert.equal(r.status, 0, r.stderr);
  for (const m of json.models) {
    assert.equal(m.turns, 16);
    assert.equal(m.warmTurns, 14);
    assert.equal(m.perTurn.filter((t) => t.cold).length, 2);
  }
});

test('--out without a value exits non-zero with a clear message', () => {
  for (const args of [['--dry', '--out'], ['--dry', '--out', '--models', 'a']]) {
    const r = spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8' });
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, /--out needs a value/);
  }
});
