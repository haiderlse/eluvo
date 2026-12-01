# Plan 6: Strengths and Stretches as sessions

**Asked:** the owner, 2 December 2026: "What's next, do all that's required", with the Australian voice put off until
after the first version. Next in the order of work (sessions design, section 15, step 3) is the other foundations as
sessions. Purpose, Values and Goals were done in plans 4 and 5; this is Strengths and skills, and Stretches.

**Spec:** `docs/superpowers/specs/2026-11-26-journey-sessions-design.md`, section 9 (the two tables for each area).

## What was built

- **Strengths and skills, two sessions.** "What you can do" (her first six steps) and "You at your best" (her last
  four). Her question has its own screen after the opening; each part of life picked has a screen; skills are a card deck
  by her four groups ("I've done this" / "Not yet"); confidence, energy and the six moments are asked one at a time; each
  SER example has a screen.
- **Stretches, two sessions.** "Meet your loudest voice" (her first four steps) and "Lead it" (her last six). Her yes is
  asked on its own screen; no screen after it lets anyone on without it; each of the two scenes has a screen; the keep
  card is copied or downloaded, never saved as an image.
- **One new activity, `rounds`** (`journey/activities/rounds.mjs`): her rows of one-answer chips, one row at a time.
- **The deck** takes a session's own words for its two buttons, and names a group by its heading.
- **Three more clips** (`st`, `sb`, `sx`) in the stand-in British voice, made by `tools/clips/`.
- **"Why I'm asking"** is on the first screen that asks something, not on a session's opening screen.
- **Release check** `moreSessions` in `tools/e2e/journey.e2e.mjs`.

## Rulings

- The six moments are shown one at a time with no pictures. The design's Scene activity has illustrations; none exist yet.
- The eight C's are not listed on the second session's opening. Listing them there would add lines to her step.
- The first SER screen is left once one example is whole (her rule for the step); the other two screens may be passed.
- The first Stretches session's "You'll leave with" line is new (the design gives none). It is in the wording record.
- "Say it out loud", "Try this with Kim" and "shown as a resume line" wait for the server step (section 15, steps 7 and 8).
- A tie between voices, and the three steps of "How loud is it now?", stay her own choices, drawn as large options.
- Every area is now a session or a sheet. The step screen stays in the code as the fallback for an area without
  sessions; no area reaches it today. Its page tests were moved onto Strengths' session screens.
- The Stretches session tests and its screens were written in one go, so those tests were not seen failing first,
  except the one for the gate, which failed and found a real gap (a middle screen let people on without the yes).

## Still to come, in the design's order

4. The Roadmap redrawn. 5. Interview Ready and Confidence Builder. 6. The remaining clips and the illustrations, once
her scripts are agreed. 7. The server: saving, AI help, privacy notice. 8. Kim at the live moments. 9. The whole journey
walked by her and by young people.
