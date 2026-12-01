# Journey 5: Values and Goals as sessions, opening clips, and a drawing per session

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans (the owner chose Native execution for plan 4
> and said yes to this build on 1 December 2026). Steps are worked test first.

**Goal:** Values (two sessions) and Goals (one session) are played by the session player, each session opens with a
spoken clip whose words light up, and each session has one drawing that the person's answers change.

**Architecture:** Her steps stay as they are in `journey/content/*.mjs`. Each step gains `screens` (which activity draws
which blocks), and the area gains `sessions`, as Purpose has. New activities are one file each under
`journey/activities/`. A clip is an mp3 beside a table of word times; a pure function fits that table to the lines on
screen, so a clip can never say words the screen does not show.

**Tech stack:** Node 22 ESM, no dependencies; `node --test server/test/*.test.mjs`; `node tools/build-site.mjs`.

**Spec:** `docs/superpowers/specs/2026-11-26-journey-sessions-design.md` (sections 5, 8, 9, 12, 15). The sample the
owner approved on 1 December 2026: https://claude.ai/artifact/RZGQqCCdpz1wwzhoCH2cp8.

## Global constraints

- Her wording, character for character. The step fixtures (`vl.sam.txt`, `vl.many.txt`, `gl.sam.txt`, `gl.three.txt`)
  do not change. Every new or moved line gets an entry in `journey/wording-changes.json`, `agreedBy` the owner, with her
  agreement still to come.
- Every gesture has a button that does the same. Motion stops under "reduce motion". Nothing autoplays.
- A clip loads only when Play is tapped, is never kept by the service worker, and the screen works without it.
- No inline styles or handlers (`journey/dom.mjs`). Files under 800 lines. No mutation of answers.
- What is saved does not change: the same keys, the same values.

## Decisions (the owner, 1 December 2026)

1. Build the sample into the app.
2. Clips are sound with moving words, for now (about 170 to 350 KB each), not video.
3. The Goals opening line: "think of the best solution". Ruling: the voice says only the words that are the same for
   everyone, exactly as she wrote them, and falls silent where her line holds the person's own words. Their why appears
   on screen, highlighted, in a held pause; "by around 1 March 2027" is drawn on the runway and lights up as text. When
   a person has no why yet, the pause is skipped. Her line on screen is whole. She must agree to this.

## Review focus

1. A clip whose words no longer match the screen (her wording changed after recording): no clip is offered; the lines
   show as text. Test in task 2.
2. Leaving a screen while a clip plays (Next, Back, ×, the phone's Back): the sound stops. Tests in tasks 3 and 7.
3. The sound file cannot be fetched (offline): the words are shown and Play goes away. Test in task 3.
4. Undo in the deck after Keep restores the list to what it was, and a value kept in a moment shows as kept in the
   full list. Tests in task 4.
5. A swap between two seats never leaves the same value in two places once both taps are done. Test in task 4.

---

### Task 1: the session player takes part of a line, an opening screen with no blocks, a worked-out look, and a clip

**Files:** `journey/session.mjs`, `journey/engine.mjs`; tests in `server/test/journey-session.test.mjs`.

**Produces:**
- a screen's `say` entry is a line number, `{ line, before: text }` (the line up to that text, trimmed) or
  `{ line, from: text }` (from that text on); a text not found gives the whole line for `before` and nothing for `from`.
- `screen.open: true` shows a screen that has no blocks and no lines (`screensOf`).
- `screen.look` may be a function `(answers, ctx) => object`; `view.look` is its result.
- `screen.clip` (a clip id) becomes `view.clip`.
- `ACTIVITY_NAMES` gains `deck`, `pair`, `seats`, `dial`.
- `speechOf` is unchanged for existing screens.

### Task 2: clips as data

**Files:** `journey/clip.mjs` (pure), `journey/clips/data.mjs` (written by the tool), `journey/clips/{pp,vl,gl}.mp3`,
`tools/clips/make.mjs`, `tools/clips/speak.py`; tests in `server/test/journey-clip.test.mjs`.

**Produces:**
- `CLIPS[id] = { src, seconds, parts: [{ line, text, times: [[start, end], …], own? }] }`: one part per sentence, one
  time pair per word of `text`; `own: true` means the words on screen after this part, up to the next part, are the
  person's own and the sound pauses for them.
- `captionsOf(clip, texts) -> null | { seconds, beats: [{ at: [t0, t1], spans: [{ text, at, theirs }] }], skips: [[t0, t1]] }`.
  `texts` are the lines on screen in order. null when any part's text is not found in its line, in order. Words between
  parts are a span of the beat before (`theirs: true` after an `own` part, timed in its pause); a pause with no words of
  theirs is in `skips`.
- Tests: all three clips fit today's lines for Sam with a why and for a person without; a changed line gives null;
  each part has one time pair per word; times rise; each mp3 exists and is under 500 KB.

### Task 3: Watch plays the clip; the frame stops it

**Files:** `journey/activities/watch.mjs`, `journey/activities/art.mjs`, `journey/screens/session.mjs`,
`journey/page.mjs`, `journey/main.mjs`, `server/server.mjs` (`.mp3`), `journey.css`; tests in
`journey-activities.test.mjs`, `journey-session.test.mjs`, `journey-page.test.mjs`, `static.test.mjs`.

**Produces:**
- `io.hooks.audio(src) -> { play(), pause(), currentTime, addEventListener }` and `io.hooks.frame(fn) -> stop()`
  (the page's `Audio` and `requestAnimationFrame`). Without them, or with captions null, Watch is as today.
- With a clip: a stage (the drawing, the current sentence large, its words lighting as spoken, theirs highlighted),
  a button "Play" / "Pause" / "Play again" with the length ("22 seconds"), and her lines under "Read it instead"
  (a disclosure). A sound that fails opens the lines and removes the button.
- Watch draws the screen's blocks under the guide's words (Values' three tests).
- An activity may give `hush()`; the frame calls it on Next, Back, Later and ×, and `drawSession` gives `hush()` for
  the page to call before another screen replaces it.
- `drawArt(doc, look) -> { node, update(look) }` for `look.art`: `compass` (centre), `runway` (date, goal, first),
  `cards`. The frame draws it above the activity when `view.look.art` is set and the activity is not Watch.
- A link block's `jump` works in a session (`hooks.jump` in `showScreen`).

### Task 4: four activities

**Files:** `journey/activities/{deck,pair,seats,dial}.mjs`, `index.mjs`, `build.mjs` (card and help only when the
screen has a sentence or examples), `journey.css`; tests in `server/test/journey-activities-more.test.mjs`.

- **deck**: the screen's list blocks (chips or picks, many answers) one card at a time: the name, what it means, where
  it is ("3 of 19"), Keep, Not me, Undo, and "See all as a list" (her blocks as today) with "One at a time" to return.
  A swipe right keeps, left passes. A moment's reply line shows above its cards. After the last card the list is
  shown. With `look.groups`, her groups are tiles first (label and how many kept); a group's last card returns to the
  tiles; "See the groups" returns sooner. Kept values fan out below as a hand (decoration: her count line says it).
- **pair**: her count line, the two values as two large cards, her skip link; a bar for how far (`look.done`, `look.total`).
- **seats**: the three `select` blocks as three numbered seats, the first largest and highlighted, each with what the
  value means (`look.means`); the rest of the shortlist below. A tap picks one up, a tap on another swaps them.
- **dial**: her 1 to 10 scale large, with her note and link under it.

### Task 5: Values as two sessions

**Files:** `journey/content/values.mjs`; tests in `server/test/journey-values-session.test.mjs`; fixture
`vl.session.sam.txt`.

- Sessions: `collect` "Collect what matters", 10, "the values that feel true for you": know, peak, upset, must, all.
  `top` "Choose your top three", 10, "your top three and what each means to you": short … review.
- Screens: know [watch (lines 0, 1, 2 before her question; clip `vl`; her three tests), one (her question)];
  each moment [few, deck]; all [deck, groups]; short [watch (open), few]; compare [pair]; top [seats]; yours [build];
  review [one].
- The walk for Sam is the listed order of screens; the step fixtures are unchanged; the home card reads the second
  session once the first is done.

### Task 6: Goals as one session

**Files:** `journey/content/goals.mjs`; tests in `server/test/journey-goals-session.test.mjs`; fixture
`gl.session.sam.txt`.

- Session `next` "Your next three months", 12, "a goal, a first step and a plan for when it gets hard": all nine steps.
- Screens: start [watch (line 0, line 1 before her question; clip `gl`), one]; areas [few]; picture [one];
  goal [build, one]; why [few]; block [one, build]; first [commit]; sure [dial]; more [one]. The runway is the look of
  goal, first and sure. A second goal loops as today.

### Task 7: wording, the service worker's list, release checks

- `journey/wording-changes.json`: the session names and what they leave with; Play, Pause, Play again, the length,
  Read it instead; Keep, Not me, Undo, See all as a list, One at a time, See the groups, "n of m"; the swap line;
  Today on the runway; the Goals clip's silent places; the two questions shown on their own screens.
- `node tools/build-site.mjs`; the release checks gain a walk through Values and Goals and a clip that plays.
- Purpose: clip `pp` on its opening, and the compass as the look of "Which matters most".
