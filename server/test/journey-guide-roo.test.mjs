// Eluvo's guide is the owner's kangaroo (13 December 2026: "this is the character"), in place of the "E" in a circle:
// its face beside the guide's words everywhere, and the whole kangaroo where her compass greets them. Decoration only:
// the guide's words are always on the screen, so the pictures have empty alt text.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { guideAvatar, guideFull, GUIDE_FACE, GUIDE_FULL, ROO, ROO_FRAMES } from '../../journey/guide.mjs';
import { drawArt } from '../../journey/activities/art.mjs';
import { compass } from '../../journey/content/compass.mjs';
import { fakeDocument, byTag } from './helpers/fake-dom.mjs';
import { CLIPS } from '../../journey/clips/data.mjs';
import { captionsOf, watchTexts } from '../../journey/clip.mjs';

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

// "now create the animations and sounds etc like the one we did with Kim" (13 December 2026): the kangaroo says the
// compass's opening in Emma's voice, its mouth and the words moving together, as Kim's clips do.
test('the kangaroo says the compass’s opening, its words lighting up as it says them', () => {
  const clip = CLIPS.cc;
  assert.ok(clip, 'the clip is made');
  assert.equal(clip.who, 'roo');
  assert.equal(clip.poster, 'journey/clips/roo.jpg');
  const intro = compass.steps.find((s) => s.id === 'cc.intro');
  assert.equal(intro.screens[0].clip, 'cc');
  assert.ok(captionsOf(clip, watchTexts({ say: intro.say, blocks: [] })), 'her lines and the recording fit');
  for (const p of [clip.src, clip.poster]) assert.ok(fs.statSync(path.join(ROOT, p)).size > 1000, p);
  for (const p of Object.values(clip.video)) assert.ok(fs.statSync(path.join(ROOT, p)).size > 10000, p);
});

// The whole kangaroo moves where it greets them: it hops in, waves, then blinks now and then. Every frame is in the
// box from the start (so none is fetched mid-hop) and one shows at a time. A phone set to reduce motion sees it still.
const shown = (node) => byTag(node, 'img').filter((i) => !i.hidden).map((i) => i.getAttribute('src'));
function clock() {
  const waiting = [];
  const later = (fn, ms) => { const job = { fn, ms }; waiting.push(job); return () => waiting.splice(waiting.indexOf(job), 1); };
  const step = () => { const job = waiting.shift(); if (job) job.fn(); return job ? job.ms : null; };
  return { later, step, waiting };
}

test('the whole kangaroo hops in, waves, then blinks now and then', () => {
  const c = clock();
  const node = guideFull(fakeDocument(), { later: c.later, still: false, random: () => 0.5 });
  assert.equal(byTag(node, 'img').length, ROO_FRAMES.length, 'every frame is there from the start');
  assert.deepEqual(shown(node), [ROO + 'crouch.webp']);
  const seen = [];
  for (let n = 0; n < 12; n += 1) { c.step(); seen.push(shown(node)[0].slice(ROO.length, -5)); }
  assert.deepEqual(seen, ['air', 'land', 'rest', 'wave-a', 'wave-b', 'wave-a', 'wave-b', 'rest', 'blink', 'rest', 'blink', 'rest']);
  assert.equal(c.waiting.length, 1, 'it keeps blinking');
});

test('it stops when its screen has gone', () => {
  const c = clock();
  const node = guideFull(fakeDocument(), { later: c.later, still: false });
  c.step();
  node.isConnected = false;
  c.step();
  assert.equal(c.waiting.length, 0);
});

test('with reduced motion it stands still, at rest', () => {
  const c = clock();
  const node = guideFull(fakeDocument(), { later: c.later, still: true });
  assert.deepEqual(shown(node), [GUIDE_FULL]);
  assert.equal(c.waiting.length, 0);
});

test('its frames ship, and work offline', () => {
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  for (const f of ROO_FRAMES) {
    assert.ok(fs.statSync(path.join(ROOT, ROO + f + '.webp')).size > 5000, f);
    assert.ok(sw.includes("'" + ROO + f + ".webp'"), f + ' is in the offline list');
  }
});
