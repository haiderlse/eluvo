// The journey's screens (journey/screens/*.mjs): the welcome, one step, the map and the finished screen. Each is a
// function from plain data to DOM nodes; what a tap does is handed in, so nothing here touches storage or the address.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeDocument, all, byClass, byTag, fire } from './helpers/fake-dom.mjs';
import { newJourney, reduce, areaOf, viewStep } from '../../journey/engine.mjs';
import { AREAS, DEFS } from '../../journey/areas.mjs';
import { purpose } from '../../journey/content/purpose.mjs';
import { drawWelcome } from '../../journey/screens/welcome.mjs';
import { drawStep } from '../../journey/screens/step.mjs';
import { blockSyncer, SETTLE_MS } from '../../journey/screens/sync.mjs';
import { drawMap } from '../../journey/screens/map.mjs';
import { drawDone } from '../../journey/screens/done.mjs';
import { drawCertificate, allLit } from '../../journey/screens/certificate.mjs';
import { goals } from '../../journey/content/goals.mjs';
import { values } from '../../journey/content/values.mjs';
import { contextOf } from '../../journey/engine.mjs';
import fs from 'node:fs';

const run = (j, ...actions) => actions.reduce((acc, a) => reduce(acc, a, DEFS, 9), j);
const sam = () => run(newJourney(0), { type: 'profile', name: 'Sam', age: '18 to 25' });
const ans = (key, value) => ({ type: 'answer', area: 'pp', key, value });
const NEXT = { type: 'next', area: 'pp' };
const CTX = { name: 'Sam', guide: false };
const view = (j) => viewStep(purpose, areaOf(j, 'pp'), CTX);
const button = (node, label) => byTag(node, 'button').find((b) => b.textContent === label);
const text = (node) => node.textContent;
const SAM = { know: 'I have a rough idea', reasons: ['Helping my family'], energy: ['Helping someone with a problem'], help: ['Customers and the public'], comefor: ['Ideas'],
  noticing: 'Yes, that’s me', doWhat: 'help customers in a busy cafe', whom: '', why: 'I can pay my own way', tests: 'Yes', spoke: 'None, it felt fine', test: 'Not right now' };
function finished() {
  let j = sam();
  for (let i = 0; i < 9; i += 1) { for (const [k, v] of Object.entries(SAM)) j = reduce(j, ans(k, v), DEFS, 9); j = reduce(j, NEXT, DEFS, 9); }
  return j;
}
function actions() {
  const log = [];
  const rec = (name) => (...args) => { log.push([name, ...args]); };
  return { log, answer: rec('answer'), next: rec('next'), back: rec('back'), leave: rec('leave'), start: rec('start'), wrongAge: rec('wrongAge'), restart: rec('restart'), copy: rec('copy') };
}

// ---------- the welcome ----------
test('welcome: her opening words, a name box with a label, four ages, Let’s start and a way to talk to Kim', () => {
  const node = drawWelcome(fakeDocument(), newJourney(0), actions());
  assert.match(text(node), /Hi, I’m your Eluvo guide\./);
  assert.match(text(node), /Eluvo helps you work out what matters to you, what you’re good at and what holds you back, then turns it into a plan for getting a job\. You can go at your own pace, stop any time, and “I’m not sure” is always a fine answer\./);
  const input = byTag(node, 'input')[0];
  assert.equal(byTag(node, 'label')[0].textContent, 'What should I call you?');
  assert.equal(byTag(node, 'label')[0].getAttribute('for'), input.id);
  assert.deepEqual([input.getAttribute('maxlength'), input.getAttribute('placeholder'), input.getAttribute('autocomplete')], ['40', 'First name or nickname', 'given-name']);
  assert.deepEqual(byClass(node, 'jr-chip').map(text), ['17 and under', '18 to 25', '26 to 40', '41 and over']);
  assert.ok(button(node, 'Let’s start'));
  assert.match(text(node), /Your answers stay on this phone until you sign in\./);
  assert.ok(!/trial/i.test(text(node)), 'the trial\'s own notes are not shown');
});

test('welcome: Start needs a name and an age, and says which is missing', () => {
  const a = actions(), node = drawWelcome(fakeDocument(), newJourney(0), a);
  const input = byTag(node, 'input')[0], alert = all(node, (e) => e.getAttribute('role') === 'alert')[0];
  fire(button(node, 'Let’s start'), 'click');
  assert.equal(alert.textContent, 'Add a name or nickname first.');
  input.value = '  Sam ';
  fire(button(node, 'Let’s start'), 'click');
  assert.equal(alert.textContent, 'Choose your age group.');
  assert.equal(a.log.length, 0);
  const age = byClass(node, 'jr-chip')[1];
  fire(age, 'click');
  assert.equal(age.getAttribute('aria-pressed'), 'true');
  fire(button(node, 'Let’s start'), 'click');
  assert.deepEqual(a.log, [['start', 'Sam', '18 to 25']]);
  assert.equal(alert.textContent, '');
});

test('welcome: 17 and under shows Not yet, but soon, with Kids Helpline and a way back, and no name box', () => {
  const a = actions();
  const young = run(newJourney(0), { type: 'profile', name: 'Sam', age: '17 and under' });
  const node = drawWelcome(fakeDocument(), young, a);
  assert.equal(byTag(node, 'h1')[0].textContent, 'Not yet, but soon');
  assert.match(text(node), /Eluvo is built for people aged 18 to 25\. We’d love to see you when you turn 18\. Until then, a careers adviser at school or Kids Helpline \(1800 55 1800\) can help\./);
  assert.equal(byTag(node, 'input').length, 0);
  assert.equal(all(node, (e) => e.tagName === 'a' && e.getAttribute('href') === 'tel:1800551800').length, 1);
  fire(button(node, 'I chose the wrong age'), 'click');
  assert.deepEqual(a.log, [['wrongAge']]);
});

test('welcome: Talk to Kim is a link to quest.html', () => {
  const node = drawWelcome(fakeDocument(), newJourney(0), actions());
  const link = byTag(node, 'a').find((x) => x.textContent === 'Talk to Kim');
  assert.equal(link.getAttribute('href'), 'quest.html');
});

// ---------- a step ----------
test('step: the area and step count, a progress bar, the title, her lines, the why, the blocks and three buttons', () => {
  const s = drawStep(fakeDocument(), view(run(sam(), ans('know', 'Not yet'), NEXT)), actions());
  assert.match(text(s.node), /Purpose • step 2 of 9/);
  assert.match(text(s.node), /about 2 minutes/);
  const bar = byTag(s.node, 'progress')[0];
  assert.deepEqual([bar.getAttribute('value'), bar.getAttribute('max'), bar.getAttribute('aria-label')], ['2', '9', 'Step 2 of 9']);
  const h1 = byTag(s.node, 'h1')[0];
  assert.equal(h1.textContent, 'Your why right now');
  assert.equal(h1.getAttribute('tabindex'), '-1');
  assert.deepEqual(byClass(s.node, 'jr-bubble').map(text), ['What are your reasons for wanting work right now? Pick as many as are true. Then tell me which matters most.']);
  const why = byTag(s.node, 'details')[0];
  assert.equal(byTag(why, 'summary')[0].textContent, 'Why I’m asking');
  assert.match(text(why), /They’re the heart of your purpose for now\./);
  assert.equal(byClass(s.node, 'jr-chip').length, 10);
  assert.ok(button(s.node, 'Back') && button(s.node, 'Save and leave') && button(s.node, 'Next'));
  assert.equal(button(s.node, 'Next').disabled, true);
});

test('step: answers, Back and Save and leave are handed to the page', () => {
  const a = actions(), s = drawStep(fakeDocument(), view(sam()), a);
  fire(button(s.node, 'Not yet'), 'click');
  fire(button(s.node, 'Back to map'), 'click');
  fire(button(s.node, 'Save and leave'), 'click');
  assert.deepEqual(a.log, [['answer', 'know', 'Not yet'], ['back'], ['leave']]);
});

test('step: typing into a text box does not replace the text box (same node after update)', () => {
  const doc = fakeDocument(), a = actions();
  let j = run(sam(), ans('know', 'Yes, I know it'));
  const s = drawStep(doc, view(j), a);
  const box = byTag(s.node, 'textarea')[0];
  box.value = 'my own money';
  fire(box, 'input');
  assert.deepEqual(a.log.pop(), ['answer', 'ownWords', 'my own money']);
  j = run(j, ans('ownWords', 'my own money'));
  s.update(view(j));
  assert.equal(byTag(s.node, 'textarea')[0], box);
});

test('step: choosing an option that reveals a block adds only that block: the heading and the buttons already there stay', () => {
  const doc = fakeDocument();
  let j = sam();
  const s = drawStep(doc, view(j), actions());
  const h1 = byTag(s.node, 'h1')[0], opts = byClass(s.node, 'jr-opt');
  j = run(j, ans('know', 'What does that mean?'));
  s.update(view(j));
  assert.equal(byTag(s.node, 'h1')[0], h1);
  assert.deepEqual(byClass(s.node, 'jr-opt'), opts, 'the choice buttons were not rebuilt, so focus stays on the one tapped');
  assert.equal(byClass(s.node, 'jr-note').length, 1);
  assert.equal(button(s.node, 'Next').disabled, false);
  j = run(j, ans('know', 'Not yet'));
  s.update(view(j));
  assert.equal(byClass(s.node, 'jr-note').length, 0, 'and it goes when it no longer applies');
});

test('step: the guide’s lines follow the answers', () => {
  let j = run(sam(), ...Object.entries(SAM).slice(0, 1).map(([k, v]) => ans(k, v)), NEXT);
  for (const k of ['reasons', 'energy', 'help', 'comefor']) j = run(j, ans(k, SAM[k]), NEXT);
  const s = drawStep(fakeDocument(), view(j), actions());
  assert.equal(byClass(s.node, 'jr-bubble')[0].textContent, 'Here’s what I’m noticing, Sam.');
  assert.equal(byClass(s.node, 'jr-bubble').length, 3);
});

test('step: two activations of Next in a row hand over one next', () => {
  let t = 0;
  const a = actions(), s = drawStep(fakeDocument(), view(run(sam(), ans('know', 'Not yet'))), a, { now: () => (t += 1000) });
  fire(button(s.node, 'Next'), 'click');
  fire(button(s.node, 'Next'), 'click');
  assert.deepEqual(a.log, [['next']]);
});

test('step: Next does nothing while the step is not complete', () => {
  const a = actions(), s = drawStep(fakeDocument(), view(sam()), a);
  fire(button(s.node, 'Next'), 'click');
  assert.deepEqual(a.log, []);
});

test('step: the last step says Finish, and focus() goes to the heading', () => {
  const doc = fakeDocument(), j = finished();
  const last = viewStep(purpose, { ...areaOf(j, 'pp'), step: 8 }, CTX);
  const s = drawStep(doc, last, actions());
  assert.ok(button(s.node, 'Finish'));
  s.focus();
  assert.equal(doc.activeElement, byTag(s.node, 'h1')[0]);
});

test('step: tapping a verb fills the box and puts focus in it', () => {
  const doc = fakeDocument(), a = actions();
  const j = finished();
  const s = drawStep(doc, viewStep(purpose, { ...areaOf(j, 'pp'), step: 6 }, CTX), a);
  fire(button(s.node, 'Fix'), 'click');
  assert.deepEqual(a.log.pop(), ['answer', 'doWhat', 'fix ']);
  assert.equal(doc.activeElement.id, 'jr-doWhat');
});

// ---------- the map ----------
// Changed on purpose 2026-11-25 (plan 2): the areas that are built are links; the rest say Coming next.
test('map: eight areas in the trial’s order; a built area opens; one not built yet says Coming next and is not a link', () => {
  const node = drawMap(fakeDocument(), sam(), { saving: true });
  const rows = byClass(node, 'jr-keeprow');
  assert.deepEqual(rows.map((r) => byTag(r, 'b')[0].textContent), ['Purpose', 'Values', 'Goals', 'Strengths and skills', 'Stretches', 'Roadmap', 'Interview Ready', 'Confidence Builder']);
  assert.deepEqual(rows.map((r) => r.tagName), AREAS.map((a) => (a.built ? 'a' : 'div')));
  assert.equal(rows[0].getAttribute('href'), '#/pp');
  assert.deepEqual(rows.map((r) => byClass(r, 'jr-tag')[0].textContent), AREAS.map((a) => (a.built ? 'Not started' : 'Coming next')));
  // Changed on purpose 2026-11-25 (plan 3): the Roadmap is built and opens at #/rm.
  // Changed on purpose 2026-12-03 (plan 8): Interview Ready and Confidence Builder are built and open too.
  assert.deepEqual(rows.slice(5).map((r) => [r.tagName, r.getAttribute('href')]), [['a', '#/rm'], ['a', '#/iv'], ['a', '#/cf']]);
  assert.equal(byClass(rows[0], 'jr-sum')[0].textContent, 'Why you want to work right now');
});

// Changed on purpose 2026-11-27 (plan 4): Purpose is a session, so its card names the session, its minutes and what it gives.
test('map: her greeting, and the next session card: Purpose, Your why, about 12 minutes and what they leave with; then Carry on', () => {
  const fresh = drawMap(fakeDocument(), sam(), { saving: true });
  assert.equal(byTag(fresh, 'h1')[0].textContent, 'Hi Sam. Let’s light up your map.');
  assert.match(text(fresh), /Each area lights up when you finish it\. Changing an answer later is growth, not lost progress\./);
  const card = byClass(fresh, 'jr-next')[0];
  assert.deepEqual([byClass(card, 'jr-next-k')[0], byTag(card, 'h2')[0], byClass(card, 'jr-next-l')[0]].map(text),
    ['Purpose', 'Your why', 'About 12 minutes. You’ll leave with your purpose in one sentence.']);
  assert.deepEqual(byTag(card, 'a').map((a) => [a.textContent, a.getAttribute('href')]), [['Start', '#/pp']]);
  const begun = drawMap(fakeDocument(), run(sam(), { type: 'start', area: 'pp' }), { saving: true });
  const again = byClass(begun, 'jr-next')[0];
  assert.equal(byClass(again, 'jr-next-l')[0].textContent, 'Carry on where you left off. Your answers are kept.');
  assert.deepEqual(byTag(again, 'a').map((a) => [a.textContent, a.getAttribute('href')]), [['Carry on', '#/pp']]);
  assert.equal(byClass(byClass(begun, 'jr-keeprow')[0], 'jr-tag')[0].textContent, 'In progress');
});

test('map: once Purpose has a sentence, it shows under Your why, in your words', () => {
  assert.equal(byClass(drawMap(fakeDocument(), sam(), { saving: true }), 'jr-why-mine').length, 0, 'not before there is one');
  const map = drawMap(fakeDocument(), run(sam(), { type: 'start', area: 'pp' }, ans('sentence', 'To help kids, so that I can help my family.')), { saving: true });
  const why = byClass(map, 'jr-why-mine')[0];
  assert.deepEqual(byTag(why, 'p').map(text), ['Your why, in your words', 'To help kids, so that I can help my family.']);
  assert.deepEqual(byClass(why, 'jr-mark').map(text), ['To help kids, so that I can help my family.']);
});

// Changed on purpose 2026-12-01 (plan 5): Values is two sessions, so its card is a session card.
test('map: after Purpose, the next card is the first Values session', () => {
  const map = drawMap(fakeDocument(), finished(), { saving: true });
  const card = byClass(map, 'jr-next')[0];
  assert.deepEqual(byTag(card, 'p').map((p) => p.textContent), ['Values', 'About 10 minutes. You’ll leave with the values that feel true for you.']);
  assert.equal(byTag(card, 'h2')[0].textContent, 'Collect what matters');
  assert.deepEqual([byTag(card, 'a')[0].textContent, byTag(card, 'a')[0].getAttribute('href')], ['Start', '#/vl']);
});

test('map: a finished Purpose row shows the sentence and Done, and the heading says 1 of 5 foundations done.', () => {
  const node = drawMap(fakeDocument(), finished(), { saving: true });
  assert.equal(byTag(node, 'h1')[0].textContent, 'Hi Sam. 1 of 5 foundations done.');
  const row = byClass(node, 'jr-keeprow')[0];
  assert.equal(byClass(row, 'jr-sum')[0].textContent, 'To help customers in a busy cafe, so that I can pay my own way.');
  assert.equal(byClass(row, 'jr-tag')[0].textContent, 'Done');
  assert.equal(row.getAttribute('href'), '#/pp/done');
  // Changed on purpose 2026-11-25 (plan 2): Values is built, so it can be started from here.
  assert.equal(byTag(node, 'a').find((x) => x.textContent === 'Start').getAttribute('href'), '#/vl');
});

test('map: the picture is one labelled image that says the progress, and is never the only way in', () => {
  const node = drawMap(fakeDocument(), finished(), { saving: true });
  const pic = byTag(node, 'svg')[0];
  assert.equal(pic.getAttribute('role'), 'img');
  // Changed on purpose 2026-11-25 (plan 2): a built area that is not begun says "not started"; one not built says "coming next".
  assert.equal(pic.getAttribute('aria-label'), 'Your Eluvo map. Areas light up as you finish them. ' + AREAS.map((a) => a.name + ': ' + (a.id === 'pp' ? 'done' : a.built ? 'not started' : 'coming next') + '.').join(' '));
  // Changed on purpose 2026-11-25 (plan 3): the Roadmap is built.
  assert.match(pic.getAttribute('aria-label'), /Purpose: done\. Values: not started\..* Roadmap: not started\. Interview Ready: not started\. Confidence Builder: not started\.$/);
  assert.equal(all(pic, (e) => e.hasAttribute('tabindex')).length, 0, 'no tab stops inside the picture: the list has them');
  assert.equal(byClass(pic, 'jr-spot-done').length, 1);
});

test('map: when saving is off the unsaved line is shown as a status', () => {
  const off = drawMap(fakeDocument(), sam(), { saving: false });
  const line = byClass(off, 'jr-warn')[0];
  assert.equal(line.textContent, 'Your answers can’t be saved on this phone right now.');
  assert.equal(line.getAttribute('role'), 'status');
  assert.equal(byClass(drawMap(fakeDocument(), sam(), { saving: true }), 'jr-warn').length, 0);
});

// ---------- finished ----------
test('done: the area is lit up, her closing lines, the keep card, and the ways on', () => {
  const j = finished(), a = actions();
  const node = drawDone(fakeDocument(), purpose, areaOf(j, 'pp'), CTX, a);
  assert.match(text(node), /Purpose is lit up/);
  assert.equal(byTag(node, 'h1')[0].textContent, 'That’s your why, in your own words.');
  assert.match(text(node), /It’s yours to keep, and you can change it any time\. Next up: your values\./);
  assert.match(text(node), /Your keep card/);
  assert.equal(byClass(node, 'jr-sentence')[0].textContent, 'To help customers in a busy cafe, so that I can pay my own way.');
  assert.equal(byTag(node, 'a').find((x) => x.textContent === 'Back to my map').getAttribute('href'), '#/');
  fire(button(node, 'Copy'), 'click');
  fire(button(node, 'Go through it again'), 'click');
  assert.deepEqual(a.log, [['copy', 'To help customers in a busy cafe, so that I can pay my own way.'], ['restart']]);
});

// From the branch review, 2026-11-25: the first guard reset before a real second tap could arrive.
test('step: Next is ignored for a moment after the step is drawn, so a double tap cannot run through two steps', () => {
  let t = 1000;
  const a = actions(), s = drawStep(fakeDocument(), view(run(sam(), ans('know', 'Not yet'))), a, { now: () => t });
  fire(button(s.node, 'Next'), 'click');
  assert.deepEqual(a.log, [], 'too soon after drawing');
  t += 400;
  fire(button(s.node, 'Next'), 'click');
  assert.deepEqual(a.log, [['next']]);
});

// ---------- plan 2: blocks that take each other's place ----------
const stepView = (blocks, extra = {}) => ({ areaId: 'vl', areaTitle: 'Values', stepId: 'vl.compare', index: 6, total: 10, title: 'Compare them', time: '', say: [], blocks, canNext: false, nextLabel: 'Next', backLabel: 'Back', ...extra });
const pair = (n, a, b) => [{ kind: 'info', id: 'count', live: true, text: 'Pair ' + n + ' of 3' }, { kind: 'choice', id: 'pair' + n, key: 'pick', options: [a, b] }, { kind: 'link', label: 'Skip', key: 'pick', value: '' }];

test('step: a block is known by its id, or its kind, key and at; an at answer and a jump are handed to the page', () => {
  const doc = fakeDocument(), log = [];
  const acts = { answer: (...args) => log.push(['answer', ...args]), jump: (to) => log.push(['jump', to]), next() {}, back() {}, leave() {} };
  const blocks = [{ kind: 'text', key: 'phr', at: 'Love', label: 'Love' }, { kind: 'text', key: 'phr', at: 'Loyalty', label: 'Loyalty' }, { kind: 'link', label: 'Make it smaller', jump: 'gl.goal' }];
  const step = drawStep(doc, stepView(blocks), acts);
  const boxes = byTag(step.node, 'input');
  assert.equal(boxes.length, 2);
  boxes[1].value = 'x';
  fire(boxes[1], 'input');
  fire(button(step.node, 'Make it smaller'), 'click');
  assert.deepEqual(log, [['answer', 'phr', 'x', 'Loyalty'], ['jump', 'gl.goal']]);
  step.update(stepView(blocks.map((b) => ({ ...b, value: 'y' }))));
  assert.deepEqual(byTag(step.node, 'input'), boxes, 'both boxes are the same nodes');
});

test('step: when the focused block is replaced, focus moves to the block in its place; the status line stays and says the new count', () => {
  const doc = fakeDocument();
  let t = 0;
  const step = drawStep(doc, stepView(pair(1, 'Love', 'Loyalty')), actions(), { now: () => t });
  const status = all(step.node, (e) => e.getAttribute('role') === 'status' && e.className === 'jr-note')[0];
  const first = button(step.node, 'Love');
  first.focus();
  t = 1000;
  step.update(stepView(pair(2, 'Love', 'Honesty')));
  assert.equal(doc.activeElement, button(step.node, 'Love'));
  assert.notEqual(doc.activeElement, first, 'a new button, in the place of the one tapped');
  assert.equal(all(step.node, (e) => e.getAttribute('role') === 'status' && e.className === 'jr-note')[0], status);
  assert.equal(status.textContent, 'Pair 2 of 3');
  // the last pair is answered: nothing takes the choice's place, so the next block (or the heading) gets focus
  step.update(stepView([{ kind: 'info', id: 'count', live: true, text: 'All done.' }]));
  assert.equal(doc.activeElement, byTag(step.node, 'h1')[0]);
});

test('step: focus stays where it is when the focused block is kept', () => {
  const doc = fakeDocument();
  const step = drawStep(doc, stepView(pair(1, 'Love', 'Loyalty')), actions());
  const skip = button(step.node, 'Skip');
  skip.focus();
  step.update(stepView(pair(2, 'Love', 'Honesty')));
  assert.equal(doc.activeElement, skip);
});

test('step: the second half of a double tap does not answer the choice that has just taken the first one\'s place', () => {
  const doc = fakeDocument(), a = actions();
  let t = 1000;
  const step = drawStep(doc, stepView(pair(1, 'Love', 'Loyalty')), a, { now: () => t });
  t = 2000;
  fire(button(step.node, 'Love'), 'click');
  assert.deepEqual(a.log, [['answer', 'pick', 'Love']], 'a choice drawn with the step answers at once');
  step.update(stepView(pair(2, 'Love', 'Honesty')));
  t = 2100;
  fire(button(step.node, 'Love'), 'click');
  assert.equal(a.log.length, 1, 'too soon: the same tap');
  t = 2500;
  fire(button(step.node, 'Love'), 'click');
  assert.equal(a.log.length, 2);
});

// ---------- plan 2: five live foundations, a way on from each, the goals check-in and the certificate ----------
const DAY = 24 * 60 * 60 * 1000;
const at = (y, m, d) => new Date(y, m - 1, d, 12).getTime();
const lit = (answers, doneAt = at(2026, 11, 20)) => ({ step: 0, hist: [], started: true, done: true, doneAt, answers });
const THREE = ['Love', 'Honesty', 'Loyalty'];
const ANSWERS = {
  pp: { sentence: 'To help customers in a busy cafe, so that I can pay my own way.' },
  vl: { coll: THREE, short: THREE, pairsFor: THREE.join('\n'), picks: ['Love', 'Love', 'Honesty'], top: THREE, phr: { Love: 'to show up', Honesty: 'to tell the truth', Loyalty: 'to stay' } },
  gl: { count: 1, gi: 0, g0text: 'Get a casual job by 25 February 2027', g0first: 'Ask at the cafe', g0when: 'Today', g0ifthen: 'If I stall, then I start.', checkin: 'In a week', checkinAt: at(2026, 12, 2) },
  st: { cs: ['Calm'], skPeople: ['Listening'], conf: { Listening: 'On my own' }, ser0skill: 'Listening', ser0ex: 'I listened.', ser0res: 'It helped.' },
  sx: { consent: 'Not now', skipped: true },
};
// Sam with these foundations finished (all five when none are named).
const samWith = (ids = Object.keys(ANSWERS), stamp = {}) => ({ ...sam(), areas: Object.fromEntries(ids.map((id) => [id, lit(ANSWERS[id], stamp[id])])) });
const doneScreen = (j, id, a = actions()) => {
  const next = AREAS.find((x) => x.group === 'f' && x.built && !(j.areas[x.id] && j.areas[x.id].done));
  return drawDone(fakeDocument(), DEFS[id], areaOf(j, id), contextOf(j, 9), { ...a, next: next ? { id: next.id, name: next.name } : null });
};
const anchors = (node) => byTag(node, 'a').map((x) => [x.textContent, x.getAttribute('href')]);

test('the finished screen offers the next foundation not yet done, and none after the fifth', () => {
  assert.deepEqual(anchors(doneScreen(samWith(['pp']), 'pp')), [['Next: Values', '#/vl'], ['Back to my map', '#/']]);
  assert.deepEqual(anchors(doneScreen(samWith(['pp', 'gl']), 'gl')), [['Next: Values', '#/vl'], ['Back to my map', '#/']], 'the first one not done, not the one after this');
  assert.deepEqual(anchors(doneScreen(samWith(['pp', 'vl', 'gl', 'st']), 'st')), [['Next: Stretches', '#/sx'], ['Back to my map', '#/']]);
  assert.deepEqual(anchors(doneScreen(samWith(), 'sx')), [['Back to my map', '#/']]);
});

test('a strong keep line is drawn bold and is in the copied text', () => {
  const a = actions(), node = doneScreen(samWith(), 'vl', a);
  assert.deepEqual(byClass(node, 'jr-strong').map(text), ['1. Love', '2. Honesty', '3. Loyalty']);
  assert.deepEqual(byClass(node, 'jr-card')[0].children.filter((c) => c.tagName === 'p').map((c) => c.className), ['jr-eyebrow', 'jr-strong', 'jr-small', 'jr-strong', 'jr-small', 'jr-strong', 'jr-small']);
  fire(button(node, 'Copy'), 'click');
  assert.deepEqual(a.log, [['copy', '1. Love\nto show up\n2. Honesty\nto tell the truth\n3. Loyalty\nto stay']]);
  assert.equal(byTag(node, 'h1')[0].textContent, 'Your top three values.');
});

test('a skipped Stretches has her kind closing lines and no keep card', () => {
  const node = doneScreen(samWith(), 'sx');
  assert.equal(byTag(node, 'h1')[0].textContent, 'That’s completely fine.');
  assert.equal(byClass(node, 'jr-card').length, 0);
  assert.ok(button(node, 'Go through it again'));
});

test('the goals\' finished line is given the check-in they chose', () => {
  assert.match(text(doneScreen(samWith(), 'gl')), /I’ll check in in a week\. Your goals become your Roadmap later\./);
});

test('the map\'s rows for all five foundations are links, and a finished one reads its summary', () => {
  const fresh = byClass(drawMap(fakeDocument(), sam(), { saving: true, now: 9 }), 'jr-keeprow');
  assert.deepEqual(fresh.slice(0, 5).map((r) => [r.tagName, r.getAttribute('href')]), [['a', '#/pp'], ['a', '#/vl'], ['a', '#/gl'], ['a', '#/st'], ['a', '#/sx']]);
  const rows = byClass(drawMap(fakeDocument(), samWith(), { saving: true, now: 9 }), 'jr-keeprow');
  assert.deepEqual(rows.slice(0, 5).map((r) => [r.getAttribute('href'), byClass(r, 'jr-sum')[0].textContent, byClass(r, 'jr-tag')[0].textContent]), [
    ['#/pp/done', 'To help customers in a busy cafe, so that I can pay my own way.', 'Done'],
    ['#/vl/done', 'Love • Honesty • Loyalty', 'Done'],
    ['#/gl/done', 'Get a casual job by 25 February 2027', 'Done'],
    ['#/st/done', 'Calm • 1 SER examples', 'Done'],
    ['#/sx/done', 'Not now. You can come back any time.', 'Done']]);
  // begun, not finished: the area's own line, not half an answer
  const begun = { ...sam(), areas: { vl: { ...lit(ANSWERS.vl), done: false } } };
  assert.equal(byClass(byClass(drawMap(fakeDocument(), begun, { saving: true, now: 9 }), 'jr-keeprow')[1], 'jr-sum')[0].textContent, 'What matters to you, your top three');
  assert.equal(values.summary(ANSWERS.vl, true), 'Love • Honesty • Loyalty');
});

// Review focus 5.
test('the check-in card shows on the day and after, not before; "Later" moves it seven days; a time far ahead or not a number shows nothing', () => {
  const due = at(2026, 12, 2);
  const card = (now, j = samWith()) => {
    const log = [];
    const node = drawMap(fakeDocument(), j, { saving: true, now, later: () => log.push('later') });
    const found = byClass(node, 'jr-card').find((c) => /Time to check in on your goals\./.test(text(c)));
    return { node, found, log };
  };
  assert.equal(card(due - DAY).found, undefined, 'the day before');
  assert.ok(card(due).found, 'on the day');
  assert.ok(card(due + 40 * DAY).found, 'and after');
  const shown = card(due);
  assert.deepEqual(anchors(shown.found), [['See my goals', '#/gl/done']]);
  fire(button(shown.found, 'Later'), 'click');
  assert.deepEqual(shown.log, ['later']);
  const cards = byClass(shown.node, 'jr-card').map((c) => byClass(c, 'jr-eyebrow').map(text).join(''));
  assert.ok(cards.indexOf('Check-in') >= 0 && cards.indexOf('Check-in') < cards.indexOf('Next step'), 'above Next step');
  const withAt = (value) => { const j = samWith(); return { ...j, areas: { ...j.areas, gl: lit({ ...ANSWERS.gl, checkinAt: value }) } }; };
  for (const odd of [null, undefined, 'tomorrow', NaN, due + 500 * DAY, {}, [due]]) assert.equal(card(due + DAY, withAt(odd)).found, undefined, String(odd));
  assert.equal(card(due - 400 * DAY).found, undefined, 'a phone whose clock was set back shows nothing');
  const notDone = samWith(); notDone.areas.gl = { ...notDone.areas.gl, done: false };
  assert.equal(card(due + DAY, notDone).found, undefined, 'only once Goals is finished');
  assert.equal(card(due + DAY, samWith()).log.length, 0);
});

test('the map offers the certificate once all five are done, and not before', () => {
  const all = drawMap(fakeDocument(), samWith(), { saving: true, now: 9 });
  assert.deepEqual(anchors(all).find(([t]) => t === 'See your certificate'), ['See your certificate', '#/certificate']);
  assert.equal(byTag(all, 'h1')[0].textContent, 'Hi Sam. Your foundations are lit up.');
  assert.equal(anchors(drawMap(fakeDocument(), samWith(['pp', 'vl', 'gl', 'st']), { saving: true, now: 9 })).some(([t]) => t === 'See your certificate'), false);
  assert.equal(allLit(samWith()), true);
  assert.equal(allLit(samWith(['pp', 'vl', 'gl', 'st'])), false);
  assert.equal(allLit(sam()), false);
});

test('the certificate shows the name, the five areas and the date the last was finished, and none of the person\'s answers', () => {
  const j = samWith(undefined, { st: at(2026, 12, 9), sx: at(2026, 12, 4) });
  const node = drawCertificate(fakeDocument(), j, { print() {} });
  assert.equal(byTag(node, 'h1')[0].textContent, 'Foundations certificate');
  assert.equal(byClass(node, 'jr-certname')[0].textContent, 'Sam');
  assert.match(text(node), /has lit up all five foundations of their Eluvo map:/);
  assert.deepEqual(byTag(node, 'li').map(text), ['Purpose', 'Values', 'Goals', 'Strengths and skills', 'Stretches']);
  assert.match(text(node), /9 December 2026/);
  assert.match(text(node), /Kept on this phone\. Eluvo has not checked it\./);
  const shown = text(node);
  for (const theirs of ['busy cafe', 'Love', 'Honesty', 'casual job', 'Calm', 'Listening', 'Not now', 'Doubter']) assert.ok(!shown.includes(theirs), theirs);
  assert.deepEqual(anchors(node), [['Back to my map', '#/']]);
  const marked = { ...j, profile: { ...j.profile, name: '<b>Sam</b>' } };
  const again = drawCertificate(fakeDocument(), marked, { print() {} });
  assert.equal(byClass(again, 'jr-certname')[0].textContent, '<b>Sam</b>');
  assert.equal(all(byClass(again, 'jr-certname')[0], (e) => e.tagName === 'b').length, 0);
});

test('a skipped Stretches counts for the certificate', () => {
  const j = samWith();
  assert.equal(j.areas.sx.answers.skipped, true);
  assert.equal(allLit(j), true);
  assert.ok(byTag(drawCertificate(fakeDocument(), j, { print() {} }), 'li').map(text).includes('Stretches'));
});

test('"Print or save" calls print once', () => {
  let printed = 0;
  const node = drawCertificate(fakeDocument(), samWith(), { print: () => { printed += 1; } });
  fire(button(node, 'Print or save'), 'click');
  assert.equal(printed, 1);
});

test('journey.css has a print rule that hides everything but the certificate', () => {
  const css = fs.readFileSync(new URL('../../journey.css', import.meta.url), 'utf8');
  const print = /@media print\s*\{((?:[^{}]*\{[^{}]*\})+)\s*\}/.exec(css);
  assert.ok(print, 'a print block');
  for (const hidden of ['.app-top', '.app-tabs', '.jr-top', '.jr-noprint']) assert.match(print[1], new RegExp(hidden.replace('.', '\\.') + '[^{]*\\{[^}]*display:\\s*none'), hidden);
  assert.match(print[1], /\.app-main[^{]*\{[^}]*overflow:\s*visible/);
  const node = drawCertificate(fakeDocument(), samWith(), { print() {} });
  assert.equal(byClass(node, 'jr-noprint').length, 1, 'the buttons are not printed');
  assert.equal(byClass(byClass(node, 'jr-cert')[0], 'jr-noprint').length, 0);
});

test('goals.keep and summary are handed what the finished screen and the map give them', () => {
  assert.deepEqual(goals.keep(ANSWERS.gl, contextOf(samWith(), 9)).map((k) => k.kind), ['strong', 'small', 'small']);
});

// Found in the browser walk, 2026-11-25: "Previous moment" is not on the first moment, so nothing took the link's
// place and focus went to the top of the page instead of the moment now on screen.
test('step: when the focused block is taken out and nothing takes its place, focus goes to the nearest new block before it', () => {
  const doc = fakeDocument();
  const moment = (n) => [{ kind: 'info', id: 'count', live: true, text: 'Moment ' + (n + 1) + ' of 7' }, { kind: 'label', id: 'question', text: 'Q' + n },
    { kind: 'choice', id: 'q' + n, key: 'q' + n, options: ['a' + n, 'b' + n] }, ...(n > 0 ? [{ kind: 'link', id: 'previous' + n, label: 'Previous moment', key: 'qi', value: n - 1 }] : [])];
  const step = drawStep(doc, stepView(moment(1)), actions());
  button(step.node, 'Previous moment').focus();
  step.update(stepView(moment(0)));
  assert.equal(doc.activeElement, button(step.node, 'a0'), 'the first thought of the moment now shown');
});

// ---------- from the review of plan 2, 2026-11-25 ----------
test('"See my goals" on the check-in card tells the page it was seen', () => {
  const log = [];
  const node = drawMap(fakeDocument(), samWith(), { saving: true, now: at(2026, 12, 3), later() {}, seen: () => log.push('seen') });
  const card = byClass(node, 'jr-card').find((c) => /Time to check in/.test(text(c)));
  fire(byTag(card, 'a')[0], 'click');
  assert.deepEqual(log, ['seen']);
});

// A skill or a reply that is one long word (a pasted link) made the page 1,403 px wide at 320 px, with Next out of reach.
test('journey.css: every place a person\'s own words are shown can break a long word, and no column is pushed wider by one', () => {
  const css = fs.readFileSync(new URL('../../journey.css', import.meta.url), 'utf8');
  for (const sel of ['.jr-heading', '.jr-small', '.jr-q', '.jr-note', '.jr-lede', '.jr-field label', '.jr-strong', '.jr-copytext', '.jr-sentence', '.jr-bubble', '.jr-chip', '.jr-opt', '.jr-certname']) {
    const rules = [...css.matchAll(new RegExp('(?:^|[},])\\s*' + sel.replace('.', '\\.') + '\\s*(?:,[^{]*)?\\{([^}]*)\\}', 'gm'))].map((m) => m[1]).join(';');
    assert.match(rules, /overflow-wrap:\s*anywhere/, sel);
  }
  assert.match(css, /\.jr-step\s*>\s*\*[^{]*\{[^}]*min-width:\s*0/);
});

// ---------- plan 3: every keep card can be saved as a file ----------
test('the finished screen has Download beside Copy, and it hands over the card\'s lines as a text file named for the area', () => {
  const log = [];
  const a = { ...actions(), download: (name, body) => log.push([name, body]) };
  const node = doneScreen(samWith(), 'vl', a);
  const row = byClass(node, 'jr-card')[0].children.at(-1);
  assert.deepEqual(byTag(row, 'button').map(text), ['Copy', 'Download']);
  fire(button(node, 'Download'), 'click');
  assert.deepEqual(log, [['Eluvo-Values.txt', '1. Love\nto show up\n2. Honesty\nto tell the truth\n3. Loyalty\nto stay\n']]);
  const st = [];
  fire(button(doneScreen(samWith(), 'st', { ...actions(), download: (name) => st.push(name) }), 'Download'), 'click');
  assert.deepEqual(st, ['Eluvo-Strengths-and-skills.txt']);
  assert.equal(button(doneScreen(samWith(), 'sx'), 'Download'), undefined, 'no card, nothing to save');
});

// ---------- plan 3: the Roadmap on the map, and "This week" ----------
const withRoadmap = (answers, base = samWith()) => ({ ...base, areas: { ...base.areas, rm: { step: 0, hist: [], started: true, done: false, doneAt: null, answers } } });
const PLAN = { plans: { '2026-12': { searches: 2, apps: 3, set: true } }, searches: ['2026-11-30', '2026-12-01'], tracker: [{ id: 'j1', title: 'Barista', status: 'Applied', dates: { Applied: '2026-12-02' } }] };

test('the map\'s Roadmap row is a link to the Roadmap, in progress once opened, and reads her summary once a kit piece is ready', () => {
  const row = (j) => byClass(drawMap(fakeDocument(), j, { saving: true, now: at(2026, 12, 3) }), 'jr-keeprow')[5];
  assert.deepEqual([row(sam()).getAttribute('href'), byClass(row(sam()), 'jr-tag')[0].textContent, byClass(row(sam()), 'jr-sum')[0].textContent], ['#/rm', 'Not started', 'Your job-ready kit and monthly plan']);
  const opened = withRoadmap({});
  assert.deepEqual([byClass(row(opened), 'jr-tag')[0].textContent, byClass(row(opened), 'jr-sum')[0].textContent], ['In progress', 'Your job-ready kit and monthly plan']);
  const ready = withRoadmap({ cover: { ready: true }, tracker: PLAN.tracker });
  assert.equal(byClass(row(ready), 'jr-sum')[0].textContent, '1 of 3 kit pieces ready • 1 jobs tracked');
  const lit = { ...ready, areas: { ...ready.areas, rm: { ...ready.areas.rm, done: true, doneAt: 5 } } };
  assert.deepEqual([row(lit).getAttribute('href'), byClass(row(lit), 'jr-tag')[0].textContent], ['#/rm', 'Done'], 'a finished Roadmap still opens the Roadmap: it has no finished screen');
  assert.equal(anchors(drawMap(fakeDocument(), samWith(), { saving: true, now: 9 })).find(([t]) => t === 'Start')[1], '#/rm', 'and it is the next step once the foundations are done');
});

test('"This week" shows this week\'s counts against the plan once the month\'s plan is saved, not before, and hides the goals check-in', () => {
  const card = (j, now = at(2026, 12, 3)) => byClass(drawMap(fakeDocument(), j, { saving: true, now, later() {} }), 'jr-card').find((c) => byClass(c, 'jr-eyebrow').some((e) => e.textContent === 'This week'));
  assert.equal(card(samWith()), undefined);
  assert.equal(card(withRoadmap({ ...PLAN, plans: { '2026-12': { searches: 2, apps: 3 } } })), undefined, 'a plan not saved yet');
  const shown = card(withRoadmap(PLAN));
  assert.match(text(shown), /2 of 2 searches • 1 of 3 applications/, 'Monday 30 November and Tuesday 1 December are both this week');
  assert.deepEqual(anchors(shown), [['Open my tracker', '#/rm/tracker'], ['Check in', '#/rm/checkin']]);
  assert.ok(!/streak|missed|behind/i.test(text(shown)));
  assert.match(text(card(withRoadmap({ ...PLAN, plans: { '2026-12': { set: true } } }))), /2 searches • 1 applications/, 'no targets: the counts alone');
  assert.equal(card(withRoadmap(PLAN), at(2027, 1, 4)), undefined, 'a new month: no plan yet');
  const both = drawMap(fakeDocument(), withRoadmap(PLAN), { saving: true, now: at(2026, 12, 3), later() {} });
  assert.ok(!/Time to check in on your goals/.test(text(both)), 'one reminder at a time');
  assert.match(text(drawMap(fakeDocument(), samWith(), { saving: true, now: at(2026, 12, 3), later() {} })), /Time to check in on your goals/);
});

test('the map says "✦ 1 C and V moment" for one and "moments" for two, and nothing for none', () => {
  const said = (j) => (/✦ [^✦]*moments?/.exec(text(drawMap(fakeDocument(), j, { saving: true, now: 9 }))) || [''])[0];
  assert.equal(said(samWith()), '', 'Stretches was "Not now": no moment');
  const one = withRoadmap({ moments: [{ kind: 'C', name: 'Courage', note: '', at: 5 }] });
  assert.equal(said(one), '✦ 1 C and V moment');
  assert.equal(said(withRoadmap({ moments: [{ kind: 'C', name: 'Courage', note: '', at: 5 }, { kind: 'V', name: 'Love', note: '', at: 6 }] })), '✦ 2 C and V moments');
});

// ---------- plan 4: block syncing, shared by the step screen and the session's activities ----------
test('sync: a kept block keeps its node; a new one goes in at its place; a gone one is taken out', () => {
  const doc = fakeDocument(), body = doc.createElement('div'), said = [];
  const s = blockSyncer(doc, body, { answer: (key, value) => said.push([key, value]), hooks: {}, now: () => 0 });
  const A = { kind: 'label', text: 'A' }, B = { kind: 'info', text: 'B' }, K = { kind: 'choice', key: 'k', options: ['x', 'y'] };
  s.sync([A, K], true);
  const choice = body.childNodes[1];
  s.sync([A, B, { ...K, value: 'x' }], false);
  assert.deepEqual(body.childNodes.map(text), ['A', 'B', 'xy']);
  assert.equal(body.childNodes[2], choice, 'the choice is the same node');
  assert.equal(byTag(choice, 'button')[0].getAttribute('aria-pressed'), 'true', 'and was updated in place');
  s.sync([K], false);
  assert.deepEqual(body.childNodes, [choice]);
  fire(byTag(choice, 'button')[1], 'click');
  assert.deepEqual(said, [['k', 'y']]);
});

test('sync: a choice drawn in place of another ignores a tap for a moment, as the second half of a double tap', () => {
  const doc = fakeDocument(), body = doc.createElement('div'), said = [], clock = { t: 0 };
  const s = blockSyncer(doc, body, { answer: (key, value) => said.push([key, value]), hooks: {}, now: () => clock.t });
  s.sync([{ kind: 'choice', key: 'a', options: ['1'] }], true);
  clock.t = 1000;
  s.sync([{ kind: 'choice', key: 'b', options: ['2'] }], false);
  clock.t = 1000 + SETTLE_MS - 1;
  fire(byTag(body, 'button')[0], 'click');
  assert.deepEqual(said, [], 'too soon after it appeared');
  clock.t = 1000 + SETTLE_MS;
  fire(byTag(body, 'button')[0], 'click');
  assert.deepEqual(said, [['b', '2']]);
});

test('under Look C nothing is drawn in capitals by the stylesheets, and the highlighter carries across lines', () => {
  const css = fs.readFileSync(new URL('../../journey.css', import.meta.url), 'utf8') + fs.readFileSync(new URL('../../app.css', import.meta.url), 'utf8');
  // every class a stylesheet sets in capitals has a Look C rule that sets it back
  const capitals = [...css.matchAll(/(\.[a-z-]+)\{[^}]*text-transform:uppercase/g)].map((m) => m[1]);
  assert.ok(capitals.includes('.jr-eyebrow') && capitals.includes('.jr-tag'), capitals.join(' '));
  for (const cls of new Set(capitals)) {
    const undo = new RegExp('\\[data-look="c"\\][^{]*\\' + cls + '(?![a-z-])[^{]*\\{[^}]*text-transform:none');
    assert.match(css, undo, cls + ' is not set back under Look C');
  }
  assert.match(css, /\.jr-mark\{[^}]*box-decoration-break:clone/);
});
