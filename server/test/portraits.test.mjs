// The guide picker's small face pictures, made from the avatar service's portraits.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { makeThumbs, thumbArgs, THUMB_PX, jpegSize } from '../live/portraits.mjs';

const hasFfmpeg = spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' }).status === 0;
function tmpdir() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'portraits-'));
  return { d, done: () => fs.rmSync(d, { recursive: true, force: true }) };
}

test('a thumbnail is a square face crop of the portrait, 160 px, as a JPEG', () => {
  assert.equal(THUMB_PX, 160);
  const args = thumbArgs('/p/ali.png', '/t/ali.jpg');
  assert.deepEqual(args.slice(args.indexOf('-i'), args.indexOf('-i') + 2), ['-i', '/p/ali.png']);
  assert.equal(args.at(-1), '/t/ali.jpg');
  assert.match(args[args.indexOf('-vf') + 1], /^crop=.*,scale=160:160$/);
});

test('makeThumbs makes one per guide with a portrait, keeps a fresh one, and skips what it cannot make', () => {
  const t = tmpdir();
  try {
    const from = path.join(t.d, 'p'), to = path.join(t.d, 't');
    fs.mkdirSync(from);
    fs.writeFileSync(path.join(from, 'ali.png'), 'png');
    const calls = [];
    const run = (cmd, args) => { calls.push([cmd, args]); fs.writeFileSync(args.at(-1), 'jpg'); return { status: 0 }; };
    const avatars = { ali: { image: 'ali.png' }, kiran: { image: 'kiran.png' }, zed: { image: '' } };
    assert.deepEqual(makeThumbs({ avatars, ids: ['ali', 'kiran', 'zed', 'bob'], from, to, run }), { ali: true });
    assert.equal(calls.length, 1);
    assert.equal(calls[0][0], 'ffmpeg');
    assert.equal(fs.readFileSync(path.join(to, 'ali.jpg'), 'utf8'), 'jpg');
    assert.deepEqual(fs.readdirSync(to), ['ali.jpg'], 'no temporary file is left');
    assert.deepEqual(makeThumbs({ avatars, ids: ['ali'], from, to, run }), { ali: true });
    assert.equal(calls.length, 1, 'a thumbnail newer than its portrait is kept');
    const failing = () => ({ status: 1 });
    fs.rmSync(path.join(to, 'ali.jpg'));
    assert.deepEqual(makeThumbs({ avatars, ids: ['ali'], from, to, run: failing }), {});
    assert.deepEqual(fs.readdirSync(to), []);
  } finally {
    t.done();
  }
});

test('with ffmpeg, a 1280x720 portrait becomes a 160x160 JPEG', { skip: !hasFfmpeg && 'no ffmpeg' }, () => {
  const t = tmpdir();
  try {
    const src = path.join(t.d, 'ali.png');
    assert.equal(spawnSync('ffmpeg', ['-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=gray:s=1280x720', '-frames:v', '1', src]).status, 0);
    const made = makeThumbs({ avatars: { ali: { image: 'ali.png' } }, ids: ['ali'], from: t.d, to: path.join(t.d, 'thumbs') });
    assert.deepEqual(made, { ali: true });
    const jpg = fs.readFileSync(path.join(t.d, 'thumbs', 'ali.jpg'));
    assert.deepEqual(jpegSize(jpg), { width: 160, height: 160 });
    assert.ok(jpg.length < 20_000, `${jpg.length} bytes`);
  } finally {
    t.done();
  }
});
