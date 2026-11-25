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
import { drawMap } from '../../journey/screens/map.mjs';
import { drawDone } from '../../journey/screens/done.mjs';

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
  assert.deepEqual(rows.slice(5).map((r) => r.tagName), ['div', 'div', 'div'], 'the Roadmap\'s three are not built in this version');
  assert.equal(byClass(rows[0], 'jr-sum')[0].textContent, 'Why you want to work right now');
});

test('map: her greeting, and Next step offers Purpose with Start, then Carry on once begun', () => {
  const fresh = drawMap(fakeDocument(), sam(), { saving: true });
  assert.equal(byTag(fresh, 'h1')[0].textContent, 'Hi Sam. Let’s light up your map.');
  assert.match(text(fresh), /Each area lights up when you finish it\. Changing an answer later is growth, not lost progress\./);
  const start = byTag(fresh, 'a').find((x) => x.textContent === 'Start');
  assert.equal(start.getAttribute('href'), '#/pp');
  const begun = drawMap(fakeDocument(), run(sam(), { type: 'start', area: 'pp' }), { saving: true });
  assert.ok(byTag(begun, 'a').find((x) => x.textContent === 'Carry on'));
  assert.equal(byClass(byClass(begun, 'jr-keeprow')[0], 'jr-tag')[0].textContent, 'In progress');
});

test('map: a finished Purpose row shows the sentence and Done, and the heading says 1 of 5 foundations done.', () => {
  const node = drawMap(fakeDocument(), finished(), { saving: true });
  assert.equal(byTag(node, 'h1')[0].textContent, 'Hi Sam. 1 of 5 foundations done.');
  const row = byClass(node, 'jr-keeprow')[0];
  assert.equal(byClass(row, 'jr-sum')[0].textContent, 'To help customers in a busy cafe, so that I can pay my own way.');
  assert.equal(byClass(row, 'jr-tag')[0].textContent, 'Done');
  assert.equal(row.getAttribute('href'), '#/pp/done');
  assert.match(text(node), /Next step\s*Values/);
  // Changed on purpose 2026-11-25 (plan 2): Values is built, so it can be started from here.
  assert.equal(byTag(node, 'a').find((x) => x.textContent === 'Start').getAttribute('href'), '#/vl');
});

test('map: the picture is one labelled image that says the progress, and is never the only way in', () => {
  const node = drawMap(fakeDocument(), finished(), { saving: true });
  const pic = byTag(node, 'svg')[0];
  assert.equal(pic.getAttribute('role'), 'img');
  // Changed on purpose 2026-11-25 (plan 2): a built area that is not begun says "not started"; one not built says "coming next".
  assert.equal(pic.getAttribute('aria-label'), 'Your Eluvo map. Areas light up as you finish them. ' + AREAS.map((a) => a.name + ': ' + (a.id === 'pp' ? 'done' : a.built ? 'not started' : 'coming next') + '.').join(' '));
  assert.match(pic.getAttribute('aria-label'), /Purpose: done\. Values: not started\..* Roadmap: coming next\. Interview Ready: coming next\. Confidence Builder: coming next\.$/);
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
