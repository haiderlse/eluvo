# Eluvo — what this app is

> Written 2026-12-06. The one-page brief. Sources: README, journey design specs,
> launch readiness, hosting doc, the live site. If this and the repo disagree, the repo wins.

## The one-liner

Eluvo helps a young Australian jobseeker (17–25) **name what's actually in the way** of
getting work — then builds the proof, practice, and artifacts to move past it. Not another
resume template: the step before it.

**"Grow forward."** Live at https://eluvo.theclarus.org/ — installable phone-first web app (PWA).

## Who it's for

- **The young person** (17–25, Australia): doesn't know what they'd be good at, avoids
  applying after rejections, has "no experience", interviews badly from nerves. Tired of advice
  that doesn't fit.
- **Employment providers & universities** (the ones who pay): consultants sit across from a
  young person and can't tell "won't" from "can't". They need to know what to fix, per person
  and per cohort, without reading private writing.
- **Coaches** (later): experienced professionals whose method can be trained into an AI that
  stays inside their rules, bookable through the app.

## The problem it solves

Advice tools fail because they hand answers to people who haven't named which problem they
have. Same symptom — "I'm not applying" — three different causes (no clear direction / bracing
for rejection / life too full right now), and one resume workshop helps none. Eluvo's order:
**awareness first** (name the thing), **then practice** (confidence ladder, interview reps),
**then action** (one real step, artifacts), **then a system** (coach or provider when deeper
help is needed).

## What the app actually does today

1. **The map & journey** (`index.html`, `journey/`): phone-first dashboard with daily focus
   cards, saved artifacts, and a personal map of 8 lit areas — Purpose, Values, Goals,
   Strengths, Stretches (the seven inner "voices" that block), Roadmap, Interview Ready,
   Confidence Builder.
2. **Guided sessions** (~5–15 min each): the journey engine walks written exercises —
   values card-sort, if-then plans, SER evidence stories, loudest-voice work, exposure
   ladders, resume/answer building — leaving artifacts (resume, LinkedIn, cover letter,
   saved cards, preparation packs). Answers stay **on the person's phone** (sync engine +
   accounts added Dec 2026 for cross-device).
3. **Kim — the AI professional** (`quest.html`, video call): photoreal avatar, real-time
   voice conversation, camera-aware. Modelled on Kim Ali, a real certified life/career
   coach and co-founder. Under-18 gated. Invite-only (access code) during pilot.
   Two pre-programmed AI sessions (Purpose + Interview Ready).
4. **Human professionals**: Kim Ali's real profile and Cal.com booking; pitch for other
   coaches ("correct 10 replies → that's the rulebook").
5. **Provider pitch** (`providers.html`): the cohort-dashboard story — aggregate, consented,
   no personal writing shown. Currently example data; the **standalone 2-minute "what's in
   the way" check + real cohort view does not exist yet** (it's the known gap that sells).
6. **Consult** (human handoff), **More tab**: brand guide, privacy notice, help lines
   (Lifeline 13 11 14), offline page.

## Architecture (how it's built)

- **Frontend:** vanilla HTML/CSS/JS, no framework, one 430px column, self-hosted fonts,
  service worker offline, no third-party trackers. Lighthouse 100s.
- **State:** `localStorage` + `journey` object; accounts + sync engine (email OTP, revision-
  checked push/pull) added Dec 2026; push-first pull-on-cold-start.
- **Server** (`server/server.mjs`): small Node server — OTP email codes, sync, security
  headers, `/config.js`; auth by design holds no personal data beyond email+option name.
- **Kim/live** (`server/live/`): Docker on the owner's GPU (NVIDIA, ~6GB VRAM) — face, voice,
  hearing (STT/TTS), avatar server; brain = Claude (Anthropic API / Claude Code); mediasoup SFU
  + TURN relay for mobile NATs. One caller at a time. Keysplit storage: models in worktree
  mounts, moved by the lifecycle scripts.
- **Hosting:** the owner's own computer + Cloudflare Tunnel (`eluvo-site.service`,
  `eluvo-tunnel.service`), release = merge to `launch` worktree + restart site service.
- **Compliance posture:** ACA-aligned coaching-not-therapy boundary, age gate, privacy notice
  v3, sign-off pages the real coach approves before wording ships, crisis flows in-app.

## Where it stands (the honest launch list)

- ✅ Site live launch-lite, 1,603 tests / 95.7% coverage, e2e in 3 engines, Lighthouse 100s
- ✅ Accounts + sync shipped (Dec 2026); wording approved by the real coach across every screen
- ✅ Q&A compiled for 4 human review pilots
- ⏳ **Next gates:** 5-person pilot → privacy adviser review → provider/university pilot (the
  first paying validation) → 2-min check product + cohort dashboard → app stores (AU retail law
  review) → Kim opened beyond invite
- Known constraint: launch site runs on the owner's computer; Kim's GPU path is one-user-at-a-time.

## How it makes money (direction)

Beachhead = **provider/university cohort pilots** (they pay; the 2-min check + aggregate cohort
view is the artifact). Later: coaches marketplace (booking cut). Free for young people.

## The name & marks

Eluvo — "elevating lives"; star/logo v2/3 in `logo/`; brand guide `/brand-guide.html`;
colors, fonts (Bricolage Grotesque, Outfit, Figtree), tone rules in the guide. LiQuid brand
spelling is `Eluvo`, exactly once per page.
