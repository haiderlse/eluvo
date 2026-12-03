// Plan 9: the countdown for a booked interview (her Part B) and Confidence Builder's own home, "One rung at a time"
// (the ladder to climb, the proof file, encouragement, the monthly check). Both are screens of the Roadmap, in her
// words; what they keep is in the Roadmap's document.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { all, byClass, byTag, fire } from './helpers/fake-dom.mjs';
import { screen, NOW } from './helpers/roadmap-screen.mjs';
import { confirmMsg, thanksMsg, smallerRung, climbOf, lastCheck, DAY_BEFORE, roadmap } from '../../journey/content/roadmap.mjs';
import { LADDERS, confidence } from '../../journey/content/confidence.mjs';
import { proofOf, momentsOf } from '../../journey/proof.mjs';
import { newJourney, reduce } from '../../journey/engine.mjs';
import { DEFS } from '../../journey/areas.mjs';
import { drawEarned } from '../../journey/screens/earned.mjs';
import { fakeDocument } from './helpers/fake-dom.mjs';

const text = (n) => n.textContent;
const shown = (node, pass) => (!node || typeof node.tagName !== 'string' || node.hidden ? [] : [...(pass(node) ? [node] : []), ...node.childNodes.flatMap((k) => shown(k, pass))]);
const h2s = (s) => shown(s.panel(), (e) => e.tagName === 'h2').map(text);
const JOBS = [{ id: 'j2', title: 'Barista', employer: 'Bean There', status: 'Saved', dates: {} }, { id: 'j1', title: 'Waiter', employer: 'The Local', status: 'Interview', dates: { Interview: '2026-11-20' } }];
const IV = { what: 'I’ve worked as a canteen volunteer.', where: 'Now I’m looking for casual work.', star0q: 'Tell me about a time you worked in a team', star0a: 'I took the till.' };
const CF = { focus: 'Phoning an employer', tool: 'Slow breathing', rung: [...LADDERS['Phoning an employer']], r: { Interviews: 4, 'Phoning an employer': 3 }, first: { Interviews: 4, 'Phoning an employer': 3 } };
const ctx = (areas = {}) => ({ name: 'Sam', now: NOW, areas: { iv: IV, cf: CF, ...areas } });
const BUILT = { built: { iv: true, cf: true, cfDone: true } };

test('her words in the two new screens are in her trial, letter for letter', () => {
  const trial = fs.readFileSync(new URL('../../docs/journey/source/trial-1794966428-ef0b.html', import.meta.url), 'utf8');
  const NEW = ['Your ladder is built in Confidence Builder.', 'That’s okay. No guilt.', 'Open my jobs', 'jr-note jr-ok jr-stack', 'jr-note jr-ok jr-stack jr-rm-top', 'app-btn app-btn-plum', 'app-btn app-btn-line'];
  const missing = [];
  for (const file of ['countdown', 'climb']) {
    const src = fs.readFileSync(new URL('../../journey/roadmap/' + file + '.mjs', import.meta.url), 'utf8').split('\n').filter((l) => !l.trim().startsWith('//') && !l.startsWith('import ')).join('\n');
    for (const m of src.matchAll(/'((?:[^'\\\n]|\\.)*)'/g)) if (m[1].length >= 18 && !NEW.includes(m[1]) && !m[1].split(' • ').every((part) => trial.includes(part))) missing.push(file + ': ' + m[1]);
  }
  assert.deepEqual(missing, []);
});

// ---------- the countdown ----------
test('countdown: opened from a job at Interview, headed by the job, her four stages a screen each', () => {
  const s = screen('tracker', { tracker: JOBS }, ctx(), BUILT);
  s.press('Interview (1)'); s.press('Open'); s.clock.t += 1000;
  fire(byTag(all(s.panel(), (e) => e.getAttribute('role') === 'dialog')[0], 'button').find((b) => b.textContent === 'Get ready with Interview Ready'), 'click');
  assert.deepEqual(s.went, ['count']);
  assert.equal(byTag(s.node, 'h1')[0].textContent, 'Waiter at The Local');
  assert.match(text(s.panel()), /You’ve got an interview! That’s a big step, and it means your application worked\. Let’s get ready, one stage at a time\./);
  const seen = [];
  for (let i = 0; i < 4; i += 1) { seen.push(h2s(s)[0]); if (i < 3) s.next(); }
  assert.deepEqual(seen, ['1. As soon as it’s booked', '2. The day before', '3. On the day', '4. After the interview']);
  assert.ok(s.button('Save and update my tracker'));
});

test('countdown: what is written is kept with that job; her confirming message follows it; What and Where start from their answers', () => {
  const s = screen('count', { tracker: JOBS, resume: { name: 'Sam Lee' }, industries: ['Hospitality and food'] }, ctx(), BUILT);
  assert.equal(s.box('What', 1).value, IV.what, 'the box labelled What (the second label that starts with it)');
  assert.equal(s.answers().tracker[1].iv, undefined, 'nothing saved by looking');
  s.type('Date and time', 'Friday 2pm'); s.type('Who you’ll meet', 'Jo');
  assert.deepEqual(s.answers().tracker[1].iv, { date: 'Friday 2pm', who: 'Jo' });
  assert.equal(s.answers().tracker[0].iv, undefined, 'the other job is untouched');
  const msg = 'Hi Jo, thank you for the opportunity to interview for the Waiter role. I’m confirming Friday 2pm. I look forward to meeting you. Kind regards, Sam Lee';
  assert.equal(confirmMsg(JOBS[1], { date: 'Friday 2pm', who: 'Jo' }, 'Sam Lee'), msg);
  assert.ok(byClass(s.panel(), 'jr-copytext').some((p) => p.textContent === msg));
  s.press('Copy', 0);
  assert.deepEqual(s.copied, [msg]);
  assert.match(text(s.panel()), /Neat and clean, often black and white, closed shoes/);
  s.press('STAR: Tell me about a time you worked in a team');
  assert.deepEqual(s.answers().tracker[1].iv.stars, ['STAR: Tell me about a time you worked in a team']);
  assert.equal(confirmMsg(JOBS[1], {}, 'Sam'), 'Hi, thank you for the opportunity to interview for the Waiter role. I’m confirming [date and time]. I look forward to meeting you. Kind regards, Sam');
  assert.equal(thanksMsg(JOBS[1], { emp1: 'your regulars' }, 'Sam').includes('I enjoyed hearing about your regulars and I’m really keen on the job.'), true);
});

test('countdown: the day before is her eight things to tick; after the interview, Save puts a moment on the map and opens the jobs', () => {
  const s = screen('count', { tracker: JOBS }, ctx(), BUILT);
  s.next();
  assert.deepEqual(shown(s.panel(), (e) => e.className.split(' ').includes('jr-chip')).map(text), DAY_BEFORE);
  s.press('Phone charged');
  assert.deepEqual(s.answers().tracker[1].iv.checks, ['Phone charged']);
  s.next();
  assert.match(text(s.panel()), /A calming routine for the waiting room: three slow breaths, in for four and out for six/);
  assert.ok(s.button('Try it now'));
  s.next();
  s.press('Okay');
  s.press('Save and update my tracker');
  assert.deepEqual([s.answers().tracker[1].iv.how, s.answers().tracker[1].iv.done], ['Okay', '2026-11-25']);
  assert.deepEqual(s.answers().moments, [{ kind: 'C', name: 'Courage', note: 'Went to an interview for Waiter', at: NOW }]);
  assert.deepEqual([s.said, s.went], [['Saved. That’s on your map.'], ['tracker']]);
  const picked = screen('count', { tracker: JOBS }, ctx(), BUILT).next(3);
  picked.press('Calm'); picked.press('Save and update my tracker');
  assert.deepEqual(picked.answers().moments[0], { kind: 'C', name: 'Calm', note: 'Interview for Waiter', at: NOW });
});

test('countdown: with no job at Interview it says so; a double tap on Next does not save the last screen', () => {
  const none = screen('count', { tracker: [JOBS[0]] }, ctx(), BUILT);
  assert.match(text(none.panel()), /That job isn’t in your tracker any more\./);
  const s = screen('count', { tracker: JOBS }, ctx(), BUILT).next(2);
  s.clock.hold = true; s.clock.t += 1000;
  s.press('Next'); s.clock.t += 100; s.press('Save and update my tracker');
  assert.equal(s.answers().moments, undefined);
});

// ---------- one rung at a time ----------
const climb = (rm = {}, areas = {}, opts = {}) => screen('ladder', rm, ctx(areas), { ...BUILT, ...opts });
const rungs = (s) => byClass(s.panel(), 'jr-rm-rung').map((r) => [text(byClass(r, 'jr-rm-rung-n')[0]), r.className.includes('jr-rm-rung-done')]);

test('ladder: headed “One rung at a time”, her four parts, their focus and tool, and the next rung asks how it went', () => {
  const s = climb();
  assert.equal(byTag(s.node, 'h1')[0].textContent, 'One rung at a time');
  assert.deepEqual(byClass(s.panel(), 'jr-rm-stage').map((b) => [b.textContent, b.getAttribute('aria-pressed')]), [['My ladder', 'true'], ['Proof file', 'false'], ['Encouragement', 'false'], ['Monthly check', 'false']]);
  assert.match(text(s.panel()), /Focus: Phoning an employer\. Your go-to tool: Slow breathing\./);
  assert.deepEqual(rungs(s), [['1', false], ['2', false], ['3', false], ['4', false], ['5', false]]);
  assert.equal(shown(s.panel(), (e) => e.tagName === 'button' && e.textContent === 'I did it').length, 1, 'on the next rung only');
  assert.match(text(byClass(s.panel(), 'jr-rm-rung')[0]), /How did it go\?/);
  assert.equal(s.answers().climb, undefined, 'nothing saved by looking');
});

test('ladder: “I did it” ticks the rung, goes into the proof file and onto the map; the top of the ladder says so', () => {
  const s = climb();
  s.press('I did it');
  assert.deepEqual(rungs(s).slice(0, 2), [['✓', true], ['2', false]]);
  assert.deepEqual(s.said, ['You did it. That’s in your proof file.']);
  assert.deepEqual([s.answers().climb.for, s.answers().climb.ladder.length, s.answers().climb.done], ['Phoning an employer', 5, [{ t: LADDERS['Phoning an employer'][0], at: NOW, for: 'Phoning an employer' }]]);
  for (let i = 0; i < 4; i += 1) s.press('I did it');
  assert.equal(s.said.at(-1), 'Top of the ladder!');
  assert.match(text(s.panel()), /You reached the top of your ladder\.Re-check your confidence and choose what to work on next\./);
  s.press('Monthly check', 0);
  assert.match(text(s.panel()), /Let’s see how your confidence has changed\. Re-rate each situation\./);
  let j = reduce(newJourney(1), { type: 'profile', name: 'Sam', age: '18 to 25' }, DEFS, 2);
  j = { ...j, areas: { ...j.areas, rm: { step: 0, hist: [], started: true, done: false, doneAt: null, answers: s.answers() } } };
  assert.equal(momentsOf(j).filter((m) => m.name === 'Confidence').length, 5);
  assert.ok(proofOf(j).some((p) => p.text === 'Confidence moment: ' + LADDERS['Phoning an employer'][0]));
});

test('ladder: “Part of it, or not yet” puts a smaller rung first, with no guilt; a double tap is one tap', () => {
  const s = climb();
  s.clock.hold = true; s.clock.t += 1000;
  s.press('Part of it, or not yet'); s.press('Part of it, or not yet');
  const first = LADDERS['Phoning an employer'][0];
  assert.equal(smallerRung(first), 'A smaller step first: write what you’ll say. The guide helps with a script with someone I trust, or just plan it');
  assert.deepEqual(s.answers().climb.ladder.slice(0, 2), [smallerRung(first), first]);
  assert.equal(s.answers().climb.ladder.length, 6, 'one rung added, not two');
  assert.deepEqual(s.said, ['That’s okay. Here’s a smaller rung first. No guilt.']);
  s.clock.t += 1000; s.press('I did it');
  assert.deepEqual(rungs(s).slice(0, 2), [['✓', true], ['2', false]]);
});

test('ladder: a new focus in Confidence Builder is a new ladder; with none built it points there', () => {
  const kept = { climb: { for: 'Phoning an employer', ladder: ['Mine', 'Next'], done: [{ t: 'Mine', at: 5, for: 'Phoning an employer' }, { t: 'Next', at: 4, for: 'Interviews' }] } };
  assert.deepEqual(climbOf(kept, CF), { ladder: ['Mine', 'Next'], done: ['Mine'], ticks: [true, false], next: 1, begun: true });
  const other = { ...CF, focus: 'Interviews', rung: [...LADDERS.Interviews] };
  assert.deepEqual([climbOf(kept, other).ladder, climbOf(kept, other).done, climbOf(kept, other).begun], [LADDERS.Interviews, [], false]);
  const none = screen('ladder', {}, { name: 'Sam', now: NOW, areas: {} }, BUILT);
  assert.match(text(none.panel()), /Your ladder is built in Confidence Builder\./);
  assert.deepEqual(byTag(none.panel(), 'a').map((a) => a.getAttribute('href')), ['#/cf']);
});

test('proof file: her line, everything in it newest first, and their own addition kept', () => {
  const s = climb({}, {}, { proof: [{ text: 'Applied for Barista', at: 1 }, { text: 'A presentation', at: 2 }] });
  s.press('Proof file');
  assert.match(text(s.panel()), /When the Doubter speaks up, open this\. It grows every time you climb a rung, apply for a job, do an interview or get a kind word\./);
  assert.deepEqual(byClass(s.panel(), 'jr-rm-proof').map(text), ['✦ A presentation', '✦ Applied for Barista']);
  s.type('Add something you’re proud of', 'Got my licence');
  assert.equal(s.answers().climb, undefined, 'typing saves nothing');
  s.press('Add to my proof file');
  assert.deepEqual(s.answers().climb.proof, [{ text: 'Got my licence', at: NOW }]);
  assert.equal(s.box('Add something you’re proud of').value, '');
});

test('encouragement: her message to copy; their reply goes into the proof file as “Someone said”, and the proof file opens', () => {
  const s = climb();
  s.press('Encouragement');
  s.press('Copy');
  assert.deepEqual(s.copied, ['Hi! I’m working on my confidence for job hunting. What’s one thing you think I’m good at?']);
  s.type('Paste their reply here', 'You’re great with people');
  s.clock.t += 1000; s.press('Add to my proof file');
  assert.deepEqual(s.answers().climb.proof, [{ text: 'Someone said: You’re great with people', at: NOW }]);
  assert.deepEqual(s.said, ['Added to your proof file.']);
  assert.equal(byClass(s.panel(), 'jr-rm-stage')[1].getAttribute('aria-pressed'), 'true');
});

test('monthly check: each situation beside the first time and the last; saving keeps it and says what has grown', () => {
  const s = climb();
  s.press('Monthly check');
  const cards = byClass(s.panel(), 'jr-card');
  assert.equal(cards.length, 8);
  assert.match(text(cards[1]), /^Phoning an employerFirst time: 3 • Last: 3/);
  assert.match(text(cards[0]), /First time: - • Last: -/);
  s.press('Save my check');
  assert.deepEqual([s.said, s.answers().climb], [['Rate at least one.'], undefined]);
  fire(byTag(byClass(s.panel(), 'jr-card')[1], 'button')[6], 'click');
  assert.equal(byTag(byClass(s.panel(), 'jr-card')[1], 'button')[6].getAttribute('aria-pressed'), 'true');
  s.clock.t += 1000; s.press('Save my check');
  assert.equal(s.said.at(-1), 'Phoning an employer: 3 then, 7 now.');
  assert.deepEqual(s.answers().climb.checks, [{ at: NOW, r: { Interviews: 4, 'Phoning an employer': 7 } }]);
  assert.deepEqual(lastCheck(s.answers(), CF), { Interviews: 4, 'Phoning an employer': 7 });
  assert.match(text(byClass(s.panel(), 'jr-card')[1]), /First time: 3 • Last: 7/);
  assert.deepEqual(byTag(s.panel(), 'a').map((a) => [a.textContent, a.getAttribute('href')]), [['Start a new ladder', '#/cf/3']]);
  assert.equal(confidence.steps[2].id, 'cf.focus', 'that address is her “Choose a focus” step');
});

test('the ways in: the Roadmap’s home has the ladder once it is built; the review opens the monthly check; Confidence Builder ends on “Start climbing”', () => {
  const home = screen('base', {}, ctx(), BUILT);
  const row = byClass(home.panel(), 'jr-rm-go').find((r) => r.textContent.startsWith('One rung at a time'));
  assert.deepEqual([row.hidden, row.textContent], [false, 'One rung at a time0 of 5 rungs climbed']);
  fire(row, 'click');
  assert.deepEqual(home.went, ['ladder']);
  assert.equal(byClass(screen('base', {}, { name: 'Sam', now: NOW, areas: {} }, BUILT).panel(), 'jr-rm-go').find((r) => r.textContent.startsWith('One rung at a time')).hidden, true);
  const review = screen('review', {}, ctx(), BUILT).next(4);
  review.press('Monthly confidence check');
  assert.equal(byClass(review.panel(), 'jr-rm-stage')[3].getAttribute('aria-pressed'), 'true', 'at her monthly check');
  assert.deepEqual(confidence.after, { label: 'Start climbing', href: '#/rm/ladder' });
  const done = drawEarned(fakeDocument(), confidence, { answers: CF, done: true }, { name: 'Sam', areas: {} }, { copy() {}, restart() {} });
  assert.ok(byTag(done.node || done, 'a').some((a) => a.textContent === 'Start climbing' && a.getAttribute('href') === '#/rm/ladder'));
  assert.ok(roadmap.tabs.includes('ladder') && roadmap.tabs.includes('count') && roadmap.tabs.indexOf('cover') === 3);
});

// ---------- found in review of plan 9 (2026-12-03) ----------
const journeyWith = (rm) => { const j = reduce(newJourney(1), { type: 'profile', name: 'Sam', age: '18 to 25' }, DEFS, 2); return { ...j, areas: { ...j.areas, rm: { step: 0, hist: [], started: true, done: false, doneAt: null, answers: rm } } }; };

test('ladder: a new ladder keeps the rungs climbed on the old one on the map and in the proof file', () => {
  const s = climb();
  s.press('I did it'); s.press('I did it');
  const other = { ...CF, focus: 'Interviews', rung: [...LADDERS.Interviews] };
  const next = screen('ladder', s.answers(), ctx({ cf: other }), BUILT);
  assert.deepEqual(rungs(next).map((r) => r[1]), [false, false, false, false, false], 'a clean ladder for the new focus');
  next.press('I did it');
  assert.equal(momentsOf(journeyWith(next.answers())).filter((m) => m.name === 'Confidence').length, 3, 'two from the old ladder and one from the new');
  assert.deepEqual(climbOf(next.answers(), other).done, [LADDERS.Interviews[0]]);
});

test('ladder: two rungs with the same words are climbed one at a time', () => {
  const twice = { ...CF, rung: ['Call one', 'Call one', 'Call two'] };
  const s = screen('ladder', {}, ctx({ cf: twice }), BUILT);
  s.press('I did it');
  assert.deepEqual(rungs(s).map((r) => r[1]), [true, false, false]);
  assert.equal(climbOf(s.answers(), twice).next, 1);
});

test('ladder: at the top, focus goes to the note, and the second half of a double tap does not open the monthly check', () => {
  const s = climb();
  for (let i = 0; i < 4; i += 1) s.press('I did it');
  s.clock.hold = true; s.clock.t += 1000;
  s.button('I did it').focus(); s.press('I did it');
  assert.match(s.doc.activeElement.textContent, /^You reached the top of your ladder\./);
  s.clock.t += 100; s.press('Monthly check', 1);   // the button in the note, where “I did it” was
  assert.equal(byClass(s.panel(), 'jr-rm-stage')[0].getAttribute('aria-pressed'), 'true', 'still on the ladder');
  s.clock.t += 1000; s.press('Monthly check', 1);
  assert.equal(byClass(s.panel(), 'jr-rm-stage')[3].getAttribute('aria-pressed'), 'true');
});

test('monthly check: a rating stays where it was tapped: the same buttons, focus kept, nothing redrawn', () => {
  const s = climb();
  s.press('Monthly check');
  const seven = byTag(byClass(s.panel(), 'jr-card')[5], 'button')[6];
  seven.focus(); fire(seven, 'click');
  assert.equal(s.doc.activeElement, seven);
  assert.equal(byTag(byClass(s.panel(), 'jr-card')[5], 'button')[6], seven);
  assert.equal(seven.getAttribute('aria-pressed'), 'true');
  s.clock.t += 1000; s.press('Save my check');
  assert.equal(s.said.at(-1), 'Saved.', 'a situation never rated before is not said to have grown from nothing');
  assert.equal(byTag(byClass(s.panel(), 'jr-card')[5], 'button')[6].getAttribute('aria-pressed'), 'false', 'ready for the next check');
});

test('encouragement: a long reply is kept whole', () => {
  const s = climb();
  s.press('Encouragement');
  assert.equal(s.box('Paste their reply here').getAttribute('maxlength'), '280');
  s.type('Paste their reply here', 'x'.repeat(280));
  s.clock.t += 1000; s.press('Add to my proof file');
  assert.equal(s.answers().climb.proof[0].text, 'Someone said: ' + 'x'.repeat(280));
});

test('countdown: saving again after a change adds no second moment', () => {
  const s = screen('count', { tracker: JOBS }, ctx(), BUILT).next(3);
  s.press('Save and update my tracker');
  const again = screen('count', s.answers(), ctx(), BUILT).next(3);
  again.type('What went well?', 'I smiled');
  again.press('Save and update my tracker');
  assert.equal(again.answers().moments.length, 1);
  assert.equal(again.answers().tracker[1].iv.well, 'I smiled');
});

test('countdown: opened for a job that has gone, it says so and does not take up another job', () => {
  const two = [...JOBS, { id: 'j0', title: 'Cook', status: 'Interview', dates: {} }];
  const gone = screen('count', { tracker: two }, ctx(), BUILT);
  assert.equal(byTag(gone.node, 'h1')[0].textContent, 'Waiter at The Local', 'by its address: the first job at Interview');
  const wanted = screenWant('count', { tracker: [two[0], two[2]] }, { job: 'j1' });
  assert.match(text(wanted.panel()), /That job isn’t in your tracker any more\./);
});
// a screen opened as another screen opens it: with what it was opened for
function screenWant(tab, rm, want) {
  const s = screen('base', rm, ctx(), BUILT);
  s.hub.go(tab, want);
  return s;
}

test('the page’s heading is changed before focus goes to it', () => {
  const s = screen('base', { tracker: JOBS }, ctx(), BUILT);
  const title = byTag(s.node, 'h1')[0];
  let heard = null;
  const focus = title.focus.bind(title);
  title.focus = () => { heard = title.textContent; focus(); };
  s.press('Open my jobs');
  assert.equal(heard, 'Your jobs');
});
