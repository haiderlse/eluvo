// Eluvo's guide is the owner's kangaroo (13 December 2026: "this is the character"), in place of the "E" in a circle:
// its face beside the guide's words everywhere, and the whole kangaroo where her compass greets them. Decoration only:
// the guide's words are always on the screen, so the pictures have empty alt text.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { guideAvatar, GUIDE_FACE, GUIDE_FULL } from '../../journey/guide.mjs';
import { drawArt } from '../../journey/activities/art.mjs';
import { compass } from '../../journey/content/compass.mjs';
import { fakeDocument, byTag } from './helpers/fake-dom.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

test('the guide’s circle shows the kangaroo’s face, hidden from screen readers', () => {
  const node = guideAvatar(fakeDocument());
  assert.equal(node.className, 'jr-avatar');
  assert.equal(node.getAttribute('aria-hidden'), 'true');
  assert.equal(node.textContent, '', 'no letter');
  const img = byTag(node, 'img')[0];
  assert.equal(img.getAttribute('src'), GUIDE_FACE);
  assert.equal(img.getAttribute('alt'), '');
});

test('the compass greets them with the whole kangaroo', () => {
  const look = compass.steps[0].screens[0].look;
  assert.deepEqual(look, { art: 'guide' });
  const art = drawArt(fakeDocument(), look);
  const img = byTag(art.node, 'img')[0];
  assert.equal(img.getAttribute('src'), GUIDE_FULL);
  assert.equal(img.getAttribute('alt'), '');
});

test('both pictures ship, and work offline', () => {
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  for (const p of [GUIDE_FACE, GUIDE_FULL]) {
    assert.ok(fs.statSync(path.join(ROOT, p)).size > 1000, p);
    assert.ok(sw.includes("'" + p + "'"), p + ' is in the offline list');
  }
});

test('nowhere is the guide an "E" any more', () => {
  const files = ['journey/screens/step.mjs', 'journey/screens/compass.mjs', 'journey/roadmap/month.mjs', 'journey/roadmap/resume.mjs', 'journey/roadmap/parts.mjs', 'journey/roadmap/countdown.mjs', 'journey/roadmap/checkin.mjs'];
  for (const f of files) assert.ok(!/jr-avatar[^\n]*'E'\)/.test(fs.readFileSync(path.join(ROOT, f), 'utf8')), f);
});
