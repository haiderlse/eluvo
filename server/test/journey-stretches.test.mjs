// The Stretches area (journey/content/stretches.mjs, journey/shuffle.mjs): her ten steps as data, in the wording of the
// trial (version 1794966428-ef0b, lines 916 to 967), behind its own yes. The three fixture files were read line by line
// against the trial on 2026-11-25; a change to them is a change to her wording.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stretches, voiceCounts, loudest, cToBuild } from '../../journey/content/stretches.mjs';
import { shuffled } from '../../journey/shuffle.mjs';
import { VOICES, VOICE_ORDER, voiceName } from '../../journey/content/voices.mjs';
import { newJourney, areaOf, reduce, viewStep, contextOf, statusOf } from '../../journey/engine.mjs';
import { createStore } from '../../journey/store.mjs';
import { areaText, screenText } from '../../journey/text.mjs';
import { DEFS } from '../../journey/areas.mjs';
import { matches } from './helpers/journey-fixtures.mjs';

const R = (j, action) => reduce(j, { area: 'sx', ...action }, DEFS, 5);
const A = (j, key, value) => R(j, { type: 'answer', key, value });
const N = (j) => R(j, { type: 'next' });
const B = (j) => R(j, { type: 'back' });
const xa = (j) => areaOf(j, 'sx');
const see = (j) => viewStep(stretches, xa(j), contextOf(j, 5));
const begin = () => reduce(newJourney(0), { type: 'profile', name: 'Sam', age: '18 to 25' }, DEFS, 1);
const M = VOICES.MOMENTS;
const YES = 'I’m okay to look at what holds me back';
const toQuiz = (j = begin()) => N(A(j, 'consent', YES));
// Answer the seven moments in turn; each answer opens the next.
const quiz = (j, answers) => answers.reduce((acc, v, i) => A(acc, 'q' + i, v), j);
// The Doubter wherever it is one of the three, the Leader everywhere else.
const DOUBTER = M.map((m) => (m.a.db ? 'db' : 'leader'));
const LEADER = M.map(() => 'leader');
const TIED = M.map((m, i) => (i === 1 || i === 2 ? 'ot' : i === 3 || i === 5 ? 'db' : 'none'));
// From "Your loudest voice" (with a voice settled) to the end.
function fromVoice(j, { vname = '', reply } = {}) {
  let out = N(j);
  if (vname) out = A(out, 'vname', vname);
  out = N(N(A(N(out), 'when', ['Interviews', 'Phone calls'])));
  out = N(A(out, 'job', see(out).blocks[0].options[0]));
  out = N(A(out, 'fear', see(out).blocks[0].options[1]));
  if (reply) out = A(out, 'reply', reply);
  out = N(out);
  out = N(A(A(out, 'scene0', 'voice'), 'scene1', 'leader'));
  return N(A(out, 'loud', 'Noticeable'));
}
const samWalk = () => fromVoice(N(quiz(toQuiz(), DOUBTER)), { vname: 'Nervous Ned' });

test('Stretches has her ten steps, in her order, with her titles and times', () => {
  assert.equal(stretches.id, 'sx');
  assert.equal(stretches.title, 'Stretches');
  assert.deepEqual(stretches.steps.map((s) => [s.id, s.title, s.time]), [
    ['sx.consent', 'What sometimes gets in your way', 'about 3 minutes'],
    ['sx.quiz', 'Find your loudest voice', 'about 4 minutes'],
    ['sx.voice', 'Your loudest voice', 'about 3 minutes'],
    ['sx.name', 'Give it a name', 'optional'],
    ['sx.when', 'When it shows up', 'about 2 minutes'],
    ['sx.job', 'What it’s trying to do for you', 'about 2 minutes'],
    ['sx.fear', 'What it’s worried about', 'about 2 minutes'],
    ['sx.reply', 'Your kind reply', 'about 3 minutes'],
    ['sx.scenes', 'See it at work', 'about 4 minutes'],
    ['sx.loud', 'How loud is it now?', 'about 1 minute'],
  ]);
  assert.equal(DEFS.sx, stretches);
});

test('every screen for Sam matches sx.sam.txt', () => {
  const j = samWalk();
  assert.equal(statusOf(j, 'sx'), 'done');
  matches('sx.sam.txt', areaText(stretches, { name: 'Sam', created: 0, answers: xa(j).answers }));
});

test('"Not now" matches sx.notnow.txt', () => {
  const j = N(A(begin(), 'consent', 'Not now'));
  matches('sx.notnow.txt', areaText(stretches, { name: 'Sam', created: 0, answers: xa(j).answers, only: [0] }));
});

test('a person whose Leader answered all seven matches sx.leader.txt', () => {
  const j = fromVoice(A(N(quiz(toQuiz(), LEADER)), 'voicePick', 'Pleaser'));
  assert.equal(statusOf(j, 'sx'), 'done');
  matches('sx.leader.txt', areaText(stretches, { name: 'Sam', created: 0, answers: xa(j).answers }));
});

test('"Not now" finishes the area as skipped, with her kind closing line and no keep card', () => {
  const j = N(A(begin(), 'consent', 'Not now'));
  const a = xa(j);
  assert.deepEqual([a.done, a.step, a.answers.skipped], [true, 0, true]);
  assert.equal(stretches.doneTitle(a.answers), 'That’s completely fine.');
  assert.equal(stretches.doneLine(a.answers), 'You can come back to this any time. One tip for now: when a voice says “don’t”, thank it and take one small step.');
  assert.deepEqual(stretches.keep(a.answers), []);
  assert.equal(stretches.summary(a.answers, true), 'Not now. You can come back any time.');
  // going through again and agreeing: no longer skipped, and nothing claims a voice they have not met yet
  const again = N(A(R(j, { type: 'restart' }), 'consent', YES));
  assert.deepEqual([xa(again).answers.skipped, see(again).stepId], [false, 'sx.quiz']);
  assert.equal(stretches.summary(xa(again).answers, true), '');
  assert.deepEqual(stretches.keep(xa(again).answers), []);
  assert.equal(stretches.doneTitle(xa(again).answers), 'That’s completely fine.');
});

test('nothing past the first screen can be reached without the yes', () => {
  const j = A(begin(), 'consent', 'Not now');
  assert.equal(see(R(j, { type: 'goto', step: 3 })).stepId, 'sx.consent');
  const done = N(j);
  for (let i = 1; i < 10; i += 1) {
    const v = viewStep(stretches, { ...xa(done), step: i }, contextOf(done, 5));
    assert.deepEqual([v.blocks.length, v.canNext], [1, false], v.stepId + ': only the way back to the yes, by address after "Not now"');
    assert.equal(v.blocks[0].jump, 'sx.consent');
  }
});

test('shuffled gives the same order for the same seed and another for another; "None of these" is always last; all three voices and the Leader are there', () => {
  const list = ['a', 'b', 'c', 'd'];
  assert.deepEqual(shuffled(list, 42), shuffled(list, 42));
  assert.deepEqual(list, ['a', 'b', 'c', 'd'], 'the list handed in is untouched');
  const orders = new Set(Array.from({ length: 12 }, (_, seed) => shuffled(list, seed).join('')));
  assert.ok(orders.size >= 4, 'different seeds give different orders: ' + [...orders].join(' '));
  for (const o of orders) assert.equal([...o].sort().join(''), 'abcd');
  assert.deepEqual(shuffled(list, NaN), shuffled(list, 0));
  const j = toQuiz();
  for (let i = 0; i < 7; i += 1) {
    const order = xa(j).answers['qo' + i];
    assert.equal(order.at(-1), 'none');
    assert.deepEqual([...order.slice(0, 4)].sort(), [...Object.keys(M[i].a), 'leader'].sort());
  }
  const other = toQuiz(reduce(newJourney(999), { type: 'profile', name: 'Sam', age: '18 to 25' }, DEFS, 1));
  assert.notDeepEqual(Array.from({ length: 7 }, (_, i) => xa(other).answers['qo' + i]), Array.from({ length: 7 }, (_, i) => xa(j).answers['qo' + i]), 'another person, another order');
  assert.deepEqual(xa(N(B(j))).answers.qo0, xa(j).answers.qo0, 'the order is set once: coming back does not move the thoughts around');
});

test('one moment on screen: which one, the question, and the four thoughts with "None of these sound like me" last', () => {
  const j = toQuiz();
  const v = see(j);
  assert.deepEqual(v.blocks.map((b) => b.kind), ['info', 'label', 'choice']);
  assert.deepEqual([v.blocks[0].text, v.blocks[0].live, v.blocks[1].text], ['Moment 1 of 7: ' + M[0].t, true, M[0].q]);
  const order = xa(j).answers.qo0;
  assert.deepEqual(v.blocks[2].options, order.map((k) => [k === 'leader' ? M[0].leader : k === 'none' ? 'None of these sound like me' : M[0].a[k], '', k]));
  assert.equal(v.canNext, false);
});

test('an answer opens the next moment; the seventh stays; "Previous moment" goes back one and keeps the answer', () => {
  let j = A(toQuiz(), 'q0', 'leader');
  assert.deepEqual([xa(j).answers.qi, see(j).blocks[0].text], [1, 'Moment 2 of 7: ' + M[1].t]);
  assert.notEqual(see(j).blocks[2].id, see(toQuiz()).blocks[2].id, 'a new block, so the page puts focus on it');
  const prev = see(j).blocks[3];
  assert.deepEqual([prev.kind, prev.label, prev.key, prev.value], ['link', 'Previous moment', 'qi', 0]);
  const back = A(j, 'qi', 0);
  assert.deepEqual([see(back).blocks[0].text, see(back).blocks[2].value], ['Moment 1 of 7: ' + M[0].t, 'leader']);
  assert.equal(see(A(back, 'q0', 'none')).blocks[0].text, 'Moment 2 of 7: ' + M[1].t);
  j = quiz(toQuiz(), DOUBTER);
  assert.equal(xa(j).answers.qi, 6, 'the seventh stays on screen');
  assert.deepEqual(see(j).blocks.map((b) => b.text || b.label || b.key), ['Moment 7 of 7: ' + M[6].t, M[6].q, 'q6', 'Previous moment', 'All seven done. Press Next.']);
  assert.equal(see(j).canNext, true);
  assert.equal(see(A(j, 'qi', 99)).blocks[0].text, 'Moment 7 of 7: ' + M[6].t, 'a moment that does not exist is the last one');
  assert.equal(see(A(quiz(toQuiz(), DOUBTER.slice(0, 6)), 'q6', 'zz')).canNext, false, 'an answer that is not one of the five does not count');
});

// Review focus 2.
test('coming back after a reload is at the same moment', () => {
  const data = new Map();
  const storage = { getItem: (k) => (data.has(k) ? data.get(k) : null), setItem: (k, v) => { data.set(k, String(v)); }, removeItem: (k) => { data.delete(k); } };
  data.set('eluvo-journey-v1', JSON.stringify(quiz(toQuiz(), DOUBTER.slice(0, 3))));
  const store = createStore({ storage, defs: DEFS, now: () => 7 });
  const shown = (s) => viewStep(stretches, areaOf(s.get(), 'sx'), contextOf(s.get(), 7));
  assert.equal(shown(store).blocks[0].text, 'Moment 4 of 7: ' + M[3].t);
  const order = shown(store).blocks[2].options.map((o) => o[2]);
  store.dispatch({ type: 'goto', area: 'sx', step: 0 });
  store.dispatch({ type: 'next', area: 'sx' });
  const again = createStore({ storage, defs: DEFS, now: () => 7 });
  assert.equal(shown(again).blocks[0].text, 'Moment 4 of 7: ' + M[3].t);
  assert.deepEqual(shown(again).blocks[2].options.map((o) => o[2]), order, 'and the thoughts are in the same order');
});

test('voiceCounts and loudest read the seven answers', () => {
  const a = xa(quiz(toQuiz(), TIED)).answers;
  assert.deepEqual(voiceCounts(a), { ot: 2, db: 2 });
  assert.deepEqual(loudest(a), ['ot', 'db']);
  assert.deepEqual(loudest(xa(quiz(toQuiz(), LEADER)).answers), []);
  assert.deepEqual(loudest(xa(quiz(toQuiz(), DOUBTER)).answers), ['db']);
  assert.deepEqual(voiceCounts({ q0: 'constructor', q1: 'leader', q2: 'none', q3: 5 }), {});
});

test('one loudest voice is chosen for them; a tie asks between the tied; all Leader asks among the seven', () => {
  const one = N(quiz(toQuiz(), DOUBTER));
  assert.equal(xa(one).answers.voice, 'db');
  assert.deepEqual(see(one).say, ['Your loudest voice is the Doubter.']);
  assert.deepEqual(see(one).blocks.map((b) => [b.kind, (b.lead || '') + b.text]), [
    ['label', 'Doubter'], ['info', 'It says: “' + VOICES.V.db.says + '”'], ['info', 'How it’s helped you: ' + VOICES.V.db.helped], ['info', 'How it can hold you back: ' + VOICES.V.db.holds],
    ['label', 'We’ll work with one at a time, starting with this one.']]);
  assert.equal(see(one).canNext, true);

  const tied = N(quiz(toQuiz(), TIED));
  assert.deepEqual(see(tied).say, ['Two voices came out equally loud: Over-thinker and Doubter. Which feels more like you?']);
  assert.deepEqual([see(tied).blocks[0].kind, see(tied).blocks[0].options, see(tied).canNext], ['choice', ['Over-thinker', 'Doubter'], false]);
  const picked = A(tied, 'voicePick', 'Over-thinker');
  assert.equal(xa(picked).answers.voice, 'ot');
  assert.equal(see(picked).blocks.at(-1).text, 'Your other voices: Doubter. We’ll work with one at a time, starting with this one.');
  assert.equal(xa(A(picked, 'voicePick', 'Pleaser')).answers.voice, 'ot', 'only one of the tied can be picked');

  const leader = N(quiz(toQuiz(), LEADER));
  assert.deepEqual(see(leader).say, ['Your Leader answered a lot. Lovely. Which voice still feels most familiar?']);
  assert.deepEqual(see(leader).blocks[0].options, VOICE_ORDER.map(voiceName));
  assert.equal(xa(A(leader, 'voicePick', 'Alarm Bell')).answers.voice, 'ab');
});

// Review focus 1.
test('answering the moments again changes the loudest voice, and what was chosen for the old one no longer counts', () => {
  const done = samWalk();
  let j = R(done, { type: 'goto', step: 1 });
  M.forEach((m, i) => { j = A(A(j, 'qi', i), 'q' + i, m.a.ab ? 'ab' : 'leader'); });
  j = N(j);
  assert.equal(xa(j).answers.voice, 'ab');
  assert.deepEqual(see(j).say, ['Your loudest voice is the Alarm Bell.']);
  j = N(N(N(j)));
  assert.equal(see(j).stepId, 'sx.job');
  assert.equal(see(j).canNext, false, 'the Doubter\'s job is not the Alarm Bell\'s');
  j = N(N(A(N(A(j, 'job', VOICES.V.ab.job)), 'fear', 'I’m not sure')));
  assert.equal(see(j).stepId, 'sx.scenes', 'the reply was the Doubter\'s own, untouched, so it became the Alarm Bell\'s and the step was complete');
  assert.equal(xa(j).answers.reply, VOICES.V.ab.reply);
  for (let i = 0; i < 10; i += 1) assert.doesNotThrow(() => screenText(viewStep(stretches, { ...xa(j), step: i }, contextOf(j, 5))));
});

test('the name they gave is used where her lines name the voice', () => {
  const j = N(A(N(N(quiz(toQuiz(), DOUBTER))), 'vname', 'Nervous Ned'));
  assert.deepEqual(see(j).say, ['When does your Nervous Ned speak up most?']);
  const plain = N(N(N(quiz(toQuiz(), DOUBTER))));
  assert.deepEqual(see(plain).say, ['When does your Doubter speak up most?']);
  assert.deepEqual(see(B(plain)).say, ['Some people like to give their Doubter a name, like “the critic” or “Nervous Ned”. It can make it easier to talk back to. Totally optional.']);
  assert.deepEqual([see(B(plain)).blocks[0].label, see(B(plain)).blocks[0].gentle, see(B(plain)).canNext], ['Name (optional)', true, true]);
});

test('the kind reply starts as the voice\'s, is kept once edited, and follows the voice when it was never edited', () => {
  const toReply = (j) => N(A(N(A(N(A(N(N(j)), 'when', ['Interviews'])), 'job', 'I’m not sure')), 'fear', 'I’m not sure'));
  assert.equal(see(toReply(N(quiz(toQuiz(), TIED)))).stepId, 'sx.voice', 'a tie: nothing moves on until they choose');
  const j = toReply(A(N(quiz(toQuiz(), TIED)), 'voicePick', 'Doubter'));
  assert.equal(see(j).stepId, 'sx.reply');
  assert.deepEqual([xa(j).answers.reply, xa(j).answers.replyFor], [VOICES.V.db.reply, 'db']);
  const box = see(j).blocks[0];
  assert.deepEqual([box.kind, box.label, box.multi, box.gentle], ['text', 'Your kind reply', true, true]);
  assert.deepEqual([see(j).blocks[1].lead, see(j).blocks[1].text], ['The C to build: ', 'Confidence. Each time you lead with it, it grows on your map.']);
  // the other voice instead: the untouched reply follows it ("I’m not sure" is a job and a fear for every voice, so five Nexts reach the reply)
  const five = (x) => N(N(N(N(N(x)))));
  const other = five(A(R(j, { type: 'goto', step: 2 }), 'voicePick', 'Over-thinker'));
  assert.equal(see(other).stepId, 'sx.reply');
  assert.deepEqual([xa(other).answers.reply, xa(other).answers.replyFor], [VOICES.V.ot.reply, 'ot']);
  // edited: it stays theirs, whatever the voice
  const mine = A(j, 'reply', 'Thanks. I’ve got this one.');
  assert.equal(xa(five(A(R(mine, { type: 'goto', step: 2 }), 'voicePick', 'Over-thinker'))).answers.reply, 'Thanks. I’ve got this one.');
  assert.equal(see(A(mine, 'reply', '   ')).canNext, false);
});
// From "Your loudest voice" on to "Your kind reply", answering what each step needs on the way (at most six steps).
function toReplyFromJob(j) {
  let out = j;
  for (let i = 0; i < 6 && see(out).stepId !== 'sx.reply'; i += 1) {
    const v = see(out);
    if (v.stepId === 'sx.when') out = A(out, 'when', ['Interviews']);
    if (v.stepId === 'sx.job' || v.stepId === 'sx.fear') out = A(out, v.blocks[0].key, 'I’m not sure');
    out = N(out);
  }
  assert.equal(see(out).stepId, 'sx.reply');
  return out;
}

test('the scenes are the first two moments that hold the voice, and each shows her line for the choice made', () => {
  let j = toReplyFromJob(N(quiz(toQuiz(), DOUBTER)));
  j = N(j);
  assert.equal(see(j).stepId, 'sx.scenes');
  const two = M.filter((m) => m.a.db).slice(0, 2);
  assert.deepEqual(see(j).blocks.map((b) => b.kind), ['label', 'choice', 'label', 'choice']);
  assert.deepEqual(see(j).blocks.filter((b) => b.kind === 'label').map((b) => b.text), two.map((m) => m.q));
  assert.deepEqual(see(j).blocks[1].options, [['Doubter: “' + two[0].a.db + '”', '', 'voice'], ['Leader: “' + two[0].leader + '”', '', 'leader']]);
  assert.equal(see(j).canNext, false);
  j = A(A(j, 'scene0', 'voice'), 'scene1', 'leader');
  const notes = see(j).blocks.filter((b) => b.kind === 'info');
  assert.deepEqual(notes.map((b) => [b.text, b.tone]), [['That’s honest. Try your reply: “' + VOICES.V.db.reply + '” Now what would your Leader do?', undefined], ['That’s your Leader leading. That’s a Confidence moment.', 'ok']]);
  assert.equal(see(j).canNext, true);
});

test('cToBuild: "Calm, Clarity" gives Calm; "Calm, then Courage" gives Calm', () => {
  assert.equal(VOICES.V.ot.c, 'Calm, Clarity');
  assert.equal(cToBuild('ot'), 'Calm');
  assert.equal(VOICES.V.ab.c, 'Calm, then Courage');
  assert.equal(cToBuild('ab'), 'Calm');
  assert.equal(cToBuild('db'), 'Confidence');
  assert.equal(cToBuild('nope'), '');
});

test('the area walks from start to done, and the map row reads her summary', () => {
  const j = samWalk();
  const a = xa(j).answers;
  assert.equal(xa(j).done, true);
  assert.equal(stretches.doneTitle(a), 'You’ve met your Doubter.');
  assert.equal(stretches.doneLine(a), 'It comes with you onto your Roadmap. Each time it shows up and you lead anyway, that’s a C moment. Other voices can come next, one at a time.');
  assert.deepEqual(stretches.keep(a).map((k) => [k.kind, k.text]), [
    ['small', 'Doubter (“Nervous Ned”) says “' + VOICES.V.db.says + '”'], ['sentence', VOICES.V.db.reply], ['small', 'C to build: Confidence • How loud now: Noticeable']]);
  assert.equal(stretches.summary(a, true), 'Doubter (“Nervous Ned”): ' + VOICES.V.db.reply);
  assert.equal(stretches.summary(a, false), '');
});
