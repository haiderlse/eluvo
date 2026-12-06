// Icons on the pick screens (the sessions design, sections 8 and 13; the owner chose "With icons" on 6 December 2026):
// a small drawing on each choice of her lists, saved inside Eluvo. Her words do not change: an icon is beside a choice,
// never in place of it, and a screen reader hears the words only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { ICONS, icon } from '../../journey/icons.mjs';
import { PICS } from '../../journey/content/pictures.mjs';
import { purpose } from '../../journey/content/purpose.mjs';
import { strengths } from '../../journey/content/strengths.mjs';
import { goals, GOAL_AREAS } from '../../journey/content/goals.mjs';
import { interview } from '../../journey/content/interview.mjs';
import { INDUSTRIES } from '../../journey/content/roadmap-data.mjs';
import { drawBlock } from '../../journey/kinds.mjs';
import { ticks } from '../../journey/roadmap/parts.mjs';
import { NOT_SURE } from '../../journey/text.mjs';
import { fakeDocument, byClass, byTag, fire } from './helpers/fake-dom.mjs';

const read = (p) => fs.readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
const stepOf = (def, id) => def.steps.find((s) => s.id === id);
const blocksOf = (def, id, a = {}) => { const b = stepOf(def, id).blocks; return typeof b === 'function' ? b(a, { name: 'Sam', now: 0, areas: {} }) : b; };
const draw = (block) => { const doc = fakeDocument(), sent = []; const d = drawBlock(doc, block, (...args) => sent.push(args), {}); return { ...d, doc, sent }; };

test('every icon is a drawing of lines only, and every icon her lists name is there', () => {
  assert.ok(Object.keys(ICONS).length >= 60);
  for (const [name, nodes] of Object.entries(ICONS)) {
    assert.ok(Array.isArray(nodes) && nodes.length > 0, name);
    for (const [tag, attrs] of nodes) {
      assert.ok(['path', 'circle', 'rect', 'line', 'polyline', 'polygon', 'ellipse'].includes(tag), name + ': ' + tag);
      for (const [k, v] of Object.entries(attrs)) assert.ok(/^[a-z0-9-]+$/.test(k) && typeof v === 'string' && !/[<>"]/.test(v), name + ': ' + k);
    }
  }
  for (const [list, map] of Object.entries(PICS)) for (const [option, name] of Object.entries(map)) assert.ok(Object.hasOwn(ICONS, name), list + ': ' + option + ' → ' + name);
});

test('icon(): a small drawing a screen reader passes over; nothing for a name that is not there', () => {
  const doc = fakeDocument(), node = icon(doc, 'leaf');
  assert.deepEqual([node.tagName, node.getAttribute('class'), node.getAttribute('aria-hidden'), node.getAttribute('focusable'), node.getAttribute('viewBox')], ['svg', 'jr-icon', 'true', 'false', '0 0 24 24']);
  assert.equal(node.children.length, ICONS.leaf.length);
  assert.equal(icon(doc, 'no-such-icon'), null);
  assert.equal(icon(doc, 'constructor'), null);
});

test('each of her lists has an icon for every choice and for nothing else', () => {
  const chips = (def, id, key, a) => blocksOf(def, id, a).find((b) => b.kind === 'chips' && b.key === key);
  const energy = chips(purpose, 'pp.energy', 'energy'), drains = chips(purpose, 'pp.energy', 'drains'), help = chips(purpose, 'pp.help', 'help');
  const parts = chips(strengths, 'st.done', 'areas'), tickets = chips(strengths, 'st.tickets', 'tickets'), areas = chips(goals, 'gl.areas', 'areas');
  // the reasons and what people come to them for (the owner asked on 6 December 2026, of the reasons screen)
  const reasons = chips(purpose, 'pp.reasons', 'reasons'), comefor = chips(purpose, 'pp.comefor', 'comefor');
  assert.equal(chips(purpose, 'pp.reasons', 'top', { reasons: ['Helping my family', 'Routine and structure'] }).icons, PICS.reasons, 'the reason that matters most keeps its icon');
  for (const [name, block, map] of [['reasons', reasons, PICS.reasons], ['comefor', comefor, PICS.comefor], ['energy', energy, PICS.energy], ['drains', drains, PICS.energy], ['help', help, PICS.help], ['parts', parts, PICS.parts], ['tickets', tickets, PICS.tickets], ['areas', areas, PICS.goalAreas]]) {
    assert.equal(block.icons, map, name + ': the block carries its icons');
    assert.deepEqual(Object.keys(map), block.options, name);
  }
  assert.deepEqual(Object.keys(PICS.goalAreas), Object.keys(GOAL_AREAS));
  assert.deepEqual(Object.keys(PICS.goalPictures), Object.values(GOAL_AREAS).flatMap((list) => list.map((x) => x[0])));
  assert.deepEqual(Object.keys(PICS.industries), Object.keys(INDUSTRIES));
  const types = blocksOf(interview, 'iv.types').find((b) => b.kind === 'cards');
  assert.deepEqual(types.items.map((i) => [i.title, i.icon]), Object.entries(PICS.interviewTypes));
  for (const map of Object.values(PICS)) assert.ok(Object.isFrozen(map));
});

test('the goal’s picture: the pictures of the area picked each have their icon', () => {
  const a = { areas: ['Getting work'] };
  const pic = blocksOf(goals, 'gl.picture', a).find((b) => b.kind === 'chips');
  assert.deepEqual(pic.options, GOAL_AREAS['Getting work'].map((x) => x[0]));
  assert.equal(pic.icons, PICS.goalPictures);
});

test('chips with icons are tiles: the drawing above her words, which are all a screen reader hears', () => {
  const d = draw({ kind: 'chips', key: 'help', options: ['Kids', 'Animals'], icons: { Kids: 'school', Animals: 'paw-print' }, max: 3, notSure: true, value: ['Animals', 'My nan'] });
  const group = byClass(d.node, 'jr-chips')[0];
  assert.ok(group.className.split(' ').includes('jr-tiles'));
  const buttons = byTag(group, 'button');
  assert.deepEqual(buttons.map((b) => b.textContent), ['Kids', 'Animals', 'My nan', NOT_SURE]);
  assert.deepEqual(buttons.map((b) => byTag(b, 'svg').length), [1, 1, 0, 0], 'their own choice and “I’m not sure” have no drawing');
  assert.deepEqual(buttons.map((b) => b.getAttribute('aria-pressed')), ['false', 'true', 'true', 'false']);
  fire(buttons[0], 'click');
  assert.deepEqual(d.sent, [['help', ['Animals', 'My nan', 'Kids']]]);
});

test('chips without icons are as they were: no tiles and no drawings', () => {
  const d = draw({ kind: 'chips', key: 'x', options: ['One', 'Two'], value: [] });
  const group = byClass(d.node, 'jr-chips')[0];
  assert.equal(group.className, 'jr-chips');
  assert.equal(byTag(d.node, 'svg').length, 0);
  assert.deepEqual(byTag(group, 'button').map((b) => b.children.length), [0, 0]);
});

test('a card with an icon shows it beside its title; the Roadmap’s industries are tiles too', () => {
  const d = draw({ kind: 'cards', items: [{ title: 'Phone', text: 'A short call.', icon: 'phone' }, { title: 'Other', text: 'No drawing.' }] });
  const cards = byClass(d.node, 'jr-learn');
  assert.deepEqual(cards.map((c) => byTag(c, 'svg').length), [1, 0]);
  assert.match(cards[0].textContent, /^Phone/);
  const doc = fakeDocument();
  const t = ticks(doc, { label: 'Industry', path: ['industries'], options: Object.keys(INDUSTRIES), icons: PICS.industries, value: [], max: 2, notSure: true }, { put() {} });
  const group = byClass(t.node, 'jr-chips')[0];
  assert.ok(group.className.split(' ').includes('jr-tiles'));
  assert.equal(byTag(group, 'svg').length, Object.keys(INDUSTRIES).length);
  assert.deepEqual(byTag(group, 'button').map((b) => b.textContent), [...Object.keys(INDUSTRIES), NOT_SURE]);
});

test('the icons are part of the offline copy, their looks are in journey.css, and the licence of the set is kept', () => {
  const sw = read('sw.js');
  assert.ok(sw.includes("'journey/icons.mjs'") && sw.includes("'journey/content/pictures.mjs'"));
  const css = read('journey.css');
  for (const cls of ['.jr-icon', '.jr-tiles', '.jr-tile']) assert.ok(css.includes(cls), cls);
  assert.match(read('journey/icons.LICENSE.txt'), /ISC License[\s\S]*Lucide Contributors/);
});

test('the nerve tools each have their icon: beside her words on the choice, which stay all a screen reader hears', async () => {
  const { confidence } = await import('../../journey/content/confidence.mjs');
  const tool = blocksOf(confidence, 'cf.nerves').find((b) => b.kind === 'choice' && b.key === 'tool');
  assert.equal(tool.icons, PICS.nerve);
  assert.deepEqual(Object.keys(PICS.nerve), tool.options.map((o) => o[0]));
  const d = draw({ kind: 'choice', key: 'tool', options: [['Slow breathing', 'Breathe in for four, out for six. Three times.'], ['Other', 'No drawing.']], icons: { 'Slow breathing': 'wind' }, value: 'Slow breathing' });
  const buttons = byTag(d.node, 'button');
  assert.deepEqual(buttons.map((b) => [byTag(b, 'svg').length, b.className, b.getAttribute('aria-pressed')]), [[1, 'jr-opt jr-opt-pic', 'true'], [0, 'jr-opt', 'false']]);
  assert.equal(buttons[0].textContent, 'Slow breathingBreathe in for four, out for six. Three times.');
  fire(buttons[1], 'click');
  assert.deepEqual(d.sent, [['tool', 'Other']]);
  assert.ok(read('journey.css').includes('.jr-opt-pic'));
});
