// What the session player learnt for Values and Goals (plan 5): part of a line on a screen, an opening screen with no
// blocks, a look worked out from the answers, and a clip named by a screen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newJourney, areaOf, reduce, contextOf } from '../../journey/engine.mjs';
import { viewScreen, ACTIVITY_NAMES } from '../../journey/session.mjs';

const Q = 'Do you know?';
const def = {
  id: 'zz', title: 'Made up',
  steps: [
    { id: 'zz.a', title: 'First', time: '', say: ['One line.', 'It is so. ' + Q],
      screens: [
        { activity: 'watch', say: [0, { line: 1, before: Q }], clip: 'zz', look: (a, ctx) => ({ art: 'runway', name: ctx.name, pick: a.pick || '' }) },
        { activity: 'one', say: [{ line: 1, from: Q }] },
      ],
      blocks: [{ kind: 'choice', key: 'pick', screen: 1, options: ['Yes', 'No'] }],
      complete: (a) => Boolean(a.pick) },
    { id: 'zz.b', title: 'Second', time: '', say: ['Now the rest.'],
      screens: [{ activity: 'watch', open: true }, { activity: 'few', say: [0] }],
      blocks: [{ kind: 'chips', key: 'more', screen: 1, options: ['x', 'y'] }],
      complete: () => true },
  ],
  sessions: [{ id: 's1', title: 'Part one', minutes: 5, leave: 'a thing', steps: ['zz.a'] }, { id: 's2', title: 'Part two', minutes: 6, leave: 'another thing', steps: ['zz.b'] }],
};
const DEFS = { zz: def };
const start = () => reduce(reduce(newJourney(0), { type: 'profile', name: 'Sam', age: '18 to 25' }, DEFS, 1), { type: 'start', area: 'zz' }, DEFS, 1);
const view = (j) => viewScreen(def, areaOf(j, 'zz'), contextOf(j, 2));
const next = (j) => reduce(j, { type: 'next', area: 'zz', screens: true }, DEFS, 3);
const answer = (j, key, value) => reduce(j, { type: 'answer', area: 'zz', key, value }, DEFS, 3);

test('a screen may show a line up to her question, and the next screen the question alone', () => {
  const j = start();
  assert.deepEqual(view(j).say, ['One line.', 'It is so.']);
  assert.deepEqual(view(next(j)).say, [Q]);
});

test('a part that is not in the line: "before" gives the whole line, "from" gives nothing', () => {
  const odd = { ...def, steps: [{ ...def.steps[0], screens: [{ activity: 'watch', say: [{ line: 1, before: 'not there' }, { line: 0, from: 'not there' }] }, def.steps[0].screens[1]] }, def.steps[1]] };
  const j = start();
  assert.deepEqual(viewScreen(odd, areaOf(j, 'zz'), contextOf(j, 2)).say, ['It is so. ' + Q]);
});

test('a look may be worked out from the answers and the person; a screen names its clip', () => {
  const j = start();
  assert.deepEqual(view(j).look, { art: 'runway', name: 'Sam', pick: '' });
  assert.equal(view(j).clip, 'zz');
  assert.equal(view(next(j)).clip, null);
  assert.equal(view(next(j)).look, null);
});

test('an open screen shows with no blocks and no lines: the second session opens on it, with Later', () => {
  let j = next(answer(next(start()), 'pick', 'Yes'));
  const v = view(j);
  assert.deepEqual([v.stepId, v.screen, v.activity, v.opening], ['zz.b', 0, 'watch', true]);
  assert.deepEqual(v.say, []);
  assert.equal(v.session.title, 'Part two');
  assert.equal(v.canNext, true);
  j = next(j);
  assert.deepEqual([view(j).screen, view(j).activity, view(j).say], [1, 'few', ['Now the rest.']]);
});

test('the player knows the four new activities', () => {
  for (const name of ['deck', 'pair', 'seats', 'dial']) assert.ok(ACTIVITY_NAMES.includes(name), name);
});

// "Read this to me" on the screens Values and Goals brought: her lists with what each means, and their top three.
import { speechOf } from '../../journey/session.mjs';
test('speechOf reads a list to pick from with what each one means, ideas to tap, and the three places as they stand', () => {
  const said = speechOf({ title: 'T', say: ['Line.'], blocks: [
    { kind: 'picks', summary: 'People', options: ['Love', 'Loyalty'], desc: { Love: 'Deep care' } },
    { kind: 'select', label: '1.', value: 'Love', options: ['Love', 'Loyalty'] },
    { kind: 'suggest', options: ['to show up'] },
    { kind: 'link', label: 'Too hard to choose, skip this one' },
  ] });
  assert.equal(said, 'T\nLine.\nPeople\nLove\nDeep care\nLoyalty\n1. Love\nto show up\nToo hard to choose, skip this one');
});

// Seen in the browser (plan 6): "Why I’m asking" stood above the heading of a session's opening screen.
test('her why shows on the first screen that asks something, never on a session’s opening screen', () => {
  const withWhy = { ...def, steps: [def.steps[0], { ...def.steps[1], why: 'Because it helps.' }] };
  let j = next(answer(next(start()), 'pick', 'Yes'));
  const at = (journey) => viewScreen(withWhy, areaOf(journey, 'zz'), contextOf(journey, 2));
  assert.deepEqual([at(j).screen, at(j).opening, at(j).why], [0, true, null]);
  j = next(j);
  assert.deepEqual([at(j).screen, at(j).why], [1, 'Because it helps.']);
  const plain = { ...def, steps: [{ ...def.steps[0], why: 'Because.' }, def.steps[1]] };
  assert.equal(viewScreen(plain, areaOf(start(), 'zz'), contextOf(start(), 2)).why, 'Because.', 'a first screen that is not marked open keeps it');
});
