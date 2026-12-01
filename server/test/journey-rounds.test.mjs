// One question at a time (plan 6): her rows of one-answer chips (how confident, the energy check, the six moments) shown
// one row to a screenful, moving on at each answer; and the card deck with a session's own words on its two buttons.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeDocument, byClass, byTag, fire } from './helpers/fake-dom.mjs';
import { ACTIVITIES } from '../../journey/activities/index.mjs';
import { ACTIVITY_NAMES } from '../../journey/session.mjs';

const text = (n) => n.textContent;
const button = (node, label) => byTag(node, 'button').find((b) => b.textContent === label);
const shown = (node, cls) => (node.hidden ? [] : [...(node.className.split(' ').includes(cls) ? [node] : []), ...node.children.flatMap((k) => shown(k, cls))]);
function draw(v, apply) {
  const doc = fakeDocument(), calls = [];
  let t = 0, view = v, act = null;
  const io = { hooks: {}, now: () => (t += 1000), leave() {},
    answer: (key, value, at) => { calls.push(at === undefined ? [key, value] : [key, value, at]); if (apply) { view = apply(view, key, value, at); act.update(view); } } };
  act = ACTIVITIES[v.activity].draw(doc, v, io);
  return { doc, act, node: act.node, calls, view: () => view, io };
}

const WORDS = ['On my own', 'With some help', 'Still learning'];
const SKILLS = ['Customer service', 'Teamwork', 'Listening'];
const rows = (conf) => ({ activity: 'rounds', look: null, blocks: SKILLS.map((s) => ({ kind: 'chips', key: 'conf', at: s, heading: s, single: true, other: false, options: WORDS, value: conf[s] })) });
const keeping = (conf) => { let had = { ...conf }; return (view, key, value, at) => { had = { ...had, [at]: value }; return rows(had); }; };
const at = (d) => shown(d.node, 'jr-deck-at').map(text)[0];

test('the player knows “rounds”', () => {
  assert.ok(ACTIVITY_NAMES.includes('rounds'));
  assert.ok(ACTIVITIES.rounds);
});

test('rounds: one row at a time, with her three answers and where they are', () => {
  const d = draw(rows({}));
  assert.equal(at(d), '1 of 3');
  assert.deepEqual(byClass(d.node, 'jr-chip').map(text), WORDS, 'one row only');
  assert.ok(d.node.textContent.includes('Customer service') && !d.node.textContent.includes('Teamwork'));
  assert.equal(button(d.node, 'Previous').disabled, true);
  assert.ok(button(d.node, 'See all as a list'));
});

test('rounds: an answer is kept for its row and the next row comes; after the last, all the rows show as her list', () => {
  const d = draw(rows({}), keeping({}));
  fire(byClass(d.node, 'jr-chip')[0], 'click');
  assert.deepEqual(d.calls, [['conf', 'On my own', 'Customer service']]);
  assert.equal(at(d), '2 of 3');
  assert.ok(d.node.textContent.includes('Teamwork') && !d.node.textContent.includes('Customer service'));
  fire(byClass(d.node, 'jr-chip')[1], 'click');
  fire(byClass(d.node, 'jr-chip')[2], 'click');
  assert.deepEqual(d.calls.slice(1), [['conf', 'With some help', 'Teamwork'], ['conf', 'Still learning', 'Listening']]);
  assert.equal(byClass(d.node, 'jr-chip').length, 9, 'her list, every row');
  assert.equal(shown(d.node, 'jr-deck-at').length, 0);
  assert.equal(button(d.node, 'One at a time').textContent, 'One at a time');
});

test('rounds: a second tap straight after an answer is the same tap, and does not answer the next row', () => {
  const doc = fakeDocument(), calls = [];
  let t = 0, view = rows({}), act = null;
  const apply = keeping({});
  const io = { hooks: {}, now: () => t, leave() {}, answer: (key, value, where) => { calls.push([key, value, where]); view = apply(view, key, value, where); act.update(view); } };
  act = ACTIVITIES.rounds.draw(doc, view, io);
  t = 5000;
  fire(byClass(act.node, 'jr-chip')[0], 'click');
  t = 5100;
  fire(byClass(act.node, 'jr-chip')[0], 'click');
  assert.equal(calls.length, 1);
  t = 6000;
  fire(byClass(act.node, 'jr-chip')[0], 'click');
  assert.deepEqual(calls.at(-1), ['conf', 'On my own', 'Teamwork']);
});

test('rounds: Previous goes back a row with its answer showing; an answer taken off keeps them on the row', () => {
  const d = draw(rows({}), keeping({}));
  fire(byClass(d.node, 'jr-chip')[0], 'click');
  fire(button(d.node, 'Previous'), 'click');
  assert.equal(at(d), '1 of 3');
  assert.equal(byClass(d.node, 'jr-chip')[0].getAttribute('aria-pressed'), 'true');
  fire(byClass(d.node, 'jr-chip')[0], 'click');   // tapped again: taken off
  assert.deepEqual(d.calls.at(-1), ['conf', null, 'Customer service']);
  assert.equal(at(d), '1 of 3');
});

test('rounds: coming back, they start at the first row with no answer; with every row answered, at her list', () => {
  assert.equal(at(draw(rows({ 'Customer service': 'On my own' }))), '2 of 3');
  const all = draw(rows({ 'Customer service': 'On my own', Teamwork: 'On my own', Listening: 'Still learning' }));
  assert.equal(byClass(all.node, 'jr-chip').length, 9);
  fire(button(all.node, 'One at a time'), 'click');
  assert.equal(at(all), '1 of 3');
});

test('rounds: See all as a list and back; focus is never left on a control that has gone', () => {
  const d = draw(rows({}), keeping({}));
  const list = button(d.node, 'See all as a list');
  fire(list, 'click');
  assert.equal(byClass(d.node, 'jr-chip').length, 9);
  fire(button(d.node, 'One at a time'), 'click');
  assert.equal(at(d), '1 of 3');
  fire(byClass(d.node, 'jr-chip')[0], 'click');
  const previous = button(d.node, 'Previous');
  previous.focus();
  fire(previous, 'click');
  assert.equal(previous.disabled, true);
  assert.notEqual(d.doc.activeElement, previous, 'focus moved off the button that can no longer be used');
});

test('rounds: a row that has gone (a skill unticked elsewhere) never leaves them past the end', () => {
  const d = draw(rows({ 'Customer service': 'On my own', Teamwork: 'On my own' }));
  assert.equal(at(d), '3 of 3');
  d.act.update({ activity: 'rounds', look: null, blocks: rows({}).blocks.slice(0, 1) });
  assert.equal(at(d), '1 of 1');
});

test('rounds: her other blocks on the screen (a note, a link) stay in view with the row', () => {
  const v = rows({});
  const d = draw({ ...v, blocks: [...v.blocks, { kind: 'info', id: 'note', text: 'Go with your gut.' }] });
  assert.ok(d.node.textContent.includes('Go with your gut.'));
});

// ---------- the deck, with a session's own words ----------
const skills = (people, practical) => ({ activity: 'deck', look: { groups: true, keep: 'I’ve done this', pass: 'Not yet' }, blocks: [
  { kind: 'chips', key: 'skPeople', heading: 'People', options: ['Teamwork', 'Listening'], value: people },
  { kind: 'chips', key: 'skPractical', heading: 'Practical', options: ['Using tools'], value: practical },
] });

test('deck: the two buttons may carry the session’s own words, and a card already kept says so in the same words', () => {
  const d = draw(skills(['Teamwork'], []));
  fire(button(d.node, 'People (1)'), 'click');
  assert.ok(button(d.node, 'I’ve done this') && !button(d.node, 'Keep'));
  assert.equal(shown(d.node, 'jr-deck-kept').map(text)[0], 'I’ve done this');
  assert.ok(button(d.node, 'Take it out'));
  fire(button(d.node, 'I’ve done this'), 'click');
  assert.ok(button(d.node, 'Not yet') && !button(d.node, 'Not me'));
});

test('deck by group: a group is named by its heading when her list has one', () => {
  const d = draw(skills([], ['Using tools']));
  assert.deepEqual(shown(d.node, 'jr-deck-group').map(text), ['People', 'Practical (1)']);
});

// ---------- found in review of plan 6 (2026-12-02) ----------
// A page with a clock the test holds: answers are applied and the activity updated, as the page does.
function timed(v, apply) {
  const doc = fakeDocument(), calls = [], clock = { t: 0 };
  let view = v, act = null;
  const io = { hooks: {}, now: () => clock.t, leave() {}, answer: (key, value, where) => { calls.push(where === undefined ? [key, value] : [key, value, where]); view = apply(view, key, value, where); act.update(view); } };
  act = ACTIVITIES[v.activity].draw(doc, v, io);
  return { node: act.node, calls, clock };
}

test('rounds: a double tap on the last row does not land on the first row of her list', () => {
  const had = { 'Customer service': 'On my own', Teamwork: 'On my own' };
  const d = timed(rows(had), keeping(had));
  d.clock.t = 5000;
  fire(byClass(d.node, 'jr-chip')[1], 'click');
  assert.equal(byClass(d.node, 'jr-chip').length, 9, 'her list');
  d.clock.t = 5100;
  fire(byClass(d.node, 'jr-chip')[1], 'click');
  assert.deepEqual(d.calls, [['conf', 'With some help', 'Listening']]);
  d.clock.t = 6000;
  fire(byClass(d.node, 'jr-chip')[1], 'click');
  assert.deepEqual(d.calls.at(-1), ['conf', 'With some help', 'Customer service'], 'a later tap is a tap');
});

test('rounds: a double tap on Previous goes back one row', () => {
  const had = { 'Customer service': 'On my own', Teamwork: 'On my own' };
  const d = timed(rows(had), keeping(had));
  d.clock.t = 5000;
  fire(button(d.node, 'Previous'), 'click');
  d.clock.t = 5100;
  fire(button(d.node, 'Previous'), 'click');
  assert.equal(at(d), '2 of 3');
});

test('deck: a double tap on the last card does not land on a value in her list', () => {
  const make = (coll) => ({ activity: 'deck', look: null, blocks: [{ kind: 'chips', key: 'coll', label: 'A', options: ['Honesty', 'Courage'], most: 9, other: false, value: coll }] });
  const d = timed(make([]), (view, key, value) => make(value));
  d.clock.t = 5000;
  fire(button(d.node, 'Not me'), 'click');
  d.clock.t = 6000;
  fire(button(d.node, 'Not me'), 'click');   // the last card: her list opens
  assert.equal(byClass(d.node, 'jr-chip').length, 2);
  d.clock.t = 6100;
  fire(byClass(d.node, 'jr-chip')[0], 'click');
  assert.deepEqual(d.calls, []);
  d.clock.t = 7000;
  fire(byClass(d.node, 'jr-chip')[0], 'click');
  assert.deepEqual(d.calls, [['coll', ['Honesty']]]);
});
