# Plan 9: the countdown for a booked interview, and climbing the confidence ladder (record)

**Goal:** the two parts owed under the owner's yes to plan 8 ("including the parts the sample left out"; "go", 3 December
2026): her Part B of Interview Ready, and Confidence Builder's own home.

**Spec:** `docs/superpowers/specs/2026-11-26-journey-sessions-design.md`, section 9; her trial lines 1438 to 1480 and
1551 to 1584.

## What was built

- **The countdown** (`journey/roadmap/countdown.mjs`, the Roadmap's screen `count`): opened from a job at Interview on
  the board, headed by the job, her four stages a screen each. What is written is kept with that job (`tracker[i].iv`).
  Saving after the interview puts a moment on the map (the one picked, or Courage) and opens the jobs.
- **One rung at a time** (`journey/roadmap/climb.mjs`, the Roadmap's screen `ladder`): her four parts. The ladder starts
  as the one built in Confidence Builder; from the first move on it the Roadmap keeps its own copy (`climb`), which is
  what gains smaller rungs. Also kept: the rungs done, what they add to the proof file, and each monthly check.

## Rulings

- **Both are screens of the Roadmap**, because that is where a document with a schema lives; Confidence Builder and
  Interview Ready are runs of steps. Each is reached from where her trial reaches it.
- **Her switch for a message on the morning is left out**: nothing here can send one.
- **A monthly check does not change the first check**, and the last one shown is the newest check over the one made in
  Confidence Builder.
- **"Start a new ladder" opens her "Choose a focus" step.** A new focus there makes a new ladder here.
- **A rung climbed is in the proof file through its Confidence moment**, not as a second line.
- **The countdown is for one job at a time**: the one it was opened from, or the first job at Interview when the page
  is opened by its address.

## Wording

Two entries dated 2026-12-03 in `journey/wording-changes.json` (`iv.countdown`, `cf.home`), for the author to agree.
