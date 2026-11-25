// The journey's engine (journey/engine.mjs): pure functions with no browser in them. A journey and an action go in, a
// new journey comes out, and nothing is ever changed in place.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AGES, LIMITS, newJourney, areaOf, statusOf, tooYoung, ready, reduce, viewStep, furthest } from '../../journey/engine.mjs';

// A toy area: step A asks a choice (and a note when the choice is x), step B can loop back to A, step C ends it.
const T = {
  id: 'T', title: 'Toy',
  steps: [
    { id: 'T.a', title: 'A', time: 'about 1 minute', say: ['hi'], why: 'because',
      blocks: [
        { kind: 'choice', key: 'pick', options: ['x', 'y'] },
        { kind: 'text', key: 'note', label: 'Note', when: (a) => a.pick === 'x' },
        { kind: 'text', key: 'long', label: 'Long', multi: true },
        { kind: 'ai', task: 't', label: 'Help me' },
      ],
      complete: (a) => Boolean(a.pick), leave: () => ({ left: true }) },
    { id: 'T.b', title: 'B', say: (a, ctx) => ['hello ' + ctx.name],
      blocks: [{ kind: 'info', text: (a) => 'you picked ' + a.pick }, { kind: 'chips', key: 'many', options: ['1', '2'] }],
      complete: () => true, next: (a, i) => (a.loop ? 0 : i + 1), enter: (a) => (a.def == null ? { def: 'd' } : {}) },
    { id: 'T.c', title: 'C', say: [], blocks: [], complete: () => true },
  ],
};
const DEFS = { T };
const CTX = { name: 'Sam', guide: false };
const freeze = (o) => { if (o && typeof o === 'object') { Object.values(o).forEach(freeze); Object.freeze(o); } return o; };
const run = (j, ...actions) => actions.reduce((acc, a, i) => reduce(freeze(acc), a, DEFS, 100 + i), j);
const signedUp = () => run(newJourney(0), { type: 'profile', name: 'Sam', age: '18 to 25' });
const ans = (key, value) => ({ type: 'answer', area: 'T', key, value });
const NEXT = { type: 'next', area: 'T' }, BACK = { type: 'back', area: 'T' };

test('the ages are the data dictionary\'s four', () => {
  assert.deepEqual(AGES, ['17 and under', '18 to 25', '26 to 40', '41 and over']);
  assert.deepEqual(LIMITS, { name: 40, text: 200, long: 600, items: 12 });
});

test('a new journey is empty and not ready', () => {
  const j = newJourney(5);
  assert.deepEqual(j, { v: 1, created: 5, profile: { name: '', age: '' }, areas: {} });
  assert.equal(ready(j), false);
  assert.equal(statusOf(j, 'T'), 'none');
  assert.deepEqual(areaOf(j, 'T'), { step: 0, hist: [], started: false, done: false, doneAt: null, answers: {} });
});

test('profile: the name is trimmed and cut to 40; an age outside AGES is refused', () => {
  const j = reduce(newJourney(0), { type: 'profile', name: '  ' + 'x'.repeat(60), age: '18 to 25' }, DEFS, 1);
  assert.equal(j.profile.name.length, 40);
  assert.equal(ready(j), true);
  assert.equal(reduce(j, { type: 'profile', name: 'Sam', age: '12' }, DEFS, 1), j);
  const young = reduce(j, { type: 'profile', name: 'Sam', age: '17 and under' }, DEFS, 1);
  assert.equal(tooYoung(young), true);
  assert.equal(ready(young), false);
  const again = reduce(young, { type: 'profile', name: 'Sam', age: '' }, DEFS, 1);   // "I chose the wrong age"
  assert.equal(tooYoung(again), false);
  assert.equal(ready(again), false);
  assert.equal(ready(reduce(newJourney(0), { type: 'profile', name: '   ', age: '18 to 25' }, DEFS, 1)), false, 'a name of spaces is no name');
});

test('answer returns a new journey and leaves the old one untouched; long text is cut to its limit', () => {
  const j1 = freeze(signedUp());
  const j2 = reduce(j1, ans('pick', 'x'), DEFS, 9);
  assert.notEqual(j2, j1);
  assert.deepEqual(j1.areas, {});
  assert.equal(areaOf(j2, 'T').answers.pick, 'x');
  const big = 'a'.repeat(5000);
  assert.equal(areaOf(run(j2, ans('note', big)), 'T').answers.note.length, 200);
  assert.equal(areaOf(run(j2, ans('long', big)), 'T').answers.long.length, 600);
  assert.equal(areaOf(run(j2, ans('unknown', big)), 'T').answers.unknown.length, 600, 'a key no block owns still has a limit');
  const many = areaOf(run(j2, NEXT, ans('many', Array.from({ length: 40 }, (_, i) => String(i) + big))), 'T').answers.many;
  assert.equal(many.length, 12);
  assert.equal(many[0].length, 200);
});

test('next does nothing until the step is complete, then moves once, records history and marks started', () => {
  const j = signedUp();
  assert.equal(reduce(j, NEXT, DEFS, 1), j);
  const moved = run(j, ans('pick', 'y'), NEXT);
  const a = areaOf(moved, 'T');
  assert.equal(a.step, 1);
  assert.deepEqual(a.hist, [0]);
  assert.equal(a.started, true);
  assert.equal(a.answers.left, true, 'leave() was applied');
  assert.equal(a.answers.def, 'd', 'enter() of the new step was applied');
  assert.equal(statusOf(moved, 'T'), 'partial');
});

test('start marks the area started without moving', () => {
  const j = run(signedUp(), { type: 'start', area: 'T' });
  assert.equal(statusOf(j, 'T'), 'partial');
  assert.equal(areaOf(j, 'T').step, 0);
  assert.equal(reduce(j, { type: 'start', area: 'T' }, DEFS, 1), j, 'a second start changes nothing');
});

test('next on the last step marks done with doneAt = now, and keeps doneAt on a second finish', () => {
  const done = run(signedUp(), ans('pick', 'y'), NEXT, NEXT, NEXT);
  const a = areaOf(done, 'T');
  assert.equal(a.done, true);
  assert.equal(a.doneAt, 103);
  assert.equal(statusOf(done, 'T'), 'done');
  const again = run(done, { type: 'restart', area: 'T' }, NEXT, NEXT, NEXT);
  assert.equal(areaOf(again, 'T').doneAt, 103);
  assert.equal(areaOf(again, 'T').done, true);
});

test('back pops history; back at step 0 changes nothing (the page goes to the map)', () => {
  const j = run(signedUp(), ans('pick', 'y'), NEXT);
  const back = run(j, BACK);
  assert.equal(areaOf(back, 'T').step, 0);
  assert.deepEqual(areaOf(back, 'T').hist, []);
  assert.equal(areaOf(back, 'T').answers.pick, 'y', 'the answer is kept');
  assert.equal(reduce(back, BACK, DEFS, 1), back);
});

test('a step with next() can jump backwards, and leave() patches are applied before the jump', () => {
  const j = run(signedUp(), ans('pick', 'y'), NEXT, ans('loop', true), NEXT);
  const a = areaOf(j, 'T');
  assert.equal(a.step, 0);
  assert.deepEqual(a.hist, [0, 1]);
  assert.equal(areaOf(run(j, BACK), 'T').step, 1, 'Back returns to where they came from');
});

test('goto never passes furthest(); restart sets step 0 and empties history but keeps answers; clear returns newJourney(now)', () => {
  const j = run(signedUp(), ans('pick', 'y'), NEXT);
  assert.equal(furthest(T, areaOf(j, 'T')), 1);
  assert.equal(areaOf(run(j, { type: 'goto', area: 'T', step: 2 }), 'T').step, 1);
  assert.equal(areaOf(run(j, { type: 'goto', area: 'T', step: 0 }), 'T').step, 0);
  assert.equal(areaOf(run(j, { type: 'goto', area: 'T', step: -3 }), 'T').step, 1, 'a step that is not a whole number from 0 is ignored');
  assert.equal(areaOf(run(j, { type: 'goto', area: 'T', step: 0.5 }), 'T').step, 1);
  const done = run(j, NEXT, NEXT);
  assert.equal(furthest(T, areaOf(done, 'T')), 2, 'a finished area can be opened anywhere');
  const r = areaOf(run(j, { type: 'restart', area: 'T' }), 'T');
  assert.deepEqual([r.step, r.hist, r.answers.pick], [0, [], 'y']);
  assert.deepEqual(reduce(j, { type: 'clear' }, DEFS, 77), newJourney(77));
});

test('viewStep hides blocks whose when() is false, calls function-valued say and text, and drops ai blocks unless ctx.guide', () => {
  const j = run(signedUp(), ans('pick', 'y'));
  const v = viewStep(T, areaOf(j, 'T'), CTX);
  assert.deepEqual(v.blocks.map((b) => b.kind + ':' + (b.key || '')), ['choice:pick', 'text:long']);
  assert.equal(v.blocks[0].value, 'y');
  assert.ok(!('when' in v.blocks[0]));
  assert.equal(v.canNext, true);
  assert.deepEqual([v.areaId, v.areaTitle, v.stepId, v.index, v.total, v.title, v.time, v.why], ['T', 'Toy', 'T.a', 0, 3, 'A', 'about 1 minute', 'because']);
  const x = viewStep(T, areaOf(run(j, ans('pick', 'x')), 'T'), { name: 'Sam', guide: true });
  assert.deepEqual(x.blocks.map((b) => b.kind), ['choice', 'text', 'text', 'ai']);
  const b = viewStep(T, areaOf(run(j, NEXT), 'T'), CTX);
  assert.deepEqual(b.say, ['hello Sam']);
  assert.equal(b.blocks[0].text, 'you picked y');
  assert.equal(viewStep(T, areaOf(signedUp(), 'T'), CTX).canNext, false);
});

test('viewStep labels: Back to map at step 0, Finish on the last step', () => {
  const j = run(signedUp(), ans('pick', 'y'));
  const first = viewStep(T, areaOf(j, 'T'), CTX);
  assert.deepEqual([first.backLabel, first.nextLabel], ['Back to map', 'Next']);
  const last = viewStep(T, areaOf(run(j, NEXT, NEXT), 'T'), CTX);
  assert.deepEqual([last.backLabel, last.nextLabel], ['Back', 'Finish']);
});

test('an unknown action or area returns the same journey', () => {
  const j = signedUp();
  assert.equal(reduce(j, { type: 'dance' }, DEFS, 1), j);
  assert.equal(reduce(j, { type: 'next', area: 'nope' }, DEFS, 1), j);
  assert.equal(reduce(j, { type: 'answer', area: 'nope', key: 'k', value: 1 }, DEFS, 1), j);
  assert.equal(reduce(j, ans('pick', () => 1), DEFS, 1), j, 'a value that is not plain data is refused');
  assert.equal(reduce(j, null, DEFS, 1), j);
  assert.equal(reduce(j, { type: 'answer', area: 'T', key: '__proto__', value: 1 }, DEFS, 1), j, 'a key that is not a plain name is refused');
});
