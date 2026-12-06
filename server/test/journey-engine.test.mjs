// The journey's engine (journey/engine.mjs): pure functions with no browser in them. A journey and an action go in, a
// new journey comes out, and nothing is ever changed in place.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AGES, LIMITS, DONE, newJourney, areaOf, statusOf, tooYoung, ready, reduce, viewStep, furthest, contextOf, answersOf, has, at,
  screensOf, screenDone, screenAt } from '../../journey/engine.mjs';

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
  // Changed on purpose 2026-11-25 (plan 2): `most` is the longest list or record an answer may be, for her 134 values.
  assert.deepEqual(LIMITS, { name: 40, text: 200, long: 600, items: 12, most: 150 });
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

// ---------- plan 2: records, loops, steps that are passed over, and a view of the other areas ----------
// A second toy area. A: everything an answer can be. B: passed over when go is 'skip'. C: counts each time Back lands
// on it. D: the last step, which notes who opened it and when.
const U = {
  id: 'U', title: 'Toy two',
  steps: [
    { id: 'U.a', title: 'A', say: [], nextLabel: (a) => (a.go ? 'Go on' : 'Pick first'),
      blocks: (a) => [
        { kind: 'choice', key: 'go', options: ['skip', 'end', 'on', 'far'] },
        { kind: 'chips', key: 'rec', at: 'one', options: ['p', 'q'] },
        { kind: 'chips', key: 'rec', at: 'two', single: true, options: ['p', 'q'] },
        { kind: 'text', key: 'words', at: (x) => x.go || 'none', label: (x, ctx) => 'For ' + ctx.name },
        { kind: 'select', key: 'list', at: 2, label: 'Third', options: ['x', 'y'] },
        { kind: 'chips', key: (x) => 'k' + (x.n || 0), options: ['a'] },
        { kind: 'chips', key: 'big', options: [], most: 20 },
        { kind: 'chips', key: 'huge', options: [], most: 9999 },
        { kind: 'link', label: 'Far', jump: 'U.d' },
        { kind: 'starters', key: 'both', options: ['V'] }, { kind: 'text', key: 'both', label: 'Both' },
        ...(a.extra ? [{ kind: 'info', text: 'extra' }] : []),
      ],
      after: (a, key) => (key === 'go' ? { went: (a.went || 0) + 1 } : {}),
      next: (a, index) => (a.go === 'end' ? DONE : a.go === 'far' ? 'U.d' : a.go === 'lost' ? 'U.nowhere' : index + 1),
      complete: (a) => Boolean(a.go) },
    { id: 'U.b', title: 'B', say: [], skip: (a) => a.go === 'skip', blocks: [{ kind: 'choice', key: 'go', options: ['skip', 'on'] }], complete: () => true,
      after: () => ({ wrong: true }) },
    { id: 'U.c', title: 'C', say: [], blocks: [], complete: () => true, returned: (a) => ({ back: (a.back || 0) + 1 }) },
    { id: 'U.d', title: 'D', say: (a, ctx) => [ctx.name + ' ' + ctx.now], blocks: [], complete: () => true, enter: (a, ctx) => ({ seen: ctx.name + '@' + ctx.now + '/' + ctx.created + '/' + (answersOf(ctx, 'T').pick || '-') }) },
  ],
};
const D2 = { T, U };
const run2 = (j, ...actions) => actions.reduce((acc, a, i) => reduce(freeze(acc), a, D2, 100 + i), j);
const u = (key, value, where) => ({ type: 'answer', area: 'U', key, value, ...(where === undefined ? {} : { at: where }) });
const UN = { type: 'next', area: 'U' }, UB = { type: 'back', area: 'U' };
const ua = (j) => areaOf(j, 'U');

test('a step marked skip is passed over by Next, and Back returns to the step before it', () => {
  const j = run2(signedUp(), u('go', 'skip'), UN);
  assert.equal(ua(j).step, 2);
  assert.deepEqual(ua(j).hist, [0]);
  assert.equal(ua(run2(j, UB)).step, 0);
  assert.equal(ua(run2(signedUp(), u('go', 'on'), UN)).step, 1, 'not passed over when skip says no');
});

test('next may name a step by id, or finish early with DONE', () => {
  const far = run2(signedUp(), u('go', 'far'), UN);
  assert.equal(ua(far).step, 3);
  assert.deepEqual(ua(far).hist, [0]);
  const end = run2(signedUp(), u('go', 'end'), UN);
  assert.deepEqual([ua(end).done, ua(end).step, ua(end).doneAt], [true, 0, 101]);
  const j = run2(signedUp(), u('go', 'lost'));
  assert.equal(reduce(j, UN, D2, 1), j, 'a step id that does not exist goes nowhere');
});

test('after() patches the answers straight after an answer, and only for this step', () => {
  const j = run2(signedUp(), u('go', 'on'), u('go', 'on'), u('big', ['a']));
  assert.equal(ua(j).answers.went, 2);
  assert.ok(!('wrong' in ua(j).answers), 'another step\'s after() is not run');
});

test('returned() patches the answers when Back lands on its step', () => {
  const j = run2(signedUp(), u('go', 'on'), UN, UN, UN);
  assert.equal(ua(j).step, 3);
  assert.equal(ua(j).answers.back, undefined);
  const back = run2(j, UB);
  assert.deepEqual([ua(back).step, ua(back).answers.back], [2, 1]);
});

test('an answer with a text at sets one entry of a record and null removes it', () => {
  const j1 = freeze(run2(signedUp(), u('rec', ['p'], 'one')));
  assert.deepEqual(ua(j1).answers.rec, { one: ['p'] });
  const j2 = run2(j1, u('rec', 'q', 'two'));
  assert.deepEqual(ua(j2).answers.rec, { one: ['p'], two: 'q' });
  assert.deepEqual(ua(j1).answers.rec, { one: ['p'] }, 'the old record is untouched');
  assert.deepEqual(ua(run2(j2, u('rec', null, 'one'))).answers.rec, { two: 'q' });
  assert.deepEqual(ua(run2(signedUp(), u('words', 'w'.repeat(900), 'none'))).answers.words, { none: 'w'.repeat(200) }, 'a text block\'s entry is cut to 200');
  assert.equal(reduce(j2, u('rec', { a: 1 }, 'one'), D2, 1), j2, 'an entry is never an object');
  assert.equal(reduce(j2, u('rec', true, 'one'), D2, 1), j2);
  assert.equal(has(ua(j2).answers.rec, 'two'), true);
  assert.equal(has(ua(j2).answers.rec, 'toString'), false);
  assert.equal(has(null, 'x'), false);
  assert.equal(has(['a'], 0), false);
  assert.deepEqual([at(ua(j2).answers.rec, 'two'), at(ua(j2).answers.rec, 'toString'), at(['a', 'b'], 1), at(['a'], 5), at(undefined, 'x'), at('text', 0)], ['q', undefined, 'b', undefined, undefined, undefined]);
});

test('an answer with a number at sets one place in a list', () => {
  const j = run2(signedUp(), u('list', 'y', 2));
  assert.deepEqual(ua(j).answers.list, ['', '', 'y']);
  assert.equal(reduce(j, u('list', ['y'], 2), D2, 1), j, 'a place holds text');
  assert.deepEqual(ua(run2(run2(signedUp(), u('list', ['a', 'b', 'c', 'd'])), u('list', 'y', 2))).answers.list, ['a', 'b', 'y', 'd']);
});

test('an at answer is refused when no block of the current step has that key and at', () => {
  const j = signedUp();
  assert.equal(reduce(j, u('rec', 'q', 'three'), D2, 1), j);
  assert.equal(reduce(j, u('nope', 'q', 'one'), D2, 1), j);
  assert.equal(reduce(j, u('list', 'y', 1), D2, 1), j);
  assert.equal(reduce(j, u('list', 'y', '2'), D2, 1), j, 'the text "2" is not the place 2');
  assert.equal(reduce(j, u('words', 'w', 'on'), D2, 1), j, 'the at this block has now is "none"');
  const on = run2(j, u('go', 'on'));
  assert.deepEqual(ua(run2(on, u('words', 'w', 'on'))).answers.words, { on: 'w' });
  const moved = run2(on, UN);
  assert.equal(reduce(moved, u('rec', 'q', 'two'), D2, 1), moved, 'not from another step');
});

test('the keys __proto__, constructor and prototype are refused as at, and a record stops at 150 entries', () => {
  const V = { id: 'V', title: 'V', steps: [{ id: 'V.a', title: 'A', say: [], complete: () => true,
    blocks: (a) => [...['__proto__', 'constructor', 'prototype', '', 'x'.repeat(201)], ...Array.from({ length: 160 }, (_, i) => 'e' + i)].map((name) => ({ kind: 'text', key: 'r', at: name, label: name })) }] };
  const defs = { V };
  const v = (where, value = 'x') => ({ type: 'answer', area: 'V', key: 'r', at: where, value });
  let j = signedUp();
  for (const bad of ['__proto__', 'constructor', 'prototype', '', 'x'.repeat(201), 1.5, -1, 150, null, {}]) assert.equal(reduce(j, v(bad), defs, 1), j, String(bad));
  for (let i = 0; i < 160; i += 1) j = reduce(j, v('e' + i), defs, 1);
  const r = areaOf(j, 'V').answers.r;
  assert.equal(Object.keys(r).length, 150);
  assert.equal(Object.getPrototypeOf(r), Object.prototype);
  assert.deepEqual(areaOf(reduce(j, v('e0', 'again'), defs, 1), 'V').answers.r.e0, 'again', 'an entry already there can still change');
});

test('a block\'s most lets a list keep more than 12, never more than 150', () => {
  const many = Array.from({ length: 400 }, (_, i) => 'v' + i);
  const j = run2(signedUp(), u('big', many), u('huge', many), u('other', many));
  assert.deepEqual([ua(j).answers.big.length, ua(j).answers.huge.length, ua(j).answers.other.length], [20, 150, 12]);
});

test('jump goes only where a shown block says, keeps history and runs enter', () => {
  const j = signedUp();
  assert.equal(reduce(j, { type: 'jump', area: 'U', to: 'U.c' }, D2, 1), j);
  assert.equal(reduce(j, { type: 'jump', area: 'U', to: 3 }, D2, 1), j);
  const far = reduce(j, { type: 'jump', area: 'U', to: 'U.d' }, D2, 55);
  assert.deepEqual([ua(far).step, ua(far).hist, ua(far).started], [3, [0], true], 'without asking complete');
  assert.equal(ua(far).answers.seen, 'Sam@55/0/-');
  assert.equal(ua(run2(far, UB)).step, 0);
});

test('blocks, key and at may be functions of the answers', () => {
  const j = run2(signedUp(), u('n', 4), u('k4', ['a']), u('extra', true));
  assert.deepEqual(ua(j).answers.k4, ['a']);
  const v = viewStep(U, ua(j), contextOf(j, 9));
  const keyed = v.blocks.find((b) => b.key === 'k4');
  assert.deepEqual(keyed.value, ['a']);
  assert.equal(v.blocks.find((b) => b.key === 'words').at, 'none');
  assert.equal(v.blocks.find((b) => b.key === 'words').label, 'For Sam');
  assert.equal(v.blocks.at(-1).text, 'extra');
  const w = viewStep(U, ua(run2(j, u('rec', ['p'], 'one'), u('list', 'y', 2))), contextOf(j, 9));
  assert.deepEqual(w.blocks.filter((b) => b.key === 'rec').map((b) => b.value), [['p'], undefined]);
  assert.equal(w.blocks.find((b) => b.key === 'list').value, 'y');
});

test('contextOf gives the name, the time, created and every area\'s answers, and content functions receive it', () => {
  const j = run2(signedUp(), ans('pick', 'y'), u('go', 'far'), UN);
  const ctx = contextOf(j, 77);
  // and, since the front door (6 December 2026): what they said would help today, and the areas they have finished
  assert.deepEqual(ctx, { name: 'Sam', now: 77, created: 0, guide: false, areas: { T: { pick: 'y' }, U: ua(j).answers }, today: { need: null, hard: null, practical: [] }, done: [] });
  assert.equal(ua(j).answers.seen, 'Sam@102/0/y', 'enter() saw the other area\'s answer');
  assert.deepEqual(viewStep(U, ua(j), ctx).say, ['Sam 77']);
  assert.deepEqual(answersOf(ctx, 'nope'), {});
  assert.deepEqual(answersOf({ name: 'Sam' }, 'T'), {}, 'a context with no areas in it');
  assert.deepEqual(answersOf(ctx, '__proto__'), {});
});

test('nextLabel comes from the step when it has one', () => {
  const j = signedUp();
  assert.equal(viewStep(U, ua(j), contextOf(j, 1)).nextLabel, 'Pick first');
  assert.equal(viewStep(U, ua(run2(j, u('go', 'on'))), contextOf(j, 1)).nextLabel, 'Go on');
  assert.equal(viewStep(U, ua(run2(j, u('go', 'on'), UN)), contextOf(j, 1)).nextLabel, 'Next');
  assert.equal(viewStep(U, ua(run2(j, u('go', 'far'), UN)), contextOf(j, 1)).nextLabel, 'Finish');
});

// From the review of plan 1: "Do what?" was cut at 600, not 200, because the verbs block has the same key.
test('a text block\'s limit wins over a starters block with the same key', () => {
  assert.equal(ua(run2(signedUp(), u('both', 'b'.repeat(900)))).answers.both.length, 200);
});

// Found while building Stretches, 2026-11-25: "Previous moment" and "skip this one" answered with the key's present
// answer, because the view wrote that answer over the value the link is there to give.
test('a link keeps the value it answers with: the view does not write the present answer over it', () => {
  const L = { id: 'L', title: 'L', steps: [{ id: 'L.a', title: 'A', say: [], complete: () => true,
    blocks: [{ kind: 'link', label: 'Skip', key: 'pick', value: '' }, { kind: 'link', label: 'Back one', key: 'qi', value: 0 }, { kind: 'choice', key: 'pick', options: ['a'] }] }] };
  const area = { step: 0, hist: [], started: true, done: false, doneAt: null, answers: { pick: 'a', qi: 3 } };
  assert.deepEqual(viewStep(L, area, CTX).blocks.map((b) => b.value), ['', 0, 'a']);
});

// From the review of plan 2, 2026-11-25: an address for a step they came through goes back to it, as Back does, however
// the steps are numbered (a loop comes back to a lower number).
test('goto to a step in the history cuts the history there and runs returned(), as Back does', () => {
  const W = { id: 'W', title: 'W', steps: [
    { id: 'W.a', title: 'A', say: [], blocks: [], complete: () => true },
    { id: 'W.b', title: 'B', say: [], blocks: [], complete: () => true, enter: (a) => ({ entered: (a.entered || 0) + 1 }) },
    { id: 'W.c', title: 'C', say: [], blocks: [], complete: () => true, returned: (a) => ({ back: (a.back || 0) + 1 }), next: (a) => (a.back ? DONE : 'W.b') },
  ] };
  const defs = { W };
  const w = (j, action) => reduce(j, { area: 'W', ...action }, defs, 1);
  let j = signedUp();
  for (let i = 0; i < 3; i += 1) j = w(j, { type: 'next' });   // a, b, c, and round to b again
  assert.deepEqual([areaOf(j, 'W').step, areaOf(j, 'W').hist], [1, [0, 1, 2]]);
  j = w(j, { type: 'goto', step: 2 });
  assert.deepEqual([areaOf(j, 'W').step, areaOf(j, 'W').hist, areaOf(j, 'W').answers.back], [2, [0, 1], 1]);
  assert.equal(areaOf(w(j, { type: 'back' }), 'W').step, 1);
  const first = w(signedUp(), { type: 'next' });
  assert.deepEqual(areaOf(w(first, { type: 'goto', step: 0 }), 'W').hist, []);
});

// ---------- screens inside a step (plan 4): the session player moves screen by screen ----------
// A toy area for screens: s.a is a watch screen then a question; s.b picks a few, then (with two or more) the one that
// matters most, on a second screen that only shows then; s.c has one screen and a link back to s.b; s.a's question
// screen also holds a link on to s.c.
const ctx0 = { name: 'Sam', guide: false, areas: {} };
const S = { id: 'sv', title: 'S', steps: [
  { id: 's.a', title: 'A', say: ['one', 'two', 'three'], screens: [{ activity: 'watch', say: [0, 1] }, { activity: 'one', say: [2] }],
    blocks: [{ kind: 'choice', key: 'k', options: ['x', 'y'], screen: 1 }, { kind: 'link', label: 'Skip on', jump: 's.c', screen: 1 }],
    complete: (a) => Boolean(a.k) },
  { id: 's.b', title: 'B', say: ['b'], screens: [{ activity: 'few', done: (a) => (a.list || []).length > 0 }, { activity: 'podium' }],
    blocks: [{ kind: 'chips', key: 'list', options: ['p', 'q', 'r'] },
      { kind: 'chips', key: 'top', single: true, screen: 1, when: (a) => (a.list || []).length > 1, options: (a) => a.list }],
    complete: (a) => (a.list || []).length > 0 && ((a.list || []).length < 2 || Boolean(a.top)) },
  { id: 's.c', title: 'C', say: ['c'], blocks: [{ kind: 'choice', key: 'c', options: ['m'] }, { kind: 'link', label: 'Again', jump: 's.b' }],
    complete: (a) => Boolean(a.c) },
] };
const SD = { sv: S };
const move = (j, action) => reduce(freeze(j), { area: 'sv', ...action }, SD, 5);
const NX = { type: 'next', screens: true }, BK = { type: 'back', screens: true };
const where = (j) => { const a = areaOf(j, 'sv'); return [a.step, a.screen ?? 0]; };
// from the start to s.b's second screen: the question answered, then two picks
const atPodium = () => {
  let j = move(move(newJourney(0), { type: 'start' }), NX);
  j = move(move(j, { type: 'answer', key: 'k', value: 'x' }), NX);
  return move(move(j, { type: 'answer', key: 'list', value: ['p', 'q'] }), NX);
};

test('screensOf: one screen without screens; a screen shows when a block on it shows or it has her lines', () => {
  assert.deepEqual(screensOf(S.steps[0], {}, ctx0), [0, 1]);
  assert.deepEqual(screensOf(S.steps[1], { list: ['p'] }, ctx0), [0]);
  assert.deepEqual(screensOf(S.steps[1], { list: ['p', 'q'] }, ctx0), [0, 1]);
  assert.deepEqual(screensOf(S.steps[2], {}, ctx0), [0]);
  assert.deepEqual(screensOf(T.steps[0], {}, CTX), [0], 'a step with no screens has the one');
});

test('screenDone: a screen before the last needs its own done; the last needs the step complete', () => {
  const step = { id: 'x', say: ['q'], screens: [{ activity: 'one', done: (a) => a.ok === 'yes' }, { activity: 'one' }],
    blocks: [{ kind: 'choice', key: 'ok', options: ['yes', 'no'] }, { kind: 'choice', key: 'd2', options: ['z'], screen: 1 }], complete: (a) => Boolean(a.d2) };
  assert.equal(screenDone(step, 0, { ok: 'no' }, ctx0), false);
  assert.equal(screenDone(step, 0, { ok: 'yes' }, ctx0), true);
  assert.equal(screenDone(step, 1, { ok: 'yes' }, ctx0), false);
  assert.equal(screenDone(step, 1, { ok: 'yes', d2: 'z' }, ctx0), true);
  assert.equal(screenDone(S.steps[0], 0, {}, ctx0), true, 'a screen with no done of its own is done');
});

test('next moves to the next shown screen once its screen is done, then to the next step on its first screen', () => {
  let j = move(newJourney(0), { type: 'start' });
  j = move(j, NX);
  assert.deepEqual(where(j), [0, 1]);
  j = move(move(j, { type: 'answer', key: 'k', value: 'x' }), NX);
  assert.deepEqual(where(j), [1, 0]);
  assert.equal('screen' in areaOf(j, 'sv'), false, 'screen 0 is not kept');
  assert.equal(move(j, NX), j, 'nothing picked: the only shown screen is the last, and the step is not complete');
  j = move(move(j, { type: 'answer', key: 'list', value: ['p', 'q'] }), NX);
  assert.deepEqual(where(j), [1, 1]);
  assert.equal(move(j, NX), j, 'the last screen needs the step complete');
  j = move(move(j, { type: 'answer', key: 'top', value: 'q' }), NX);
  assert.deepEqual(where(j), [2, 0]);
  assert.equal('screen' in areaOf(j, 'sv'), false);
});

test('a hidden later screen is passed over: one pick ends the step on its first screen', () => {
  let j = move(move(move(newJourney(0), { type: 'start' }), NX), { type: 'answer', key: 'k', value: 'x' });
  j = move(move(move(j, NX), { type: 'answer', key: 'list', value: ['p'] }), NX);
  assert.deepEqual(where(j), [2, 0]);
});

test('back goes to the screen before, then to the last shown screen of the step before', () => {
  let j = atPodium();
  assert.deepEqual(where(j), [1, 1]);
  j = move(j, BK);
  assert.deepEqual(where(j), [1, 0]);
  j = move(j, BK);
  assert.deepEqual(where(j), [0, 1], 'the step before opens on its last shown screen');
  j = move(j, BK);
  assert.deepEqual(where(j), [0, 0]);
  assert.equal(move(j, BK), j, 'the very first screen: nowhere to go back to');
});

test('the screen action moves back inside the step only', () => {
  const j = atPodium();
  const first = move(j, { type: 'screen', to: 0 });
  assert.deepEqual(where(first), [1, 0]);
  assert.equal(move(first, { type: 'screen', to: 1 }), first, 'never forward');
  for (const to of [1, 7, -1, '0', 0.5, null]) assert.equal(move(j, { type: 'screen', to }), j, 'refused: ' + to);
});

test('goto opens an earlier step on the screen asked for when it shows there, else on its first', () => {
  let j = move(move(move(newJourney(0), { type: 'start' }), NX), { type: 'answer', key: 'k', value: 'x' });
  j = move(move(move(j, NX), { type: 'answer', key: 'list', value: ['p'] }), NX);
  assert.deepEqual(where(j), [2, 0]);
  const a1 = move(j, { type: 'goto', step: 0, screen: 1 });
  assert.deepEqual(where(a1), [0, 1]);
  const b = move(j, { type: 'goto', step: 1, screen: 1 });
  assert.deepEqual(where(b), [1, 0], 'one pick: s.b has no second screen');
  assert.equal('screen' in areaOf(b, 'sv'), false);
  assert.deepEqual(where(move(j, { type: 'goto', step: 0 })), [0, 0]);
  assert.equal(move(a1, { type: 'goto', step: 0, screen: 0 }), a1, 'the same step: goto leaves it to the screen action');
});

test('screenAt: the saved screen when it shows, else the nearest shown one before it, else the first', () => {
  const area = (screen, list) => ({ step: 1, hist: [0], started: true, done: false, doneAt: null, ...(screen === undefined ? {} : { screen }), answers: { list } });
  assert.equal(screenAt(S.steps[1], area(1, ['p', 'q']), ctx0), 1);
  assert.equal(screenAt(S.steps[1], area(1, ['p']), ctx0), 0, 'the podium no longer shows');
  assert.equal(screenAt(S.steps[1], area(undefined, ['p', 'q']), ctx0), 0);
  assert.equal(screenAt(S.steps[1], area(5, ['p', 'q']), ctx0), 1);
});

test('restart and jump open the first shown screen of the step they open', () => {
  const restarted = move(atPodium(), { type: 'restart' });
  assert.deepEqual(where(restarted), [0, 0]);
  assert.equal('screen' in areaOf(restarted, 'sv'), false);
  const onQuestion = move(move(newJourney(0), { type: 'start' }), NX);
  assert.deepEqual(where(onQuestion), [0, 1]);
  const jumped = move(onQuestion, { type: 'jump', to: 's.c' });
  assert.deepEqual(where(jumped), [2, 0], 'the link on s.a’s question screen');
  assert.equal('screen' in areaOf(jumped, 'sv'), false);
});

test('without screens: true, next and back move a step at a time, as the step screen needs', () => {
  let j = move(move(newJourney(0), { type: 'start' }), { type: 'answer', key: 'k', value: 'x' });
  j = move(j, { type: 'next' });
  assert.deepEqual(where(j), [1, 0], 'from s.a’s first screen straight to s.b');
  j = move(j, { type: 'answer', key: 'list', value: ['p', 'q'] });
  assert.equal(move(j, { type: 'next' }), j, 'the step is not complete without the one that matters most');
  j = move(move(j, { type: 'answer', key: 'top', value: 'p' }), { type: 'next' });
  assert.deepEqual(where(j), [2, 0]);
  j = move(j, { type: 'back' });
  assert.deepEqual(where(j), [1, 0], 'back by step opens the step on its first screen');
  assert.equal('screen' in areaOf(move(atPodium(), { type: 'back' }), 'sv'), false, 'back by step from a second screen leaves no screen behind');
});

test('a plain area never gets a screen', () => {
  const j = run(signedUp(), { type: 'start', area: 'T' }, ans('pick', 'y'), { ...NEXT, screens: true }, NEXT, { ...BACK, screens: true }, BACK);
  assert.equal('screen' in areaOf(j, 'T'), false);
  assert.equal(areaOf(j, 'T').step, 0);
});

test('next by screen waits for a screen’s own done even when the screen after it already shows', () => {
  const U = { id: 'u', title: 'U', steps: [
    { id: 'u.a', title: 'A', say: ['q'], screens: [{ activity: 'one', done: (a) => a.ok === 'yes' }, { activity: 'one' }],
      blocks: [{ kind: 'choice', key: 'ok', options: ['yes', 'no'] }, { kind: 'choice', key: 'd2', options: ['z'], screen: 1 }], complete: (a) => Boolean(a.d2) },
    { id: 'u.b', title: 'B', say: [], blocks: [], complete: () => true },
  ] };
  const go = (j, action) => reduce(freeze(j), { area: 'u', ...action }, { u: U }, 5);
  const no = go(go(newJourney(0), { type: 'start' }), { type: 'answer', key: 'ok', value: 'no' });
  assert.equal(go(no, NX), no, 'not done: stays on the first screen');
  const yes = go(go(no, { type: 'answer', key: 'ok', value: 'yes' }), NX);
  assert.equal(areaOf(yes, 'u').screen, 1);
});
