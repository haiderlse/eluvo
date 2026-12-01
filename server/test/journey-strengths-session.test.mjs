// Strengths and skills as two sessions (plan 6; the sessions design, section 9): "What you can do" and "You at your
// best". Her ten steps are as they were (journey-strengths.test.mjs and its fixtures): this file is how the player shows them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newJourney, areaOf, reduce, blockScreens } from '../../journey/engine.mjs';
import { strengths } from '../../journey/content/strengths.mjs';
import { DEFS } from '../../journey/areas.mjs';
import { ACTIVITY_NAMES, sessionOf, cardOf } from '../../journey/session.mjs';
import { captionsOf, watchTexts } from '../../journey/clip.mjs';
import { CLIPS } from '../../journey/clips/data.mjs';
import { drawSession } from '../../journey/screens/session.mjs';
import { fakeDocument } from './helpers/fake-dom.mjs';
import { walker } from './helpers/area-walk.mjs';

const W = walker(strengths);
const sam = () => reduce(newJourney(0), { type: 'profile', name: 'Sam', age: '18 to 25' }, DEFS, 1);
const MOMENTS = ['Stay steady', 'Keep my head', 'Ask lots of questions', 'Check in on them', 'Calming things down', 'Do it anyway'];
const CONF = { 'Customer service': 'On my own', Teamwork: 'With some help', 'Turning up reliably': 'On my own' };
const SER = ['Customer service', 'At the cafe on busy Saturdays, I kept the queue moving.', 'My manager put me on our busiest shifts.'];
// What a person does on each screen. conf: each skill's word.
const person = (conf = CONF) => (v, j, { answer }) => {
  const s = v.stepId;
  let out = j;
  if (s === 'st.both' && v.screen === 1) return answer(out, 'know', 'I have a rough idea');
  if (s === 'st.done' && v.screen === 0) return answer(out, 'areas', ['Paid work, any kind', 'Caring for family']);
  if (s === 'st.done') { const b = v.blocks.find((x) => x.key === 'exp'); return answer(out, 'exp', [b.options[0]], b.at); }
  if (s === 'st.skills') return answer(answer(out, 'skPeople', ['Customer service', 'Teamwork']), 'skOrganising', ['Turning up reliably']);
  if (s === 'st.conf') { for (const b of v.blocks) out = answer(out, 'conf', conf[b.at], b.at); return out; }
  if (s === 'st.energy') { for (const b of v.blocks) out = answer(out, 'en', 'Gives me energy', b.at); return out; }
  if (s === 'st.tickets') return answer(out, 'tickets', ['White Card']);
  if (s === 'st.moments' && v.screen === 1) { MOMENTS.forEach((m, i) => { out = answer(out, 'cm' + i, m); }); return out; }
  if (s === 'st.ser' && v.screen === 0) return answer(answer(answer(out, 'ser0skill', SER[0]), 'ser0ex', SER[1]), 'ser0res', SER[2]);
  return out;
};

test('Sam goes through both sessions screen by screen and ends with his strengths, his skills and his example', () => {
  const { seen, j } = W.walk(sam(), person());
  assert.deepEqual(seen, ['st.both/0/watch', 'st.both/1/one', 'st.done/0/few', 'st.done/1/few', 'st.done/5/few', 'st.skills/0/deck', 'st.conf/0/rounds', 'st.energy/0/rounds',
    'st.tickets/0/few', 'st.moments/0/watch', 'st.moments/1/rounds', 'st.cs/0/reveal', 'st.others/0/build', 'st.ser/0/build', 'st.ser/1/build', 'st.ser/2/build']);
  assert.equal(areaOf(j, 'st').done, true);
  assert.deepEqual(strengths.keep(areaOf(j, 'st').answers).map((k) => k.text), ['Strengths: Calm, Curiosity, Compassion', 'Skills you can do on your own: Customer service, Turning up reliably', SER.join('. ').replace('moving.. ', 'moving. ')]);
});

test('her ten steps are in two sessions, each step in one, in her order', () => {
  assert.deepEqual(strengths.sessions.map((s) => [s.id, s.title, s.minutes, s.leave]), [
    ['do', 'What you can do', 12, 'your skills, and which you can do on your own'], ['be', 'You at your best', 12, 'your strengths and up to three SER examples']]);
  assert.deepEqual(strengths.sessions.flatMap((s) => s.steps), strengths.steps.map((s) => s.id));
  assert.deepEqual([sessionOf(strengths, 'st.tickets').part, sessionOf(strengths, 'st.tickets').parts], [6, 6]);
  assert.deepEqual([sessionOf(strengths, 'st.moments').part, sessionOf(strengths, 'st.moments').parts], [1, 4]);
  assert.deepEqual(cardOf(strengths, areaOf(sam(), 'st')), { kicker: 'Strengths and skills', title: 'What you can do', line: 'About 12 minutes. You’ll leave with your skills, and which you can do on your own.', button: 'Start' });
});

test('every block sits on a screen its step declares, every screen names an activity the player draws, and every screen draws', () => {
  const { views } = W.walk(sam(), person());
  for (const step of strengths.steps) {
    assert.ok(Array.isArray(step.screens) && step.screens.length, step.id);
    for (const s of step.screens) assert.ok(ACTIVITY_NAMES.includes(s.activity), step.id + ': ' + s.activity);
  }
  for (const v of views) {
    const step = strengths.steps.find((s) => s.id === v.stepId);
    for (const b of v.blocks) for (const n of blockScreens(b)) assert.ok(n < step.screens.length, v.stepId + ': a block on screen ' + n);
    const drawn = drawSession(fakeDocument(), v, { answer() {}, next() {}, back() {}, leave() {} }, { now: () => 0 });
    assert.ok(drawn.node.textContent.length > 0, v.stepId + '/' + v.screen);
  }
});

test('the opening: her two lines on the first screen with the clip, her question on the next', () => {
  const j = W.begin(sam()), v = W.view(j);
  assert.deepEqual([v.activity, v.opening, v.nextLabel, v.clip, v.session.title], ['watch', true, 'Start', 'st', 'What you can do']);
  assert.deepEqual(v.say, strengths.steps[0].say.slice(0, 2));
  assert.deepEqual(v.blocks, []);
  const q = W.view(W.next(j));
  assert.deepEqual([q.activity, q.say, q.blocks.map((b) => b.key), q.canNext], ['one', ['Do you already know your skills and strengths?'], ['know'], false]);
});

test('what you’ve done: the parts of life first, then a screen for each part picked, with her note for carers on theirs', () => {
  const { j } = W.walk(sam(), person(), 'st.done');
  let v = W.view(j);
  assert.deepEqual([v.screen, v.blocks.map((b) => b.key), v.canNext, v.say.length], [0, ['areas'], false, 1]);
  let out = W.answer(j, 'areas', ['Caring for family', 'Sport or teams']);
  assert.equal(W.view(out).canNext, true);
  out = W.next(out);
  v = W.view(out);
  assert.deepEqual([v.screen, v.blocks.map((b) => [b.kind, b.at || '']), v.say], [3, [['chips', 'Sport or teams']], []]);
  out = W.next(out);
  v = W.view(out);
  assert.deepEqual([v.screen, v.blocks.map((b) => b.kind), v.last], [5, ['chips', 'info'], true]);
  assert.ok(v.blocks[1].text.startsWith('Caring for family can be a lot to carry'));
  assert.equal(W.view(W.next(out)).stepId, 'st.skills');
  assert.equal(W.view(W.back(out)).screen, 3, 'Back goes to the part before');
});

test('skills are a deck by group, in the session’s words; confidence and energy are one skill at a time', () => {
  const { views } = W.walk(sam(), person());
  const of = (id) => views.find((v) => v.stepId === id);
  assert.deepEqual(of('st.skills').look, { groups: true, keep: 'I’ve done this', pass: 'Not yet' });
  assert.deepEqual(of('st.skills').blocks.map((b) => b.heading), ['People', 'Practical', 'Digital', 'Organising']);
  assert.deepEqual(of('st.conf').blocks.map((b) => [b.at, b.single]), [['Customer service', true], ['Teamwork', true], ['Turning up reliably', true]]);
  assert.deepEqual(of('st.energy').blocks.map((b) => b.at), ['Customer service', 'Turning up reliably']);
});

test('with no skill they do on their own, the energy check is passed over, as by step', () => {
  const { seen } = W.walk(sam(), person({ 'Customer service': 'Still learning', Teamwork: 'With some help', 'Turning up reliably': 'With some help' }));
  assert.equal(seen.some((s) => s.startsWith('st.energy')), false);
  assert.ok(seen.includes('st.tickets/0/few'));
});

test('the second session opens on a screen of its own, with her line about the 8 C’s; the six moments follow one at a time', () => {
  const { j } = W.walk(sam(), person(), 'st.moments');
  const v = W.view(j);
  assert.deepEqual([v.activity, v.screen, v.opening, v.nextLabel, v.clip, v.session.title, v.canNext], ['watch', 0, true, 'Start', 'sb', 'You at your best', true]);
  assert.deepEqual(v.say, strengths.steps[6].say);
  assert.deepEqual(v.blocks, []);
  const m = W.view(W.next(j));
  assert.deepEqual([m.activity, m.say, m.blocks.length, m.blocks.every((b) => b.single), m.canNext], ['rounds', [], 6, true, false]);
});

test('your strengths: what they lean on is said first, then her eight to choose from', () => {
  const { views } = W.walk(sam(), person());
  const v = views.find((x) => x.stepId === 'st.cs');
  assert.deepEqual(v.say, ['From your answers, you seem to lean on Calm, Curiosity and Compassion.', 'Which feel most like you? Pick up to three. One is fine.']);
  assert.deepEqual(v.blocks.map((b) => [b.kind, b.value]), [['picks', ['Calm', 'Curiosity', 'Compassion']]]);
});

test('SER: an example to a screen; they cannot leave the first until one example is whole, and may pass the other two', () => {
  const { j } = W.walk(sam(), person(), 'st.ser');
  let v = W.view(j);
  assert.deepEqual([v.screen, v.say.length, v.blocks.map((b) => b.key || b.text), v.canNext], [0, 1, ['Example 1', 'ser0skill', 'ser0ex', 'ser0res'], false]);
  let out = W.answer(W.answer(j, 'ser0skill', SER[0]), 'ser0ex', SER[1]);
  assert.equal(W.view(out).canNext, false);
  out = W.next(W.answer(out, 'ser0res', SER[2]));
  v = W.view(out);
  assert.deepEqual([v.screen, v.say, v.blocks.map((b) => b.key || b.text), v.canNext, v.nextLabel], [1, [], ['Example 2', 'ser1skill', 'ser1ex', 'ser1res'], true, 'Next']);
  v = W.view(W.next(out));
  assert.deepEqual([v.screen, v.blocks[0].text, v.canNext, v.last], [2, 'Example 3', true, true]);
});

test('the two clips say her opening lines, every word, and nothing else', () => {
  const start = W.view(W.begin(sam()));
  const a = captionsOf(CLIPS.st, watchTexts(start));
  assert.equal(a.beats.flatMap((b) => b.spans.map((s) => s.text)).join(' '), strengths.steps[0].say.slice(0, 2).join(' '));
  const b = captionsOf(CLIPS.sb, watchTexts(W.view(W.walk(sam(), person(), 'st.moments').j)));
  assert.equal(b.beats.flatMap((x) => x.spans.map((s) => s.text)).join(' '), strengths.steps[6].say[0]);
  for (const c of [a, b]) { assert.deepEqual(c.skips, []); assert.equal(c.beats.some((x) => x.spans.some((s) => s.theirs)), false); }
});
