# Journey pilot: the session player, with Purpose as a session (plan 4)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Purpose becomes one guided session, "Your why", drawn in Look C by a new session player: a text-only start
screen, one activity per screen, a segmented progress bar and an Earned screen, ready to be tried by her and five young
people.

**Architecture:** Her Purpose steps stay as they are. The area definition gains `sessions`, each step gains `screens`
(one activity per screen), and a block that belongs on a later screen gains `screen: n`. The engine learns where a
person is inside a step (`area.screen`) and moves screen by screen. A session player (`journey/screens/session.mjs`)
draws the current screen with its activity file. Every other area keeps today's step screen. Look C comes to the map
page through `data-look="c"`, which redefines the shell's tokens.

**Tech Stack:** Node 22 ES modules, no framework; the DOM built with `journey/dom.mjs` only; `node:test` with the fake
DOM (`server/test/helpers/fake-dom.mjs`); static pages built by `node tools/build-site.mjs`.

**Spec:** `docs/superpowers/specs/2026-11-26-journey-sessions-design.md` (approved 2026-11-26; Look C chosen
2026-11-27, commit ff2fb73). It amends `docs/superpowers/specs/2026-11-25-journey-design.md`. Look references:
the design canvas https://claude.ai/artifact/AErwXz91sifv83cNWEpotJ (pages "Three looks" and "Look C in motion") and
the clickable Look C session https://claude.ai/artifact/NmsXAoEn5nV7kJsv5pgP5b.

## Global Constraints

- Her steps and words stay, character for character. Changing one of her lines needs an entry in
  `journey/wording-changes.json`; a line we add beside hers gets one too (`"was": ""`). New entries carry
  `"date": "2026-11-27"` and `"agreedBy": "owner (sessions design approved 2026-11-26); pending the author"`.
- The pilot is text only: no clips, pictures or icons. "Read it instead stands in for the clip" (spec section 15).
- Purpose: one session, "Your why", about 12 minutes. "You'll leave with: your purpose in one sentence."
- One task per screen. Every gesture has buttons (WCAG 2.2: 2.5.1 and 2.5.7). Targets at least 44 px. Text contrast at
  least 4.5 to 1. Motion stops under `prefers-reduced-motion`.
- Look C: white `#FFFFFF`, ink `#16133A`, ultramarine `#2B3BFF`, mist `#E9EBFF`, highlighter `#FFE45E`, graphite
  `#4A4A68`; lines `#C9CCE8` and `#E3E5F5`; on blue, soft text `#E3E6FF`. One family: Bricolage Grotesque, from
  `https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,400..800&display=swap`. No all-caps
  labels.
- Anti-goals stand: no streaks, points, levels, leaderboards, "you're behind" or fake urgency.
- No AI drafts, "Say it out loud" or live call in the pilot (order of work steps 7 and 8). `ai` blocks stay hidden:
  `ctx.guide` is false.
- Ask for support is in the corner of every session screen; × leaves and keeps everything; leaving mid-session saves
  the screen, and "Carry on" opens it again.
- Saved data: answers do not change. An area may also carry `screen`, kept only while it is above 0. The storage key
  stays `eluvo-journey-v1`.
- Code: DOM methods only (`el`, `fill`, `svg`), classes start `jr-` (journey) or `app-` (shell), no inline styles or
  handlers, no `console.log`, files under 800 lines, state never changed in place (the engine returns new objects, and
  the same object when nothing changed).
- Every new `journey/**/*.mjs` file is added to `SHELL` in `sw.js` in the same commit, and `sw.js` goes into every
  commit that changes a shell file (`tools/build-site.mjs` restamps its VERSION). Without the first, the test "the
  service worker keeps module files…" fails.
- Before each commit: `node tools/build-site.mjs && node --test server/test/*.test.mjs` passes in full. Commit messages
  are conventional (`feat:`, `test:`…) with no attribution lines. Never push.

## Review Focus

1. A journey saved before this version, part way through Purpose (no `screen` on the area), opens at that step's first
   screen with every answer kept.
2. A saved screen that no longer shows (its answers were changed in another tab) opens the nearest shown screen before
   it. Never a blank screen, never the map.
3. The phone's Back button from a step's first screen lands on the step before's last screen (`#/pp/2/2`), and an
   address ahead of where they are is pulled back to their screen. No screen can be skipped by address.
4. A second tap within 400 ms of a new screen being drawn does nothing, on sub-screens as well as on steps.
5. "Read this to me" stops when the screen changes, when they leave, and when the page draws another route.

Each has its test in the owning task: 1 and 5 in Task 11, 2 in Tasks 1 and 11, 3 in Tasks 3 and 11, 4 in Tasks 6 and 11.

## Files

| File | Responsibility |
|---|---|
| `journey/engine.mjs` (modify) | Screens inside a step: `screensOf`, `screenDone`, `screenAt`; `next`, `back`, `goto`, `screen`, `restart`, `jump` move by screen |
| `journey/store.mjs` (modify) | A saved area may carry `screen` |
| `journey/content/purpose.mjs` (modify) | `sessions`, each step's `screens`, `screen: 1` on later-screen blocks |
| `journey/session.mjs` (create) | Pure: `ACTIVITY_NAMES`, `sessionOf`, `viewScreen`, `speechOf`, `cardOf` |
| `journey/route.mjs` (modify) | `#/pp/3/2` addresses; `settle` clamps the screen |
| `journey/screens/sync.mjs` (create) | Block syncing taken out of `step.mjs`, shared by the step screen and the activities |
| `journey/screens/step.mjs` (modify) | Uses `sync.mjs`; behaviour unchanged |
| `index.html`, `app.css`, `journey.css` (modify) | Look C on the map page |
| `journey/screens/session.mjs` (create) | The session frame: ×, read aloud, support, parts, head, why, activity, Back and Next |
| `journey/activities/index.mjs` (create) | `ACTIVITIES`: name → `{ draw, ownHead }` |
| `journey/activities/{watch,one,few,podium,reveal,build,commit}.mjs` (create) | One screen pattern each |
| `journey/screens/drawer.mjs` (create) | A sheet that rises from the bottom (Help me word it) |
| `journey/screens/earned.mjs` (create) | The end of a session: what they made, where it goes, what is next |
| `journey/card.mjs` (create) | Pure layout of the purpose card image |
| `journey/screens/map.mjs` (modify) | The next-session card; "Your why, in your words" |
| `journey/page.mjs`, `journey/main.mjs` (modify) | Session routes and actions; speech and image in the browser |
| `sw.js` (modify) | New files in `SHELL` |

---

### Task 1: The engine moves screen by screen

**Files:**
- Modify: `journey/engine.mjs`
- Modify: `journey/store.mjs`
- Test: `server/test/journey-engine.test.mjs`, `server/test/journey-store.test.mjs`

**Interfaces:**
- Produces:
  - `screensOf(step, answers, ctx) -> number[]`: the screen numbers shown for these answers, ascending. A step without
    `screens` gives `[0]`. Screen n shows when a shown block has `(b.screen ?? 0) === n`, or when `step.screens[n].say`
    is a non-empty list.
  - `screenDone(step, n, answers, ctx) -> boolean`: on the last shown screen, `step.complete(answers, ctx)`; on any
    other, `step.screens[n].done ? Boolean(done(answers, ctx)) : true`.
  - `screenAt(step, area, ctx) -> number`: `area.screen ?? 0` when shown; else the largest shown screen below it; else
    the first shown.
  - `area.screen`: an integer kept only while above 0. `areaOf` copies it only when the saved area has it, so a fresh
    area still deep-equals `{ step: 0, hist: [], started: false, done: false, doneAt: null, answers: {} }`.
  - `reduce` actions:
    - `next`: when `screenAt` is not the last shown screen, move to the next shown screen if `screenDone`, else
      unchanged (same object). On the last shown screen, as today; the step opened gets its first shown screen.
    - `back`: when `screenAt` is above the first shown screen, move to the shown screen before it (no step change, no
      `returned` hook). Otherwise as today, and the step returned to opens on its last shown screen.
    - `screen` `{ area, to }`: only to a shown screen lower than `screenAt`; anything else unchanged.
    - `goto` `{ area, step, screen? }`: as today; the step opened gets `screen` when it is shown there, else its first
      shown screen. When `step === area.step`, unchanged (moving back inside a step is `screen`'s job).
    - `restart`, `jump`: the step opened gets its first shown screen.
- Consumes: nothing new.

- [ ] **Step 1: Write the failing tests** (add to `journey-engine.test.mjs`)

```js
const ctx0 = { name: 'Sam', guide: false, areas: {} };
const S = { id: 'sv', title: 'S', steps: [
  { id: 's.a', title: 'A', say: ['one', 'two', 'three'], screens: [{ activity: 'watch', say: [0, 1] }, { activity: 'one', say: [2] }],
    blocks: [{ kind: 'choice', key: 'k', options: ['x', 'y'], screen: 1 }], complete: (a) => Boolean(a.k) },
  { id: 's.b', title: 'B', say: ['b'], screens: [{ activity: 'few', done: (a) => (a.list || []).length > 0 }, { activity: 'podium' }],
    blocks: [{ kind: 'chips', key: 'list', options: ['p', 'q', 'r'] },
      { kind: 'chips', key: 'top', single: true, screen: 1, when: (a) => (a.list || []).length > 1, options: (a) => a.list }],
    complete: (a) => (a.list || []).length > 0 && ((a.list || []).length < 2 || Boolean(a.top)) },
  { id: 's.c', title: 'C', say: ['c'], blocks: [{ kind: 'choice', key: 'c', options: ['m'] }], complete: (a) => Boolean(a.c) },
] };
const SD = { sv: S };
const move = (j, action) => reduce(j, { area: 'sv', ...action }, SD, 5);

test('screensOf: one screen without screens; a screen shows when a block on it shows or it has her lines', () => {
  assert.deepEqual(screensOf(S.steps[0], {}, ctx0), [0, 1]);
  assert.deepEqual(screensOf(S.steps[1], { list: ['p'] }, ctx0), [0]);
  assert.deepEqual(screensOf(S.steps[1], { list: ['p', 'q'] }, ctx0), [0, 1]);
  assert.deepEqual(screensOf(S.steps[2], {}, ctx0), [0]);
});

test('next moves to the next shown screen once its screen is done, then to the next step on its first screen', () => {
  let j = move(newJourney(0), { type: 'start' });
  j = move(j, { type: 'next' });
  assert.equal(areaOf(j, 'sv').step, 0); assert.equal(areaOf(j, 'sv').screen, 1);
  j = move(move(j, { type: 'answer', key: 'k', value: 'x' }), { type: 'next' });
  assert.equal(areaOf(j, 'sv').step, 1); assert.equal('screen' in areaOf(j, 'sv'), false);
  assert.equal(move(j, { type: 'next' }), j, 'nothing picked: the only shown screen is the last, and the step is not complete');
  j = move(move(j, { type: 'answer', key: 'list', value: ['p', 'q'] }), { type: 'next' });
  assert.equal(areaOf(j, 'sv').screen, 1);
  assert.equal(move(j, { type: 'next' }), j, 'the last screen needs the step complete');
  j = move(move(j, { type: 'answer', key: 'top', value: 'q' }), { type: 'next' });
  assert.equal(areaOf(j, 'sv').step, 2); assert.equal('screen' in areaOf(j, 'sv'), false);
});

test('a hidden later screen is passed over: one pick ends the step on its first screen', () => {
  let j = move(move(move(newJourney(0), { type: 'start' }), { type: 'next' }), { type: 'answer', key: 'k', value: 'x' });
  j = move(move(move(j, { type: 'next' }), { type: 'answer', key: 'list', value: ['p'] }), { type: 'next' });
  assert.equal(areaOf(j, 'sv').step, 2);
});

test('back goes to the screen before, then to the last shown screen of the step before', () => {
  // at s.b screen 1 (two picks)
  // back -> s.b screen 0; back -> s.a screen 1; back -> s.a screen 0; back at the very first screen -> unchanged
});

test('the screen action moves back inside the step only', () => {
  // at s.b screen 1: { type: 'screen', to: 0 } -> screen 0; then { to: 1 } (forward) -> same object; { to: 7 } -> same object
});

test('goto opens an earlier step on the screen asked for when it shows there, else on its first', () => {
  // from s.c: goto { step: 0, screen: 1 } -> s.a screen 1; goto { step: 1, screen: 1 } with one pick -> s.b, no screen
});

test('screenAt: a saved screen that no longer shows gives the nearest shown one before it', () => {
  const area = { step: 1, hist: [0], started: true, done: false, doneAt: null, screen: 1, answers: { list: ['p'] } };
  assert.equal(screenAt(S.steps[1], area, ctx0), 0);
});

test('restart and jump open the first shown screen; a plain area never gets a screen', () => {
  // restart from s.b screen 1 -> step 0, no `screen` key; the existing three-step plain fixture: next/back never add one
});
```

Write out the four bodies left as comments with the same `move` helper and explicit `assert.equal` on `step` and
`screen` after each move.

Add to `journey-store.test.mjs`:

```js
test('a saved area may carry a screen from 0 to 99; anything else there makes the saved journey unreadable', () => {
  // saved { ...area, screen: 2 } loads as saved; screen: -1, 1.5, '1' and 100 each give a new journey and keep KEY.bad
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `node --test server/test/journey-engine.test.mjs server/test/journey-store.test.mjs`
Expected: FAIL: `screensOf is not a function` (import), and the store test fails on the accepted case.

- [ ] **Step 3: Implement in `journey/engine.mjs` and `journey/store.mjs`**

`screensOf`, `screenDone`, `screenAt` as specified, all using the existing `shownBlocks`. Keep `screen` with a small
helper `atScreen(area, n)` that returns the area without `screen` when n is 0 and with it otherwise; `opened`,
`back`, `goto`, `restart` and the new `screen` branch go through it. `validArea` accepts `screen` absent, or an integer
from 0 to 99.

- [ ] **Step 4: Run them to see them pass, then the whole suite**

Run: `node --test server/test/journey-engine.test.mjs server/test/journey-store.test.mjs`
Expected: PASS. Then `node --test server/test/*.test.mjs`: every earlier test still passes (areas without `screens`
behave as before).

- [ ] **Step 5: Commit**

```bash
git add journey/engine.mjs journey/store.mjs sw.js server/test/journey-engine.test.mjs server/test/journey-store.test.mjs
git commit -m "feat: the engine knows the screens inside a step and moves through them"
```

---

### Task 2: Purpose as a session, and the screen view

**Files:**
- Modify: `journey/content/purpose.mjs`
- Create: `journey/session.mjs`
- Modify: `sw.js` (SHELL: `journey/session.mjs`)
- Test: `server/test/journey-purpose.test.mjs`, create `server/test/journey-session.test.mjs`

**Interfaces:**
- Consumes: Task 1's `screensOf`, `screenDone`, `screenAt`, plus `viewStep`, `areaOf`, `contextOf`.
- Produces:
  - `purpose.sessions = [{ id: 'why', title: 'Your why', minutes: 12, leave: 'your purpose in one sentence', steps: [the nine ids in order] }]`
  - `ACTIVITY_NAMES = ['watch', 'one', 'few', 'podium', 'reveal', 'build', 'commit']` (frozen)
  - `sessionOf(def, stepId) -> { id, title, minutes, leave, part, parts, holds } | null`: `part` is the step's place in
    the session counted from 1, `parts` the number of steps, `holds` the session's step titles in order.
  - `viewScreen(def, area, ctx) -> ScreenView`, where ScreenView is
    `{ areaId, areaTitle, stepId, index, title, time, say, why, blocks, canNext, nextLabel, screen, first, last, opening, activity, session }`:
    - `screen` is `screenAt`; `first` and `last` say whether it is the first or last shown screen of the step;
      `opening` is `first` on the session's first step.
    - `say`: the lines `step.screens[screen].say` names. When no screen of the step names lines, all of her lines go on
      the first shown screen and none on the others.
    - `blocks`: `viewStep`'s blocks with `(b.screen ?? 0) === screen`.
    - `why`: her why on the first shown screen, else `null`.
    - `canNext`: `screenDone`. `nextLabel`: the screen's `nextLabel` when it has one; on the last screen of the area's
      last step, `'Finish'`; otherwise `'Next'`.
    - `activity`: `step.screens[screen].activity` (`null` for a step without `screens`).
  - `speechOf(view) -> string`: lines joined with `'\n'`: the title (unless `opening`, which reads the session title),
    her lines, each `label` and `info` block's text, then each option's label of `choice` and `chips` blocks, in order.
  - `cardOf(def, area) -> { kicker, title, line, button } | null` for the home card (Task 12): `null` without
    `sessions` or when the area is done. Not started: `{ kicker: 'Purpose', title: 'Your why', line: 'About 12 minutes. You’ll leave with your purpose in one sentence.', button: 'Start' }`.
    Started: the same with `line: 'Carry on where you left off. Your answers are kept.'` and `button: 'Carry on'`.

Purpose's screens (her block order unchanged; `screen: 1` added where marked):

| Step | `screens` | Blocks on screen 1 |
|---|---|---|
| `pp.know` | `[{ activity: 'watch', say: [0, 1], nextLabel: 'Start' }, { activity: 'one', say: [2] }]` | all three |
| `pp.reasons` | `[{ activity: 'few', done: (a) => (a.reasons \|\| []).length > 0 }, { activity: 'podium' }]` | the label, `top` |
| `pp.energy` | `[{ activity: 'few', done: (a) => (a.energy \|\| []).length > 0 }, { activity: 'few' }]` | the label, `drains` |
| `pp.help`, `pp.comefor` | `[{ activity: 'few' }]` | none |
| `pp.noticing` | `[{ activity: 'reveal' }]` | none |
| `pp.sentence` | `[{ activity: 'build', done: (a) => Boolean(custom(a) \|\| (a.doWhat && a.why)) }, { activity: 'one' }]` | "Read it back…", `tests` |
| `pp.spoke` | `[{ activity: 'one' }]` | none |
| `pp.test` | `[{ activity: 'commit' }]` | none |

- [ ] **Step 1: Write the failing tests**

In `journey-purpose.test.mjs`:

```js
import { ACTIVITY_NAMES } from '../../journey/session.mjs';
test('every Purpose block sits on a screen its step declares, and every screen names an activity the player draws', () => {
  for (const step of purpose.steps) {
    assert.ok(Array.isArray(step.screens) && step.screens.length, step.id);
    for (const s of step.screens) assert.ok(ACTIVITY_NAMES.includes(s.activity), step.id);
    for (const b of step.blocks) assert.ok((b.screen ?? 0) < step.screens.length, step.id + ' ' + b.kind);
  }
});
test('Purpose is one session, Your why, about 12 minutes, holding her nine steps in order', () => {
  assert.deepEqual(purpose.sessions, [{ id: 'why', title: 'Your why', minutes: 12, leave: 'your purpose in one sentence', steps: purpose.steps.map((s) => s.id) }]);
});
```

The existing fixture tests (`pp.sam.txt`, `pp.notsure.txt`) stay as they are and must still pass: her wording did not move.

In the new `journey-session.test.mjs`, a `sessionWalk(answers)` helper giving `{ j, seen, views }`: start `pp`; until
the area is done (at most 40 turns), answer every shown block's key that `answers` has, then keep `viewScreen` in
`views` and `stepId + '/' + screen + '/' + activity` in `seen`, then `next`. Task 13 draws `views`. Tests:

```js
test('Sam goes through the session screen by screen', () => {
  const { seen, j } = sessionWalk(SAM);
  assert.deepEqual(seen, ['pp.know/0/watch', 'pp.know/1/one', 'pp.reasons/0/few', 'pp.reasons/1/podium', 'pp.energy/0/few',
    'pp.energy/1/few', 'pp.help/0/few', 'pp.comefor/0/few', 'pp.noticing/0/reveal', 'pp.sentence/0/build', 'pp.sentence/1/one',
    'pp.spoke/0/one', 'pp.test/0/commit']);
  assert.equal(areaOf(j, 'pp').answers.sentence, 'To help customers in a busy cafe, so that I can pay my own way.');
});
test('not sure of any reason passes over the podium', () => { /* NOT_SURE: no 'pp.reasons/1/podium' in seen */ });
test('Not really on the reveal goes back to the reasons screen', () => { /* after noticing 'Not really' + next: stepId pp.reasons, screen 0 */ });
test('the opening screen carries the session and her two opening lines; the next has her question and the choice', () => {
  // screen 0: opening true, activity 'watch', blocks [], nextLabel 'Start', say = her first two pp.know lines,
  //   session deepEquals { id: 'why', title: 'Your why', minutes: 12, leave: 'your purpose in one sentence', part: 1, parts: 9, holds: [her nine titles] }
  // screen 1: say ['Do you already know why you want to work?'], blocks.map(b => b.kind) ['choice']
});
test('her why is on the first screen of a step only', () => { /* pp.reasons screen 0 why = her line; screen 1 why null */ });
test('the last screen of the last step says Finish', () => { /* pp.test: nextLabel 'Finish' */ });
test('speechOf reads the title, her lines and the options', () => {
  // pp.know screen 1 for no answers:
  // 'Your why\nDo you already know why you want to work?\nYes, I know it\nI have a rough idea\nNot yet\nWhat does that mean?'
});
test('cardOf: Start before Purpose begins, Carry on once it has, nothing once it is done', () => { /* the three cases above */ });
```

- [ ] **Step 2: Run them to see them fail**

Run: `node --test server/test/journey-purpose.test.mjs server/test/journey-session.test.mjs`
Expected: FAIL: `journey/session.mjs` not found.

- [ ] **Step 3: Implement**

Add `sessions`, `screens` and the `screen: 1` marks to `purpose.mjs` without changing any text. Write
`journey/session.mjs`. Add `journey/session.mjs` to `SHELL` in `sw.js`.

- [ ] **Step 4: Run them to see them pass, then the whole suite**

Run: `node --test server/test/journey-purpose.test.mjs server/test/journey-session.test.mjs`, then
`node tools/build-site.mjs && node --test server/test/*.test.mjs`
Expected: PASS, including `pp.sam.txt` and `pp.notsure.txt` unchanged.

- [ ] **Step 5: Commit**

```bash
git add journey/content/purpose.mjs journey/session.mjs sw.js server/test/journey-purpose.test.mjs server/test/journey-session.test.mjs
git commit -m "feat: Purpose is one session, Your why, with an activity on every screen"
```

---

### Task 3: Addresses for screens

**Files:**
- Modify: `journey/route.mjs`
- Test: `server/test/journey-route.test.mjs`

**Interfaces:**
- Consumes: `screensOf`, `screenAt` (Task 1), `contextOf`.
- Produces:
  - `parseRoute('#/pp/3/2')` → `{ name: 'step', area: 'pp', step: 2, screen: 1 }`. `'#/pp/3'` → `{ name: 'step', area: 'pp', step: 2, screen: null }`.
    `'#/pp'` → `{ name: 'step', area: 'pp', step: null, screen: null }`. A third part that is not 1 to 99, or one after
    `done` or a tab, gives home.
  - `formatRoute`: `'#/pp/3/2'` for `screen: 1`; no screen part for `0`, `null` or undefined.
  - `settle(route, journey, defs, now = 0)`: for an area with `sessions`, a step route gets a `screen`. With no step
    asked: their step and `screenAt`. With a step asked: the screen asked, or the first shown when none was; then
    pulled down to the largest shown screen at or below the limit. The limit is `screenAt` on their own step while the
    area is not done, and the step's last shown screen otherwise. For other areas the result is as today, with no
    `screen` key.

- [ ] **Step 1: Write the failing tests**

```js
test('a screen part in the address: parsed, written back, and nonsense goes home', () => {
  assert.deepEqual(parseRoute('#/pp/3/2'), { name: 'step', area: 'pp', step: 2, screen: 1 });
  assert.deepEqual(parseRoute('#/pp/3'), { name: 'step', area: 'pp', step: 2, screen: null });
  for (const bad of ['#/pp/3/0', '#/pp/3/x', '#/pp/done/2', '#/rm/tracker/2', '#/pp/3/2/1']) assert.deepEqual(parseRoute(bad), { name: 'home' }, bad);
  assert.equal(formatRoute({ name: 'step', area: 'pp', step: 2, screen: 1 }), '#/pp/3/2');
  assert.equal(formatRoute({ name: 'step', area: 'pp', step: 2, screen: 0 }), '#/pp/3');
});
test('settle: Purpose opens where they are, to the screen', () => {
  // Sam at pp.reasons screen 1: from the start, next; know answered, next; two reasons picked, next:
  // { step: null } -> { name: 'step', area: 'pp', step: 1, screen: 1 }
  // '#/pp/2/2' -> screen 1; '#/pp/2' -> screen 0; '#/pp/2/3' -> screen 1 (pulled back to theirs)
  // '#/pp/1/2' -> { step: 0, screen: 1 }; '#/pp/1/9' -> { step: 0, screen: 1 }
});
test('settle: a screen that does not show for their answers gives the shown one below it', () => {
  // one reason picked, at pp.reasons: '#/pp/2/2' -> { step: 1, screen: 0 }
});
test('settle: an area without sessions takes no screen', () => {
  // '#/vl/1/2' -> { name: 'step', area: 'vl', step: 0 }  (no screen key)
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `node --test server/test/journey-route.test.mjs`
Expected: FAIL on the first new test (`'#/pp/3/2'` parses as home today).

- [ ] **Step 3: Implement in `journey/route.mjs`**

Allow three parts when the third matches `/^[1-9][0-9]?$/` and the second is a step number. `settle` builds its context
with `contextOf(journey, now)`.

- [ ] **Step 4: Run them to see them pass**

Run: `node --test server/test/journey-route.test.mjs`
Expected: PASS, with the earlier route tests unchanged.

- [ ] **Step 5: Commit**

```bash
git add journey/route.mjs sw.js server/test/journey-route.test.mjs
git commit -m "feat: an address names the screen inside a step, and settle keeps it to one they may see"
```

---

### Task 4: Block syncing shared by the step screen and the activities

**Files:**
- Create: `journey/screens/sync.mjs`
- Modify: `journey/screens/step.mjs`, `sw.js` (SHELL)
- Test: `server/test/journey-screens.test.mjs`

**Interfaces:**
- Produces:
  - `SETTLE_MS = 400`
  - `blockSyncer(doc, body, { answer, hooks, now }) -> { sync(blocks, first), focusKey(key, at) }`: what `drawStep`'s
    `blocks()`, `takesOver()`, `answerer()` and the `TAPPED` rule do today, moved as they are. `sync` keeps a block's
    node while its id stays (`idOf` moves too), takes out blocks that are gone, puts new ones in place, and moves focus
    as today. `hooks` reach the blocks with `focusKey` and `jump` added, as in `drawStep`.
- Consumes: `drawBlock`, `firstControl`, `holds`.

- [ ] **Step 1: Write the failing test**

```js
import { blockSyncer } from '../../journey/screens/sync.mjs';
test('sync: a kept block keeps its node; a new one goes in at its place; a gone one is taken out', () => {
  // body = doc.createElement('div'); s = blockSyncer(doc, body, { answer: () => {}, hooks: {}, now: () => 0 })
  // s.sync([label A, choice k], true); remember the choice node; s.sync([label A, info B, choice k], false)
  // -> body.childNodes are [A, B, the same choice node]; s.sync([choice k]) -> one child, the same node
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `node --test server/test/journey-screens.test.mjs`
Expected: FAIL: `journey/screens/sync.mjs` not found.

- [ ] **Step 3: Move the code**

Move the code into `sync.mjs` with no behaviour change, make `drawStep` use it, and add the file to `SHELL`.

- [ ] **Step 4: Run the screens tests and the whole suite**

Run: `node --test server/test/journey-screens.test.mjs`, then the whole suite.
Expected: PASS, and every `step:` test as before.

- [ ] **Step 5: Commit**

```bash
git add journey/screens/sync.mjs journey/screens/step.mjs sw.js server/test/journey-screens.test.mjs
git commit -m "refactor: block syncing has its own file, shared by the step screen and the activities"
```

---

### Task 5: Look C on the map page

**Files:**
- Modify: `index.html`, `app.css`, `journey.css`
- Test: `server/test/app-shell.test.mjs`, `server/test/journey-screens.test.mjs`

**Interfaces:**
- Produces:
  - `index.html`: `<body class="app" data-page="home" data-title="My map" data-look="c">`, and the font link
    `https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,400..800&display=swap` in place of
    Outfit and Figtree. The other pages are not touched: they keep the plum look until they are redrawn.
  - `app.css`: one block `body.app[data-look="c"]` that sets `--app-plum:#2B3BFF; --app-ink:#16133A;
    --app-gold:#FFE45E; --app-amber:#2B3BFF; --app-cream:#FFFFFF; --app-slate:#4A4A68; --app-line:#E3E5F5;
    --app-tint:#E9EBFF; --app-lilac:#C9CCE8;` and both font tokens to `"Bricolage Grotesque","Segoe UI",Helvetica,Arial,sans-serif`.
    Under the same selector: a white top bar with a bottom line, the logo's middle bar ultramarine (CSS `fill` on the
    SVG's second `rect`), and the current tab in ultramarine with a 3 px top line. `--app-c-soft:#E3E6FF` is added for
    soft text on blue.
  - `journey.css`, scoped under `[data-look="c"]`: `.jr-eyebrow` in sentence case (no `text-transform`, no
    letter-spacing, 15 px, weight 700, `var(--app-plum)`); `.jr-title` 30 px, weight 800, letter-spacing -0.03em;
    `.app-btn-gold` drawn as the primary button (ultramarine, white text); chips and options with 16 px radius and a
    2 px `#C9CCE8` border, pressed in ultramarine with white text; `.jr-mark` (the highlighter: `#FFE45E` behind the
    words, 1px 5px padding, `box-decoration-break: clone`); the map picture's spots, road and land in mist, lines and
    ultramarine. The Look C prototype (`proto/src.html` in the session's scratchpad, and the published link above) is
    the reference for sizes and spacing.
- Consumes: nothing.

- [ ] **Step 1: Write the failing tests**

In `app-shell.test.mjs`:

```js
test('the map page opts into Look C: data-look="c" on its body and Bricolage Grotesque from Google Fonts', () => {
  const index = read('index.html');
  assert.match(index, /<body class="app" data-page="home" data-title="My map" data-look="c">/);
  assert.ok(index.includes('family=Bricolage+Grotesque:opsz,wght@12..96,400..800&display=swap'));
  for (const f of ['more.html', 'quest.html', 'coaches.html']) assert.ok(!read(f).includes('data-look'), f + ' keeps its look');
});
test('Look C’s shell tokens: the block under data-look="c" sets the colours and the font', () => {
  // extract the body.app[data-look="c"]{...} block from app.css; assert each token value listed above
});
test('Look C’s text passes 4.5 to 1 on the grounds it sits on', () => {
  // WCAG relative luminance; assert ratio >= 4.5 for: #16133A/#FFFFFF, #4A4A68/#FFFFFF, #2B3BFF/#FFFFFF,
  // #FFFFFF/#2B3BFF, #16133A/#FFE45E, #2B3BFF/#E9EBFF, #4A4A68/#E9EBFF, #E3E6FF/#2B3BFF
});
```

In `journey-screens.test.mjs`:

```js
test('journey.css under Look C: no all-caps labels, and the highlighter clones across lines', () => {
  // the [data-look="c"] .jr-eyebrow rule has no text-transform:uppercase; .jr-mark has box-decoration-break:clone
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `node --test server/test/app-shell.test.mjs server/test/journey-screens.test.mjs`
Expected: FAIL: index.html has no `data-look`.

- [ ] **Step 3: Implement the look**

Edit the three files. Keep `"Outfit"` and `"Figtree"` in app.css's `:root` (a test still reads them there).

- [ ] **Step 4: Run them to see them pass, rebuild, and look at the page**

Run: `node tools/build-site.mjs && node --test server/test/*.test.mjs`
Expected: PASS. Then open `http://localhost:8787/` at 390 × 844 and check the map in Look C: Bricolage loaded, white
top bar, ultramarine buttons, no capitals, nothing pushed wider than the column.

- [ ] **Step 5: Commit**

```bash
git add index.html app.css journey.css sw.js server/test/app-shell.test.mjs server/test/journey-screens.test.mjs
git commit -m "feat: the map page in Look C: Bricolage Grotesque, ultramarine and the highlighter"
```

---

### Task 6: The session frame, the opening screen and Pick one

**Files:**
- Create: `journey/screens/session.mjs`, `journey/activities/index.mjs`, `journey/activities/watch.mjs`,
  `journey/activities/one.mjs`
- Modify: `journey.css` (`jr-s-*` frame classes, `jr-act-watch`, `jr-act-one`), `sw.js` (SHELL)
- Test: `server/test/journey-session.test.mjs`, create `server/test/journey-activities.test.mjs`

**Interfaces:**
- Consumes: `viewScreen`, `speechOf` (Task 2); `blockSyncer`, `SETTLE_MS` (Task 4).
- Produces:
  - `drawSession(doc, view, actions, hooks) -> { node, key, update(view), focus() }`
    - `actions`: `answer(key, value, at)`, `next()`, `back()`, `leave()`
    - `hooks`: those `drawStep` takes (`stuck`, `support`, `copy`, `heavy`, `gentle`, `now`), plus `supportHref`
      (string), and `speak(text)` and `hush()`, both optional
    - `key`: `'screen:' + view.stepId + ':' + view.screen`
    - Top: a × button (`aria-label` "Leave. Your answers are kept.") calling `leave()` after `hush()`; "Read this to me"
      (only when `speak` is given) calling `speak(speechOf(view))` and then reading "Stop reading" with
      `aria-pressed="true"`, where a second press calls `hush()`; and an "Ask for support" link to `supportHref`.
    - Below the top: one `<i>` per session step, classed `jr-seg-done` before the current part and `jr-seg-now` on it,
      in a `role="img"` with `aria-label` "Part 3 of 9".
    - Head (unless the activity's `ownHead`): `<h1 tabindex="-1">` with the step title, then her lines as `<p class="jr-lede">`.
      Her why, when the view has one: `<details class="jr-why"><summary>Why I’m asking</summary><p>…</p></details>`.
    - Then the activity's node. The foot: a "Back" `jr-link` calling `back()` (not drawn when `view.opening`), and the
      main button with `view.nextLabel`, disabled while `!view.canNext`, ignored within `SETTLE_MS` of drawing and after
      one press until `update()`.
    - `update(view)`: the same step and screen only; it updates the head, why, foot and the activity in place.
  - `ACTIVITIES` in `activities/index.mjs`: `{ watch: { draw: drawWatch, ownHead: true }, one: { draw: drawOne } }`,
    with more added by Tasks 7 to 9. An activity named but not registered is drawn by a plain `blockSyncer` (the spec's
    fallback). Each `draw(doc, view, io) -> { node, update(view) }` with `io = { answer, leave, hooks, now }`.
  - `drawWatch`: kicker `view.areaTitle`; `<h1 tabindex="-1">` the session title; "About 12 minutes"; "You’ll leave
    with your purpose in one sentence."; a card labelled "Eluvo guide" holding her lines as text; "In this session"
    and an `<ol>` of `session.holds`; on the opening screen, a "Later" `jr-link` calling `io.leave()`.
  - `drawOne`: the screen's blocks through `blockSyncer` inside `<div class="jr-act-one">` (choices drawn as large
    cards by the CSS; follow-up `info` and `text` blocks appear below in place).

- [ ] **Step 1: Write the failing tests** (`journey-session.test.mjs`)

```js
test('the frame: leave, read aloud and support on top; nine parts; the title, her lines and Next', () => {
  // view = viewScreen(purpose, area at pp.reasons screen 0, ctx); drawn = drawSession(doc, view, actions, { supportHref: '#/support/pp', speak, hush, now })
  // top: button aria-label 'Leave. Your answers are kept.', button 'Read this to me', a href '#/support/pp' text 'Ask for support'
  // segs: 9 <i>; classes: one jr-seg-done then jr-seg-now; label 'Part 2 of 9'
  // h1 'Your why right now'; her line as jr-lede; summary 'Why I’m asking'; Back present; Next disabled until reasons
});
test('Next is ignored for a moment after drawing, and pressed once until the page answers', () => { /* as drawStep's test, with now() */ });
test('the opening screen has no Back, and its button says Start', () => {});
test('read aloud: speechOf(view) is handed to speak; the button says Stop reading; a second press hushes', () => {});
test('with no speak hook there is no read-aloud button', () => {});
test('× hushes before it leaves', () => {});
```

In `journey-activities.test.mjs`:

```js
test('watch: the session, its minutes, what they leave with, her opening lines as text, what it holds, and Later', () => {
  // text includes 'Purpose', h1 'Your why', 'About 12 minutes', 'You’ll leave with your purpose in one sentence.',
  // 'Eluvo guide', her two pp.know lines, 'In this session', nine <li> with her titles; Later calls leave
});
test('one: a tap answers; "Yes, I know it" opens her box in place and the option buttons are the same nodes', () => {});
```

- [ ] **Step 2: Run them to see them fail**

Run: `node --test server/test/journey-session.test.mjs server/test/journey-activities.test.mjs`
Expected: FAIL: `journey/screens/session.mjs` not found.

- [ ] **Step 3: Implement the frame, the registry, watch and one**

Add the CSS for the frame and both activities. Use the Look C prototype for the bar, the segments (8 px tall, 5 px
gaps), the cards and the spacing. Add the four files to `SHELL`.

- [ ] **Step 4: Run them to see them pass, then the whole suite**

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add journey/screens/session.mjs journey/activities/index.mjs journey/activities/watch.mjs journey/activities/one.mjs journey.css sw.js server/test/journey-session.test.mjs server/test/journey-activities.test.mjs
git commit -m "feat: the session frame, the opening screen and Pick one"
```

---

### Task 7: Pick a few, and the podium

**Files:**
- Create: `journey/activities/few.mjs`, `journey/activities/podium.mjs`
- Modify: `journey/activities/index.mjs`, `journey.css`, `sw.js`, `journey/wording-changes.json`
- Test: `server/test/journey-activities.test.mjs`

**Interfaces:**
- Consumes: `blockSyncer`; the `chips` kind as it is (her "I’m not sure", "Something else", and the limit line
  `Up to 3. Unpick one first.`).
- Produces:
  - `drawFew`: the screen's blocks in `<div class="jr-act-few">`; the CSS lays chips out as two-column tiles at least
    56 px tall. A label block on the screen (the drains screen) is its question.
  - `drawPodium`: the screen's `top` chips block drawn as cards in `<div class="jr-act-podium">`. The picked one is first
    and carries `<span class="jr-badge">Matters most</span>`; the others follow in her order. Re-ordering moves the
    same button nodes, so focus stays on the one tapped.
  - `ACTIVITIES.few`, `ACTIVITIES.podium`
  - `wording-changes.json`: `pp.reasons.podium` (`was: ""`, `now: "Matters most"`, reason: the podium of spec section
    9).

- [ ] **Step 1: Write the failing tests**

```js
test('few: her reasons as tiles with I’m not sure and Something else; a fourth energy pick says Up to 3 and changes nothing', () => {});
test('few: the drains screen answers drains only, under her question', () => {});
test('podium: the picked reason goes first with Matters most; another tap swaps; the buttons are the same nodes', () => {});
```

- [ ] **Step 2: Run them to see them fail**

Expected: FAIL: `journey/activities/few.mjs` not found.

- [ ] **Step 3: Implement both, their CSS, the registry entries, SHELL and the wording entry**

- [ ] **Step 4: Run them to see them pass, then the whole suite**

- [ ] **Step 5: Commit**

```bash
git add journey/activities/few.mjs journey/activities/podium.mjs journey/activities/index.mjs journey.css sw.js journey/wording-changes.json server/test/journey-activities.test.mjs
git commit -m "feat: Pick a few as tiles, and the podium for what matters most"
```

---

### Task 8: The reveal, and the commit

**Files:**
- Create: `journey/activities/reveal.mjs`, `journey/activities/commit.mjs`
- Modify: `journey/activities/index.mjs`, `journey.css`, `sw.js`
- Test: `server/test/journey-activities.test.mjs`

**Interfaces:**
- Produces:
  - `drawReveal` (`ownHead: true`): `<h1 tabindex="-1">` the step title. Her first line ("Here’s what I’m noticing,
    Sam.") as the lede. When there are three lines, the middle one (what she noticed) sits in `<div class="jr-reveal">`
    with its text in `.jr-mark`. Her last line ("Does that sound like you?") is the question. Then her three answers.
    With two lines (nothing noticed) there is no card. The card fades in once (`jr-rise`, off under reduced motion).
  - `drawCommit`: her small tests as action cards in `<div class="jr-act-commit">`; "Not right now" drawn quieter
    (`jr-quiet`); her "Something else" box kept (her block allows their own).
  - `ACTIVITIES.reveal`, `ACTIVITIES.commit`

- [ ] **Step 1: Write the failing tests**

```js
test('reveal: her greeting, what she noticed in a highlighted card, her question and the three answers', () => {
  // Sam's answers: card text 'Right now, you want work for my own money, paying my own way. You light up when you’re helping someone with a problem. You’d like to help customers and the public. People come to you for cheering them up and staying calm in a crisis.'
});
test('reveal: with nothing noticed there is no card', () => { /* NOT_SURE answers */ });
test('commit: her five small tests and Not right now, one at a time', () => {});
```

- [ ] **Step 2: Run them to see them fail**

- [ ] **Step 3: Implement both, their CSS, the registry entries and SHELL**

- [ ] **Step 4: Run them to see them pass, then the whole suite**

- [ ] **Step 5: Commit**

```bash
git add journey/activities/reveal.mjs journey/activities/commit.mjs journey/activities/index.mjs journey.css sw.js server/test/journey-activities.test.mjs
git commit -m "feat: her reveal as a card, and one small test as a commit"
```

---

### Task 9: Build it, with Help me word it

**Files:**
- Create: `journey/activities/build.mjs`, `journey/screens/drawer.mjs`
- Modify: `journey/activities/index.mjs`, `journey.css`, `sw.js`, `journey/wording-changes.json`
- Test: `server/test/journey-activities.test.mjs`

**Interfaces:**
- Produces:
  - `openDrawer(doc, host, { title, body, onClose }) -> { node, close() }`: a bottom sheet appended to `host` with a
    scrim; `role="dialog"`, `aria-modal="true"`, `aria-labelledby` its `<h2>`. Focus goes to its Close button; Close,
    the scrim and Escape close it, call `onClose`, and put focus back where it was.
  - `drawBuild`: in `<div class="jr-act-build">`: her "Your sentence" label and the `sentence` block first (in a card,
    the sentence in `.jr-mark`, `aria-live` as now); then "Tap a verb to start" and her verbs; then her three boxes;
    then a "Help me word it" button. The `details` block (her examples) is not drawn inline: the drawer shows it, with
    the title "Help me word it", her summary "Examples", her three examples as list items (split on ` • `, quotes
    kept), and Close.
  - `ACTIVITIES.build`. With Task 9, `ACTIVITIES`' names equal `ACTIVITY_NAMES`.
  - `wording-changes.json`: `pp.sentence.help` (`was` her inline "Examples" disclosure; `now` the same three examples
    in the Help me word it sheet; reason: spec section 6).

- [ ] **Step 1: Write the failing tests**

```js
test('build: the sentence comes first with her empty line, then fills in as they type', () => {});
test('build: a verb fills the box and puts focus in it, as today', () => {});
test('build: Help me word it opens her three examples; Close and Escape close it and focus returns', () => {});
test('every activity the sessions name is drawn by a file', () => {
  assert.deepEqual(Object.keys(ACTIVITIES).sort(), [...ACTIVITY_NAMES].sort());
});
```

- [ ] **Step 2: Run them to see them fail**

- [ ] **Step 3: Implement the drawer, build, CSS, registry, SHELL and the wording entry**

- [ ] **Step 4: Run them to see them pass, then the whole suite**

- [ ] **Step 5: Commit**

```bash
git add journey/activities/build.mjs journey/screens/drawer.mjs journey/activities/index.mjs journey.css sw.js journey/wording-changes.json server/test/journey-activities.test.mjs
git commit -m "feat: Build it for the purpose sentence, with her examples under Help me word it"
```

---

### Task 10: Earned, and the purpose card as an image

**Files:**
- Create: `journey/screens/earned.mjs`, `journey/card.mjs`
- Modify: `journey.css`, `sw.js`, `journey/wording-changes.json`
- Test: create `server/test/journey-earned.test.mjs`

**Interfaces:**
- Produces:
  - `drawEarned(doc, def, area, ctx, actions) -> node`. `actions` holds `copy(text)`, `saveImage(text)` or null,
    `restart()`, and `next` (`{ id, name, blurb }` or null). It draws: kicker `def.title + ' is lit up'`; `<h1 tabindex="-1">`
    her `doneTitle`; the keep card (her `keep` lines, the sentence in `.jr-mark`); "Save as an image" (only with
    `saveImage`) and "Copy"; her `doneLine`; when `next`, a card "Next: Values" with its blurb, and two links of the same
    class, "Start" (`#/vl`) and "That’s enough for today" (`#/`) (the spec's equal choice); without `next`, "Back to my
    map"; and "Go through it again" (`restart()`).
  - `CARD = { width: 1080, height: 1350, margin: 80, top: 360, bottom: 1190 }`
  - `cardPlan(text, measure) -> { size, lines: [{ text, x, y, width }] }`, where `measure(text, size)` gives a
    width in px. Words wrap greedily to `CARD.width - 2 * CARD.margin` (920). The line height is
    `Math.round(size * 1.18)`; line i has `x = 80` and `y = CARD.top + i * lineHeight`. The size starts at 88 and
    drops by 4 until every line fits above `bottom`, down to 40. At 40, the text is cut at a word boundary to the lines
    that fit, and ends with `…`.
  - `wording-changes.json`: `pp.done.earned` (`was` her finished screen's buttons; `now` "Save as an image", and
    "That’s enough for today" beside the next foundation; reason: spec sections 5 and 9).

- [ ] **Step 1: Write the failing tests**

```js
const measure = (s, size) => s.length * size * 0.5;
test('cardPlan: Sam’s sentence at the largest size that fits, every line inside the card', () => {
  const plan = cardPlan('To help customers in a busy cafe, so that I can pay my own way.', measure);
  assert.equal(plan.size, 88);
  assert.deepEqual(plan.lines.map((l) => l.text), ['To help customers in', 'a busy cafe, so that', 'I can pay my own', 'way.']);
  assert.deepEqual(plan.lines.map((l) => l.y), [360, 464, 568, 672]);
});
test('cardPlan: 600 characters shrink and still fit; at 40 px a 1,000-character text is cut with …', () => {
  // 600: size < 88, every width <= 920, last y + lineHeight <= 1190
  // 1,000: size 40, the last line ends with '…', last y + lineHeight <= 1190
});
test('earned: lit up, her closing title, the sentence highlighted, Save as an image and Copy, her line, Next: Values with Start and That’s enough for today', () => {
  // the two links have the same class; Copy hands her keep text; Save as an image hands the sentence
});
test('earned: no Save as an image without the hook, and Back to my map when nothing is next', () => {});
```

- [ ] **Step 2: Run them to see them fail**

- [ ] **Step 3: Implement both files, the CSS, SHELL and the wording entry**

- [ ] **Step 4: Run them to see them pass, then the whole suite**

- [ ] **Step 5: Commit**

```bash
git add journey/screens/earned.mjs journey/card.mjs journey.css sw.js journey/wording-changes.json server/test/journey-earned.test.mjs
git commit -m "feat: the Earned screen for a session, and the purpose card laid out for an image"
```

---

### Task 11: The page draws Purpose as a session

**Files:**
- Modify: `journey/page.mjs`, `journey/main.mjs`
- Test: `server/test/journey-page.test.mjs`

**Interfaces:**
- Consumes: everything above.
- Produces:
  - `showStep(route)`: for an area with `sessions`, `showScreen(route)`. It dispatches `start`, then `goto` with
    `{ step, screen }`, then `screen` to `route.screen` when that is lower than where they are. It builds
    `viewScreen(...)`, updates in place when `shown.key` equals the view's key, and otherwise calls
    `drawSession(doc, view, sessionActions(area), hooks)`, framed with `frame(key, area, node, false)` (the frame draws
    its own support link).
  - `sessionActions(area)`: `next()` dispatches `next` and goes to the new address (`{ name: 'step', area, step, screen }`,
    or `{ name: 'done', area }` once done); `back()` dispatches `back`, and goes to the map when nothing changed;
    `leave()` goes to the map; `answer` as for a step. `heldBack()` applies to them as it does to steps.
  - `done` for an area with `sessions` draws `drawEarned` with `saveImage: env.saveImage ? (text) => env.saveImage(text) : null`,
    and `next` as `showDone` finds it today (the next foundation not yet done) with its `blurb` added: `{ id, name, blurb }`.
  - After the welcome's "Let’s start", the page goes to `#/pp`.
  - `settle` gets `env.now()`.
  - Speech: `hooks.speak` and `hooks.hush` are given when `env.speak` exists. `render()` calls `env.hush()` before
    drawing any other key, and on leaving.
  - `main.mjs`: `env.speak(text)` uses `speechSynthesis` with an `en-AU` voice when there is one, else the default
    voice; `env.hush()` cancels. Both are left out when `speechSynthesis` is missing. `env.saveImage(text)` waits for
    `document.fonts.load('800 88px "Bricolage Grotesque"')`, draws `cardPlan` on a canvas (white ground; "eluvo" in
    ultramarine at 56 px, weight 800, at the top margin; "My why, in my own words" in graphite at 36 px, weight 600,
    at y = 300; each line on a `#FFE45E` band behind ink text), then hands the PNG to `saveFile('Eluvo-my-why.png', blob, 'image/png')`.

- [ ] **Step 1: Rewrite the Purpose tests and add the new ones (expect them to fail)**

In `journey-page.test.mjs`, Purpose no longer has the step screen. Change these tests as follows and keep their names'
intent. Moving through Purpose uses a helper `screen(env)` that returns `env.hash` and the `<h1>` text.

- 'a new visitor sees the welcome; a name and an age open Purpose’s session start' (was "…open the map"): after
  `begin(env)`, h1 'Your why', hash '#/pp/1'; "Later" returns to the map with 'Hi Sam. Let’s light up your map.'
- 'opening Purpose shows the opening screen at #/pp/1; Start moves to #/pp/1/2; each Next moves screen by screen'
- 'an answer updates the screen in place: the heading and the buttons are the same nodes'
- 'the phone’s Back button: from a step’s first screen to the step before’s last, with the answer kept'
  (`#/pp/3` → Back → `#/pp/2/2`, the podium with Sam's pick still pressed)
- 'an address ahead of where they are is pulled back to their screen' (`#/pp/2/2` while at `#/pp/2` → `#/pp/2`)
- '× returns to the map and Carry on opens the same screen; there is no Back on the opening screen'
- 'Sam walks the whole session: Earned, the keep card, and the map says 1 of 5 foundations done.'
- 'Go through it again opens the session’s opening screen with the answers kept'
- 'a reload keeps the place: a second page on the same storage opens the same screen'
- 'every session screen has Ask for support, which remembers the area'
- '"I don’t know" in the sentence’s box offers support from there'
- 'when the browser will not save, each session screen says so once, and the session can still be finished'
- 'a second tap that lands on the next screen’s Next within a moment does not skip that screen'
- 'Earned goes on to Values; That’s enough for today returns to the map'

The step screen's own behaviour stays proven on Values: copy the three generic tests (same nodes after an answer,
the phone's Back button, the second tap) to use `#/vl`.

New tests for the Review Focus:

```js
test('a journey saved before screens, at Purpose step 6, opens that step on its first screen with every answer', () => {});
test('a saved podium screen with one reason left opens the reasons screen', () => {});
test('reading aloud stops when the screen changes, on ×, and when another route is drawn', () => {
  // env.speak / env.hush stubs counting calls
});
test('Save as an image hands the sentence to env.saveImage, and says Saved to your downloads.', () => {});
```

Run: `node --test server/test/journey-page.test.mjs`
Expected: FAIL: Purpose still draws the step screen.

- [ ] **Step 2: Implement in `page.mjs` and `main.mjs`**

- [ ] **Step 3: Run the page tests, then the whole suite**

Run: `node --test server/test/journey-page.test.mjs`, then `node tools/build-site.mjs && node --test server/test/*.test.mjs`
Expected: PASS.

- [ ] **Step 4: Walk it in a browser**

Restart the site (stop and start as separate commands; kill by pid). At 390 × 844, walk the whole session as Sam, then
as someone not sure of anything. Check: Back between screens and across steps; × and Carry on; a reload mid-session;
Read this to me in Chrome (it stops on Next); Save as an image gives a PNG with the sentence on yellow bands; the
keyboard alone (Tab, Enter, Escape on the sheet); the same under reduced motion.

- [ ] **Step 5: Commit**

```bash
git add journey/page.mjs journey/main.mjs sw.js server/test/journey-page.test.mjs
git commit -m "feat: Purpose opens as a guided session; × keeps the place and Carry on returns to it"
```

---

### Task 12: Home: the next session, and their why

**Files:**
- Modify: `journey/screens/map.mjs`, `journey.css`, `journey/wording-changes.json`
- Test: `server/test/journey-screens.test.mjs`

**Interfaces:**
- Consumes: `cardOf` (Task 2).
- Produces:
  - `nextStep()`: when the next area has `sessions`, it draws `cardOf`'s card in `<div class="jr-next">` (ultramarine,
    white text, a white button linking to `#/pp`). Other areas are as today.
  - Under the map's heading, once Purpose has a `sentence`: "Your why, in your words" and the sentence in `.jr-mark`.
  - `wording-changes.json`: `map.why` (`now` "Your why, in your words") and `pp.session.card` (`now` the card's lines),
    each with `was: ""`.

- [ ] **Step 1: Write the failing tests** (replacing the map test about Start and Carry on)

```js
test('map: the next session card: Purpose, Your why, about 12 minutes and what they leave with; then Carry on', () => {});
test('map: once Purpose has a sentence, it shows under Your why, in your words', () => {});
test('map: after Purpose, the next card is Values as before', () => {});
```

- [ ] **Step 2: Run them to see them fail**

- [ ] **Step 3: Implement**

- [ ] **Step 4: Run them to see them pass, then the whole suite**

- [ ] **Step 5: Commit**

```bash
git add journey/screens/map.mjs journey.css sw.js journey/wording-changes.json server/test/journey-screens.test.mjs
git commit -m "feat: the map offers the next session with its minutes, and shows their why in their words"
```

---

### Task 13: The session's wording record, and the whole check

**Files:**
- Create: `server/test/fixtures/journey/pp.session.sam.txt`
- Modify: `journey/wording-changes.json` (`pp.session.start`: the opening screen's added lines), `server/test/journey-session.test.mjs`

**Interfaces:**
- Consumes: everything above.

- [ ] **Step 1: Write the failing test**

```js
test('every screen of the Purpose session for Sam, as text, matches the record', () => {
  // for each of sessionWalk(SAM).views: drawSession(doc, view, noActions, { supportHref: '#/support/pp', now }) -> nodeText(node);
  // then drawEarned(...) for the finished area -> nodeText; joined with '---\n'; matches('pp.session.sam.txt', text)
});
```

- [ ] **Step 2: Write the record and read it**

Run: `JOURNEY_WRITE_FIXTURES=1 node --test server/test/journey-session.test.mjs`
Then read `pp.session.sam.txt` line by line against `docs/journey/source/trial-1794966428-ef0b.html` (Purpose, lines 634 to
711). Every line of hers must be character for character. Every line that is not hers must be either in the spec
(section 5 or 9) or in `wording-changes.json`. Add the `pp.session.start` entry for "About 12 minutes", "You’ll leave
with your purpose in one sentence.", "Eluvo guide", "In this session", "Start" and "Later".

- [ ] **Step 3: Run the whole suite**

Run: `node tools/build-site.mjs && node --test server/test/*.test.mjs`
Expected: PASS, with no test skipped.

- [ ] **Step 4: Commit**

```bash
git add server/test/fixtures/journey/pp.session.sam.txt server/test/journey-session.test.mjs journey/wording-changes.json
git commit -m "test: the Purpose session’s every screen, as text, is the record of her wording"
```

---

## After the plan

- Show the owner the pilot through the share link; then her, then five young people (spec section 16), noting where
  they hesitate, skip or give up. Changes from that go into a short follow-up plan.
- Not in this plan, on purpose: clips and pictures (order step 6), "Say it out loud", AI drafts and the live call
  (steps 7 and 8), the other areas as sessions (step 3), the first-visit cards and "Welcome back" (section 10), Look
  C on the other pages, and what an area with more than one session needs: Earned between its sessions and a map spot
  that fills a segment per session (both come with Values, step 3).
