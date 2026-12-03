# The journey's server work: plan for the owner (step 7)

**Status:** proposed 3 December 2026. Nothing here is built until the owner says yes.
**Builds on:** `2026-11-25-journey-design.md` section 7 (the server, as approved) and `2026-11-26-journey-sessions-design.md`
section 15, step 7. This note says how that work is split, what each part needs from the owner, and the order.

## Where things stand

- All eight areas are built and live. Everything a person writes stays in their own browser.
- On the live site accounts are **off**, and the server has **no AI to answer with** for anyone but the owner. Both are
  switches the owner controls, not code that is missing: the account system (sign-up, sign-in, profile, download,
  deletion) is already in the server and tested.
- The privacy notice that is live does not mention the journey. The draft for the adviser is
  `docs/launch/privacy-notice-draft.md`; it still needs who runs Eluvo and a contact email.

## The four parts

### 1. Saving to an account
A signed-in person's journey is kept on the server, follows them between devices, is in their download and goes with
their deletion. Signed-out, the app works exactly as today.
- One document per area per person, with a revision number. The server checks every save against the same rules the
  browser uses (it loads the same files), so nothing gets in that the app could not have made.
- Two devices: a save that started from an older copy is never thrown away and never overwrites. The person sees both
  versions of that area and picks one.
- Signing in with answers already on the device: moved up when the account has none; picked per area when both exist.
- Resume contact details are saved to the account for a signed-in person, and named in the privacy notice.
- **Needs from the owner:** accounts turned on for the live site (your email as the owner's, set by you on this
  computer; I do not read that file), and the age rule decided (open decision 3 of the first design: her document
  turns away under-18s; the account system lets them sign up with a guardian).
- **Can be built and tested before that:** all of it. It stays inert while accounts are off.

### 2. Her eight AI tasks
"Suggest two sentences" (Purpose), "Improve my summary", "Polish my About section", "Polish my letter", "Tailor my
application" (Roadmap), "Draft it for me" and "Turn it into STAR" (Interview Ready), and feedback on a practice answer.
- One route on the server. The page sends the task's name and only the answers that task needs; her prompt for each
  task is a file on the server, word for word from her trial. Signed-in only, after the person has agreed to AI help,
  with a limit per person. A draft is offered, never written over what they typed.
- Every step keeps working with AI off, as now.
- **Needs from the owner:** an Anthropic API key with a spending limit. The owner's own Claude subscription must not
  answer for other people.
- **Can be built and tested before that:** all of it, against a stand-in. The buttons stay hidden until a key is set.

### 3. The spoken sentence in the Goals clip
Agreed with the author on 3 December: the voice says the person's own sentence and the date, in the clip's voice.
- The server makes that short piece of sound with the same voice engine that made the clips, joins nothing, stores
  nothing: it is made, sent and forgotten. Until it arrives, or with no server, the clip pauses as it does now.
- **Needs from the owner:** a yes to running the voice engine on this computer as part of the site (it is installed
  only in my work folder today), and the privacy notice saying a sentence is sent to be spoken.
- The Australian voice stays deferred, as you said.

### 4. Privacy notice, third version
Names the journey, the resume details, AI help, the spoken sentence and the follow-up request, in plain words.
- I can write it and check it against what the code really does.
- **Needs from the owner:** who runs Eluvo, a contact email, and the adviser's read. It is not published before that.
  Parts 1 to 3 are not switched on for the public before it is published.

## Order I recommend

1. **Saving to an account** (largest; no outside cost). Built, reviewed, released switched off.
2. **The privacy notice draft**, alongside, so the adviser can start.
3. **AI tasks.** Built against a stand-in, released hidden.
4. **The spoken sentence.**
Then you switch each on when its needs are met: accounts and the notice first, the key next.

## What I will not do without you

- Turn accounts on, set or read any key or email, or publish a privacy notice.
- Send anything a person wrote to an outside service without the notice saying so and their agreement.

## Decided since (4 December 2026)

- **Clearing a phone** clears the phone only; the account keeps its copy (built).
- **AI help** runs on the owner's subscription for the owner's own account until there is an API key, which comes when
  the project is close to launch (built; hidden for everyone else).
- **The age rule:** the account system's, for the whole site: 17 and under may sign up with a parent or guardian
  agreeing. Built on the journey's side the same day (`journey/screens/welcome.mjs`, `tooYoung` in `journey/engine.mjs`).
- Parts 1 to 4 are built and released, switched off on the live site while accounts are off.

## Not in this step

Kim at the live moments (step 8), the remaining clips and pictures (step 6), "Say it out loud" by microphone in the
practice room (it rides on step 8's hearing), and copying journey answers into the 74 profile fields (it follows part
1, once saving has been used for real).
