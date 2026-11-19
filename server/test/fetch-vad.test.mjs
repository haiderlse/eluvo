// The hash check behind tools/live/fetch-vad.mjs: a good file stays, a tampered file is deleted. No network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checkFile, sha384, HASHES } from '../../tools/live/fetch-vad.mjs';

test('checkFile keeps a file that matches and deletes one that was tampered with', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vad-'));
  try {
    const table = { 'good.js': sha384(Buffer.from('console.log(1)')), 'bad.js': sha384(Buffer.from('console.log(1)')) };
    fs.writeFileSync(path.join(dir, 'good.js'), 'console.log(1)');
    fs.writeFileSync(path.join(dir, 'bad.js'), 'console.log(2) // tampered');
    assert.equal(checkFile(dir, 'good.js', table), true);
    assert.ok(fs.existsSync(path.join(dir, 'good.js')));
    assert.equal(checkFile(dir, 'bad.js', table), false);
    assert.ok(!fs.existsSync(path.join(dir, 'bad.js')));
    assert.equal(checkFile(dir, 'missing.js', table), false);
    assert.equal(checkFile(dir, 'unlisted.js', table), false);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('the pinned table covers the six files Live loads, as SHA-384 base64', () => {
  assert.equal(Object.keys(HASHES).length, 6);
  for (const h of Object.values(HASHES)) assert.match(h, /^[A-Za-z0-9+/]{64}$/);
});
