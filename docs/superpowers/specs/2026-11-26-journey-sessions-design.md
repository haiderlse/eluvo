# The journey as guided sessions: design

**Status:** draft 2, approved by the owner on 2026-11-26 ("Yes we are in the right direction"). The open decisions in
section 17 keep their proposals until the owner decides them.
**Amends:** `2026-11-25-journey-design.md` (draft 2, approved). This document replaces its section 5 (what the person
sees) and section 9 (order of work). Everything else there stands: her wording, the eight areas, saving, the server,
Ask for support, Stretches' consent, Kim, and its open decisions.
**Wireframes:** https://claude.ai/artifact/AErwXz91sifv83cNWEpotJ (layout and flow only, not the final look).

## 1. Why

Plans 1 to 3 rebuilt her trial faithfully, and it shows. Nearly every screen has the same shape: read a speech bubble,
tap some options, press Next. The data and logic underneath are sound, but as an experience it is a long form, and a
long form is where people give up. The owner wants something that feels designed: varied, fun, easy on a phone, and
professional.

The aim does not change. A young person finishes with their why, values, goals, strengths, a resume, a plan and
interview practice. What changes is how each step is shown: as short guided sessions made of different activities,
each introduced by a short pre-made clip, with AI help for wording and a live call with Kim where talking helps.

## 2. Who it is for, and how they use it

- Young Australians, 18 to 25, looking for work. Most use a phone; many are on prepaid data. Some are anxious about
  work; some find reading hard.
- They come in short bursts: on a bus, between shifts, or at a provider's office with a coach beside them.
- What brings them back is seeing something real come out of it: a sentence that sounds like them, a resume page
  filling in. Not points.

## 3. Goals, non-goals, anti-goals

**Goals**
- Every area is one to three sessions of 5 to 15 minutes. Each says up front what the person will leave with ("You'll
  leave with: your top three values").
- One task per screen, and no two screens in a row look the same unless they must.
- Every session can be watched or read, every step is done as an activity, and every step that asks for their own
  words has help on hand (section 6).
- Her steps and words stay, character for character. Only how they are shown changes.
- The data and logic built in plans 1 to 3 carry over.

**Non-goals (this release)**
- Kim leading whole areas by voice. She is offered at two chosen moments instead (section 6).
- A spoken mock interview with Kim. This is a non-goal of the approved design, and it stands.
- A native app. It stays a web app, installable from the phone's browser.

**Anti-goals (a failure even if everything works)**
- Streaks, points, levels, leaderboards, "you're behind" messages, or fake urgency.
- Video that is required, or that plays with sound by itself.
- A swipe that is the only way to do something.
- AI presented as a person, or an AI draft saved without the person choosing it.
- Looking childish. These are adults; the tone is hers: warm, plain and direct.

## 4. Approaches

| | What it is | For | Against |
|---|---|---|---|
| A. Kim leads | Each area is a live call or chat with Kim | Most distinctive; uses what is built | One caller at a time; her video does not reach every network; free speech will sometimes be turned into the wrong answer |
| **B. Guided sessions** | Short sessions: a clip, then varied activities, then what you earned; AI helps with wording | Clips cost nothing per person; works offline as text; every step is reliable | Clips and illustrations have to be made |
| C. Restyle | The same form with better visuals | Cheapest | Still a form |

**Chosen: B** (owner, 2026-11-25), with A's live call offered where talking beats tapping.

## 5. A session

1. **On the home screen**, a card for the next session: its name, its minutes, and what they will leave with.
2. **Start:** the guide's clip (30 to 60 seconds) with captions, "Read it instead" beside it, "Skip to the activity",
   and a short list of what the session holds. Nothing plays until it is tapped.
3. **Activities**, one per screen, with a segmented progress bar. Her "Why I'm asking" lines sit behind a small link
   where she wrote one. Ask for support is always in the corner. × leaves and keeps everything.
4. **End, "what you earned":** the keep card, where it goes next ("Your goals will offer 'It fits my values'"), the
   next session with its minutes, and "That's enough for today" as an equal choice.

Leaving mid-session saves. The home card then says "Carry on: Values, part 2" and opens at the same screen. On the map,
an area's spot fills a segment per session, and lights fully when its last session is done.

## 6. Watch, do, and help with the words

- **Watch or read.** At each session's start and at a few teaching moments: the guide's clip, or the same words as
  text. The words are hers: her `say` lines become the scripts.
- **Do.** Every step is an activity (section 8).
- **Help with the words.** Only on screens that ask for their own words (Build it, Story, and her text boxes).
  Screens with nothing to word (Pick, Card deck, Dial and the like) have only "Why I'm asking" and Ask for support.
  "Help me word it" opens a sheet with whichever of these the screen has:
  - **Her phrases and sentence starters**, where she wrote them.
  - **"Say it out loud":** speech to text through Eluvo's server, which turns it into words and keeps nothing. It works
    signed out, as the server allows today, says so beside the button, and is named in privacy notice v3. It is not
    offered in Stretches until the person who reviews Stretches has seen it (approved open 7).
  - **AI drafts**, only at her eight AI tasks and as the approved design sets them: signed in, with consent, labelled
    as AI, and nothing saved until they pick one. The eight: purpose sentences, the resume summary, the LinkedIn
    About, the cover letter, tailoring an application, "Tell me about yourself", SER to STAR, and interview feedback.
    No new AI task without her agreement.
  - **"Talk it through live"**, at two moments this release: the purpose sentence (a call with Kim), and Stretches'
    kind reply (the approved "Try this with Kim" practice scene). It hands off one way. Kim is told the step and its
    question, and their answers only if they agree. Nothing comes back into the activity; they finish the step
    themselves afterwards.

## 7. The guide in the clips

The guide is a role, not Kim. Kim stays the live AI coach on the Kim tab and in "Talk it through live". The written
lines keep her "Eluvo guide" (open 5 of the approved design).

Who presents the clips is the owner's choice (open 1):

| Option | For | Against |
|---|---|---|
| A filmed presenter (a young adult or a coach) | Most trust; real | A reshoot whenever her wording changes; one face cannot reflect everyone |
| An AI presenter (a generated face, no real person, labelled as AI on every clip) | Cheap to remake | Some young people distrust it; beside Kim it may confuse. The avatar service on this machine might render it, untested |
| Voice over illustration (narrated, captioned animation, no face) | Cheapest to change; nothing uncanny; suits an illustrated app | Less personal |
| A cast of guides (any of the above, more than one) | More young people see someone like them | More to make |

**Proposed:** make the Values introduction two ways, filmed on a phone and as voice over illustration. Show both to
her and to five young people, then choose. Each clip names its guide in the content, so a cast can come later with no
code change.

## 8. The activity kit

Each activity is one screen pattern, drawn by one file and reused across areas. Each works by touch, keyboard and
screen reader. Every gesture has buttons that do the same (WCAG 2.2: 2.5.1 and 2.5.7). Motion stops under "reduce
motion". The last column is what is saved today (plans 1 to 3), which does not change.

| Activity | What the person does | Used for | Saved as |
|---|---|---|---|
| Watch | Plays the guide's clip, or reads it | Every session start; a few teaching moments | nothing |
| Pick one | Taps one big card | Many | text |
| Pick a few | Taps tiles, often with a picture or icon; "I'm not sure"; "Something else" | Reasons, energy, people to help, areas, industries, tickets | list |
| Card deck | One card at a time: Keep / Not me, or three answers; swipe or tap; undo; "See all as a list" | Collecting values; skills used; confidence and energy per skill; confidence per situation | list, or a record per item |
| This or that | Two big cards; pick one, or skip | Values pairs; Stretches scenes | list of picks |
| Scene | An illustrated moment, a question, three to five reactions | Values moments; Strengths' six moments; Stretches' seven; "what your head says" | text per moment |
| Reveal | The app shows what it noticed from earlier answers; "That's me", or change it | Purpose "what I'm noticing"; Values podium; "you lean on"; the loudest voice; strong and grow | worked out |
| Build it | A sentence whose gaps are filled by tapping pieces or typing; live preview | Purpose sentence; what a value means; the goal; if-then plan; kind reply; why this job; milestones | text |
| Story | Three or four short boxes with sentence starters; the finished answer previewed | SER examples; STAR stories; "Tell me about yourself" | texts |
| Dial | 1 to 10 (ten buttons), or a three-step dial | How sure; how loud; confidence | number or text |
| Commit | One small action, and when: today, tomorrow, this week | Purpose test; first step; first rung; confident actions | texts |
| Ladder | Steps from easy to hard: edit, add, remove, move up or down; later, climb them | Confidence Builder | list |
| Practise | Say it out loud: record on the phone and play back (never uploaded, gone when they leave), or type; then a self-check, AI feedback or a live call | Kind reply; "Tell me about yourself"; the practice room | only what they type |
| Learn cards | Short cards to step through or flip. Her tables become these: a table does not fit a phone | Interview types; what they're really asking; three tests; nerve tools; people like you | nothing |
| Breathe | A guided breath, in for four, out for six; a counted version when motion is off | Nerves into fuel; the interview countdown | nothing |
| Copy and send | A message to copy and send themselves | What others see; follow-up; feedback; LinkedIn | nothing |
| Document | A page that fills in section by section, with a preview and a download | Resume; cover letter | as plan 3 |
| Board | Job cards moving through stages, by buttons | Job tracker | as plan 3 |
| Check-in | Thirty seconds: a face, this week's numbers, a moment | Weekly | as plan 3 |
| Recap | The month as a few big cards, then three questions | Monthly review | as plan 3 |
| Earned | What they made, where it goes, what is next | Every session end | the keep card |

## 9. Every area, step by step

Her step titles are on the left. "Sessions" are new groupings of her steps; the order of her steps does not change.

### Purpose: one session, "Your why", about 12 minutes. You'll leave with: your purpose in one sentence.

| Her step | Activities |
|---|---|
| Your why | Watch (her opening lines) → Pick one: do you know your why? ("Yes" opens a box for their own words) |
| Your why right now | Pick a few: reasons → Pick one: which matters most (shown as a podium) |
| What gives you energy | Pick a few with pictures, up to three → a second screen, optional: what drains you |
| Who you'd like to help | Pick a few with icons, up to three |
| What people come to you for | Pick a few, up to three |
| What I'm noticing | Reveal: her "Here's what I'm noticing" → that's me / mostly / not really (back to reasons) |
| Your purpose in a sentence | Build it: To [do what] for [whom], so that [your why]; verbs to tap; Help me word it → Pick one: her three tests |
| What spoke up | Pick one: the seven voices as characters, or "None" → her reply for that voice |
| Test it in real life | Commit, optional: one small test this week |
| (end) | Earned: the sentence; can be saved as an image |

### Values: two sessions

**"Collect what matters", about 10 minutes.** You'll leave with: the values that feel true for you.

| Her step | Activities |
|---|---|
| What we're looking for | Watch (her lines, with her three tests) → Pick one: do you know your values? |
| A time you felt proud / something bugged you / what you must have | Scene, three times: pick up to two moments → a short card deck of that moment's values (Keep / Not me) |
| Look through all the values | Card deck by group: ten groups, any order, "See all as a list"; at least three kept |

**"Choose your top three", about 10 minutes.** You'll leave with: your top three and what each means to you.

| Her step | Activities |
|---|---|
| Your shortlist | Pick a few: up to six of those kept, each with its meaning |
| Compare them | This or that: up to 15 pairs; skip allowed |
| Your top three | Reveal: a podium; move any up or down (her pick-lists become buttons) |
| Make them yours | Build it, once per value: tap a phrase or write your own |
| Review with fresh eyes | Pick one: these are mine / later / let me change something |

### Goals: one session, "Your next three months", about 12 minutes, and about 6 more for each goal added

You'll leave with: a goal, a first step and a plan for when it gets hard. Adding a goal carries on in the same
session, as her loop does today. Goals lights when they say that's enough (or have three), as now, and so counts for
the certificate as now.

| Her step | Activities |
|---|---|
| Your goals for three months | Watch (her lines, with their why and the date) → Pick one: a goal in mind? |
| Pick your areas | Pick a few with pictures: six areas, up to two |
| Picture it | Pick one with pictures: "It's [date] and you're pleased. What happened?" |
| Your goal | Build it: "[goal] by [date]" → Pick one: is it in your hands? (her reshape tip) |
| Why it matters | Pick a few (their why and values offered when they have them) |
| What might get in the way | Pick one: the voices as characters → Build it: the if-then plan, filled from the voice |
| Your first step | Commit: one small thing, and when |
| How sure are you? | Dial 1 to 10; under 7, "Make it smaller" returns to the goal |
| Another goal? | Pick one: another / that's enough → Pick one: when to check in |
| (end) | Earned: each goal with its first step and plan |

### Strengths and skills: two sessions

**"What you can do", about 12 minutes.** You'll leave with: your skills, and which you can do on your own.

| Her step | Activities |
|---|---|
| The doing and the being | Watch → Pick one: do you know them? |
| What you've done | Pick a few with icons: parts of life → a screen for each part picked: what you did there |
| Skills you used | Card deck: one skill at a time, "I've done this" / "Not yet", by group; add your own |
| How confident are you? | Card deck, three answers: on my own / with some help / still learning |
| Energy check | Card deck, three answers, for the skills they can do on their own (passed over when none) |
| Tickets and licences | Pick a few with icons |

**"You at your best", about 12 minutes.** You'll leave with: your strengths and up to three SER examples.

| Her step | Activities |
|---|---|
| Six quick moments | Watch (the eight C's, each with its badge) → Scene, six times, one moment per screen |
| Your strengths | Reveal: "you lean on …" as badges → Pick a few, up to three, each with its meaning |
| What others see | Copy and send, optional; paste replies |
| Your SER examples | Watch (SER, short) → Story, one to three times: skill, example, result, with her examples to start from and "Say it out loud"; shown as a resume line |

### Stretches: two sessions, behind its own yes

**"Meet your loudest voice", about 10 minutes.**

| Her step | Activities |
|---|---|
| What sometimes gets in your way | Watch or read her three lines → her two choices. Nothing after this opens without the yes |
| Find your loudest voice | Scene, seven times, one moment per screen; "Previous moment" |
| Your loudest voice | Reveal: the character card (what it says, how it has helped, how it holds you back). A tie, or the Leader all the way: This or that between characters |
| Give it a name | Build it, optional (the gentle box of plan 2) |

**"Lead it", about 12 minutes.** You'll leave with: a kind reply to your voice.

| Her step | Activities |
|---|---|
| When it shows up | Pick a few |
| What it's trying to do for you | Pick one |
| What it's worried about | Pick one |
| Your kind reply | Build it: a speech bubble (gentle box) and the C to build → Practise: say it out loud on the phone, or "Try this with Kim" (the approved practice scene) |
| See it at work | This or that, twice: the voice or the Leader, with her line for each |
| How loud is it now? | Dial, three steps: quiet / noticeable / loud |
| (end) | Earned: the character, their reply, the C to build. Copy or download only: never saved as an image |

### Roadmap: a home base, four short kit sessions, and a rhythm

| Part | Activities |
|---|---|
| Roadmap home | The resume as a page filling in; "This week"; the job board (wireframe 8) |
| What you're aiming for | Session "Your aim", about 5 minutes: Watch → Pick a few with icons: industries → Pick a few: roles → Reveal: how it fits you → Pick one twice: kind of work, travel |
| Your resume | Session "Your resume", about 15 minutes, can be split: Document, a section per screen; the page grows; Help me word it on the summary (her AI task); Download as Word |
| LinkedIn (optional) | Session, about 5 minutes: Pick one → Copy and send, three times (Help me word it on the About: her AI task) → done |
| Cover letter starter | Session, about 5 minutes: Document (Help me word it: her AI task) → Save |
| This month | Once a month, about 5 minutes: Pick one with icons: time a week → two counters (− and +) for searches and applications, with her ranges → Build it for each other goal → the voice card → Pick one: how often to check in → Commit: Save my plan |
| Tracker | Board: her six stages, moved by buttons; "+ I did a job search"; a job opens as a sheet with her help for its stage (tailoring an application: her AI task) |
| Check-in | Check-in, thirty seconds |
| Monthly review | Recap: the month in big cards → Build it, three times |

### Interview Ready: three sessions and a countdown

**"Get ready", about 15 minutes.** You'll leave with: your answer to "Tell me about yourself".

| Her step | Activities |
|---|---|
| Interviews | Watch → Pick one: how do you feel about interviews? (very nervous: her note, their reply, the way to Confidence Builder) → Learn cards: three tests for a good answer |
| Types of interview | Learn cards (her table) |
| What they're really asking | Learn cards (her three things) → a short quiz: which of the three is this question asking? |
| Tell me about yourself: Why, What, Where | Story: Why, What, Where, started from their earlier answers; Help me word it (her AI task) → Pick one: a closing line ("land the plane") → Practise: say it out loud on the phone |

**"Your answers", about 20 minutes, can be split.**

| Her step | Activities |
|---|---|
| Why this job? | Build it, started from their purpose |
| Two shapes: SER and STAR | Watch → Story: STAR, started from an SER example; Help me word it (her SER to STAR task) |
| Tricky questions | Pick a few → Build it for each, with her tip |
| Your questions for them | Pick a few: two |

**"Practice room", about 10 minutes, any number of times.** Pick one: type; Pick one: level → one question per
screen, Practise → a self-check (her trial's), or AI feedback on what they typed (her task) → Earned. Interview Ready lights after the first
full practice, as in her trial.

**Countdown** (opened from a job at Interview on the board): Learn cards for the night before and the day; Build it:
What and Where for this job; Breathe; afterwards, Pick one and a note.

### Confidence Builder: two sessions, then a ladder to climb

**"Where you're at", about 10 minutes.**

| Her step | Activities |
|---|---|
| Confidence is already in you | Watch → Dial: how confident overall |
| Your confidence check | Card deck: one situation per card, a 1 to 10 dial on each |
| Choose a focus | Reveal: where you're strong and where to grow, as bars → Pick one: the focus (hers suggested) |
| What gets in the way | Scene: what does your head say? → the reply (their own, when it is their voice) |

**"Your ladder", about 15 minutes.** You'll leave with: a ladder of small steps.

| Her step | Activities |
|---|---|
| Your proof file | Build it: three things you did anyway (tiles to start from), and one thing you were thanked for |
| Your confidence ladder | Ladder: edit her rungs → Dial: how sure about the first rung (under 7: add an easier one) |
| Nerves into fuel | Breathe → Pick one: your go-to tool |
| Confident actions | Pick a few: two |
| People like you | Learn cards (marked as examples, not real people) → Build it: what could you try? |

Afterwards, Confidence Builder's home holds the ladder (climb a rung: "How did it go?"; or make it smaller), the proof
file, an encouragement message to copy and send, and the monthly check (the card deck again, beside the first).

## 10. Home, the map and the weekly rhythm

- **First visit:** three short cards (what Eluvo does, how sessions work, stop any time), then name and age, then
  straight into Purpose's first activity, or "Later".
- **Home:** the path, lit by session; one next-session card with its minutes and what it gives; what they have kept;
  and "This week" once a month plan is saved (as plan 3).
- **Coming back after weeks away:** the same home, "Welcome back", and nothing about time away.

## 11. Fun, without pressure

- **Variety:** the activity changes from screen to screen.
- **A cast to know:** the seven voices and the Leader drawn as characters. Met in Purpose, named in Stretches, met
  again in Goals, Confidence Builder and Interview Ready.
- **Reveals:** moments where the app reflects them back, as her "Here's what I'm noticing" does.
- **Things that grow:** the values deck, C badges, SER stories, the proof file, the resume page.
- **Bridges to real life:** most sessions can end with one small action, shown later as "This week".
- **Motion with meaning:** a card flips, the path lights, the resume fills. Never decoration that slows them down.
- **Sharing, if they want:** a purpose or values card saved as an image. Never Stretches.
- **Left out on purpose:** streaks, points, levels, leaderboards, and sound by default.

## 12. Accessibility, data and offline

- WCAG 2.2 AA, as before. Clips have captions (1.2.2) and their full text as "Read it instead" (1.2.3), and never
  play by themselves. Every gesture has buttons. Targets at least 44 px; contrast at least 4.5 to 1.
- **"Read this to me"** on every screen, using the phone's own voice, for anyone who finds reading hard (open 4).
- **Data:** clips aim at 2 MB or less each, load only when tapped, and a setting chooses "Play clips: always / on
  Wi-Fi only / never". Text and activities work offline as now; clips need a connection; "Read it instead" always works.
- **Private:** recordings in Practise stay in the phone's memory and are gone when they leave the screen. Stretches'
  boxes keep plan 2's gentle check.

## 13. What has to be made

- **Clips:** about 17 (one per session start, a welcome, and short ones for the eight C's, SER and STAR), 30 to 60
  seconds each, about 12 minutes in all. The scripts are her lines; she approves each one.
- **Illustrations:** about 26: eight characters (seven voices and the Leader), about 17 scenes, and the map. Plus
  about 100 icons (energy, people to help, parts of life, goal areas and pictures, industries, tickets, interview
  types, nerve tools), many from an open-licence set (open 2).
- **A visual direction:** two or three looks on the same two screens; the owner picks one (open 3).

## 14. What stays and what changes in the code

**Stays:** the engine and the saved answers with their checks; her wording and lists; addresses; the Roadmap's logic,
the resume and its Word file; the proof bank; Ask for support; the certificate; the offline copy; most of the 1,490
tests (those about how screens look will be rewritten).

**Changes:**
- Each area's content gains `sessions` (which of her steps, the title, the minutes, what it earns, its clip), and
  each step an `activity` (and pictures for its options). Her text does not move.
- A session player replaces today's step screen. It draws each step with its activity, and falls back to today's
  drawing for any step without one.
- Where one of her steps asks several things on one screen, the player shows them as separate screens within the step.
  The step still finishes as one, so the saved answers do not change.
- New: about 12 activity files, the clip player, the home screen, and the Roadmap's screens redrawn.
- Clips and pictures are served as files. Clips are never kept for offline use; pictures are small enough to keep.

## 15. Order of work

1. **Look:** two or three visual directions and the test clip pair (design work, no code).
2. **Pilot:** the session player and the activities Purpose needs, with Purpose as a session, text only ("Read it
   instead" stands in for the clip). Tried by her and five young people; what fails is changed.
3. The other four foundations as sessions.
4. The Roadmap redrawn: home, board, document, check-in, recap.
5. Interview Ready and Confidence Builder, built as sessions from the start.
6. Clips and illustrations in, once her scripts are agreed.
7. The server: saving, AI help, privacy notice v3 (was plan 5).
8. Kim at the live moments (was plan 6).
9. The whole journey walked, by her and by young people. Nothing is released before this (one release, decided
   2026-11-25).

## 16. How we'll know it works

- **Testing with young people:** five per round, watched as they do a session, over a few rounds. We note where
  they hesitate, skip or give up.
- **Signs it works:** they finish the sessions they start; times stay near the estimates; they reach a downloaded
  resume; they say it felt like it was about them.
- **Counting in the live app** needs a privacy decision first (open 5).

## 17. Open decisions

1. **Who presents the clips** (section 7). Proposed: make one clip two ways, test, then choose. The narrated version
   of the Values introduction is made (2026-11-27: 54 seconds, her words, a computer voice standing in for an
   Australian one); the filmed version waits for a presenter. Its script is on the design canvas.
2. **Where the illustrations come from:** an illustrator, a licensed set, or AI-made. Proposed: an illustrator for the
   characters and scenes, an open-licence set for the icons.
3. **The look:** decided by the owner on 2026-11-27 ("C more"): **Look C, "Your words"**. Bold lettering in one
   family (Bricolage Grotesque); white, ink #16133A, ultramarine #2B3BFF, mist #E9EBFF and highlighter #FFE45E;
   the person's own words highlighted as the main thing on screen; photographs of young people at work, bought or
   shot, where the look calls for them. Shown on the design canvas ("Three looks") and as a clickable Values
   session with a recording of it.
4. **"Read this to me" on every screen.** Proposed: yes.
5. **Counting use:** none, or opt-in anonymous counts of sessions started and finished. Proposed: none until the
   privacy notice covers it.
6. **Her agreement** to the same steps and words regrouped into sessions, and to her lines being spoken in clips.

## 18. Calls I made

- Values, Strengths and skills, Stretches, Interview Ready and Confidence Builder each split into two or three
  sessions, at the natural breaks in her steps.
- Her tables become learn cards; a table does not fit a phone.
- Her steps that ask several things on one screen become several screens.
- Purpose's "What gives you energy" keeps her limit of three, as picture tiles rather than a card deck.
- Stretches' keep card can be copied or downloaded, never saved as an image.
- Clips never play by themselves, and a data setting controls them.
- A role taken off the resume, a job removed and other deletions keep plan 3's behaviour; nothing here changes saving.
- After the builder check:
  - AI drafts only at her eight AI tasks. On other wording screens: her phrases and "Say it out loud". Nothing on
    screens with nothing to word.
  - "Say it out loud" works signed out and keeps nothing, as the server allows today. Not in Stretches until it is
    reviewed.
  - "Talk it through live" at two moments only, handing off one way: Kim is told the step, and nothing comes back.
    The approved non-goal (no spoken mock interview with Kim) stands, so the live buttons in the practice room and on
    the ladder are gone from the wireframes.
  - Goals stays one session: adding a goal carries on in it, and Goals lights when they say that's enough, as now.
