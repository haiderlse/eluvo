// Eluvo's guide as a kangaroo (the owner's ask of 13 December 2026: "instead of blob show a kangaroo character"),
// in place of the "E" in a circle, everywhere the guide speaks. It is decoration: the guide's words are always there.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { guideAvatar } from '../../journey/guide.mjs';
import { fakeDocument, byTag } from './helpers/fake-dom.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

test('the guide is a kangaroo drawing, hidden from screen readers', () => {
  const node = guideAvatar(fakeDocument());
  assert.equal(node.className, 'jr-avatar');
  assert.equal(node.getAttribute('aria-hidden'), 'true');
  assert.equal(node.textContent, '', 'no letter');
  const art = byTag(node, 'svg')[0];
  assert.equal(art.getAttribute('viewBox'), '44 6 72 72', 'its head, from the whole drawing');
  assert.equal(art.getAttribute('class'), 'jr-guide-art');
  assert.ok(byTag(art, 'path').length >= 12, 'ears, head, muzzle, nose, mouth, body, tail and feet');
});

test('nowhere is the guide an "E" any more', () => {
  const files = ['journey/screens/step.mjs', 'journey/screens/compass.mjs', 'journey/roadmap/month.mjs', 'journey/roadmap/resume.mjs', 'journey/roadmap/parts.mjs', 'journey/roadmap/countdown.mjs', 'journey/roadmap/checkin.mjs'];
  for (const f of files) {
    const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
    assert.ok(!/jr-avatar[^\n]*'E'\)/.test(src), f);
  }
});
