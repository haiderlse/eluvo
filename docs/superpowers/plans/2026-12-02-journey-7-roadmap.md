# Plan 7: the Roadmap redrawn (record)

**Goal:** step 4 of the sessions design's order of work: the Roadmap as a home base, the jobs as a board, the resume a
section to a screen, the check-in in thirty seconds and the monthly review as a recap.

**Spec:** `docs/superpowers/specs/2026-11-26-journey-sessions-design.md`, sections 8, 9 and 15.
**The owner's yes:** to the sample of the redrawn Roadmap, 2 December 2026 (a working page with a made-up person).

## What was built

- `#/rm` opens a home (`base`) in place of the five tabs: the resume as a page with how many of its eight sections have
  something in them, this week against the plan, the jobs by stage, her four kit sections and the monthly rhythm.
  `#/rm/kit` still opens the kit section last open. Every other screen has "Back to Roadmap".
- The jobs are a board (`journey/roadmap/tracker.mjs`): her six stages with counts, the jobs at the stage picked as
  cards with Open and "Move to (next stage)". A job opens as a sheet (a dialog) holding the job as it was drawn before
  (`job.mjs`), so her help for each stage is unchanged.
- The resume, the check-in and the monthly review are screens shown one at a time (`journey/roadmap/pages.mjs`). The
  resume's page (`paper.mjs`) grows a section at a time with the section being written marked.
- What is saved, her wording, the Word file and every address but `#/rm` are unchanged.

## Rulings

- **The aim, LinkedIn, the cover letter and This month keep their drawing.** Step 4 of the order of work names the home,
  board, document, check-in and recap; the design's table also has those four as sessions with activities. They are
  opened from the home and headed by their names, and are not redrawn here. Cost if wrong: one more plan.
- **"Help me word it" is not on the resume or the cover letter.** It is her AI task and waits for the server (step 7).
- **The stage counts on the home are buttons** that open the board at that stage, as in the sample.
- **How many sections are "done" is what has something in it** (eight, without Referees, which always says something).
  Her draft fills several from their answers, so the count starts above zero. Nothing new is saved for it.
- **The resume remembers its place only while the page is open.** Saving it would add a field to what is kept.
- **Her line "Best after your foundations…" is on the home only**, and her resume line on its first and last screens.
- **A job kept without a stage is shown at Saved**, and one without an id is named by its place.
- **The three stats stay on the board**, above the stages: they are her tracker's.

## Found while building

- A real browser showed that after a job is moved the page scrolls to the stage that takes focus, and the second half
  of a double tap landed on another stage's button. Any tap on the board straight after a move is now the same tap.

## Wording

Six entries dated 2026-12-02 in `journey/wording-changes.json` (`rm.home`, `rm.headings`, `rm.board`,
`rm.resume.screens`, `rm.checkin.screens`, `rm.review.screens`), for the author to agree.
