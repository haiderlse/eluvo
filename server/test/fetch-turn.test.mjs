// tools/live/fetch-turn.mjs: the pinned end-of-turn model, and its download in parallel ranges that a rerun resumes.
// No network: fetch is a fake.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { HASHES, MODEL, SIZE, SOURCE, rangedDownload } from '../../tools/live/fetch-turn.mjs';

test('the model is pinned: one file, by revision, size and SHA-384', () => {
  assert.deepEqual(Object.keys(HASHES), [MODEL]);
  assert.equal(MODEL, 'smart-turn-v3.2-cpu.onnx');
  assert.match(HASHES[MODEL], /^[A-Za-z0-9+/]{64}$/);
  assert.match(SOURCE, /^https:\/\/huggingface\.co\/pipecat-ai\/smart-turn-v3\/resolve\/[0-9a-f]{40}\/smart-turn-v3\.2-cpu\.onnx$/);
  assert.equal(SIZE, 8679182);
});

// a server that honours byte ranges, counting what it sent
function rangeServer(body, { status = 206 } = {}) {
  const log = { bytes: 0, ranges: [] };
  const fetchImpl = async (url, opts) => {
    const m = /^bytes=(\d+)-(\d+)$/.exec(opts.headers.Range);
    const from = Number(m[1]), to = Number(m[2]);
    log.ranges.push([from, to]);
    const part = status === 206 ? body.subarray(from, to + 1) : body;
    log.bytes += part.length;
    return { ok: true, status, arrayBuffer: async () => part.buffer.slice(part.byteOffset, part.byteOffset + part.length) };
  };
  return { log, fetchImpl };
}

test('the ranges cover the file exactly, in order, and the parts are removed afterwards', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'turn-'));
  try {
    const body = Buffer.from(Array.from({ length: 1003 }, (_, i) => i % 251));
    const s = rangeServer(body);
    const got = await rangedDownload('http://x/m', body.length, path.join(dir, 'parts'), { parts: 4, fetchImpl: s.fetchImpl });
    assert.ok(Buffer.from(got).equals(body));
    assert.equal(s.log.bytes, body.length);
    assert.equal(s.log.ranges.length, 4);
    assert.ok(!fs.existsSync(path.join(dir, 'parts')));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('a rerun resumes each part from what is already on disk', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'turn-'));
  try {
    const body = Buffer.from(Array.from({ length: 1000 }, (_, i) => (i * 7) % 256)), parts = path.join(dir, 'parts');
    fs.mkdirSync(parts);
    fs.writeFileSync(path.join(parts, '0'), body.subarray(0, 250));   // part 0 complete
    fs.writeFileSync(path.join(parts, '1'), body.subarray(250, 300));  // part 1 half way
    const s = rangeServer(body);
    const got = await rangedDownload('http://x/m', body.length, parts, { parts: 4, fetchImpl: s.fetchImpl });
    assert.ok(Buffer.from(got).equals(body));
    assert.equal(s.log.bytes, 1000 - 300);
    assert.deepEqual(s.log.ranges.sort((a, b) => a[0] - b[0]), [[300, 499], [500, 749], [750, 999]]);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('a server that ignores ranges is an error, and a part longer than its range is started again', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'turn-'));
  try {
    const body = Buffer.alloc(100, 1);
    await assert.rejects(rangedDownload('http://x/m', 100, path.join(dir, 'p'), { parts: 2, fetchImpl: rangeServer(body, { status: 200 }).fetchImpl }), /range/);
    const parts = path.join(dir, 'q');
    fs.mkdirSync(parts);
    fs.writeFileSync(path.join(parts, '0'), Buffer.alloc(80, 9));   // too long for its 50 bytes: not trusted
    const got = await rangedDownload('http://x/m', 100, parts, { parts: 2, fetchImpl: rangeServer(body).fetchImpl });
    assert.ok(Buffer.from(got).equals(body));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
