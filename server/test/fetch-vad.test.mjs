// The hash check behind tools/live/fetch-vad.mjs: a good file stays, a tampered file is deleted. No network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checkFile, ensureFile, sha384, HASHES } from '../../tools/live/fetch-vad.mjs';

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

test('an existing tampered file is replaced; a good one is kept; a failed download leaves nothing', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vad-'));
  try {
    const table = { 'a.js': sha384(Buffer.from('good')) };
    let downloads = 0;
    const good = async () => { downloads++; return Buffer.from('good'); };
    fs.writeFileSync(path.join(dir, 'a.js'), 'tampered');
    assert.equal(await ensureFile(dir, 'a.js', good, table), 'downloaded');
    assert.equal(fs.readFileSync(path.join(dir, 'a.js'), 'utf8'), 'good');
    assert.equal(await ensureFile(dir, 'a.js', good, table), 'kept');
    assert.equal(downloads, 1);
    // a download that is itself wrong is reported and deleted
    fs.rmSync(path.join(dir, 'a.js'));
    assert.equal(await ensureFile(dir, 'a.js', async () => Buffer.from('evil'), table), 'mismatch');
    assert.ok(!fs.existsSync(path.join(dir, 'a.js')));
    // a failed download removes a stale file
    fs.writeFileSync(path.join(dir, 'a.js'), 'tampered');
    await assert.rejects(ensureFile(dir, 'a.js', async () => { throw new Error('offline'); }, table), /offline/);
    assert.ok(!fs.existsSync(path.join(dir, 'a.js')));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
