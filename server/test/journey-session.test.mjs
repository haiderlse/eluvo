// A session (journey/session.mjs): her steps shown screen by screen. Purpose is the first area drawn this way (plan 4):
// one session, "Your why", about 12 minutes, an activity on every screen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newJourney, areaOf, reduce } from '../../journey/engine.mjs';
import { purpose } from '../../journey/content/purpose.mjs';
import { values } from '../../journey/content/values.mjs';
import { DEFS } from '../../journey/areas.mjs';
import { speechOf, cardOf } from '../../journey/session.mjs';
import { fakeDocument, byClass, byTag, fire, tapIn } from './helpers/fake-dom.mjs';
import { drawSession } from '../../journey/screens/session.mjs';
import { drawEarned } from '../../journey/screens/earned.mjs';
import { nodeText } from '../../journey/text.mjs';
import { matches } from './helpers/journey-fixtures.mjs';
import { contextOf } from '../../journey/engine.mjs';
import { SAM, NOT_SURE, NEXT, begun, view, onward, sessionWalk } from './helpers/session-walk.mjs';
const onQuestion = () => onward(begun());
const HOLDS = ['Your why', 'Your why right now', 'What gives you energy', 'Who you’d like to help', 'What people come to you for',
  'What I’m noticing', 'Your purpose in a sentence', 'What spoke up', 'Test it in real life'];

test('Sam goes through the session screen by screen', () => {
  const { seen, j } = sessionWalk(SAM);
  assert.deepEqual(seen, ['pp.know/0/watch', 'pp.know/1/one', 'pp.reasons/0/few', 'pp.reasons/1/podium', 'pp.energy/0/few',
    'pp.energy/1/few', 'pp.help/0/few', 'pp.comefor/0/few', 'pp.noticing/0/reveal', 'pp.sentence/0/build', 'pp.sentence/1/one',
    'pp.spoke/0/one', 'pp.test/0/commit']);
  assert.equal(areaOf(j, 'pp').done, true);
  assert.equal(areaOf(j, 'pp').answers.sentence, 'To help customers in a busy cafe, so that I can pay my own way.');
});

test('not sure of any reason passes over the podium', () => {
  const { seen, j } = sessionWalk(NOT_SURE);
  assert.ok(seen.includes('pp.reasons/0/few'));
  assert.ok(!seen.includes('pp.reasons/1/podium'), seen.join(' '));
  assert.equal(areaOf(j, 'pp').done, true);
});

test('Not really on the reveal goes back to the reasons screen', () => {
  let { j } = sessionWalk(SAM, 'pp.noticing');
  assert.equal(view(j).stepId, 'pp.noticing');
  j = reduce(reduce(j, { type: 'answer', area: 'pp', key: 'noticing', value: 'Not really' }, DEFS, 4), NEXT, DEFS, 5);
  assert.equal(view(j).stepId, 'pp.reasons');
  assert.equal(view(j).screen, 0);
});

test('the opening screen carries the session and her two opening lines; the next has her question and the choice', () => {
  const opening = view(begun());
  assert.equal(opening.opening, true);
  assert.equal(opening.activity, 'watch');
  assert.deepEqual(opening.blocks, []);
  assert.equal(opening.nextLabel, 'Start');
  assert.equal(opening.canNext, true);
  assert.deepEqual(opening.say, ['Today we’re working on your purpose: why you want to work right now. It comes first, because your why is what keeps you going when things get hard.',
    'Lots of people your age don’t know theirs yet, and that’s completely normal. Four short questions, then we’ll put it into one sentence.']);
  assert.deepEqual(opening.session, { id: 'why', title: 'Your why', minutes: 12, leave: 'your purpose in one sentence', part: 1, parts: 9, holds: HOLDS });
  const question = view(reduce(begun(), NEXT, DEFS, 3));
  assert.equal(question.opening, false);
  assert.equal(question.activity, 'one');
  assert.deepEqual(question.say, ['Do you already know why you want to work?']);
  assert.deepEqual(question.blocks.map((b) => b.kind), ['choice']);
  assert.equal(question.canNext, false, 'the question waits for an answer');
  assert.deepEqual([question.first, question.last], [false, true]);
});

test('her why is on the first screen of a step only', () => {
  let { j } = sessionWalk(SAM, 'pp.reasons');
  assert.equal(view(j).why, 'Your reasons for working today are real and they matter. They’re the heart of your purpose for now.');
  j = reduce(reduce(j, { type: 'answer', area: 'pp', key: 'reasons', value: SAM.reasons }, DEFS, 4), NEXT, DEFS, 5);
  assert.equal(view(j).activity, 'podium');
  assert.equal(view(j).why, null);
  assert.deepEqual(view(j).say, [], 'her line is on the first screen; the podium asks with her label');
  assert.deepEqual(view(j).blocks.map((b) => b.text || b.key), ['Which matters most right now?', 'top']);
});

test('the last screen of the last step says Finish; the others say Next', () => {
  const { views } = sessionWalk(SAM);
  assert.equal(views.at(-1).stepId, 'pp.test');
  assert.equal(views.at(-1).nextLabel, 'Finish');
  assert.deepEqual([...new Set(views.slice(1, -1).map((v) => v.nextLabel))], ['Next']);
});

test('speechOf reads the title, her lines, her labels and the options', () => {
  const question = view(reduce(begun(), NEXT, DEFS, 3));
  assert.equal(speechOf(question), 'Your why\nDo you already know why you want to work?\nYes, I know it\nI have a rough idea\nNot yet\nWhat does that mean?');
  let { j } = sessionWalk(SAM, 'pp.reasons');
  j = reduce(reduce(j, { type: 'answer', area: 'pp', key: 'reasons', value: SAM.reasons }, DEFS, 4), NEXT, DEFS, 5);
  assert.equal(speechOf(view(j)), 'Your why right now\nWhich matters most right now?\nMy own money, paying my own way\nHelping my family');
});

test('cardOf: Start before Purpose begins, Carry on once it has, nothing once it is done or for an area without sessions', () => {
  const fresh = reduce(newJourney(0), { type: 'profile', name: 'Sam', age: '18 to 25' }, DEFS, 1);
  assert.deepEqual(cardOf(purpose, areaOf(fresh, 'pp')),
    { kicker: 'Purpose', title: 'Your why', line: 'About 12 minutes. You’ll leave with your purpose in one sentence.', button: 'Start' });
  assert.deepEqual(cardOf(purpose, areaOf(reduce(begun(), NEXT, DEFS, 3), 'pp')),
    { kicker: 'Purpose', title: 'Your why', line: 'Carry on where you left off. Your answers are kept.', button: 'Carry on' });
  assert.equal(cardOf(purpose, areaOf(sessionWalk(SAM).j, 'pp')), null);
  assert.equal(cardOf({ ...DEFS.st, sessions: undefined }, areaOf(fresh, 'st')), null);
});

// ---------- the frame (journey/screens/session.mjs) ----------
const text = (n) => n.textContent;
const button = (node, label) => byTag(node, 'button').find((b) => b.textContent === label);
const QUESTION_SPEECH = 'Your why\nDo you already know why you want to work?\nYes, I know it\nI have a rough idea\nNot yet\nWhat does that mean?';
// A screen drawn with a fake page: what it hands back is kept in calls, in order.
function frame(v, hooks = {}) {
  const doc = fakeDocument(), calls = [], clock = { t: 10000 }, ended = { fn: null, all: [] };
  const actions = { answer: (key, value) => calls.push(['answer', key, value]), next: () => calls.push(['next']), back: () => calls.push(['back']), leave: () => calls.push(['leave']) };
  const drawn = drawSession(doc, v, actions, {
    supportHref: '#/support/pp', now: () => clock.t,
    speak: (words, done) => { calls.push(['speak', words]); ended.fn = done; ended.all.push(done); }, hush: () => calls.push(['hush']), ...hooks,
  });
  return { doc, drawn, node: drawn.node, calls, clock, ended };
}

test('the frame: leave, read aloud and support on top; a part for each of the nine steps; the title, her lines, her why and Next', () => {
  const f = frame(view(sessionWalk(SAM, 'pp.reasons').j));
  const top = byClass(f.node, 'jr-s-top')[0];
  assert.equal(byTag(top, 'button')[0].getAttribute('aria-label'), 'Leave. Your answers are kept.');
  assert.equal(byTag(top, 'button')[1].textContent, 'Read this to me');
  assert.deepEqual(byTag(top, 'a').map((a) => [a.getAttribute('href'), a.textContent]), [['#/support/pp', 'Ask for support']]);
  const segs = byClass(f.node, 'jr-segs')[0];
  assert.deepEqual([segs.getAttribute('role'), segs.getAttribute('aria-label')], ['img', 'Part 2 of 9']);
  assert.deepEqual(byTag(segs, 'i').map((i) => i.className), ['jr-seg-done', 'jr-seg-now', '', '', '', '', '', '', '']);
  assert.deepEqual(byTag(f.node, 'h1').map(text), ['Your why right now']);
  assert.deepEqual(byClass(f.node, 'jr-lede').map(text), ['What are your reasons for wanting work right now? Pick as many as are true. Then tell me which matters most.']);
  assert.deepEqual(byTag(f.node, 'summary').map(text), ['Why I’m asking']);
  assert.ok(button(f.node, 'Back'));
  assert.equal(button(f.node, 'Next').disabled, true, 'no reason picked yet');
  assert.equal(f.drawn.key, 'screen:pp.reasons:0');
});

test('Next is ignored for a moment after drawing, then pressed once until the page answers', () => {
  const v = view(begun());
  const f = frame(v);
  f.clock.t = 10000 + 399;
  fire(button(f.node, 'Start'), 'click');
  assert.deepEqual(f.calls, []);
  f.clock.t = 10000 + 400;
  fire(button(f.node, 'Start'), 'click');
  fire(button(f.node, 'Start'), 'click');
  assert.deepEqual(f.calls.filter((c) => c[0] === 'next'), [['next']]);
  f.drawn.update(v);
  fire(button(f.node, 'Start'), 'click');
  assert.deepEqual(f.calls.filter((c) => c[0] === 'next'), [['next'], ['next']]);
});

test('the opening screen has Later in place of Back, beside Start; Later hushes and leaves', () => {
  const f = frame(view(begun()));
  assert.equal(button(f.node, 'Back'), undefined);
  const foot = byClass(f.node, 'jr-s-foot')[0];
  assert.deepEqual(byTag(foot, 'button').map(text), ['Later', 'Start']);
  fire(button(foot, 'Later'), 'click');
  assert.deepEqual(f.calls, [['hush'], ['leave']]);
});

test('Back on a later screen hands back(), after hushing', () => {
  const f = frame(view(onQuestion()));
  f.clock.t = 20000;
  fire(button(f.node, 'Back'), 'click');
  assert.deepEqual(f.calls, [['hush'], ['back']]);
});

// Changed on purpose 2026-11-27 (plan 4's final review): its label changes, so it carries no pressed state as well (a
// toggle keeps one label); the reading look is a class.
test('read aloud: what the screen says goes to speak; the button says Stop reading until pressed again or the reading ends', () => {
  const f = frame(view(onQuestion()));
  const read = () => byClass(f.node, 'jr-s-read')[0];
  const state = () => [read().textContent, read().getAttribute('aria-pressed'), read().className];
  fire(read(), 'click');
  assert.deepEqual(f.calls, [['speak', QUESTION_SPEECH]]);
  assert.deepEqual(state(), ['Stop reading', null, 'jr-s-read jr-reading']);
  fire(read(), 'click');
  assert.deepEqual(f.calls.at(-1), ['hush']);
  assert.deepEqual(state(), ['Read this to me', null, 'jr-s-read']);
  fire(read(), 'click');
  f.ended.fn();
  assert.deepEqual(state(), ['Read this to me', null, 'jr-s-read'], 'the reading ended by itself');
});

test('with no speak hook there is no read-aloud button', () => {
  const f = frame(view(onQuestion()), { speak: undefined, hush: undefined });
  assert.equal(byClass(f.node, 'jr-s-read').length, 0);
  fire(byClass(f.node, 'jr-s-x')[0], 'click');
  assert.deepEqual(f.calls, [['leave']], 'leaving still works with nothing to hush');
});

test('× hushes before it leaves', () => {
  const f = frame(view(onQuestion()));
  fire(byClass(f.node, 'jr-s-x')[0], 'click');
  assert.deepEqual(f.calls, [['hush'], ['leave']]);
});

test('read aloud: a reading that was stopped never resets the button while a newer one plays', () => {
  const f = frame(view(onQuestion()));
  const read = () => byClass(f.node, 'jr-s-read')[0];
  fire(read(), 'click');
  fire(read(), 'click');
  fire(read(), 'click');
  f.ended.all[0]();
  assert.equal(read().textContent, 'Stop reading', 'the first reading’s end belongs to a reading already stopped');
  f.ended.all[1]();
  assert.equal(read().textContent, 'Read this to me');
});

// ---------- the record of her wording, as the session shows it ----------
// Every screen of the session for Sam, drawn as the player draws it, then the end. Read line by line against the trial
// (Purpose, version 1794966428-ef0b, lines 634 to 711) on 2026-11-27: her lines are hers character for character; the
// lines that are not hers are the sessions design's (sections 5 and 9) or are in journey/wording-changes.json.
test('every screen of the Purpose session for Sam, as text, matches the record', () => {
  const { j, views } = sessionWalk(SAM);
  const none = { answer() {}, next() {}, back() {}, leave() {} };
  const screens = views.map((v) => nodeText(drawSession(fakeDocument(), v, none, { supportHref: '#/support/pp', now: () => 0, speak() {}, hush() {} }).node));
  const end = nodeText(drawEarned(fakeDocument(), purpose, areaOf(j, 'pp'), contextOf(j, 2),
    { copy() {}, saveImage() {}, download() {}, restart() {}, next: { id: 'vl', name: 'Values', blurb: 'What matters to you, your top three' } }));
  matches('pp.session.sam.txt', [...screens, end].join('---\n'));
});

// ---------- found by plan 4's final review (2026-11-27) ----------
// Review Focus 4: the second half of a double tap on Next lands on whatever the next screen drew there (an option, Back).
test('the frame: a tap anywhere in a new screen’s first moment is the second half of a double tap, and does nothing', () => {
  const f = frame(view(sessionWalk(SAM, 'pp.reasons').j));
  const chip = button(f.node, 'Helping my family'), back = button(f.node, 'Back');
  assert.equal(tapIn(f.node, chip).defaultPrevented, true);
  tapIn(f.node, back);
  assert.deepEqual(f.calls, [], 'nothing answered, nothing moved');
  f.clock.t += 400;
  tapIn(f.node, chip);
  tapIn(f.node, back);
  assert.deepEqual(f.calls.map((c) => c[0]), ['answer', 'hush', 'back']);
});

// On the step where a person who finds reading hard most needs it, "Read this to me" stopped at "Your sentence".
test('speechOf on the sentence step reads, in order, the verbs, the three boxes and their sentence so far', () => {
  const { j } = sessionWalk(SAM, 'pp.sentence');
  const said = (at, key, value) => reduce(at, { type: 'answer', area: 'pp', key, value }, DEFS, 4);
  const at = said(said(said(j, 'doWhat', 'help customers in a busy cafe'), 'whom', ''), 'why', 'I can pay my own way');
  assert.equal(speechOf(view(at)), [
    'Your purpose in a sentence',
    'Now let’s put it into one sentence about why you want to work right now. A simple shape works well: To [do what] for [whom], so that [your why]. It’s a draft, not a promise.',
    'Tap a verb to start', 'Help', 'Support', 'Create', 'Teach', 'Protect', 'Fix', 'Connect', 'Build', 'Care for', 'Lead', 'Make',
    'Do what? Start with a verb, like “help customers in a busy shop”', 'For whom? (optional)', 'So that… (your why, from your top reason)',
    'Your sentence', 'To help customers in a busy cafe, so that I can pay my own way.',
  ].join('\n'));
});

test('speechOf on the opening screen reads its minutes, what they will leave with, her lines and what it holds', () => {
  assert.equal(speechOf(view(begun())), ['Your why', 'About 12 minutes', 'You’ll leave with your purpose in one sentence.',
    'Today we’re working on your purpose: why you want to work right now. It comes first, because your why is what keeps you going when things get hard.',
    'Lots of people your age don’t know theirs yet, and that’s completely normal. Four short questions, then we’ll put it into one sentence.',
    'In this session', ...HOLDS].join('\n'));
});

test('speechOf reads what each voice says, not only its name', () => {
  const { j } = sessionWalk(SAM, 'pp.spoke');
  const lines = speechOf(view(j)).split('\n');
  assert.deepEqual(lines.slice(lines.indexOf('Over-thinker'), lines.indexOf('Over-thinker') + 4),
    ['Over-thinker', '“I just need to think about this a little more.”', 'Overwhelmed', '“It’s all too much right now.”']);
});

// Found 2026-11-27 reading what Read this to me says on every screen: "Read it back. Is it yours?" came on a screen of its
// own, without the sentence (in her trial they share a page). Her "Your sentence" and the sentence are on both screens.
test('the screen after the sentence shows their sentence above “Read it back”, and reads it', () => {
  let { j } = sessionWalk(SAM, 'pp.sentence');
  const said = (at, key, value) => reduce(at, { type: 'answer', area: 'pp', key, value }, DEFS, 4);
  j = onward(said(said(said(j, 'doWhat', 'help customers in a busy cafe'), 'whom', ''), 'why', 'I can pay my own way'));
  const check = view(j);
  assert.equal(check.screen, 1);
  assert.deepEqual(check.blocks.map((b) => [b.kind, b.text || b.key]), [
    ['label', 'Your sentence'], ['sentence', 'To help customers in a busy cafe, so that I can pay my own way.'],
    ['label', 'Read it back. Is it yours? Does it give you energy? Would it help you choose between two jobs?'], ['choice', 'tests']]);
  assert.match(speechOf(check), /Your sentence\nTo help customers in a busy cafe, so that I can pay my own way\.\nRead it back\./);
});

// The second review (2026-11-27): when the phone has no voice of its own, the button went back without a word.
test('read aloud: when the phone has no voice to read with, a line says so, and the next press clears it', () => {
  const replies = [];
  const f = frame(view(onQuestion()), { speak: (words, done) => done(replies.shift()) });
  const read = () => byClass(f.node, 'jr-s-read')[0];
  const said = () => byClass(f.node, 'jr-s-said')[0];
  assert.deepEqual([said().getAttribute('role'), said().textContent], ['status', ''], 'there, and empty, before it is needed');
  replies.push('no voice');
  fire(read(), 'click');
  assert.equal(read().textContent, 'Read this to me');
  assert.equal(said().textContent, 'This phone has no voice to read with. You can add one in its settings.');
  replies.push(undefined);
  fire(read(), 'click');
  assert.equal(said().textContent, '', 'a reading that ends by itself says nothing');
});
