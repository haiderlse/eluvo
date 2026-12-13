// The Purpose area (journey/content/purpose.mjs): her nine steps as data, in the wording of the trial (version
// 1794966428-ef0b). The two fixture files are every screen of the area as text, for two fixed people. They were read
// line by line against the trial on 2026-11-25; a change to them is a change to her wording, and needs an entry in
// journey/wording-changes.json.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { newJourney, areaOf, reduce, viewStep, statusOf } from '../../journey/engine.mjs';
import { purpose, purposeSentence } from '../../journey/content/purpose.mjs';
import { VOICES, VOICE_ORDER, voiceName } from '../../journey/content/voices.mjs';
import { lc, listJoin, screenText, areaText } from '../../journey/text.mjs';
import { AREAS, DEFS } from '../../journey/areas.mjs';
import { ACTIVITY_NAMES, sessionOf } from '../../journey/session.mjs';
import { begun as sessionStart, answer as answerIn, onward as nextIn, view as screenNow } from './helpers/session-walk.mjs';

const fixture = (name) => fs.readFileSync(new URL(`./fixtures/journey/${name}`, import.meta.url), 'utf8');
const CTX = { name: 'Sam', guide: false };

export const SAM = {
  know: 'I have a rough idea', reasons: ['My own money, paying my own way', 'Helping my family'], top: 'My own money, paying my own way',
  energy: ['Helping someone with a problem'], drains: [], help: ['Customers and the public'], comefor: ['Cheering them up', 'Staying calm in a crisis'],
  noticing: 'Yes, that’s me', doWhat: 'help customers in a busy cafe', whom: '', why: 'I can pay my own way', tests: 'Yes',
  spoke: 'None, it felt fine', test: 'Not right now',
};
const NOT_SURE = {
  know: 'What does that mean?', reasons: ['I’m not sure'], energy: ['I’m not sure'], help: ['I’m not sure'], comefor: ['I’m not sure'],
  noticing: 'Mostly, let me change one thing', doWhat: 'Make things', whom: 'my family', why: 'I can learn.', tests: 'Mostly',
  spoke: 'Doubter', test: 'Tell someone you trust your sentence and ask what they think',
};
// The answers in the order the steps ask for them: each inner list is one step, then Next.
const WALK = [['know'], ['reasons', 'top'], ['energy', 'drains'], ['help'], ['comefor'], ['noticing'], ['doWhat', 'whom', 'why', 'tests'], ['spoke'], ['test']];
function walk(answers) {
  let j = reduce(newJourney(0), { type: 'profile', name: 'Sam', age: '18 to 25' }, DEFS, 1);
  for (const keys of WALK) {
    for (const key of keys) if (key in answers) j = reduce(j, { type: 'answer', area: 'pp', key, value: answers[key] }, DEFS, 2);
    j = reduce(j, { type: 'next', area: 'pp' }, DEFS, 3);
  }
  return j;
}
const at = (index, answers) => viewStep(purpose, { step: index, hist: [], started: true, done: false, doneAt: null, answers }, CTX);

test('lc and listJoin write lists the way the trial does', () => {
  assert.equal(lc('Kids'), 'kids');
  assert.equal(lc(''), '');
  assert.deepEqual([listJoin([]), listJoin(['a']), listJoin(['a', 'b']), listJoin(['a', 'b', 'c'])], ['', 'a', 'a and b', 'a, b and c']);
});

test('the sentence follows her shape', () => {
  assert.equal(purposeSentence(SAM), 'To help customers in a busy cafe, so that I can pay my own way.');
  assert.equal(purposeSentence({ doWhat: 'To Fix things', whom: 'my street', why: 'I can save.' }), 'To Fix things for my street, so that I can save.', 'as the trial does: only the first letter is lower-cased, before a leading "to" is dropped');
  assert.equal(purposeSentence({}), '');
  assert.equal(purposeSentence({ doWhat: '   ' }), '');
});

test('Purpose has her nine steps, titles and times in order', () => {
  assert.equal(purpose.id, 'pp');
  assert.equal(purpose.title, 'Purpose');
  assert.deepEqual(purpose.steps.map((s) => [s.id, s.title, s.time]), [
    ['pp.know', 'Your why', 'about 2 minutes'],
    ['pp.reasons', 'Your why right now', 'about 2 minutes'],
    ['pp.energy', 'What gives you energy', 'about 2 minutes'],
    ['pp.help', 'Who you’d like to help', 'about 2 minutes'],
    ['pp.comefor', 'What people come to you for', 'about 2 minutes'],
    ['pp.noticing', 'What I’m noticing', 'about 1 minute'],
    ['pp.sentence', 'Your purpose in a sentence', 'about 3 minutes'],
    ['pp.spoke', 'What spoke up', 'about 1 minute'],
    ['pp.test', 'Test it in real life', 'optional'],
  ]);
});

test('"Not really" at What I’m noticing goes back to Your why right now', () => {
  let j = reduce(newJourney(0), { type: 'profile', name: 'Sam', age: '18 to 25' }, DEFS, 1);
  for (const keys of WALK.slice(0, 5)) {
    for (const key of keys) j = reduce(j, { type: 'answer', area: 'pp', key, value: SAM[key] }, DEFS, 2);
    j = reduce(j, { type: 'next', area: 'pp' }, DEFS, 3);
  }
  assert.equal(areaOf(j, 'pp').step, 5);
  j = reduce(reduce(j, { type: 'answer', area: 'pp', key: 'noticing', value: 'Not really' }, DEFS, 2), { type: 'next', area: 'pp' }, DEFS, 3);
  assert.equal(areaOf(j, 'pp').step, 1);
});

test('one reason only: it becomes the top reason on Next, and the "Which matters most" block is hidden', () => {
  const one = { know: 'Not yet', reasons: ['Helping my family'] };
  assert.deepEqual(at(1, one).blocks.map((b) => b.kind + ':' + (b.key || '')), ['chips:reasons']);
  assert.equal(at(1, one).canNext, true);
  const two = { know: 'Not yet', reasons: ['Helping my family', 'Doing something useful'] };
  const v = at(1, two);
  assert.deepEqual(v.blocks.map((b) => b.kind + ':' + (b.key || '')), ['chips:reasons', 'label:', 'chips:top']);
  assert.deepEqual(v.blocks[2].options, two.reasons);
  assert.equal(v.canNext, false, 'with two reasons, the top one must be picked');
  let j = reduce(newJourney(0), { type: 'profile', name: 'Sam', age: '18 to 25' }, DEFS, 1);
  for (const [key, value] of [['know', 'Not yet']]) j = reduce(j, { type: 'answer', area: 'pp', key, value }, DEFS, 2);
  j = reduce(j, { type: 'next', area: 'pp' }, DEFS, 3);
  j = reduce(j, { type: 'answer', area: 'pp', key: 'reasons', value: ['Helping my family'] }, DEFS, 2);
  j = reduce(j, { type: 'next', area: 'pp' }, DEFS, 3);
  assert.equal(areaOf(j, 'pp').answers.top, 'Helping my family');
});

test('the noticing lines are built from the answers and the person’s name', () => {
  const say = at(5, SAM).say;
  assert.equal(say[0], 'Here’s what I’m noticing, Sam.');
  assert.equal(say[1], 'Right now, you want work for my own money, paying my own way. You light up when you’re helping someone with a problem. You’d like to help customers and the public. People come to you for cheering them up and staying calm in a crisis.');
  assert.equal(say[2], 'Does that sound like you?');
  assert.deepEqual(at(5, NOT_SURE).say, ['Here’s what I’m noticing, Sam.', 'Does that sound like you?'], 'no empty line when every answer was "I’m not sure"');
});

test('opening the sentence step fills "so that" from the top reason and "for whom" from who they would help', () => {
  const j = walk({ ...SAM, doWhat: undefined, whom: undefined, why: undefined, tests: undefined });
  const a = areaOf(j, 'pp').answers;
  assert.equal(areaOf(j, 'pp').step, 6, 'they stay on the sentence step until it is written');
  assert.equal(a.why, 'I can pay my own way');
  assert.equal(a.whom, 'customers and the public');
});

test('choosing a voice at What spoke up shows its reply line from voices.mjs', () => {
  const v = at(7, { ...SAM, spoke: 'Doubter' });
  const info = v.blocks.find((b) => b.kind === 'info');
  assert.equal(info.text, 'Thanks for noticing. That voice is trying to help. A reply you can use: “' + VOICES.V.db.reply + '”');
  assert.equal(at(7, SAM).blocks.some((b) => b.kind === 'info'), false);
  const options = v.blocks[0].options;
  assert.equal(options.length, 8);
  assert.deepEqual(options[0], ['Over-thinker', '“I just need to think about this a little more.”']);
  assert.deepEqual(options[7], ['None, it felt fine']);
});

test('walking Sam through reduce() finishes the area with sentence and status Drafted', () => {
  const j = walk(SAM);
  const a = areaOf(j, 'pp');
  assert.equal(statusOf(j, 'pp'), 'done');
  assert.equal(a.answers.sentence, 'To help customers in a busy cafe, so that I can pay my own way.');
  assert.equal(a.answers.status, 'Drafted');
  assert.equal(areaOf(walk(NOT_SURE), 'pp').answers.status, 'Exploring');
  assert.equal(purpose.summary(a.answers), a.answers.sentence);
  assert.deepEqual(purpose.keep(a.answers), [{ kind: 'sentence', text: a.answers.sentence }]);
  assert.deepEqual(purpose.keep(areaOf(walk(NOT_SURE), 'pp').answers)[1], { kind: 'small', text: 'Your test this week: Tell someone you trust your sentence and ask what they think' });
});

test('the AI button is in the content, and hidden until a guide is there', () => {
  assert.equal(at(6, SAM).blocks.some((b) => b.kind === 'ai'), false);
  const withGuide = viewStep(purpose, { step: 6, hist: [], started: true, done: false, doneAt: null, answers: SAM }, { name: 'Sam', guide: true });
  assert.deepEqual(withGuide.blocks.filter((b) => b.kind === 'ai').map((b) => [b.task, b.label]), [['purpose_sentences', 'Suggest two sentences']]);
});

test('screenText writes a screen as lines of plain text', () => {
  const text = screenText(at(0, { know: 'What does that mean?' }));
  assert.match(text, /^# Your why \(about 2 minutes\)\n/);
  assert.match(text, /\n\(•\) What does that mean\?\n/);
  assert.match(text, /\n\( \) Not yet\n/);
});

test('her wording: every step as Sam, and as someone who answers "I’m not sure" wherever it is offered, matches the saved text', () => {
  assert.equal(areaText(purpose, { name: 'Sam', answers: areaOf(walk(SAM), 'pp').answers }), fixture('pp.sam.txt'));
  assert.equal(areaText(purpose, { name: 'Sam', answers: areaOf(walk(NOT_SURE), 'pp').answers }), fixture('pp.notsure.txt'));
});

test('there are seven voices and the seventh is Alarm Bell', () => {
  assert.equal(VOICE_ORDER.length, 7);
  assert.equal(voiceName(VOICE_ORDER[6]), 'Alarm Bell');
  assert.equal(voiceName('nope'), '');
  for (const k of VOICE_ORDER) assert.ok(VOICES.V[k].says && VOICES.V[k].reply, k);
});

// Changed on purpose 2026-11-25 (plan 2): the other four foundations are built now; the three on the Roadmap are not.
test('the map has the trial’s eight areas in order, and all eight are built', () => {
  assert.deepEqual(AREAS.map((a) => [a.id, a.name, a.group]), [
    ['pp', 'Purpose', 'f'], ['vl', 'Values', 'f'], ['gl', 'Goals', 'f'], ['st', 'Strengths and skills', 'f'],
    ['sx', 'Stretches', 'f'], ['rm', 'Roadmap', 'r'], ['iv', 'Interview Ready', 'r'], ['cf', 'Confidence Builder', 'r'],
  ]);
  assert.equal(AREAS[0].blurb, 'Why you want to work right now');
  assert.equal(AREAS[7].blurb, 'Grow your confidence one rung at a time');
  // and, since 7 December 2026, "How you tend to be" (tr), and since 13 December her Career Compass (cc): each has a
  // definition and an address, and is not one of her eight
  assert.deepEqual(Object.keys(DEFS), [...AREAS.filter((a) => a.built).map((a) => a.id), 'tr', 'cc'], 'an area is built exactly when it has a definition');
  // Changed on purpose 2026-11-25 (plan 3): the Roadmap is built; Interview Ready and Confidence Builder are not yet.
  // Changed on purpose 2026-12-03 (plan 8): Interview Ready and Confidence Builder are built.
  assert.deepEqual(AREAS.filter((a) => a.group === 'r').map((a) => [a.id, a.built]), [['rm', true], ['iv', true], ['cf', true]]);
  assert.equal(DEFS.pp, purpose);
  for (const [id, def] of Object.entries(DEFS)) assert.equal(def.id, id);
  assert.equal(DEFS.rm.sheet, true);
});

test('every change to her wording is written down with what it was, what it is, why, when and who agreed', () => {
  const changes = JSON.parse(fs.readFileSync(new URL('../../journey/wording-changes.json', import.meta.url), 'utf8'));
  assert.ok(changes.length >= 1);
  for (const c of changes) {
    assert.deepEqual(Object.keys(c), ['id', 'was', 'now', 'reason', 'date', 'agreedBy'], c.id);
    assert.match(c.date, /^\d{4}-\d{2}-\d{2}$/, c.id);
    assert.ok(c.id && c.reason && c.agreedBy && (c.was || c.now), c.id);
  }
  assert.equal(new Set(changes.map((c) => c.id)).size, changes.length, 'one entry per line');
});

// ---------- Purpose as a guided session (plan 4): her steps, shown screen by screen ----------
test('every Purpose block sits on a screen its step declares, and every screen names an activity the player draws', () => {
  for (const step of purpose.steps) {
    assert.ok(Array.isArray(step.screens) && step.screens.length, step.id);
    for (const s of step.screens) assert.ok(ACTIVITY_NAMES.includes(s.activity), step.id + ': ' + s.activity);
    for (const b of step.blocks) {
      const on = Array.isArray(b.screen) ? b.screen : [b.screen ?? 0];
      assert.ok(on.length && on.every((n) => Number.isInteger(n) && n >= 0 && n < step.screens.length), step.id + ' ' + b.kind);
    }
  }
});

test('every Purpose step is in the one session, Your why, at its own place in her order', () => {
  const ids = ['pp.know', 'pp.reasons', 'pp.energy', 'pp.help', 'pp.comefor', 'pp.noticing', 'pp.sentence', 'pp.spoke', 'pp.test'];
  ids.forEach((id, i) => {
    const s = sessionOf(purpose, id);
    assert.equal(s.title, 'Your why', id);
    assert.equal(s.part, i + 1, id);
    assert.equal(s.parts, 9, id);
  });
});

// Plan 4's final review: unpicking the reason on top left it on top, and the reveal named a reason they no longer had.
test('a reason unpicked after it went on top is not on top any more: the podium asks again', () => {
  let j = nextIn(answerIn(nextIn(sessionStart()), 'know', 'Not yet'));
  j = nextIn(answerIn(j, 'reasons', ['Helping my family', 'Getting out of a rut']));
  j = answerIn(j, 'top', 'Helping my family');
  assert.equal(screenNow(j).canNext, true);
  j = answerIn(j, 'reasons', ['Getting out of a rut', 'Routine and structure']);
  assert.equal(areaOf(j, 'pp').answers.top, undefined, 'not on top any more');
  assert.equal(screenNow(j).activity, 'podium');
  assert.equal(screenNow(j).canNext, false, 'the podium asks again');
  const kept = answerIn(answerIn(j, 'top', 'Routine and structure'), 'reasons', ['Routine and structure', 'Doing something useful']);
  assert.equal(areaOf(kept, 'pp').answers.top, 'Routine and structure', 'a top that is still a reason stays');
});
