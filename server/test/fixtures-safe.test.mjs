// M8: nothing in the tests could be a real person's phone number or email address. Australian mobile numbers are
// from ACMA's range for fiction (0491 570 006 to 0491 570 159), and email addresses are at example.com.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const files = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(path.join(dir, e.name)) : /\.(mjs|json)$/.test(e.name) ? [path.join(dir, e.name)] : []));
const SELF = fileURLToPath(import.meta.url);

test('every Australian mobile number in the tests is in ACMA\'s fiction range', () => {
  let seen = 0;
  for (const file of files(here)) {
    if (file === SELF) continue;
    const text = fs.readFileSync(file, 'utf8');
    for (const m of text.matchAll(/(?<![\d.])(?:\+61[ .–-]?|0)4\d{2}[ ._/–-]?\d{3}[ ._/–-]?\d{3}/g)) {
      const n = Number(m[0].replace(/^\+61/, '0').replace(/\D/g, '').slice(1)); // 491570156
      assert.ok(n >= 491570006 && n <= 491570159, `${path.basename(file)}: ${m[0]}`);
      seen += 1;
    }
  }
  assert.ok(seen > 20, 'the numbers were found');
});

test('every email address in the tests is at example.com (or a name under it, or another reserved example name)', () => {
  let seen = 0;
  for (const file of files(here)) {
    if (file === SELF) continue;
    const text = fs.readFileSync(file, 'utf8');
    for (const m of text.matchAll(/[A-Za-z0-9._%+-]+@([A-Za-z0-9.-]+\.[A-Za-z]{2,})/g)) {
      // example.com.pdf is a file name in a test of names, and example..com a deliberately broken address
      assert.match(m[1].toLowerCase(), /(^|\.)example\.(com|org)(\.au|\.pdf)?$|^example\.\.com$/, `${path.basename(file)}: ${m[0]}`);
      seen += 1;
    }
  }
  assert.ok(seen > 100, 'the addresses were found');
});
