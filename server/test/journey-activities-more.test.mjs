// The activities Values and Goals need (plan 5): the card deck, this or that, the three seats and the dial; and Build it
// on a screen with no sentence card.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeDocument, byClass, byTag, fire } from './helpers/fake-dom.mjs';
import { ACTIVITIES } from '../../journey/activities/index.mjs';
import { ACTIVITY_NAMES } from '../../journey/session.mjs';

const text = (n) => n.textContent;
const button = (node, label) => byTag(node, 'button').find((b) => b.textContent === label);
// the elements of a class that a person can see: none under a hidden part
const shown = (node, cls) => (node.hidden ? [] : [...(node.className.split(' ').includes(cls) ? [node] : []), ...node.children.flatMap((k) => shown(k, cls))]);
// An activity drawn with a fake page. Answers are kept in calls, and applied by `apply` to give the next view.
function draw(v, apply) {
  const doc = fakeDocument(), calls = [];
  let t = 0, view = v, act = null;
  const io = { hooks: {}, now: () => (t += 1000), leave() {},
    answer: (key, value, at) => { calls.push(at === undefined ? [key, value] : [key, value, at]); if (apply) { view = apply(view, key, value, at); act.update(view); } } };
  act = ACTIVITIES[v.activity].draw(doc, v, io);
  return { doc, act, node: act.node, calls, view: () => view };
}

test('every activity the player knows has a file', () => {
  assert.deepEqual(Object.keys(ACTIVITIES).sort(), [...ACTIVITY_NAMES].sort());
});

// ---------- the deck ----------
const DESC = { Honesty: 'Telling the truth', Courage: 'Doing it scared', Fun: 'Enjoying it', Calm: 'Staying steady' };
const moments = (coll) => ({ activity: 'deck', look: null, blocks: [
  { kind: 'info', id: 'says:a', deck: 'context', text: 'You stood up for someone.' },
  { kind: 'label', small: true, id: 'tap:a', deck: 'list', text: 'Tap any that feel true for you now:' },
  { kind: 'chips', id: 'values:a', key: 'coll', label: 'Standing up', options: ['Honesty', 'Courage'], desc: DESC, most: 134, other: false, value: coll },
  { kind: 'info', id: 'says:b', deck: 'context', text: 'You had a good day.' },
  { kind: 'label', small: true, id: 'tap:b', deck: 'list', text: 'Tap any that feel true for you now:' },
  { kind: 'chips', id: 'values:b', key: 'coll', label: 'A good day', options: ['Fun'], desc: DESC, most: 134, other: false, value: coll },
  { kind: 'label', small: true, id: 'count', text: coll.length + ' collected' },
] });
const withColl = (make) => (view, key, value) => make(value);
const card = (d) => ({ name: shown(d.node, 'jr-deck-name').map(text)[0], means: shown(d.node, 'jr-deck-means').map(text)[0],
  at: shown(d.node, 'jr-deck-at').map(text)[0], context: shown(d.node, 'jr-deck-context').map(text)[0] });

test('deck: one value at a time, with what it means, where it is, and the moment it comes from; her count line stays', () => {
  const d = draw(moments([]));
  assert.deepEqual(card(d), { name: 'Honesty', means: 'Telling the truth', at: '1 of 3', context: 'You stood up for someone.' });
  assert.deepEqual(byClass(d.node, 'jr-small').map(text), ['0 collected']);
  assert.equal(byClass(d.node, 'jr-chip').length, 0, 'not her list of chips');
  assert.ok(button(d.node, 'Keep') && button(d.node, 'Not me') && button(d.node, 'Undo') && button(d.node, 'See all as a list'));
  assert.equal(button(d.node, 'Undo').disabled, true, 'nothing to undo yet');
});

test('deck: Keep adds the value and shows the next card; Not me only moves on; the last card opens her list', () => {
  const d = draw(moments([]), withColl(moments));
  fire(button(d.node, 'Keep'), 'click');
  assert.deepEqual(d.calls, [['coll', ['Honesty']]]);
  assert.deepEqual(card(d), { name: 'Courage', means: 'Doing it scared', at: '2 of 3', context: 'You stood up for someone.' });
  fire(button(d.node, 'Not me'), 'click');
  assert.equal(d.calls.length, 1, 'nothing to take out');
  assert.equal(card(d).context, 'You had a good day.');
  fire(button(d.node, 'Keep'), 'click');
  assert.deepEqual(d.calls.at(-1), ['coll', ['Honesty', 'Fun']]);
  assert.equal(shown(d.node, 'jr-deck-name').length, 0, 'the cards are done');
  assert.deepEqual(byClass(d.node, 'jr-chip').map((b) => [text(b), b.getAttribute('aria-pressed')]), [['Honesty', 'true'], ['Courage', 'false'], ['Fun', 'true']]);
  assert.deepEqual(byClass(d.node, 'jr-q').concat(byClass(d.node, 'jr-small')).map(text).filter((t) => t.startsWith('Tap')).length, 2, 'her "Tap any" lines come with the list');
  assert.ok(button(d.node, 'One at a time'));
});

// Changed after review (2026-12-01): values kept in an earlier moment come round again as cards, and a reflex "Not me"
// or a swipe took them out with only a colour to say they had been kept.
test('deck: a card already kept says Kept; its second button is Take it out; a swipe left only moves on', () => {
  const d = draw(moments(['Honesty']), withColl(moments));
  assert.equal(byClass(d.node, 'jr-deck-card')[0].getAttribute('data-kept'), '1');
  assert.deepEqual(shown(d.node, 'jr-deck-kept').map(text), ['Kept']);
  assert.equal(button(d.node, 'Not me'), undefined);
  const c = byClass(d.node, 'jr-deck-card')[0];
  fire(c, 'pointerdown', { clientX: 200 }); fire(c, 'pointerup', { clientX: 100 });
  assert.deepEqual(d.calls, [], 'a swipe left passes a kept card and keeps it');
  assert.equal(card(d).name, 'Courage');
  assert.equal(shown(d.node, 'jr-deck-kept').length, 0);
  assert.ok(button(d.node, 'Not me'));
  fire(button(d.node, 'Undo'), 'click');
  fire(button(d.node, 'Take it out'), 'click');
  assert.deepEqual(d.calls, [['coll', []]]);
});

test('deck: Undo goes back a card and puts the list back as it was', () => {
  const d = draw(moments(['Fun']), withColl(moments));
  fire(button(d.node, 'Keep'), 'click');
  assert.deepEqual(d.calls.at(-1), ['coll', ['Fun', 'Honesty']]);
  fire(button(d.node, 'Undo'), 'click');
  assert.deepEqual(d.calls.at(-1), ['coll', ['Fun']]);
  assert.equal(card(d).name, 'Honesty');
  assert.equal(button(d.node, 'Undo').disabled, true);
  fire(button(d.node, 'Not me'), 'click');
  const before = d.calls.length;
  fire(button(d.node, 'Undo'), 'click');
  assert.equal(d.calls.length, before, 'nothing changed, so nothing to put back');
  assert.equal(card(d).name, 'Honesty');
});

// Found in review (2026-12-01): Undo wrote back the whole list as it was, losing a value picked in the list since.
test('deck: Undo takes back only its own card, and keeps what was picked in the list meanwhile', () => {
  const d = draw(moments([]), withColl(moments));
  fire(button(d.node, 'Keep'), 'click');
  fire(button(d.node, 'See all as a list'), 'click');
  fire(byClass(d.node, 'jr-chip')[2], 'click');
  assert.deepEqual(d.calls.at(-1), ['coll', ['Honesty', 'Fun']]);
  fire(button(d.node, 'One at a time'), 'click');
  fire(button(d.node, 'Undo'), 'click');
  assert.deepEqual(d.calls.at(-1), ['coll', ['Fun']]);
  assert.equal(card(d).name, 'Honesty');
});

test('deck: focus is never left on a control that has gone: the last card, the last Undo, a group opened or left', () => {
  const d = draw(moments([]), withColl(moments));
  button(d.node, 'Keep').focus();
  fire(button(d.node, 'Keep'), 'click');
  button(d.node, 'Undo').focus();
  fire(button(d.node, 'Undo'), 'click');
  assert.equal(d.doc.activeElement, button(d.node, 'Keep'), 'Undo has nothing left to undo');
  for (let n = 0; n < 3; n += 1) fire(button(d.node, 'Not me'), 'click');
  assert.equal(d.doc.activeElement, button(d.node, 'One at a time'), 'the cards are done: her list');
  const g = draw(groups([]), withColl(groups));
  shown(g.node, 'jr-deck-group')[1].focus();
  fire(shown(g.node, 'jr-deck-group')[1], 'click');
  assert.equal(g.doc.activeElement, button(g.node, 'Keep'), 'a group opened');
  button(g.node, 'See the groups').focus();
  fire(button(g.node, 'See the groups'), 'click');
  assert.equal(g.doc.activeElement, shown(g.node, 'jr-deck-group')[1], 'back on the group they were in');
});

test('deck: a list that has become shorter than where they were shows its last card', () => {
  const d = draw(moments([]), withColl(moments));
  fire(button(d.node, 'Not me'), 'click'); fire(button(d.node, 'Not me'), 'click');
  const shorter = moments([]);
  shorter.blocks = shorter.blocks.slice(0, 3).concat(shorter.blocks.slice(-1));
  d.act.update(shorter);
  assert.equal(card(d).at, '2 of 2');
});

test('deck: a swipe right keeps, a swipe left passes, and a small movement does neither', () => {
  const d = draw(moments([]), withColl(moments));
  const swipe = (from, to) => { const c = byClass(d.node, 'jr-deck-card')[0]; fire(c, 'pointerdown', { clientX: from }); fire(c, 'pointerup', { clientX: to }); };
  swipe(100, 120);
  assert.equal(card(d).name, 'Honesty');
  swipe(100, 200);
  assert.deepEqual(d.calls, [['coll', ['Honesty']]]);
  swipe(200, 100);
  assert.equal(card(d).name, 'Fun');
  assert.equal(d.calls.length, 1);
});

test('deck: a finger swipes by touch (a touch pointer is left to the page); a mostly up-and-down movement is a scroll, not a swipe', () => {
  const d = draw(moments([]), withColl(moments));
  const c = () => byClass(d.node, 'jr-deck-card')[0];
  fire(c(), 'pointerdown', { clientX: 100, pointerType: 'touch' }); fire(c(), 'pointerup', { clientX: 220, pointerType: 'touch' });
  assert.equal(card(d).name, 'Honesty', 'the pointer of a touch is not a swipe');
  const touch = (type, x, y) => fire(c(), type, { changedTouches: [{ clientX: x, clientY: y }] });
  touch('touchstart', 100, 100); touch('touchend', 170, 300);
  assert.equal(card(d).name, 'Honesty', 'a scroll');
  touch('touchstart', 100, 100); touch('touchend', 190, 110);
  assert.deepEqual(d.calls, [['coll', ['Honesty']]]);
  touch('touchend', 0, 0);
  assert.equal(d.calls.length, 1, 'an end with no start is nothing');
});

test('deck: See all as a list shows her blocks as they are; One at a time returns to the card they were on', () => {
  const d = draw(moments([]), withColl(moments));
  fire(button(d.node, 'Not me'), 'click');
  fire(button(d.node, 'See all as a list'), 'click');
  assert.equal(byClass(d.node, 'jr-chip').length, 3);
  assert.deepEqual(byClass(d.node, 'jr-note').map(text), ['You stood up for someone.', 'You had a good day.']);
  fire(byClass(d.node, 'jr-chip')[2], 'click');
  assert.deepEqual(d.calls, [['coll', ['Fun']]]);
  fire(button(d.node, 'One at a time'), 'click');
  assert.equal(card(d).name, 'Courage');
  assert.equal(byClass(d.node, 'jr-chip').length, 0);
});

test('deck: a second tap straight after a tap is the same tap, and moves one card only', () => {
  const doc = fakeDocument(), calls = [];
  let t = 1000;
  const act = ACTIVITIES.deck.draw(doc, moments([]), { hooks: {}, now: () => t, leave() {}, answer: (k, v) => calls.push([k, v]) });
  fire(button(act.node, 'Not me'), 'click');
  fire(button(act.node, 'Not me'), 'click');
  assert.equal(shown(act.node, 'jr-deck-at').map(text)[0], '2 of 3');
  t += 500;
  fire(button(act.node, 'Not me'), 'click');
  assert.equal(shown(act.node, 'jr-deck-at').map(text)[0], '3 of 3');
});

test('deck: the kept values of this screen fan out below as a hand, which is decoration', () => {
  const d = draw(moments(['Fun', 'Honesty', 'Somewhere else']));
  const hand = byClass(d.node, 'jr-hand')[0];
  assert.equal(hand.getAttribute('aria-hidden'), 'true');
  assert.deepEqual(hand.children.map(text), ['Fun', 'Honesty'], 'only this screen’s values');
});

const groups = (coll) => ({ activity: 'deck', look: { groups: true }, blocks: [
  { kind: 'label', small: true, id: 'count', text: coll.length + ' collected' },
  { kind: 'picks', id: 'group:a', key: 'coll', summary: 'People', options: ['Honesty', 'Courage'], desc: DESC, most: 134, value: coll },
  { kind: 'picks', id: 'group:b', key: 'coll', summary: 'Calm and fun', options: ['Fun', 'Calm'], desc: DESC, most: 134, value: coll },
] });

test('deck by group: her groups as tiles with how many are kept; a group opens its cards and its last card returns to the groups', () => {
  const d = draw(groups(['Fun']), withColl(groups));
  assert.deepEqual(shown(d.node, 'jr-deck-group').map(text), ['People', 'Calm and fun (1)']);
  assert.equal(shown(d.node, 'jr-deck-name').length, 0);
  fire(byClass(d.node, 'jr-deck-group')[0], 'click');
  assert.deepEqual(card(d), { name: 'Honesty', means: 'Telling the truth', at: '1 of 2', context: undefined });
  assert.equal(shown(d.node, 'jr-deck-in').map(text)[0], 'People');
  fire(button(d.node, 'Keep'), 'click');
  fire(button(d.node, 'Keep'), 'click');
  assert.deepEqual(d.calls.at(-1), ['coll', ['Fun', 'Honesty', 'Courage']]);
  assert.deepEqual(shown(d.node, 'jr-deck-group').map(text), ['People (2)', 'Calm and fun (1)']);
  assert.equal(shown(d.node, 'jr-deck-name').length, 0);
});

test('deck by group: See the groups leaves a group early; See all as a list is her ten groups as today', () => {
  const d = draw(groups([]), withColl(groups));
  fire(byClass(d.node, 'jr-deck-group')[1], 'click');
  fire(button(d.node, 'See the groups'), 'click');
  assert.equal(shown(d.node, 'jr-deck-name').length, 0);
  fire(button(d.node, 'See all as a list'), 'click');
  assert.deepEqual(byTag(d.node, 'summary').map(text), ['People', 'Calm and fun']);
  fire(button(d.node, 'One at a time'), 'click');
  assert.equal(byTag(d.node, 'summary').length, 0);
  assert.equal(shown(d.node, 'jr-deck-group').length, 2);
});

// ---------- this or that ----------
const pairView = (done) => ({ activity: 'pair', look: { done, total: 3 }, blocks: [
  { kind: 'info', id: 'count', live: true, text: 'Pair ' + (done + 1) + ' of 3' },
  { kind: 'choice', id: 'pair' + done, key: 'pick', label: 'Which matters more to you right now?', options: [['Honesty', 'Telling the truth'], ['Fun', 'Enjoying it']] },
  { kind: 'link', id: 'skip' + done, label: 'Too hard to choose, skip this one', key: 'pick', value: '' },
] });

test('pair: her count, the two values with what they mean, her way to skip, and a bar for how far', () => {
  const d = draw(pairView(1));
  assert.equal(d.node.className, 'jr-act-pair');
  assert.deepEqual(byClass(d.node, 'jr-opt').map(text), ['HonestyTelling the truth', 'FunEnjoying it']);
  assert.deepEqual(byClass(d.node, 'jr-note').map(text), ['Pair 2 of 3']);
  const bar = byClass(d.node, 'jr-pair-bar')[0];
  assert.equal(bar.getAttribute('aria-hidden'), 'true');
  assert.deepEqual(bar.children.map((i) => i.className), ['jr-seg-done', 'jr-seg-now', '']);
  fire(byClass(d.node, 'jr-opt')[1], 'click');
  fire(button(d.node, 'Too hard to choose, skip this one'), 'click');
  assert.deepEqual(d.calls, [['pick', 'Fun'], ['pick', '']]);
  d.act.update(pairView(2));
  assert.deepEqual(byClass(d.node, 'jr-pair-bar')[0].children.map((i) => i.className), ['jr-seg-done', 'jr-seg-done', 'jr-seg-now']);
});

// ---------- the three seats ----------
const SHORT = ['Honesty', 'Courage', 'Fun', 'Calm'];
const seatsView = (top) => ({ activity: 'seats', look: { means: DESC }, blocks: top.map((v, i) => ({ kind: 'select', key: 'top', at: i, label: (i + 1) + '.', options: SHORT, value: v })) });
const reseat = (view, key, value, at) => seatsView(view.blocks.map((b, i) => (i === at ? value : b.value)));
const seats = (d) => byClass(d.node, 'jr-seat').map((b) => text(byClass(b, 'jr-seat-name')[0]));

test('seats: the three in order, the first one largest, each with what it means; the rest of the shortlist waits below', () => {
  const d = draw(seatsView(['Honesty', 'Courage', 'Fun']));
  assert.deepEqual(seats(d), ['Honesty', 'Courage', 'Fun']);
  assert.deepEqual(byClass(d.node, 'jr-seat').map((b) => b.getAttribute('aria-label')), ['1. Honesty: Telling the truth', '2. Courage: Doing it scared', '3. Fun: Enjoying it']);
  assert.equal(byClass(d.node, 'jr-seat')[0].className, 'jr-seat jr-seat-first');
  assert.deepEqual(byClass(d.node, 'jr-bench-one').map(text), ['Calm']);
  assert.equal(byTag(d.node, 'select').length, 0);
  assert.ok(byTag(d.node, 'p').some((p) => text(p) === 'Tap one, then tap another to swap them.'));
});

test('seats: a tap picks one up, a tap on another seat swaps the two, and no value is left in two places', () => {
  const d = draw(seatsView(['Honesty', 'Courage', 'Fun']), reseat);
  fire(byClass(d.node, 'jr-seat')[2], 'click');
  assert.equal(byClass(d.node, 'jr-seat')[2].getAttribute('aria-pressed'), 'true');
  assert.deepEqual(d.calls, []);
  fire(byClass(d.node, 'jr-seat')[0], 'click');
  assert.deepEqual(d.calls, [['top', 'Fun', 0], ['top', 'Honesty', 2]]);
  assert.deepEqual(seats(d), ['Fun', 'Courage', 'Honesty']);
  assert.ok(byClass(d.node, 'jr-seat').every((b) => b.getAttribute('aria-pressed') === 'false'));
});

test('seats: one from below takes a seat, and the one that was there goes below; a second tap on the same one puts it down', () => {
  const d = draw(seatsView(['Honesty', 'Courage', 'Fun']), reseat);
  fire(byClass(d.node, 'jr-bench-one')[0], 'click');
  fire(byClass(d.node, 'jr-seat')[1], 'click');
  assert.deepEqual(d.calls, [['top', 'Calm', 1]]);
  assert.deepEqual(seats(d), ['Honesty', 'Calm', 'Fun']);
  assert.deepEqual(byClass(d.node, 'jr-bench-one').map(text), ['Courage']);
  fire(byClass(d.node, 'jr-seat')[0], 'click');
  fire(byClass(d.node, 'jr-seat')[0], 'click');
  assert.equal(d.calls.length, 1);
  assert.equal(byClass(d.node, 'jr-seat')[0].getAttribute('aria-pressed'), 'false');
});

test('seats: a seat tapped, then one from below, also swaps them', () => {
  const d = draw(seatsView(['Honesty', 'Courage', 'Fun']), reseat);
  fire(byClass(d.node, 'jr-seat')[0], 'click');
  fire(byClass(d.node, 'jr-bench-one')[0], 'click');
  assert.deepEqual(d.calls, [['top', 'Calm', 0]]);
});

// Found in review (2026-12-01): every tap drew the seats again, so a keyboard user lost their place.
test('seats: focus stays on the seat or the value tapped, through a pick-up and a swap', () => {
  const d = draw(seatsView(['Honesty', 'Courage', 'Fun']), reseat);
  byClass(d.node, 'jr-seat')[2].focus();
  fire(byClass(d.node, 'jr-seat')[2], 'click');
  assert.equal(d.doc.activeElement, byClass(d.node, 'jr-seat')[2]);
  byClass(d.node, 'jr-seat')[0].focus();
  fire(byClass(d.node, 'jr-seat')[0], 'click');
  assert.equal(d.doc.activeElement, byClass(d.node, 'jr-seat')[0]);
  byClass(d.node, 'jr-bench-one')[0].focus();
  fire(byClass(d.node, 'jr-bench-one')[0], 'click');
  assert.equal(d.doc.activeElement, byClass(d.node, 'jr-bench-one')[0]);
});

// ---------- the dial, and Build it without a sentence ----------
test('dial: her ten numbers, with her note and link under them', () => {
  const v = { activity: 'dial', look: null, blocks: [{ kind: 'scale', key: 'g0sure', value: 5 },
    { kind: 'info', text: 'Under 7 often means the goal is a bit big. Want to make it smaller?' }, { kind: 'link', label: 'Make it smaller', jump: 'gl.goal' }] };
  const d = draw(v);
  assert.equal(d.node.className, 'jr-act-dial');
  assert.equal(byClass(d.node, 'jr-num').length, 10);
  fire(byClass(d.node, 'jr-num')[7], 'click');
  assert.deepEqual(d.calls, [['g0sure', 8]]);
  assert.ok(button(d.node, 'Make it smaller'));
});

test('build: a screen with no sentence and no examples has neither the card nor Help me word it', () => {
  const d = draw({ activity: 'build', look: null, blocks: [{ kind: 'text', key: 'g0text', label: 'My goal', multi: true, value: 'Get a job' }] });
  assert.equal(byClass(d.node, 'jr-build-preview').length, 0);
  assert.equal(button(d.node, 'Help me word it'), undefined);
  assert.deepEqual(byTag(d.node, 'label').map(text), ['My goal']);
});
