// The two-minute check (the owner's go-ahead of 7 December 2026): the front door's answers, named in the providers
// page's seven, and "Does that fit?" on the map. Built into the front door, not beside it, so nobody answers twice.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { newJourney, reduce } from '../../journey/engine.mjs';
import { BARRIERS, todayOf, barrierOf } from '../../journey/today.mjs';
import { drawMap } from '../../journey/screens/map.mjs';
import { DEFS } from '../../journey/areas.mjs';
import { fakeDocument, all, byTag, byClass, fire } from './helpers/fake-dom.mjs';

const text = (n) => n.textContent;
const sam = () => reduce(newJourney(0), { type: 'profile', name: 'Sam', age: '18 to 25' }, DEFS, 1);
const today = (j, t) => reduce(j, { type: 'today', ...t }, DEFS, 2);
const fit = (j, answer) => reduce(j, { type: 'fit', fit: answer }, DEFS, 3);
const named = (t) => { const b = barrierOf(today(sam(), t)); return b && b.id; };
const card = (map) => byClass(map, 'jr-named')[0];

test('the seven names are the providers page’s own, so a cohort view counts the same seven', () => {
  const page = fs.readFileSync(new URL('../../providers.html', import.meta.url), 'utf8').replace(/&rsquo;|’/g, '’');
  assert.equal(BARRIERS.length, 7);
  for (const b of BARRIERS) assert.ok(page.includes('<span>' + b.name + '</span>'), b.name);
  assert.equal(new Set(BARRIERS.map((b) => b.id)).size, 7);
});

test('only someone who said something is in the way is given a name', () => {
  assert.equal(barrierOf(sam()), null);
  assert.equal(named({ need: 'direction' }), 'direction');
  assert.equal(named({ need: 'stuck', hard: 'start' }), 'howto');
  assert.equal(named({ need: 'stuck', hard: 'offer' }), 'offer');
  assert.equal(named({ need: 'stuck', hard: 'rejection' }), 'rejection');
  assert.equal(named({ need: 'stuck', hard: 'much' }), 'much');
  assert.equal(named({ need: 'stuck', hard: 'nervous' }), 'nerves');
  assert.equal(named({ need: 'stuck', hard: 'practical', practical: ['travel'] }), 'life');
  for (const need of ['interview', 'resume', 'apply']) assert.equal(named({ need }), null, need + ' is a task, not something in the way');
  assert.equal(named({ need: 'stuck' }), null, 'stuck, but not yet said what makes it hard');
});

test('"Does that fit?" is kept beside what they need today, and asked again after a new answer', () => {
  const j = today(sam(), { need: 'stuck', hard: 'rejection' });
  assert.equal(todayOf(j).fit, undefined, 'not answered yet');
  assert.equal(todayOf(fit(j, 'yes')).fit, 'yes');
  assert.equal(todayOf(fit(j, 'no')).fit, 'no');
  assert.equal(fit(j, 'maybe'), j, 'only yes or no');
  assert.equal(fit(today(sam(), { need: 'resume' }), 'yes').today.fit, undefined, 'no name, nothing to fit');
  assert.equal(fit(sam(), 'yes').today, undefined, 'nothing said at the front door: nothing kept');
  const again = today(fit(j, 'yes'), { need: 'stuck', hard: 'much' });
  assert.equal(todayOf(again).fit, undefined, 'a new answer at the front door asks again');
  assert.equal(todayOf({ ...sam(), today: { need: 'resume', hard: null, practical: [], fit: 'yes' } }).fit, undefined, 'a saved fit with no name is never trusted');
  assert.equal(todayOf({ ...sam(), today: { need: 'direction', hard: null, practical: [], fit: '<b>' } }).fit, undefined);
  // what the front door already kept is not disturbed
  assert.deepEqual(todayOf(fit(j, 'yes')), { need: 'stuck', hard: 'rejection', practical: [], fit: 'yes' });
});

test('the map names it above the next step, asks whether it fits, and stops asking once answered', () => {
  const doc = fakeDocument(), calls = [];
  const j = today(sam(), { need: 'stuck', hard: 'rejection' });
  const map = drawMap(doc, j, { fit: (a) => calls.push(a) });
  const c = card(map);
  assert.ok(c, 'the card is there');
  assert.deepEqual([byClass(c, 'jr-eyebrow').map(text), byTag(c, 'h2').map(text)], [['What looks to be in the way'], ['Bracing for another no']]);
  assert.ok(byClass(c, 'jr-small').map(text)[0].startsWith('Expecting a no'));
  assert.deepEqual(byClass(c, 'jr-q').map(text), ['Does that fit?']);
  // above the next step (document order)
  const order = all(map, (e) => e.className.split(' ').some((k) => k === 'jr-named' || k === 'jr-next')).map((e) => (e.className.split(' ').includes('jr-named') ? 'named' : 'next'));
  assert.deepEqual(order, ['named', 'next']);
  fire(byTag(c, 'button').find((b) => text(b) === 'That’s me'), 'click');
  const notQuite = byTag(c, 'a').find((a) => text(a) === 'Not quite');
  assert.equal(notQuite.getAttribute('href'), '#/today', 'not quite: back to the front door, to say it another way');
  fire(notQuite, 'click');
  assert.deepEqual(calls, ['yes', 'no']);
  const yes = drawMap(doc, fit(j, 'yes'), {});
  assert.equal(card(yes), undefined, 'answered: not asked again');
  assert.ok(byClass(yes, 'jr-small').map(text).includes('You named what’s in the way: bracing for another no.'));
  const no = drawMap(doc, fit(j, 'no'), {});
  assert.equal(card(no), undefined);
  assert.ok(!byClass(no, 'jr-small').map(text).some((t) => t.startsWith('You named')), 'not quite: the name is not kept on the map');
});

test('no card for a task, or with nothing said, and life outside leaves its line to the practical one', () => {
  const doc = fakeDocument();
  assert.equal(card(drawMap(doc, sam(), {})), undefined);
  assert.equal(card(drawMap(doc, today(sam(), { need: 'interview' }), {})), undefined);
  const life = card(drawMap(doc, today(sam(), { need: 'stuck', hard: 'practical', practical: ['caring'] }), {}));
  assert.deepEqual([byTag(life, 'h2').map(text), byClass(life, 'jr-small').length], [['Life outside taking the room'], 0]);
  // a map drawn without a way to answer (an older page) still draws
  fire(byTag(card(drawMap(doc, today(sam(), { need: 'direction' }), {})), 'button')[0], 'click');
});

test('the front door offers "I can’t see what I have to offer"', () => {
  const page = drawMap(fakeDocument(), today(sam(), { need: 'stuck', hard: 'offer' }), {});
  assert.equal(byTag(card(page), 'h2').map(text)[0], 'Not seeing what you have to offer');
  assert.equal(text(byClass(byClass(page, 'jr-next')[0], 'jr-next-k')[0]), 'Strengths and skills');
});

test('every new line is in the register of wording that is not hers, waiting for her', () => {
  const changes = JSON.parse(fs.readFileSync(new URL('../../journey/wording-changes.json', import.meta.url), 'utf8'));
  const entry = changes.find((c) => c.id === 'today.check');
  assert.ok(entry);
  assert.match(entry.agreedBy, /not yet seen by the author/);
  const lines = ['What looks to be in the way', 'Does that fit?', 'That’s me', 'Not quite', 'You named what’s in the way: ', 'I can’t see what I have to offer'];
  for (const b of BARRIERS) lines.push(b.mine, ...(b.line ? [b.line] : []));
  for (const line of lines) assert.ok(entry.now.includes(line), line);
});
