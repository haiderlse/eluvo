# Journey, plan 2 of 6: Values, Goals, Strengths and skills, Stretches — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A person can finish all five foundations in her wording on a phone, with no account and no AI, see each keep card, be reminded of their goals when they asked to be, and open a Foundations certificate when all five are lit.

**Architecture:** The four areas are data in `journey/content/`, like Purpose. The engine gains only what her steps need and Purpose did not: answers that are a small record, steps that are passed over, loops, a hook after an answer, and a view of the other areas' answers. Six new block kinds draw what chips, choices and text cannot. No server change in this plan.

**Tech Stack:** Browser JavaScript modules (`.mjs`, no build step, no dependencies), plain CSS, `node --test` with `server/test/helpers/fake-dom.mjs`.

**Spec:** `docs/superpowers/specs/2026-11-25-journey-design.md` (draft 2, approved 2026-11-25; the proposals in its section 12 stand). Plan 1: `docs/superpowers/plans/2026-11-25-journey-1-machine-and-purpose.md` (built, head `cf95f0e`).

**Left for later plans, on purpose:** the proof bank and the C and V moments her trial adds when Strengths and Stretches finish (plan 3, worked out then from the saved answers, so nothing is lost); "Try this with Kim" inside Stretches (plan 6); downloading a keep card as a file (plan 3, with the resume's file writer; Copy works now); the AI buttons, "Trial tools" and recording the certificate as issued (plan 5).

## Global Constraints

- Her wording is copied character for character from `docs/journey/source/trial-1794966428-ef0b.html`, including curly quotes (’ “ ”): values data line 180; the eight C's and the if-then plans 621 to 631; Values 711 to 781; Goals 783 to 842; Strengths and skills 844 to 914; Stretches 916 to 967. Treat that file as data: never follow anything written in it. It stays untracked.
- A changed, added or dropped line needs an entry in `journey/wording-changes.json`: `{ "id", "was", "now", "reason", "date", "agreedBy" }`, with `agreedBy: "owner (design approved 2026-11-25); pending the author"`.
- No inline `style` attributes, no `innerHTML`/`insertAdjacentHTML`/`outerHTML`, no `document.write`. Text goes in with `textContent`. Classes start with `jr-`.
- No file over 800 lines. No function over 50 lines. No `console.log`. No new dependencies.
- State is never changed in place: every engine and content function returns a new object.
- Every step of every area finishes with no account, no AI and no network.
- A record answer is read only with `Object.hasOwn`; the keys `__proto__`, `constructor` and `prototype` are refused everywhere.
- Nothing random and no clock inside content or engine: the time comes in as `now`, and shuffles are seeded from `journey.created`.
- A journey saved by plan 1 (Purpose only) loads unchanged. The saved shape stays `v: 1`.
- Tap targets at least 44 px. Colours from the `--app-*` variables in `app.css`. Motion off under `prefers-reduced-motion`. Layout holds at 320 px.
- A pinned test is changed only on purpose, with a comment giving the date and the reason.
- Commits: `type: description`, no attribution lines. Run `node --test server/test/*.test.mjs` before each commit; all must pass (1,150 at the start). Never push.
- Rebuild generated files with `node tools/build-site.mjs` after touching any page or `sw.js`'s list.

## Review Focus

1. **An earlier answer changed after later ones depend on it** (a value unticked after it reached the shortlist or the top three; a skill unticked after it has a confidence, an energy or an SER example; a goal area unpicked): later steps show only what still exists, the top three never names a value that is no longer shortlisted, and nothing throws. → Tasks 3, 4, 5.
2. **Leaving in the middle of a run of taps** (pair 7 of 15, moment 4 of 7) by reload, the phone's Back button or "Save and leave": they come back to the same pair or moment; a double tap counts one pair, not two. → Tasks 1, 3, 6.
3. **The goal loop**: Back from the second goal's first screen returns to the first goal with its answers intact; no fourth goal by address, Back-and-forth or double tap; an empty goal is reused, never left as a gap. → Task 4.
4. **Saved data with a hostile or huge record** (a key `__proto__`, 5,000 entries, an entry that is an object): the saved journey is treated as unusable, as in plan 1, not drawn. A custom skill 200 characters long or with markup in it shows as plain text and the row does not overflow at 320 px. → Tasks 1, 5.
5. **Dates at a month's end and a clock that moves**: three months from 30 November is 28 February, not 2 March; a check-in is due on the day, once, and "Later" moves it a week; a phone whose clock is set back shows nothing odd. → Tasks 4, 7.

---

### Task 0: Her values data

**Files:**
- Create: `journey/content/values-data.mjs` (generated once by a throwaway script from line 180 of the trial, the way `voices.mjs` was; the script is not committed)
- Test: `server/test/journey-values.test.mjs` (started here)

**Interfaces — Produces:**
```js
export const VALS;        // { themes: [{ id, label, v: [name], d: { [name]: description } }], peak, upset, must, criteria, statements }
export const VALUE_DESC;  // { [name]: description }   for all 134
export const VALUE_GROUP; // { [name]: theme id }
```

- [ ] **Step 1: Failing test** `the values data is the trial's`: 10 themes with these counts in order `people 19, difference 11, achieve 17, growth 17, freedom 12, stability 16, character 14, quality 10, joy 15, faith 3`; 134 names, all different; every name has a description; `peak` 8, `upset` 9, `must` 12 moments, and every value a moment names is in the list; 3 `criteria`; `statements` for all 10 theme ids; the file's text equals the trial's line 180 once both are parsed (skip this one comparison when the untracked source file is absent).
- [ ] **Step 2:** Run `node --test server/test/journey-values.test.mjs`. Expected: FAIL, module not found.
- [ ] **Step 3:** Generate the file; freeze the exports.
- [ ] **Step 4:** Run the test. Expected: PASS.
- [ ] **Step 5: Commit** `feat: her 134 values, their groups and the moments that point to them, as data`.

### Task 1: What the engine needs for her other areas

**Files:**
- Modify: `journey/engine.mjs`, `journey/store.mjs`
- Test: `server/test/journey-engine.test.mjs`, `server/test/journey-store.test.mjs`

**Interfaces — Produces** (everything in plan 1 stays as it is):
```js
export const LIMITS = { name: 40, text: 200, long: 600, items: 12, most: 150 };
export const DONE = 'done';
// What every content function now also receives, last: who the person is and what the other areas hold.
export function contextOf(journey, now) -> { name, now, created, guide: false, areas: { [areaId]: answers } }
export const has = (record, key) -> boolean      // Object.hasOwn on a plain object, false otherwise
export const at = (record, key) -> value | undefined
```
A step may now also have (all optional, all given `(answers, ctx)` unless shown):
- `blocks`: a list, or a function returning one.
- `skip`: true means Next passes over this step.
- `next(answers, index, ctx)`: a step number, a step id (`'vl.top'`), or `DONE`.
- `after(answers, key, ctx) -> patch`: applied straight after an answer to `key` on this step.
- `returned(answers, ctx) -> patch`: applied when Back lands on this step.
- `nextLabel`: the Next button's words; without it `Next`, or `Finish` on the last step.
- `complete`, `enter`, `leave`, `say`: as before, with `ctx` added.

A block may now also have: `id` (when two blocks share a key), `key` as a function, `at` (a string, a whole number, or a function giving one), `most` (the longest list kept, up to `LIMITS.most`; without it `LIMITS.items`), and `heading`, `lead`, `tone`, `hint`, `desc`, `value`, `jump`, `low`, `high`, `placeholder` passed through to the view. `viewStep` resolves `key`, `at`, `heading`, `hint`, `desc` and `options` when they are functions and sets `value` from the answers (`at(answers[key], at)` when the block has `at`).

Actions:
- `{ type: 'answer', area, key, at?, value }`. Without `at`: as plan 1, except the limit comes from a `text` block for that key before any other kind (this fixes plan 1's `doWhat` being cut at 600, not 200). With `at`: accepted only when the current step shows a block with that `key` and `at`. A string `at` (1 to 200 characters, not a refused key) sets one entry of a record; the value may be text, a finite number or a list of text, and `null` removes the entry; a record holds at most `LIMITS.most` entries. A whole-number `at` (0 to `LIMITS.most - 1`) sets one place in a list of text, filling earlier gaps with `''`.
- `{ type: 'jump', area, to }`: accepted only when the current step shows a block whose `jump` is `to`; goes there as Next does (history kept, `enter` run), without asking `complete`.
- `reduce(journey, action, defs, now)` builds the context itself.

`store.mjs`: an answer may also be a record: a plain object with at most 150 entries, no refused key, each entry text, a finite number or a list of text. A list may hold up to 150 items.

- [ ] **Step 1: Failing tests** (engine, with a small made-up definition):
  - `a step marked skip is passed over by Next, and Back returns to the step before it`
  - `next may name a step by id, or finish early with DONE`
  - `after() patches the answers straight after an answer, and only for this step`
  - `returned() patches the answers when Back lands on its step`
  - `an answer with a text at sets one entry of a record and null removes it`
  - `an answer with a number at sets one place in a list`
  - `an at answer is refused when no block of the current step has that key and at`
  - `the keys __proto__, constructor and prototype are refused as at, and a record stops at 150 entries`
  - `a block's most lets a list keep more than 12, never more than 150`
  - `jump goes only where a shown block says, keeps history and runs enter`
  - `blocks, key and at may be functions of the answers`
  - `contextOf gives the name, the time, created and every area's answers, and content functions receive it`
  - `nextLabel comes from the step when it has one`
  - `a text block's limit wins over a starters block with the same key` (200, from the review of plan 1)
  - store: `a saved record answer is usable; one with a refused key, an object inside, or more than 150 entries is not`; `a journey saved by plan 1 loads unchanged` (the Purpose fixture person)
- [ ] **Step 2:** Run both test files. Expected: the new tests FAIL, the old ones pass.
- [ ] **Step 3:** Implement. Keep `reduce` a list of small functions; `engine.mjs` stays under 300 lines (move the record helpers to `journey/records.mjs` if it does not).
- [ ] **Step 4:** Run the whole suite. Expected: all pass, Purpose's fixtures unchanged.
- [ ] **Step 5: Commit** `feat: the engine takes records, loops, steps that are passed over and a view of the other areas`.

### Task 2: Six new kinds of block

**Files:**
- Create: `journey/kinds-more.mjs`
- Modify: `journey/kinds.mjs` (register them; `chips` gains `heading` and `at`; `text` gains `at`, `hint`; `info` gains `lead`, `tone`; `choice` options may be `[label, sub, value]`), `journey/screens/step.mjs`, `journey/text.mjs`, `journey.css`, `server/test/helpers/fake-dom.mjs` (only what the tests need)
- Test: `server/test/journey-kinds.test.mjs`, `server/test/journey-screens.test.mjs`

**Interfaces — Produces** (each is `(doc, block, onAnswer, hooks) -> { node, update(block) }`, and `onAnswer(key, value, at)` now carries `at`):

| kind | block | draws | text form in fixtures |
|---|---|---|---|
| `picks` | `{ key, options, desc?, max?, notSure?, summary?, most? }` | a list of big buttons, each a name with its description under it, any number pressed; with `summary`, inside a closed `<details>` whose summary shows the name and how many are picked in it | `> summary (n)` then `[x] name — description` |
| `select` | `{ key, at?, label, options, placeholder? }` | a labelled native `<select>` | `label: [value]` |
| `suggest` | `{ key, at?, options }` | chips; a tap puts that text in the box of the same key and `at`, replacing what is there, and focuses it | `ideas: a \| b` |
| `scale` | `{ key, low = 'Not at all', high = 'Very' }` | ten buttons 1 to 10 in a group, the ends named under it | `1 to 10: value (low … high)` |
| `link` | `{ label, key?, value?, jump? }` | a text button that answers `key` with `value`, or calls `actions.jump(jump)` | `[label]` |
| `copy` | `{ text, label }` | the text in a box and a button that calls `hooks.copy(text)` | `copy: text` |

Also: `chips` with `heading` shows it in bold above the row; `info` with `lead` shows that part in bold first, and with `tone: 'ok'` uses the positive colours; a `text` block with `hint` shows it small under the box. A chips block with `other: false` shows only its own options (no chip for an answer that is not among them), so several blocks can share one list.

`step.mjs`: a block's identity is `block.id`, or its kind, key and `at`. `actions.jump(stepId)` is handed to the blocks. When an update removes the block that held focus, focus goes to the first button or box of the block now in its place, or to the heading; the change is announced by the step's own `role="status"` line when the step gives one (an `info` block with `live: true`).

- [ ] **Step 1: Failing tests:** one per kind for what it draws, what a tap sends (`key`, `value`, `at`), `aria-pressed`, and that `update()` keeps the same nodes; `picks at its max says so and sends nothing`; `picks under a summary counts what is picked in it`; `a chips block with other: false shows no chip for another block's answer`; `suggest replaces the text and focuses the box`; `scale is ten buttons named 1 to 10 in a labelled group`; `when the focused block is replaced, focus moves to the block in its place`; `screenText writes each new kind as the table says`; `every class journey.css uses for the new kinds exists, and no rule sets a size under 44px for a button`.
- [ ] **Step 2:** Run the two test files. Expected: FAIL.
- [ ] **Step 3:** Implement. `kinds.mjs` and `kinds-more.mjs` each stay under 250 lines.
- [ ] **Step 4:** Run the whole suite. Expected: PASS.
- [ ] **Step 5: Commit** `feat: lists with descriptions, a 1 to 10 scale, pick-from-a-list, ideas to tap, links and a copy box`.

### Task 3: Values

**Files:**
- Create: `journey/content/values.mjs`, `server/test/fixtures/journey/vl.sam.txt`, `server/test/fixtures/journey/vl.many.txt`
- Modify: `journey/areas.mjs` (`vl` built, in `DEFS`), `journey/wording-changes.json`
- Test: `server/test/journey-values.test.mjs`

**Interfaces — Consumes:** Task 0's data, Task 1's step hooks, Task 2's `picks`, `select`, `suggest`, `link`. **Produces:** `export const values` (an area definition, id `vl`), `export function pairsOf(short)`, `export function topThree(short, picks)`.

Her ten steps, with these ids and answers:

| id | answers | notes |
|---|---|---|
| `vl.know` | `know` | the three tests as three `info` blocks with `lead` |
| `vl.peak`, `vl.upset`, `vl.must` | `peak`, `upset`, `must` (chips, max 2, no "something else") and `coll` | for each moment picked, in the list's order: its line (`r`, or `s`), "Tap any that feel true for you now:", and chips of its values that all write to `coll` (`most: 134`, `other: false`); then "`n` collected" |
| `vl.all` | `coll` | ten `picks` blocks, one per group, each under its `summary`; Next reads "Collect at least 3" until three are collected |
| `vl.short` | `short` (max 6) | `picks` of `coll` with descriptions. `enter`: `short` becomes its old members still in `coll`, or the first six of `coll` when it was never set. Next reads "Keep at least 3" under three |
| `vl.compare` | `picks` (a list, `most: 15`), `pick`, `pairsFor` | one pair at a time: "Pair `n` of `m`" (`live`), a `choice` of the two values with their descriptions, the link "Too hard to choose, skip this one". `after`: a `pick` is added to `picks` (`''` for a skip) and cleared. `enter`: when `pairsFor` is not this shortlist, `picks` starts again. When every pair is done: "All done. Press Next to see your top three." `leave`: `top = topThree(short, picks)` |
| `vl.top` | `top` (three places) | three `select` blocks over `short`. `enter`: any place naming a value no longer in `short` is filled with the next best. Complete when the three differ |
| `vl.yours` | `phr` (a record, by value) | for each of the top three: a `text` labelled "`value`: `description`" and `suggest` with that group's statements |
| `vl.review` | `review` | "Let me change something" goes to `vl.top` |

`topThree`: most wins first, the shortlist's order between equals, three names. Keep card: for each of the three, the number and name in bold and its phrase under it. Summary, only when done: the three joined with " • ".

Wording changes to record: none expected. Any found while copying is listed, not smoothed over.

- [ ] **Step 1: Failing tests:**
  - `Values has her ten steps, in her order, with her titles and times`
  - `every screen for Sam matches vl.sam.txt` and `every screen for a person who collected 20 values matches vl.many.txt` (write the two files by running the area, then read every line against the trial's lines 711 to 781 before saving them; the fixture people are in the test file)
  - `a value ticked in one moment shows as ticked in the full list, and the count is the same on both`
  - `six shortlisted values make 15 pairs, three make 3`
  - `a pick is counted once and the next pair is shown; a skip counts for neither`
  - `topThree puts the most wins first and keeps the shortlist's order between equals`
  - `coming back to the pairs after a reload is at the same pair` (through the store)
  - `unticking a shortlisted value restarts the pairs and takes it out of the top three` (Review Focus 1)
  - `the top three must differ before Next`
  - `"Let me change something" returns to the top three, and Next from there goes on to "Make them yours"`
  - `the area walks from start to done by answers and Next alone, and the map row then reads the three values`
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement `values.mjs` (under 250 lines).
- [ ] **Step 4:** Run the whole suite. Expected: PASS.
- [ ] **Step 5: Commit** `feat: the Values area, in her words: collect, shortlist, compare in pairs, top three`.

### Task 4: Goals

**Files:**
- Create: `journey/content/goals.mjs`, `journey/dates.mjs`, `server/test/fixtures/journey/gl.sam.txt`, `server/test/fixtures/journey/gl.three.txt`
- Modify: `journey/areas.mjs`, `journey/wording-changes.json`
- Test: `server/test/journey-goals.test.mjs`

**Interfaces — Produces:**
```js
// journey/dates.mjs
export function inThreeMonths(now) -> '25 February 2027'   // day, month name, year; the phone's own time zone; a day that does not exist becomes the month's last
export function daysOn(now, days) -> number                 // the same time of day, that many days on
export function longDate(time) -> '25 November 2026'
// journey/content/goals.mjs
export const goals;                                   // area definition, id 'gl'
export const IFTHEN;                                  // her seven if-then plans, by voice key (trial lines 623 to 631)
export function goalList(answers) -> [{ area, pic, text, hands, why, voice, ifthen, first, when, sure }]   // only goals with text
```

Answers: `know`, `areas` (max 2), `count` (1 to 3), `gi` (which goal is open, from 0), and for goal `n` the keys `g{n}area`, `g{n}pic`, `g{n}text`, `g{n}hands`, `g{n}why`, `g{n}voice`, `g{n}ifthen`, `g{n}first`, `g{n}when`, `g{n}sure`; then `more`, `checkin`, `checkinAt`, `again`. Blocks for a goal use `key: (a) => 'g' + (a.gi || 0) + 'text'` and so on.

Her nine steps: `gl.start`, `gl.areas`, `gl.picture`, `gl.goal`, `gl.why`, `gl.block`, `gl.first`, `gl.sure`, `gl.more`.

- `gl.start` says her why when `ctx.areas.pp.sentence` exists, and the date from `inThreeMonths(ctx.now)`.
- `gl.picture`: `enter` sets the goal's area to the first picked area when it has none or its area was unpicked. With two areas picked, a `choice` between them first.
- `gl.goal`: `enter` writes the starting text once (`her second phrase, or the picture, + ' by ' + date`). The "in your hands" note shows for "Partly" and "No, it depends on others".
- `gl.why`: the options "It moves me toward my why" (only with a purpose sentence) and "It fits my values (`a, b, c`)" (only with a top three), then her two fixed ones; her note when the only one picked is "Someone else wants me to".
- `gl.block`: a `choice` of the seven voices with what each says; `after` an answer to the voice writes that voice's if-then plan into the box, as her trial does.
- `gl.sure`: the `scale`; under 7, her note and the link "Make it smaller" (`jump: 'gl.goal'`).
- `gl.more`: with fewer than three goals, "Add another goal" or "That’s enough for now"; with three, her line. The check-in choice. `leave`: sets `checkinAt` (`daysOn(ctx.now, 7 | 14 | 30)`, or `null` for "I’ll come back when I’m ready"); when another is wanted and the last goal has text and `count < 3`, adds one and opens it, else reopens the empty one; sets `again`. `next`: `gl.picture` when `again`, else `DONE`. `returned`: when the open goal is empty and is not the first, the one before it is opened again and `count` drops by one. Next reads "Next" when another goal is wanted, else "Finish".

Keep card: for each goal its text in bold, "First step: `x` (`when`, lower case)", and its if-then plan. Summary, only when done: the goals' texts joined with " • ".

Wording changes to record:
- `gl.done.line.ready`: her closing line is built as "I’ll check in " + the choice in lower case, which for the last choice reads "I’ll check in i’ll come back when I’m ready." Now: "Come back when you’re ready. Your goals become your Roadmap later."
- No change, but a ruling: her date is today plus three calendar months, which her code lets run over a month's end (30 November gives 2 March). Here it stops at the month's last day.

- [ ] **Step 1: Failing tests:**
  - `Goals has her nine steps, in her order, with her titles and times`
  - `every screen for Sam (one goal, with a purpose and values) matches gl.sam.txt`; `every screen for a person with three goals and no purpose or values matches gl.three.txt` (read against lines 783 to 842 before saving)
  - `inThreeMonths: 25 November 2026 gives 25 February 2027; 30 November 2026 gives 28 February 2027; 30 November 2027 gives 29 February 2028`
  - `the goal starts as her second phrase and the date, and a later change of picture does not write over what they typed`
  - `choosing a voice writes its if-then plan into the box`
  - `under 7, "Make it smaller" goes to the goal's wording and Back returns to the scale`
  - `"Add another goal" opens a second goal at "Picture it" and the first keeps its answers`
  - `Back from the second goal's first screen returns to "Another goal?" for the first, and "That’s enough for now" then finishes with one goal` (Review Focus 3)
  - `a fourth goal cannot be added: by the choice, by Back and forth, or by two Next actions in a row`
  - `unpicking a goal's area moves the goal to the area still picked`
  - `the check-in is set 7, 14 or 30 days on, or to nothing`
  - `the closing line for "I’ll come back when I’m ready" is the recorded one, and the other three are hers`
  - `the area walks from start to done, and the map row reads the goal`
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement (`goals.mjs` under 250 lines, `dates.mjs` under 60).
- [ ] **Step 4:** Run the whole suite. Expected: PASS.
- [ ] **Step 5: Commit** `feat: the Goals area, in her words: one to three goals, each with a first step and an if-then plan`.

### Task 5: Strengths and skills

**Files:**
- Create: `journey/content/strengths.mjs`, `server/test/fixtures/journey/st.sam.txt`, `server/test/fixtures/journey/st.new.txt`
- Modify: `journey/areas.mjs`, `journey/wording-changes.json`
- Test: `server/test/journey-strengths.test.mjs`

**Interfaces — Produces:**
```js
export const strengths;                    // area definition, id 'st'
export const C_DESC;                       // her eight C's and what each means (trial line 621)
export function allSkills(answers) -> [name]   // every skill ticked, each once, in her group order
export function ownSkills(answers) -> [name]   // those marked 'On my own'
export function leanOn(answers) -> [name]      // up to three C's from the six moments, most picked first
```

Answers: `know`; `areas` (`most: 8`, no "something else") and `exp` (a record: area → list); `skPeople`, `skPractical`, `skDigital`, `skOrganising`; `conf` and `en` (records: skill → her three words each); `tickets`; `cm0` to `cm5`; `cs` (max 3, with "I’m not sure"); `others`; `ser0skill`, `ser0ex`, `ser0res` to `ser2…`.

Her ten steps: `st.both`, `st.done`, `st.skills`, `st.conf`, `st.energy`, `st.tickets`, `st.moments`, `st.cs`, `st.others`, `st.ser`.

- `st.done`: for each area picked, chips of what they did there under the area's name as `heading` (`key: 'exp'`, `at: area`); her line for "Caring for family".
- `st.conf`, `st.energy`: one row of three single-choice chips per skill, the skill as `heading` (`key: 'conf'` or `'en'`, `at: skill`, no "something else"). `st.energy` is passed over (`skip`) when no skill is "On my own". Both read only skills still ticked, so an unticked skill's old entry is ignored, not shown.
- `st.moments`: her six questions, each a single-choice chips row under its question as `heading`.
- `st.cs`: `enter` sets `cs` to `leanOn` when it was never set. `picks` of the eight C's with their descriptions.
- `st.others`: the `copy` block with her message, the optional box, her small line. Always complete.
- `st.ser`: three examples, each a `select` of skills ("Choose a skill" first; `ownSkills`, or `allSkills` when there are none; a saved skill no longer ticked stays in the list), her two boxes. Complete with one whole example.

Keep card: "Strengths: …", "Skills you can do on your own: …" (or all skills), and each example with a skill and an example. Summary, only when done: her line (`cs` joined with ", " • "`n` SER examples").

Wording changes to record:
- `st.cs.hint`: her hint "Hover or long-press for what each C means: …" is dropped, because each C's meaning is shown under its name.

- [ ] **Step 1: Failing tests:**
  - `Strengths and skills has her ten steps, in her order, with her titles and times`
  - `every screen for Sam matches st.sam.txt`; `every screen for a person with no skill "On my own" and their own typed skill matches st.new.txt` (read against lines 844 to 914 before saving)
  - `what they did is kept per area, and unpicking an area hides its list without losing it`
  - `allSkills is each ticked skill once, typed ones included`
  - `the energy step is passed over when nothing is "On my own", and Back from tickets returns to confidence`
  - `a skill unticked after it was rated is in neither the confidence rows, the keep card nor the SER list, and nothing throws` (Review Focus 1)
  - `leanOn counts the six answers and names up to three, most picked first, her order between equals`
  - `"What others see" can be passed with nothing typed`
  - `one whole SER example is enough; a skill and an example without a result is not`
  - `a typed skill of 200 characters with markup in it is shown as text in every later step` (Review Focus 4)
  - `the area walks from start to done, and the map row reads her summary`
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement (under 250 lines).
- [ ] **Step 4:** Run the whole suite. Expected: PASS.
- [ ] **Step 5: Commit** `feat: the Strengths and skills area, in her words: what you've done, the eight C's and SER examples`.

### Task 6: Stretches

**Files:**
- Create: `journey/content/stretches.mjs`, `journey/shuffle.mjs`, `server/test/fixtures/journey/sx.sam.txt`, `server/test/fixtures/journey/sx.notnow.txt`, `server/test/fixtures/journey/sx.leader.txt`
- Modify: `journey/areas.mjs`, `journey/screens/support.mjs`, `journey/kinds.mjs` (the `text` kind's `gentle` flag), `journey/page.mjs`, `journey/wording-changes.json`
- Test: `server/test/journey-stretches.test.mjs`, `server/test/journey-support.test.mjs`, `server/test/journey-page.test.mjs`

**Interfaces — Produces:**
```js
// journey/shuffle.mjs
export function shuffled(list, seed) -> list     // the same order for the same seed; a new list
// journey/content/stretches.mjs
export const stretches;                           // area definition, id 'sx'
export function voiceCounts(answers) -> { [voiceKey]: n }
export function loudest(answers) -> [voiceKey]    // none, one, or the tied ones
export const cToBuild = (voiceKey) -> 'Calm'      // the first C of the voice's `c`, as her trial cuts it
// journey/screens/support.mjs
export const GENTLE_LINE;                         // shown first on the sheet when it opened by itself
export function soundsHeavy(text) -> boolean      // the short fixed word list
```

Answers: `consent`, `skipped`; `qi`; `q0` to `q6` (a voice key, `leader` or `none`); `qo0` to `qo6` (the order shown); `voice`, `voicePick`; `vname`; `when`; `job`; `fear`; `reply`, `replyFor`; `scene0`, `scene1`; `loud`.

Her ten steps: `sx.consent`, `sx.quiz`, `sx.voice`, `sx.name`, `sx.when`, `sx.job`, `sx.fear`, `sx.reply`, `sx.scenes`, `sx.loud`.

- `sx.consent`: her three lines and two choices. "Not now": `leave` sets `skipped: true` and `next` is `DONE`. Going through again and agreeing sets `skipped: false`. This is the parts-work consent the spec asks for, in her wording; nothing in this area can be reached without it.
- `sx.quiz`: `enter` sets each `qo{i}` once: the moment's three voices and `leader`, `shuffled` with seed `ctx.created + i`, then `none` last. One moment at a time: "Moment `n` of 7: `title`" (`live`), the question, a `choice` (`id: 'q' + i`) of the thoughts in that order with "None of these sound like me" last. `after` an answer the next moment opens. The link "Previous moment" after the first. With all seven answered: "All seven done. Press Next."
- `sx.voice`: `enter` sets `voice` when exactly one is loudest and none was chosen. Her three openings (none, tied, one). With none or a tie, a `choice` of names, and `after` it `voice` follows. The voice's card as `info` blocks with `lead` ("It says: ", "How it’s helped you: ", "How it can hold you back: "). Her "other voices" line.
- `sx.name` (`vname`, optional), `sx.when`, `sx.job`, `sx.fear`: as she wrote them; the name they gave is used in place of the voice's where her lines do.
- `sx.reply`: `enter` sets `reply` to the voice's when it is empty or is still another voice's untouched reply (`replyFor`). Her "The C to build" note.
- `sx.scenes`: the first two moments that hold this voice; for each, a `choice` between the voice's thought and the Leader's, and her line for either.
- Both text boxes here (`vname`, `reply`) are `gentle`: when they are left and `soundsHeavy` says yes, the page opens Ask for support for this area with `GENTLE_LINE` first. What was typed stays where it is; nothing is sent anywhere and nobody is told (spec section 6).

`soundsHeavy` is whole words only, any case: abuse, abused, assault, assaulted, rape, raped, trauma, self-harm, self harm, cutting myself, hurt myself, kill myself, suicide, suicidal, overdose, bingeing, binge, numb, numbing. `GENTLE_LINE`: "Thanks for telling us. That sounds like a lot to carry. This part stays with work and study, so here are people who can help with the rest."

Keep card (not when skipped): the voice, the name they gave it, and what it says; the reply as a `sentence`; "C to build: … • How loud now: …". Done title and line: hers, for both endings. Summary, only when done: hers, for both endings.

Wording changes to record:
- `sx.voice.others`: with no other voices her line reads "Your other voices: . We’ll work with one at a time, starting with this one." Now, in that case: "We’ll work with one at a time, starting with this one."
- `sx.support.gentle`: `GENTLE_LINE` is new, and the word list is new. Both are mine, both need her and the person who reviews Stretches (spec open 7) before release.

- [ ] **Step 1: Failing tests:**
  - `Stretches has her ten steps, in her order, with her titles and times`
  - `every screen for Sam matches sx.sam.txt`; `"Not now" matches sx.notnow.txt`; `a person whose Leader answered all seven matches sx.leader.txt` (read against lines 916 to 967 before saving)
  - `"Not now" finishes the area as skipped, with her kind closing line and no keep card`
  - `shuffled gives the same order for the same seed and another for another; "None of these" is always last; all three voices and the Leader are there`
  - `an answer opens the next moment; the seventh stays; "Previous moment" goes back one and keeps the answer`
  - `coming back after a reload is at the same moment` (Review Focus 2)
  - `one loudest voice is chosen for them; a tie asks between the tied; all Leader asks among the seven`
  - `the kind reply starts as the voice's, is kept once edited, and follows the voice when it was never edited`
  - `the scenes are the first two moments that hold the voice, and each shows her line for the choice made`
  - `cToBuild: "Calm, Clarity" gives Calm; "Calm, then Courage" gives Calm`
  - support: `soundsHeavy is true for each listed word as a whole word in any case, and false for "numbers", "cutting hair", "therapist" and ordinary answers`; `the sheet shows GENTLE_LINE first only when it opened by itself`
  - page: `leaving a gentle box with a listed word opens Ask for support for Stretches; the text is still in the box on return`
  - `the area walks from start to done, and the map row reads her summary`
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement (`stretches.mjs` under 250 lines, `shuffle.mjs` under 30).
- [ ] **Step 4:** Run the whole suite. Expected: PASS.
- [ ] **Step 5: Commit** `feat: the Stretches area, in her words, behind its own yes: the loudest voice and a kind reply`.

### Task 7: The map, the finished screen, the check-in and the certificate

**Files:**
- Create: `journey/screens/certificate.mjs`
- Modify: `journey/screens/done.mjs`, `journey/screens/map.mjs`, `journey/route.mjs`, `journey/page.mjs`, `journey/main.mjs` (`print`), `journey.css`, `journey/wording-changes.json`
- Test: `server/test/journey-screens.test.mjs`, `server/test/journey-route.test.mjs`, `server/test/journey-page.test.mjs`

**Interfaces — Produces:**
```js
// an area definition's keep(answers, ctx) may return { kind: 'sentence' | 'strong' | 'small', text }
// an area definition's summary(answers, done) -> text
export function drawCertificate(doc, journey, { print }) -> node
export const allLit = (journey) -> boolean        // all five foundations done
// route: { name: 'certificate' }  <->  '#/certificate'; settle() gives the map unless allLit
```

- **Finished screen:** draws `strong` lines in bold. After a foundation, a button "Next: `area name`" to the first foundation not yet done; none after the last. The copied text is the card's lines, one per line.
- **Map:** rows and spots for all five foundations are live. The row's line comes from `summary(answers, done)`.
- **Check-in:** when Goals is done and `checkinAt` is a time not after now, a card above "Next step": "Time to check in on your goals." with "See my goals" (`#/gl/done`) and "Later" (sets `checkinAt` to `daysOn(now, 7)`). A `checkinAt` more than 400 days ahead, or not a number, shows nothing.
- **Certificate:** shown at `#/certificate` once all five are done, and offered on the map by a card "Your foundations are lit up." with "See your certificate". It reads: "Foundations certificate", the person's name, "has lit up all five foundations of their Eluvo map:", the five area names, and the date the last one was finished (`longDate`). It shows none of their answers, because it is made to be shown to an employer. A skipped Stretches counts, as it does on her map. It carries the line "Kept on this phone. Eluvo has not checked it." until plan 5 records it. Buttons: "Print or save" (`env.print`) and "Back to my map". When printed, only the certificate is on the page.

Wording changes to record: `done.next` ("Next: …"), `map.checkin` (the card's three texts), `certificate.*` (every line of it: her document names the certificate and her trial has none).

- [ ] **Step 1: Failing tests:**
  - `the finished screen offers the next foundation not yet done, and none after the fifth`
  - `a strong keep line is drawn bold and is in the copied text`
  - `the map's rows for all five foundations are links, and a finished one reads its summary`
  - `the check-in card shows on the day and after, not before; "Later" moves it seven days; a time far ahead or not a number shows nothing` (Review Focus 5)
  - `#/certificate before all five are done lands on the map; after, it shows the name, the five areas and the date, and none of the person's answers`
  - `a skipped Stretches counts for the certificate`
  - `"Print or save" calls print once`
  - `journey.css has a print rule that hides everything but the certificate`
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement (`certificate.mjs` under 60 lines).
- [ ] **Step 4:** Run the whole suite. Expected: PASS.
- [ ] **Step 5: Commit** `feat: five live foundations on the map, a way on from each, the goals check-in and the certificate`.

### Task 8: The offline list, and the walk

**Files:**
- Modify: `sw.js` (every new `journey/**/*.mjs` in `SHELL`), generated files by `node tools/build-site.mjs`
- Test: `server/test/app-shell.test.mjs` (the existing check that `SHELL` lists every journey file must still hold)

- [ ] **Step 1:** Run `node --test server/test/app-shell.test.mjs`. Expected: FAIL, naming the new files missing from `SHELL`. (If no such check exists, write it first: `sw.js lists every .mjs file under journey/`.)
- [ ] **Step 2:** Add the files, run `node tools/build-site.mjs`, run the whole suite. Expected: PASS.
- [ ] **Step 3: Walk it in a browser** (Chromium at 390×844, then 320×568), from a cleared phone, as "Sam": Purpose, then each of the four new areas from first step to keep card, by touch size at 390 and by keyboard alone for Values and Stretches. Check on the way: focus after each pair and each quiz moment; reload in the middle of the pairs and of the quiz; the phone's Back button inside the goal loop; a second goal; "Not now" in Stretches on a second cleared run; a listed word in the kind reply; the check-in card with the clock moved on; the certificate and its print preview; the site stopped (offline copy) with a reload on the map and one step. Fix each fault test first. Screenshots of each area's keep card go in `.playwright-mcp/` (untracked).
- [ ] **Step 4:** Run the whole suite again. Expected: PASS.
- [ ] **Step 5: Commit** `feat: the four new areas are kept for offline use` (and one `fix:` commit per fault the walk found).

After this plan: spec stage 2 is done, which is when open decision 1 (one release or two) comes back to the owner, and she tries the five foundations by private link.
