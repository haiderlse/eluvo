// The characters (the sessions design, section 13; the owner said the redrawn ones "look better", 6 December 2026): a
// drawing for each of the seven voices and the Leader, made for Eluvo and kept inside it. Decoration only: the voice's
// name and line are always on the screen in her words.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { CHARACTERS, character } from '../../journey/activities/characters.mjs';
import { drawArt } from '../../journey/activities/art.mjs';
import { VOICE_ORDER } from '../../journey/content/voices.mjs';
import { stretches, metVoice } from '../../journey/content/stretches.mjs';
import { fakeDocument, byTag, byClass } from './helpers/fake-dom.mjs';
import { screen } from './helpers/roadmap-screen.mjs';

const read = (p) => fs.readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
const stepOf = (id) => stretches.steps.find((s) => s.id === id);
const lookOf = (id, n, a) => { const l = stepOf(id).screens[n].look; return typeof l === 'function' ? l(a, { name: 'Sam', now: 0, areas: {} }) : l || null; };

test('there is a character for each of the seven voices, for the Leader, and for the guide (a kangaroo), drawn from plain shapes', () => {
  assert.deepEqual(Object.keys(CHARACTERS).sort(), [...VOICE_ORDER, 'ld', 'roo'].sort());
  const css = read('journey.css');
  for (const [who, nodes] of Object.entries(CHARACTERS)) {
    assert.ok(nodes.length >= 6, who);
    for (const [tag, attrs] of nodes) {
      assert.ok(['path', 'circle', 'rect', 'ellipse'].includes(tag), who + ': ' + tag);
      for (const [k, v] of Object.entries(attrs)) assert.ok(/^[a-z-]+$/.test(k) && k !== 'style' && !/[<>"]/.test(v), who + ': ' + k);
      for (const cls of String(attrs.class || '').split(' ').filter(Boolean)) assert.ok(css.includes('.' + cls), who + ': ' + cls + ' is in journey.css');
    }
  }
});

test('character(): a drawing a screen reader passes over; nothing for a name that is not one', () => {
  const doc = fakeDocument(), node = character(doc, 'ot');
  assert.deepEqual([node.tagName, node.getAttribute('class'), node.getAttribute('aria-hidden'), node.getAttribute('focusable'), node.getAttribute('viewBox')], ['svg', 'jr-char', 'true', 'false', '0 0 160 160']);
  assert.equal(node.children.length, CHARACTERS.ot.length);
  assert.equal(character(doc, 'nobody'), null);
  assert.equal(character(doc, 'toString'), null);
});

test('the voice drawing: the voice named, the Leader beside it when asked, and a new one when the voice changes', () => {
  const doc = fakeDocument(), art = drawArt(doc, { art: 'voice', who: 'ot' });
  assert.deepEqual([art.node.className, art.node.getAttribute('aria-hidden'), art.node.getAttribute('data-who')], ['jr-art jr-voice', 'true', 'ot']);
  assert.equal(byTag(art.node, 'svg').length, 1);
  const first = byTag(art.node, 'svg')[0];
  art.update({ art: 'voice', who: 'ot' });
  assert.equal(byTag(art.node, 'svg')[0], first, 'not drawn again while it is the same voice');
  art.update({ art: 'voice', who: 'db', beside: 'ld' });
  assert.deepEqual([art.node.getAttribute('data-who'), byTag(art.node, 'svg').length], ['db', 2]);
  art.update({ art: 'voice', who: 'nobody' });
  assert.equal(byTag(art.node, 'svg').length, 0);
});

test('Stretches: the character is on “Your loudest voice” once there is one voice, and with the Leader in the scenes', () => {
  assert.deepEqual(lookOf('sx.voice', 0, { voice: 'ot' }), { art: 'voice', who: 'ot' });
  assert.equal(lookOf('sx.voice', 0, {}), null, 'two tied, or none yet: no drawing');
  assert.deepEqual(lookOf('sx.scenes', 0, { voice: 'ab' }), { art: 'voice', who: 'ab', beside: 'ld' });
  assert.deepEqual(lookOf('sx.scenes', 1, { voice: 'ab' }), { art: 'voice', who: 'ab', beside: 'ld' });
});

test('the monthly check-in’s voice card has the character of the voice they met', () => {
  const sx = { consent: 'Yes, let’s do it', voice: 'db', reply: 'Thanks.' };
  const yes = stepOf('sx.consent').blocks[0].options[0];
  const a = { ...sx, consent: yes };
  assert.equal(metVoice(a).key, 'db');
  const s = screen('month', {}, { name: 'Sam', now: Date.UTC(2026, 11, 6), areas: { sx: a } });
  const card = byClass(s.hub.node, 'jr-card').find((c) => c.textContent.includes('most likely to show up'));
  assert.ok(card && !card.hidden);
  assert.equal(byClass(card, 'jr-char').length, 1);
  const none = screen('month', {}, { name: 'Sam', now: Date.UTC(2026, 11, 6), areas: {} });
  assert.equal(byClass(none.hub.node, 'jr-char').length, 0);
});

test('the characters are part of the offline copy', () => {
  assert.ok(read('sw.js').includes("'journey/activities/characters.mjs'"));
  for (const cls of ['.jr-char', '.jr-voice']) assert.ok(read('journey.css').includes(cls), cls);
});
