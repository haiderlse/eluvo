// The Roadmap redrawn (plan 7; the sessions design, section 9 and step 4 of its order of work): a home base in place of
// the five tabs, the jobs as a board by stage with a job opening as a sheet, the resume a section to a screen with its
// page growing above, the check-in in two screens and the monthly review as a recap. Her wording and what is saved do
// not change; these tests are about how it is laid out and moved through.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeDocument, all, byClass, byTag, fire } from './helpers/fake-dom.mjs';
import { screen, NOW } from './helpers/roadmap-screen.mjs';
import { pages } from '../../journey/roadmap/pages.mjs';
import { filledParts } from '../../journey/content/resume.mjs';
import { roadmap } from '../../journey/content/roadmap.mjs';
import { settle } from '../../journey/route.mjs';
import { reduce, newJourney } from '../../journey/engine.mjs';
import { el } from '../../journey/dom.mjs';

const text = (n) => n.textContent;
const shown = (node, pass) => (!node || typeof node.tagName !== 'string' || node.hidden ? [] : [...(pass(node) ? [node] : []), ...node.childNodes.flatMap((k) => shown(k, pass))]);
const shownClass = (node, cls) => shown(node, (e) => e.className.split(' ').includes(cls));
const JOBS = [
  { id: 'j6', title: 'Barista', employer: 'Bean There', status: 'Saved', dates: { Saved: '2026-11-24' } },
  { id: 'j5', title: 'Kitchen hand', employer: 'Cafe Uno', status: 'Applied', dates: { Applied: '2026-11-23' } },
  { id: 'j4', title: 'Front of house', employer: 'The Local', status: 'Applied', dates: { Applied: '2026-11-17' } },
  { id: 'j2', title: 'Waiter', status: 'Interview', dates: { Interview: '2026-11-12' } },
];
const DOC = { industries: ['Hospitality and food'], roles: ['Barista'], resume: { name: 'Sam Lee', phone: '0491 570 006' }, plans: { '2026-11': { searches: 3, apps: 2, set: true } }, searches: ['2026-11-23'], tracker: JOBS };

// ---------- the address ----------
test('#/rm opens the Roadmap’s home base; #/rm/kit still opens the kit where they left it', () => {
  const defs = { rm: roadmap };
  let j = reduce(newJourney(1), { type: 'profile', name: 'Sam', age: '18 to 25' }, defs, 2);
  assert.deepEqual(settle({ name: 'step', area: 'rm', step: null }, j, defs), { name: 'sheet', area: 'rm', tab: 'base' });
  j = reduce(j, { type: 'put', area: 'rm', path: ['sec'], value: 'cover' }, defs, 3);
  assert.deepEqual(settle({ name: 'step', area: 'rm', step: null }, j, defs), { name: 'sheet', area: 'rm', tab: 'base' });
  assert.deepEqual(settle({ name: 'sheet', area: 'rm', tab: 'kit' }, j, defs), { name: 'sheet', area: 'rm', tab: 'cover' });
  assert.deepEqual(settle({ name: 'sheet', area: 'rm', tab: 'base' }, j, defs), { name: 'sheet', area: 'rm', tab: 'base' });
  assert.equal(roadmap.tabs.indexOf('cover'), 3, 'the kit’s four sections keep their places');
});

// ---------- screens, one at a time ----------
function pager(opts = {}) {
  const doc = fakeDocument(), clock = { t: 1000 };
  const nodes = ['A', 'B', 'C'].map((t) => el(doc, 'p', { text: 'screen ' + t }));
  const end = el(doc, 'button', { attrs: { type: 'button' } }, 'Finish');
  const p = pages(doc, nodes.map((node, i) => ({ title: 'Title ' + 'ABC'[i], node })), { now: () => clock.t, end, ...opts });
  const button = (label) => shown(p.node, (e) => e.tagName === 'button' && e.textContent === label)[0];
  return { doc, p, nodes, clock, button, titles: () => shown(p.node, (e) => e.tagName === 'h2').map(text) };
}

test('pages: one screen shows at a time, with its title, where they are, and Back and Next', () => {
  const g = pager();
  assert.deepEqual(g.titles(), ['Title A']);
  assert.equal(byClass(g.p.node, 'jr-segs')[0].getAttribute('aria-label'), 'Part 1 of 3');
  assert.equal(g.button('Back'), undefined, 'nothing to go back to');
  fire(g.button('Next'), 'click');
  assert.deepEqual(g.titles(), ['Title B']);
  assert.equal(g.doc.activeElement.textContent, 'Title B', 'focus goes to the new screen’s title');
  assert.equal(g.p.at(), 1);
  g.clock.t += 1000;
  fire(g.button('Back'), 'click');
  assert.deepEqual(g.titles(), ['Title A']);
});

test('pages: a double tap on Next moves one screen; on the last screen the end takes Next’s place', () => {
  const g = pager();
  fire(g.button('Next'), 'click');
  g.clock.t += 100;
  fire(g.button('Next'), 'click');
  assert.equal(g.p.at(), 1);
  g.clock.t += 1000;
  fire(g.button('Next'), 'click');
  assert.equal(g.p.at(), 2);
  assert.equal(g.button('Next'), undefined);
  assert.ok(g.button('Finish'));
});

test('pages: they can start part way through, are told of each move, and a start past the end is the last screen', () => {
  const seen = [];
  const g = pager({ start: 1, onShow: (n) => seen.push(n) });
  assert.deepEqual(g.titles(), ['Title B']);
  fire(g.button('Next'), 'click');
  assert.deepEqual(seen, [2]);
  assert.equal(pager({ start: 9 }).p.at(), 2);
});

// ---------- the home base ----------
test('home: her eyebrow, heading and line, and no tabs', () => {
  const s = screen('base', DOC);
  assert.equal(byTag(s.node, 'h1')[0].textContent, 'Roadmap');
  assert.equal(byClass(s.node, 'jr-eyebrow')[0].textContent, 'Your Roadmap • home base');
  assert.match(text(s.node), /Everything you’ve done so far goes into this\./);
  assert.equal(all(s.node, (e) => e.getAttribute('role') === 'tablist' || e.getAttribute('role') === 'tab').length, 0);
  assert.equal(s.button('Back to Roadmap'), undefined, 'they are there');
});

test('home: the resume as a page, how many of its eight sections have something in them, and the way on', () => {
  const s = screen('base', DOC);
  const R = { name: 'Sam Lee', phone: '0400', email: '', summary: 'x', skills: [], exp: [{ title: '' }], edu: [{ qual: 'Year 12' }], lic: [], strengths: ['Calm'], extra: ' ' };
  assert.deepEqual(filledParts(R), [true, true, false, false, true, false, true, false]);
  assert.equal(byClass(s.node, 'jr-resume').length, 1);
  assert.match(text(byClass(s.node, 'jr-rm-paper')[0]), /SAM LEE/);
  assert.match(text(s.node), /Your resume: \d of 8 sections/);
  assert.ok(shownClass(s.node, 'jr-rm-todo').map(text).includes('Professional experience'), 'a section with nothing in it yet is named');
  s.press('Keep going');
  assert.deepEqual(s.went, ['resume']);
  const ready = screen('base', { ...DOC, resume: { name: 'Sam Lee', ready: true } });
  assert.match(text(ready.node), /Your resume is ready\. Update it any time you get a new shift, course or skill\./);
  assert.ok(ready.button('See the whole page'));
});

test('home: this week against the plan, a search logged from here, and the check-in', () => {
  const s = screen('base', DOC);
  const counts = byClass(s.node, 'jr-rm-count').map(text);
  assert.deepEqual(counts, ['1 of 3searches', '1 of 2applications']);
  s.press('+ I did a job search');
  assert.deepEqual(s.answers().searches, ['2026-11-23', '2026-11-25']);
  assert.deepEqual(s.said, ['Search logged. Nice.']);
  assert.equal(byClass(s.node, 'jr-rm-count')[0].textContent, '2 of 3searches');
  s.press('Check-in');
  assert.deepEqual(s.went, ['checkin']);
  const none = screen('base', {});
  assert.deepEqual(byClass(none.node, 'jr-rm-count').map(text), ['0searches', '0applications'], 'with no plan there is no target');
});

test('home: the jobs by stage open the board at that stage; with none, her words and the way to add one', () => {
  const s = screen('base', DOC);
  assert.deepEqual(byClass(s.panel(), 'jr-rm-stage').map(text), ['Saved (1)', 'Applied (2)', 'Interview (1)']);
  s.press('Interview (1)');
  assert.deepEqual(s.went, ['tracker']);
  assert.deepEqual(shownClass(s.panel(), 'jr-rm-job').map((c) => byTag(c, 'b')[0].textContent), ['Waiter']);
  const none = screen('base', {});
  assert.match(text(none.panel()), /No jobs saved yet/);
  none.press('Open my jobs');
  assert.deepEqual(none.went, ['tracker']);
});

test('home: the four kit sessions with what is done, and the three parts of the rhythm', () => {
  const s = screen('base', { ...DOC, cover: { ready: true } });
  const rows = byClass(s.panel(), 'jr-rm-go').filter((r) => !r.hidden).map(text);
  assert.deepEqual(rows, ['What you’re aiming forAbout 5 minutesDone', 'Your resumeAbout 15 minutes', 'LinkedIn (optional)About 5 minutesOptional', 'Cover letter starterAbout 5 minutesDone',
    'This monthPlan saved for NovemberDone', 'Check-inThirty seconds', 'Monthly reviewLook back at November']);
  const go = (n) => { fire(byClass(s.panel(), 'jr-rm-go')[n], 'click'); return s.went.at(-1); };
  assert.equal(go(2), 'linkedin');
  const back = screen('base', DOC);
  assert.deepEqual([4, 5, 6, 0].map((n) => { fire(byClass(back.panel(), 'jr-rm-go')[n], 'click'); const to = back.went.at(-1); fire(byTag(back.node, 'button').find((b) => b.textContent === 'Back to Roadmap'), 'click'); return to; }), ['month', 'checkin', 'review', 'aim']);
  assert.equal(back.went.at(-1), 'base');
});

test('an inner screen is headed by what it is, with the way back; moving between screens puts focus on the heading', () => {
  const s = screen('base', DOC);
  s.press('Open my jobs');
  assert.equal(byTag(s.node, 'h1')[0].textContent, 'Your jobs');
  assert.equal(s.doc.activeElement, byTag(s.node, 'h1')[0]);
  assert.ok(byTag(s.node, 'button').some((b) => b.textContent === 'Back to Roadmap' && !b.hidden));
  assert.equal(byTag(screen('resume', DOC).node, 'h1')[0].textContent, 'Your resume');
  assert.equal(byTag(screen('month', DOC).node, 'h1')[0].textContent, 'This month');
});

// ---------- the board ----------
const stages = (s) => byClass(s.panel(), 'jr-rm-stage').map((b) => [b.textContent, b.getAttribute('aria-pressed')]);
const cards = (s) => shownClass(s.panel(), 'jr-rm-job').map((c) => byTag(c, 'b')[0].textContent);
const inCard = (s, title, label) => byTag(shownClass(s.panel(), 'jr-rm-job').find((c) => byTag(c, 'b')[0].textContent === title), 'button').find((b) => b.textContent === label);

test('board: her six stages with how many jobs are at each; it opens at the first stage with a job', () => {
  const s = screen('tracker', DOC);
  assert.deepEqual(stages(s), [['Saved (1)', 'true'], ['Applied (2)', 'false'], ['Heard back (0)', 'false'], ['Interview (1)', 'false'], ['Offer (0)', 'false'], ['Not this time (0)', 'false']]);
  assert.deepEqual(cards(s), ['Barista']);
  s.press('Applied (2)');
  assert.deepEqual(cards(s), ['Kitchen hand', 'Front of house']);
  assert.match(text(shownClass(s.panel(), 'jr-rm-job')[1]), /It’s been 8 days\./);
  assert.match(text(shownClass(s.panel(), 'jr-rm-job')[0]), /Applied 2 days ago/);
  s.press('Heard back (0)');
  assert.match(text(s.panel()), /Nothing at “Heard back” yet\./);
  assert.equal(stages(screen('tracker', { tracker: JOBS.slice(1) }))[1][1], 'true');
});

test('board: a job is moved on by its button: the stage and its date are kept, and the board follows the job', () => {
  const s = screen('tracker', DOC);
  fire(inCard(s, 'Barista', 'Move to Applied'), 'click');
  const job = s.answers().tracker[0];
  assert.deepEqual([job.status, job.dates.Applied], ['Applied', '2026-11-25']);
  assert.equal(stages(s)[1][1], 'true');
  assert.deepEqual(cards(s), ['Barista', 'Kitchen hand', 'Front of house']);
  assert.equal(s.doc.activeElement.textContent, 'Applied (3)', 'the button they tapped has gone: focus is on the stage the job went to');
  s.clock.t += 1000;
  s.press('Interview (1)');
  assert.ok(inCard(s, 'Waiter', 'Move to Offer'));
  s.clock.t += 1000;
  fire(inCard(s, 'Waiter', 'Move to Offer'), 'click');
  assert.equal(inCard(s, 'Waiter', 'Move to Not this time'), undefined, 'after an offer there is no next stage to be moved to by one button');
});

test('board: a double tap on a job’s button moves that job one stage, not two', () => {
  const clock = { t: NOW };
  const s = screen('tracker', DOC, undefined, { clock: () => clock.t });
  s.press('Applied (2)');
  clock.t += 1000;
  fire(inCard(s, 'Kitchen hand', 'Move to Heard back'), 'click');
  clock.t += 100;
  fire(inCard(s, 'Kitchen hand', 'Move to Interview'), 'click');   // the button now under the finger
  assert.deepEqual(s.answers().tracker.map((j) => j.status), ['Saved', 'Heard back', 'Applied', 'Interview']);
  clock.t += 1000;
  fire(inCard(s, 'Kitchen hand', 'Move to Interview'), 'click');
  assert.equal(s.answers().tracker[1].status, 'Interview');
});

test('board: a job opens as a sheet over the page, with her help for its stage; Escape or Close shuts it and focus goes back', () => {
  const s = screen('tracker', DOC);
  assert.equal(byClass(s.panel(), 'jr-job').length, 0, 'no job is open');
  s.press('Applied (2)');
  const open = inCard(s, 'Front of house', 'Open');
  open.focus();
  fire(open, 'click');
  const dialog = all(s.panel(), (e) => e.getAttribute('role') === 'dialog')[0];
  assert.equal(dialog.getAttribute('aria-modal'), 'true');
  assert.equal(all(s.panel(), (e) => e.getAttribute('id') === dialog.getAttribute('aria-labelledby'))[0].textContent, 'Front of house');
  assert.match(text(dialog), /It’s been 8 days\. Here’s a short, polite follow-up you can send:/);
  assert.ok(holdsFocus(s, dialog), 'focus is in the sheet');
  fire(dialog, 'keydown', { key: 'Escape' });
  assert.equal(all(s.panel(), (e) => e.getAttribute('role') === 'dialog').length, 0);
  assert.equal(s.doc.activeElement, inCard(s, 'Front of house', 'Open'));
  fire(inCard(s, 'Front of house', 'Open'), 'click');
  fire(byTag(all(s.panel(), (e) => e.getAttribute('role') === 'dialog')[0], 'button').find((b) => b.textContent === 'Close'), 'click');
  assert.equal(all(s.panel(), (e) => e.getAttribute('role') === 'dialog').length, 0);
});
const holdsFocus = (s, node) => all(node, (e) => e === s.doc.activeElement).length === 1;

test('board: in the sheet a stage is set, the board follows it, and Remove takes the job out and shuts the sheet', () => {
  const s = screen('tracker', DOC);
  fire(inCard(s, 'Barista', 'Open'), 'click');
  const dialog = () => all(s.panel(), (e) => e.getAttribute('role') === 'dialog')[0];
  assert.match(text(dialog()), /Quick fit check/);
  fire(byTag(dialog(), 'button').find((b) => b.textContent === 'Not this time'), 'click');
  assert.equal(s.answers().tracker[0].status, 'Not this time');
  assert.match(text(dialog()), /That’s part of it, and it’s not a verdict on you\./);
  assert.equal(stages(s)[5][1], 'true');
  fire(byTag(dialog(), 'button').find((b) => b.textContent === 'Remove'), 'click');
  assert.equal(dialog(), undefined);
  assert.deepEqual(s.answers().tracker.map((j) => j.title), ['Kitchen hand', 'Front of house', 'Waiter']);
});

test('board: a job added is Saved, and the board shows Saved', () => {
  const s = screen('tracker', { tracker: JOBS.slice(1) });
  s.type('Job title', 'Cook');
  s.press('Save to my tracker');
  assert.equal(stages(s)[0][1], 'true');
  assert.deepEqual(cards(s), ['Cook']);
});

// ---------- the resume, a section to a screen ----------
const SECTIONS = ['Contact details', 'Professional summary', 'Core skills', 'Professional experience', 'Education', 'Licences, checks and certifications', 'Professional strengths', 'Additional information (optional)', 'Referees'];
const h2s = (s) => shown(s.panel(), (e) => e.tagName === 'h2').map(text);
const parts = (s) => byClass(s.panel(), 'jr-rs-part').map((p) => [text(p).slice(0, 12), p.className.includes('jr-rs-now')]);

test('resume: her nine sections come one to a screen, in her order, then the whole page with her closing card', () => {
  const s = screen('resume', DOC);
  const seen = [];
  for (let i = 0; i < 9; i += 1) { seen.push(h2s(s)[0]); s.clock.t += 1000; s.press('Next'); }
  assert.deepEqual(seen, SECTIONS);
  assert.match(text(s.panel()), /Read every line\. Is it true\? Does it sound like you\?/);
  assert.ok(s.button('Download as Word') && s.button('Copy as text') && s.button('Mark as ready'));
  assert.equal(s.button('Next'), undefined);
  assert.equal(s.button('Download as Word') !== undefined && screen('resume', DOC).button('Download as Word'), undefined, 'the closing card is on the last screen only');
});

test('resume: the page above grows with the sections reached, and the one being written is marked', () => {
  const s = screen('resume', DOC);
  assert.deepEqual(parts(s), [['SAM LEE[Subu', true]]);
  assert.equal(shownClass(s.panel(), 'jr-guide').length, 1, 'her line about the resume opens it');
  s.press('Next');
  assert.deepEqual(parts(s).map((p) => p[1]), [false, true]);
  assert.equal(shownClass(s.panel(), 'jr-guide').length, 0, 'and is not said again above every section');
  s.box('Two or three sentences').focus();
  s.type('Two or three sentences', 'Keen and steady.');
  assert.match(text(byClass(s.panel(), 'jr-rs-now')[0]), /Keen and steady\./);
  assert.equal(s.doc.activeElement.tagName, 'textarea', 'typing is not interrupted');
  for (let i = 0; i < 8; i += 1) { s.clock.t += 1000; s.press('Next'); }
  assert.equal(byClass(s.panel(), 'jr-rs-now').length, 0, 'the whole page, nothing marked');
  assert.match(text(byClass(s.panel(), 'jr-resume')[0]), /REFEREES/);
});

test('resume: leaving for the Roadmap and coming back, they are where they were; a resume marked ready opens at the whole page', () => {
  const s = screen('resume', DOC);
  s.press('Next'); s.clock.t += 1000; s.press('Next');
  assert.equal(h2s(s)[0], 'Core skills');
  fire(byTag(s.node, 'button').find((b) => b.textContent === 'Back to Roadmap'), 'click');
  s.press('Keep going');
  assert.equal(h2s(s)[0], 'Core skills');
  const ready = screen('resume', { ...DOC, resume: { name: 'Sam Lee', ready: true } });
  assert.ok(ready.button('Download as Word'));
});

// ---------- the check-in, in two screens ----------
test('check-in: how it felt as three faces first, then the moment and Save', () => {
  const s = screen('checkin', DOC);
  assert.deepEqual(byClass(s.panel(), 'jr-rm-face').map(text), ['Good', 'Okay', 'Hard']);
  assert.equal(s.button('Save check-in'), undefined);
  fire(byClass(s.panel(), 'jr-rm-face')[2], 'click');
  assert.equal(byClass(s.panel(), 'jr-rm-face')[2].getAttribute('aria-pressed'), 'true');
  assert.ok(s.button('Make them smaller'), 'Hard brings what to do about it');
  s.press('Next');
  assert.equal(h2s(s)[0], 'Did you show one of your C’s or values since last time?');
  s.press('Calm');
  s.press('Save check-in');
  assert.deepEqual(s.answers().checkins.map((c) => c.feel), ['Hard']);
  assert.deepEqual(s.answers().moments.map((m) => m.name), ['Calm']);
  assert.deepEqual(s.went, ['home']);
});

// ---------- the monthly review, as a recap ----------
test('review: the month in six big cards, then her three questions one to a screen, then her way on', () => {
  const s = screen('review', DOC);
  assert.deepEqual(byClass(s.panel(), 'jr-rm-big').map(text), ['1Searches', '2Applications', '1Replies', '1Interviews', '0Offers', '0C and V moments']);
  assert.match(text(s.panel()), /That’s November\. Let’s look back before we plan the next one\./);
  const asked = [];
  for (let i = 0; i < 3; i += 1) { s.clock.t += 1000; s.press('Next'); asked.push(shown(s.panel(), (e) => e.tagName === 'label').map(text)); }
  assert.deepEqual(asked, [['What went well?'], ['What got in the way?'], ['What will you change next month?']]);
  s.type('What will you change', 'Apply earlier in the week');
  assert.equal(s.answers().reviews[0].change, 'Apply earlier in the week');
  s.clock.t += 1000; s.press('Next');
  assert.match(text(s.panel()), /Anything new to add to your resume, like a shift, a course or a new skill\?/);
  s.press('Plan next month');
  assert.deepEqual(s.went, ['month']);
});

test('board: a job kept with no stage or no id (an older save) is at Saved, and can still be opened and moved', () => {
  const s = screen('tracker', { tracker: [{ title: 'Barista' }, { title: 'Picker' }] });
  assert.deepEqual(stages(s)[0], ['Saved (2)', 'true']);
  assert.deepEqual(cards(s), ['Barista', 'Picker']);
  fire(inCard(s, 'Picker', 'Open'), 'click');
  assert.equal(byTag(byClass(s.panel(), 'jr-job')[0], 'b')[0].textContent, 'Picker');
  fire(all(s.panel(), (e) => e.getAttribute('role') === 'dialog')[0], 'keydown', { key: 'Escape' });
  s.clock.t += 1000;
  fire(inCard(s, 'Picker', 'Move to Applied'), 'click');
  assert.deepEqual(s.answers().tracker.map((j) => j.status), [undefined, 'Applied']);
  const home = screen('base', { tracker: [{ title: 'Barista' }] });
  assert.deepEqual(byClass(home.panel(), 'jr-rm-stage').map(text), ['Saved (1)']);
});

// Found by the release check in a real browser (2026-12-02): after a move the page scrolls to the stage that has
// focus, and the second half of a double tap landed on another stage's button, or on Open.
test('board: the second half of a double tap on a job’s button does not pick another stage or open a job', () => {
  const clock = { t: NOW };
  const s = screen('tracker', DOC, undefined, { clock: () => clock.t });
  fire(inCard(s, 'Barista', 'Move to Applied'), 'click');
  clock.t += 120;
  fire(byClass(s.panel(), 'jr-rm-stage')[5], 'click');
  assert.equal(stages(s)[1][1], 'true', 'still at Applied');
  fire(inCard(s, 'Kitchen hand', 'Open'), 'click');
  assert.equal(all(s.panel(), (e) => e.getAttribute('role') === 'dialog').length, 0);
  clock.t += 1000;
  fire(byClass(s.panel(), 'jr-rm-stage')[5], 'click');
  assert.equal(stages(s)[5][1], 'true', 'a tap a moment later is a tap');
});

// ---------- found in review of plan 7 (2026-12-02) ----------
const dialogOf = (s) => all(s.panel(), (e) => e.getAttribute('role') === 'dialog')[0];
const inDialog = (s, label) => byTag(dialogOf(s), 'button').find((b) => b.textContent === label);

test('board: Remove in the sheet of a job kept without an id shuts the sheet; the next job is not shown under its name', () => {
  const s = screen('tracker', { tracker: [{ title: 'Barista' }, { title: 'Kitchen hand' }, { title: 'Waiter' }] });
  fire(inCard(s, 'Kitchen hand', 'Open'), 'click');
  s.clock.t += 1000;
  fire(inDialog(s, 'Remove'), 'click');
  assert.equal(dialogOf(s), undefined);
  assert.deepEqual(s.answers().tracker.map((j) => j.title), ['Barista', 'Waiter']);
});

test('board: the second half of a double tap on Open does nothing in the sheet it opened', () => {
  const s = screen('tracker', DOC);
  s.clock.hold = true;
  fire(inCard(s, 'Barista', 'Open'), 'click');
  s.clock.t += 100;
  fire(inDialog(s, 'Interview'), 'click');
  fire(inDialog(s, 'Remove'), 'click');
  fire(inDialog(s, 'Close'), 'click');
  assert.ok(dialogOf(s), 'still open');
  assert.deepEqual(s.answers().tracker.map((j) => j.status), ['Saved', 'Applied', 'Applied', 'Interview']);
  s.clock.t += 1000;
  const open = inCard(s, 'Barista', 'Open');
  fire(inDialog(s, 'Close'), 'click');
  assert.equal(dialogOf(s), undefined);
  assert.equal(s.doc.activeElement, open, 'Close gives focus back to Open');
});

test('board: Tab goes round inside the sheet, reaches everything in it, and the page behind cannot be reached while it is open', () => {
  const s = screen('tracker', DOC);
  fire(inCard(s, 'Barista', 'Open'), 'click');
  const d = dialogOf(s), remove = inDialog(s, 'Remove'), close = inDialog(s, 'Close'), summary = byTag(d, 'summary')[0];
  remove.focus();
  assert.equal(fire(d, 'keydown', { key: 'Tab' }).defaultPrevented, true);
  assert.equal(s.doc.activeElement, close, 'from the last control round to the first');
  assert.equal(fire(d, 'keydown', { key: 'Tab', shiftKey: true }).defaultPrevented, true);
  assert.equal(s.doc.activeElement, remove);
  summary.focus();
  assert.ok(!fire(d, 'keydown', { key: 'Tab' }).defaultPrevented, 'from “Get this application ready” Tab goes on as the browser has it');
  const behind = byClass(s.panel(), 'jr-rm-behind')[0];
  assert.equal(behind.getAttribute('inert'), '');
  s.clock.t += 1000;
  fire(d, 'keydown', { key: 'Escape' });
  assert.equal(behind.getAttribute('inert'), null);
});

test('board: a double tap on “+ I did a job search” is one search', () => {
  const s = screen('tracker', DOC);
  s.clock.hold = true;
  s.press('+ I did a job search'); s.press('+ I did a job search');
  assert.equal(s.answers().searches.length, 2);
  s.clock.t += 1000; s.press('+ I did a job search');
  assert.equal(s.answers().searches.length, 3);
});

test('a double tap on Next that lands on what takes its place on the last screen does nothing: no empty check-in, no review left', () => {
  const s = screen('checkin', DOC);
  s.clock.hold = true;
  s.clock.t += 1000;
  s.press('Next'); s.clock.t += 100; s.press('Save check-in');
  assert.equal(s.answers().checkins, undefined);
  assert.deepEqual(s.went, []);
  s.clock.t += 1000; s.press('Save check-in');
  assert.equal(s.answers().checkins.length, 1);
  const r = screen('review', DOC).next(3);
  r.clock.hold = true;
  r.clock.t += 1000; r.press('Next'); r.clock.t += 100; r.press('Plan next month');
  assert.deepEqual(r.went, []);
  const cv = screen('resume', DOC).next(8);
  cv.clock.hold = true;
  cv.clock.t += 1000; cv.press('Next'); cv.clock.t += 100; cv.press('Mark as ready');
  assert.equal((cv.answers().resume || {}).ready, undefined);
});

test('review: moving to a question puts focus on its screen, not in the box (a phone’s keyboard stays down)', () => {
  const s = screen('review', DOC).next(1);
  assert.notEqual(s.doc.activeElement.tagName, 'textarea');
  assert.ok(byClass(s.panel(), 'jr-rm-screen').includes(s.doc.activeElement));
});

test('a screen drawn again for a new month keeps focus on the page’s heading', () => {
  const s = screen('review', DOC);
  s.button('Next').focus();
  s.at(new Date(2026, 11, 1, 9).getTime());
  assert.equal(s.doc.activeElement, byTag(s.node, 'h1')[0]);
  assert.match(text(s.panel()), /That’s December\./);
});
