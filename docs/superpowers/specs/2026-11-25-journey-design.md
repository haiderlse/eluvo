# The journey: her eight areas inside the Eluvo app

Date: 2026-11-25. Status: draft 2 for the owner's approval. Reviewed twice: by a builder (eight gaps) and by Codex
(adversarial). What changed after the reviews is in section 13. Branch: `feat/journey` (from `feat/live-ali`).

Marked **(owner)** is what the owner decided. Marked **(open n)** needs the owner or the author of the trial to
decide (section 12). Everything else is a proposal, with its reason.

## 1. Intent

The owner's partner wrote "Eluvo foundations process flows, combined draft 8" (17 November 2026) and built a working
page of it, "Eluvo Trial" (version `1794966428-ef0b`). It holds eight areas on a map that lights up: Purpose, Values,
Goals, Strengths and skills, Stretches, then Roadmap, Interview Ready and Confidence Builder. A young person taps
through steps, keeps what they wrote, and ends with a resume, a plan, a job tracker and interview practice.

The Eluvo app today is a video call with Kim, an account system and a coaches page. It has none of the eight areas.

**(owner)** The eight areas become the product, inside the app. Quality and the experience of the person using it
come first. Signing in is optional for now. "Ask for support" leads to Kim, with a choice to talk to her or set up a
meeting. All eight areas in one release (see open 1).

Why it matters: the journey is the part of Eluvo that works for anyone, on any phone, at any hour, with no graphics
card behind it, and it gives a person something of their own to come back to. Kim is what no other careers tool has.
The journey is the spine and Kim the companion on it, not two products side by side.

## 2. What exists today

**Her trial** (one page, 1,615 lines, on Claude's artifact service)
- A small engine: each area is a list of steps (`say` lines, a `why`, a `body`, `ok`, `next`, `skip`), with shared
  inputs (chips, big choices, text, a 1 to 10 scale, tables) and bespoke screens (ranking values by pairs, the voice
  quiz, the resume builder with a Word download, the tracker, the practice room, the ladder).
- Content as data: 134 values in ten groups, seven voices (the app's six plus Alarm Bell), question bank by industry,
  ladders, example stories. Many lines are put together in code from pieces and the person's answers.
- State is one object saved to the browser, and to Claude's per-person store when signed in to Claude.
- Eight AI tasks, each a prompt built in the page. An "AI guide" switch; every step works with it off.
- "Ask for support" on every screen: a note saved on the device only, and four helplines. It says "a person from
  your support team will follow up", and nobody is told.
- 17 and under see "Not yet, but soon". Trial mode is on by default, so the Roadmap lock described in the document
  was never met by her testers.
- Not in the trial, only in the document: the "I don't know" and past-hurt support triggers, support flags with a
  named responder and a response time, the certificate's rules.

**The app**
- Static pages in a shared shell, four tabs: AI professional, Home, Professionals, More. A service worker caches a
  fixed list of files. `tools/build-site.mjs` has a fixed list of pages.
- A strict page policy: scripts and styles only from the site's own files.
- Accounts (off unless `OWNER_EMAIL` is set): a profile following her data dictionary draft 2 (74 fields), one
  validator for every write, consents (terms, privacy, AI, parts work, guardian), download and delete of one's own
  data, an admin page listing open support flags (stage 1 to 6, one of four fixed reasons, a responder).
- With accounts on, a signed-out visitor cannot call Kim, and there is no typed chat outside a call.
- `state-map.mjs` turns Kim's story state into profile fields and a `parts` record. `profile-line.mjs` tells Kim what
  the profile holds at the start of a call.
- Kim's brain: the owner's Claude subscription (owner only) or an API key. Hearing by Whisper at `/api/stt`. Kim's
  face needs this computer's graphics card, and outside visitors need a relay to see her reliably.
- People aged 17 and under can sign up today with a guardian's name and agreement.
- The only booking link is cal.com on `coaches.html`, a page that mostly speaks to coaches.
- The site is also published as a static copy with no server. No email is sent.

## 3. Goals, non-goals, anti-goals

**Goals**
1. Every step, screen and line of her trial is in the app, with her wording, for all eight areas. **(owner)**
2. It works with no account and no AI: answers stay in the browser. **(owner)**
3. A signed-in person's journey is saved to their account, follows them between devices, and is in their download
   and their deletion.
4. What the journey learns reaches Kim: on a call she knows the person's purpose, values, goals and voice.
5. "Ask for support" shows the helplines first, then Kim, then a person. **(owner)** It never promises what nobody
   will do.
6. A first-time visitor on a phone knows within a minute what Eluvo is and what to do first (section 5).
7. Phone first, usable by keyboard and screen reader, and the phone's Back button steps back.
8. When she changes the trial, we can see what changed.

**Non-goals (this release):** Kim running a flow by voice; a spoken mock interview with Kim on video; the "world map"
view inside the C-Quest story; the coach booking system (its own design, still waiting); email; "Starting and
growing in work"; professional review of a resume; a view for youth workers or institutions; AI help for people who
are not signed in.

**Anti-goals (a failure even if it "works"):** a step that needs AI or an account to finish; wording that drifts from
hers without a recorded reason; a support option that is offered and then fails; a promise of a person's follow-up
with no person and no time behind it; the page being usable as a general chatbot; answers reaching the AI or the
admin page without the person's say; losing answers when the connection drops, they sign in, or two devices differ;
the next person on a shared phone reading the last person's answers without any warning having been given.

## 4. Approaches considered

1. **Serve her page as it is.** Ruled out **(owner)**.
2. **Adapt her code.** Faithful by construction: it is the only running form of what she tested. But it is a
   prototype: one file twice the project's size limit, one changing global object, 76 inline styles the page policy
   blocks, a redraw of the page on most taps (focus and screen-reader position are lost), prompts built in the
   browser, no tests, no Back button. Meeting the app's rules is a rewrite with the prototype's shape still in charge.
3. **Rebuild from the Word document.** It holds the safety, consent and product rules the trial leaves out. But
   33,000 words are not a description of screens, and rebuilding from them guarantees silent differences from what
   she tested.
4. **Keep her words, rebuild the machine (chosen; both reviewers agree).** Her steps and wording become a reviewed
   content inventory (section 8). The engine, storage, screens and server side are written new, test first.

When sources differ: the trial governs wording and order; the document governs safety, consent, support and data
rules. Each difference found is listed for her, not silently resolved. The document's text is added to the
repository (`docs/journey/`) with her agreement, so the rules can be traced to their source. **(open 8)**

## 5. What the person sees

**First five minutes (new visitor, phone).** One path: a short welcome (what Eluvo is, in two lines) with two
choices, "Start my map" and "Talk to Kim". Starting the map asks a name and age, says in one line where answers are
kept ("on this phone only, until you sign in"), and goes straight into the first Purpose step. Within five minutes
they have a purpose sentence of their own on a keep card and one clear next action.

**Tabs.** `Map` (home) · `Kim` · `People` · `More`. The welcome is what a new visitor sees on the Map tab; install
and about move under More. **(open 2)**

```
 Eluvo                    [Ask for support]
 ------------------------------------------
  YOUR MAP        2 of 5 foundations done
   ( Why )---( Values )---( Goals )
       ( Skills )---( Voice )
            \
        ( Kit )--( Interview )--( Confidence ) --> flag: your job
  Next step: Goals                 [Carry on]
  Purpose   "To help customers..."      Done
  Values    Honesty • Family • Growth   Done
  Goals     Not started
 ------------------------------------------
   Map        Kim        People      More
```

- **A signed-in person** is not asked their name and age again; the account's are used.
- **Ages.** 17 and under see "Not yet, but soon". **(open 3)**
- **The map and the list are the same progress.** The list is the plain view for screen readers and for sitting
  with a coach. Each row shows the keep card's short line.
- **A step:** progress bar, the guide's lines, "Why I'm asking", the input, Back / Save and leave / Next. Only the
  part that changed is redrawn. On a new step, focus moves to its heading. Each step has its own address, so the
  phone's Back button goes back one step.
- **Finishing an area:** it lights up, the keep card can be copied or downloaded, the next area is offered. All five
  foundations lit gives the Foundations certificate.
- **The Roadmap areas are not hard-locked.** They are marked "best after your foundations", and Interview Ready has
  a plain way in for someone with an interview coming. Reason: her testers never met the lock, and a locked door the
  day before an interview is the worst moment to fail someone. **(open 4)**
- **The guide.** **(open 5)**
- **Where Kim's story fits.** C-Quest is offered inside Stretches as the practice scene ("Try this with Kim"), and
  stays on the Kim tab. It is depth for those who want it, never a step the map needs.
- **What brings them back.** The Roadmap's own weekly check-in: one small action they chose, shown on the map as
  "This week". No streaks, no points, no guilt, as her document says.
- **AI help** (signed-in only): her buttons, shown when the server can answer and the person has agreed. A draft is
  always shown as a draft to accept, edit or drop. Signed-out people see "Sign in for help with wording"; every
  step still works without it.
- **Speaking an answer** in the practice room uses the microphone button when the server has hearing.
- **This phone.** More has "Clear my answers from this phone". Signing out asks whether to leave them on it.
- **Trial tools** (example answers for "Sam") are shown to the owner and admins only.
- **On the static copy** the journey works in full on the device: no Kim, no AI, no account.

## 6. Ask for support

The button is at the top of every screen. Two more things open the sheet: "I don't know" typed in a text box (after
the easier options are offered), and a short fixed word list in Stretches. The word list only opens the sheet,
gently. It detects nothing, decides nothing and never tells anyone: a list of words cannot judge distress.

The sheet, top to bottom:

1. **If you are not safe or need to talk now:** 000, Lifeline 13 11 14, Kids Helpline 1800 55 1800, headspace
   1800 650 890, as tap-to-call links. Always shown.
2. **Talk to Kim now.** "Kim is an AI. She can listen and help you think. She is not a counsellor or an emergency
   service." Opens the call page in Free chat with a note of where the person was. With accounts on, a signed-out
   person is asked to sign in first, and told so on the button. When Kim cannot take a call, the line says so and the
   others remain.
3. **Talk to a person.** A new short page for young people ("Book a time with Kim Ali"), using today's booking link
   until the booking system exists. Not the coaches page.
4. **Ask a person to follow up** (signed-in only, and only if open 6 is settled). The person presses it knowingly;
   it adds a support flag (the reason and the area, never their words) and shows who will get in touch and by when.

Her trial's line "a person from your support team will follow up" is not used unless option 4 is on.

Before this is offered to anyone outside: Kim on an API key (the subscription is the owner's only) and a video
relay. And before release, a person qualified to judge it reads Stretches and this sheet. **(open 7)**

## 7. How it is built

**Browser** (`journey.html`, `journey.css`, folder `journey/`; standard JavaScript modules, which the page policy
allows and Node loads directly in tests):
- `engine`: pure functions. `(state, action) -> new state`; which step is next; whether a step is complete.
- `content/`: one file per area (section 8), and the lists (values, voices, questions, ladders).
- `kinds/`: one small file per input kind and per bespoke screen.
- `store`: saves every change to the browser at once; when signed in, sends the changed area to the server shortly
  after, and again when the connection returns.
- `docx`: builds the resume's Word file in the browser.
- No file over 800 lines, no inline styles, no markup built from strings. The pages are added to the build list and
  the service worker's list.

**Server**
- **One source of truth:** `journey_areas(user_id, area, data, rev, updated_at)`, one document per area per person,
  with its own schema matching the trial's answers (types, lengths, allowed choices).
- **Profile fields are a copy, never a second original.** After a save, the fields the data dictionary names are set
  from the area document in the same transaction (voice as a `parts` record, as today). Fields set this way are
  shown on the profile page as "from your map" and changed only in the journey. Where the dictionary's limits are
  shorter than the trial allows, the dictionary is widened to draft 8; nothing is cut short.
- **Two devices.** A save carries the `rev` it started from. If the server's is newer, nothing is thrown away: the
  person sees both versions of that area and picks one.
- `GET/PUT /api/journey/:area`: signed-in only, same origin and rate limits as the profile routes. In the person's
  download; removed by their deletion.
- `POST /api/guide { task, data }`: the eight AI tasks, signed-in with AI consent only. Each prompt is a file on the
  server; the page sends a task name and the answers that task needs, size-capped. Rate limited per person.
- **Stretches** asks for the parts-work consent before it starts, signed in or not, in her wording, and can be
  skipped safely. It asks only about present-day work and study. What the do-not-collect list forbids is not asked
  and not saved.
- Seven voices everywhere: Alarm Bell is added to Kim's rules, the story page and the profile's choices.
- Privacy notice v3 names the journey, the resume details and the follow-up request.

**Signing in with answers already on the device:** if the account has none, they are moved up. If both exist, the
person picks per area, as for two devices.

**Resume contact details** (full name, phone, email, suburb): a resume needs them, so a signed-out person may type
them, with a line beside the fields saying they stay on this phone. **(open 9)**

## 8. Keeping her words

A scan for "every visible line" would not work: the trial builds many lines in code from pieces and answers. So:

- Each area's content file is an inventory: every line has a stable id, its text or pattern, the step it belongs to
  and the condition it appears under.
- The inventory is made once by hand from the trial, area by area, and she reads each area's rendered screens
  against her trial before it counts as done.
- Tests render each area for a set of fixed example people (including "Sam") and compare the screens' text with saved
  copies. Any later change to wording shows as a difference and needs an entry in `wording-changes.json` (line id,
  reason, date, who agreed).
- A new trial version is compared with the saved one by an ordinary text comparison, and the changed lines are
  carried into the inventory by hand.

## 9. Order of work

1. The machine: engine, store, inputs, the welcome, the map and list, the support sheet, the content format.
2. The five foundations.
3. Roadmap: kit (aim, resume and Word file, LinkedIn, cover letter), monthly plan, tracker, check-ins, review.
4. Interview Ready and Confidence Builder.
5. Server: saving, the copy to the profile, download and deletion, the guide's tasks, privacy v3.
6. Kim: seven voices, the support hand-off, the profile line, the practice scene link.
7. The whole journey walked in a browser as "Sam" at phone and desktop widths, by keyboard, and by her.

Each stage is test first and reviewed. **She tries each stage through a private link when it is finished**, so her
corrections arrive during the build, not after it. Nothing is released to others until 7 passes. This is the largest
piece of work on Eluvo so far.

## 10. What this does to other work

- **Coach booking:** still waiting for approval. It becomes "Talk to a person", so it follows this.
- **Kim polish:** waits, except the API key and relay in section 6.
- **`feat/live-ali`** (12 commits, not merged): this branch sits on it, so it should be merged to `main` first.

## 11. Left to the builder

File names inside `journey/`; the exact schema per area; how the map is drawn in the app's colours; the zip writer;
rate limit numbers; how the step address is written; the fixed example people for section 8.

## 12. Open decisions

1. **One release or two.** **Decided 2026-11-25, with the five foundations built and seen working: one release.**
   Nothing goes to people outside until all eight areas pass stage 7. (As first written:) The owner chose all eight at once. Codex's view: that conflicts with quality first;
   release the five foundations with support and saving, and show the Roadmap areas as "coming next" until they pass
   the same checks. Proposed: build in the order of section 9 either way, and decide at the end of stage 2, when the
   foundations can be seen working.
2. Does the map replace the Home tab? (Proposed: yes, with the welcome for new visitors.)
3. Ages: her document turns away 17 and under; the app lets them sign up with a guardian. One rule is needed for
   the whole app, not two. (Proposed: hers, with under-18 sign-up closed; existing accounts kept.)
4. No hard lock on the Roadmap areas? (Proposed: no lock, as in section 5. Her document says locked.)
5. Is the guide named Kim, or the trial's "Eluvo guide"? For Kim: one guide across the app. Against (Codex): the
   name suggests a live AI is present when the lines are written ones, and Kim is not always available. (Proposed:
   "Eluvo guide" for the written steps, as she wrote it; Kim by name wherever a call is offered.)
6. Who follows up a support request, and within what time? Without a name and a time, option 4 stays off.
7. Who reviews Stretches and the support sheet before release?
8. Her agreement to use the trial's wording and keep her document and a copy of the trial in the repository.
9. Resume contact details: device only for signed-out people; saved to the account for signed-in people, named in
   the privacy notice? (Proposed: yes. Codex would not keep them on the device at all; a resume cannot be built
   without them.)
10. The trial's age choices overlap ("26 to 40", "40 and over") and differ from the dictionary's ("41 and over").
    (Proposed: the dictionary's.)

## 13. What the reviews changed

- Support: no silent flag; an explicit follow-up request that exists only with a named person and a time; Kim
  described as an AI and not as escalation; the word list only opens the sheet; a page for young people in place of
  the coaches page; sign-in stated before "Talk to Kim".
- AI help: signed-in people only, so nobody anonymous spends the API key and consent is a real record.
- Data: area documents are the one source; profile fields are a marked copy; no answer is discarded on a clash;
  clearing a phone and a warning about shared phones.
- Wording: an inventory with ids and rendered-screen comparisons, in place of scanning for lines.
- Experience: the first five minutes, where C-Quest fits, and the weekly check-in as the reason to return.
- Roadmap lock: proposed off. One release: put back to the owner as open 1.
- Corrected: the trial's line count; that her testers never met the lock; how the voice is saved.
