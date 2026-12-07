# The app-building template

> A repeatable playbook for building an app like Eluvo, distilled from how this one was
> actually built (Nov–Dec 2026). Each rule cites where it paid off in this repo. Use it for
> the next app from day one; skip nothing marked 🔺.

## Phase 0 — the brief before the build (2 hrs, on paper)

Write one page and pin it (Eluvo example: `docs/eluvo-what-this-app-is.md`):

- **User**: one person described concretely ("an 18-year-old in Melbourne who's stopped
  applying"), not a demographic.
- **The thing that's in the way**: one sentence, in the user's words, not yours.
- **The promise**: what exists when the app worked (an artifact, a changed behaviour) —
  Eluvo's: "every session says what you leave with."
- **The scope cut**: the 3 features you are NOT building yet. Eluvo cut: cohort dashboard,
  app stores, Kadima-style multi-coach onboarding — while building the journey first.
- **Who pays and why** (if it's a business): identified before launch, even if revenue is
  deferred. Eluvo: providers, via the cohort view — the pilot check is designed around it.

## Phase 1 — specs and sign-offs 🔺

- Every feature gets a dated **design spec** before code: `docs/superpowers/specs/YYYY-MM-DD-<name>.md`
  (Eluvo has 11). The spec answers: user story, flow, states, empty/error states, wording
  constraints, how we'll know it works. Implementation plans live in `docs/superpowers/plans/`.
- **Domain-expert sign-off on wording** 🔺 when the app's words matter (coaching, health,
  money): the expert approves actual strings, you keep a sign-off register
  (`docs/journey/wording-to-agree.md`, 48KB, with an "agreed-now" marker). Words are the
  product — treat them like schema changes, applied via a script (`wording-changes.json`
  + sync test), never edited live.

## Phase 2 — the machine before the content 🔺

Build the engine generic, author content as data:

- A **content-definition layer**: steps/blocks/hooks as plain objects
  (`journey/content/*.mjs` — 8 areas, each a declarative def with `steps`, `blocks`,
  `complete(answers)` logic).
- A **generic engine** (`journey/engine.mjs`): state, transitions, hooks
  (`enter/leave/after/returned/next`). The engine has no content in it.
- Payoff in Eluvo: all of Interview Ready + Confidence Builder shipped as content + tests,
  no engine edits; Kim's pre-programmed sessions reuse the same kit.

## Phase 3 — the shell, once, properly

- **Phone-first, installable**: manifest + icons + service worker + offline page from day
  one (`sw.js` cache-hash stamped by `tools/build-site.mjs` — rebuild after ANY page edit 🔺).
- **Static-first hosting shape**: plain HTML/CSS/JS, no framework sync cost; a tiny server
  only for what truly needs a server (`server/server.mjs`, 37KB, does auth/sync/keys only).
- **No third-party anything**: fonts self-hosted, zero trackers, maps off — a privacy
  stance that's also a performance stance (Eluvo: Lighthouse 100 acc/SEO/best-practice).
- **Accessibility is a launch gate, not a phase**: semantic HTML, focus order, aria where
  needed, tested on 2 phone sizes + keyboard.
- Crisis/safety and privacy pages exist BEFORE the first real user 🔺 if the domain needs
  them (`more.html` help lines, `offline.html`, privacy notice drafts in `docs/launch/`).

## Phase 4 — state and accounts, late but clean

- Local-first state: `localStorage` + one serializable object; everything still works
  signed-out (Eluvo ran 3 weeks this way).
- Accounts added AFTER the core works 🔺: email-OTP (no passwords), server holds minimum
  data, revision-checked sync with push-first / pull-on-cold-start, conflict = last-write
  wins with revisions. Every identity edge case enumerated as tests (Eluvo: 80 auth tests).
- Migration of existing local data on first sign-in — written as a test first.

## Phase 5 — content with tests, in tight loops

- Content ships in area-sized chunks, each with: engine tests, wording tests (snapshot the
  approved strings), an e2e journey, and a "leaves-with" artifact check.
- Test pyramid here: node unit tests (`node --test`), jsdom UI tests (fake-indexeddb for
  storage), e2e via Playwright across 3 engines on 2 phone sizes (`tools/e2e/*.e2e.mjs`).
- Numbers that denote done: Eluvo = 1,603 tests, 95.7% coverage, 80% floor enforced,
  Lighthouse 100/100/95/100.

## Phase 6 — the launch ladder 🔺

Never one launch; rungs:

1. **Local + tests green** (release checklist).
2. **Static staging** (GitHub Pages / any static host) — content pages only.
3. **Launch-lite on the real address**: gated features return "not yet" honestly
   (Eluvo: accounts/quest return access-code gates; providers page marked example data).
4. **Invite-only**: access code + one-at-a-time constraints documented (`docs/launch/…-hosting.md`
   includes undo steps for every rung).
5. **Pilot cohort** (5 people, watched weekly) — the design spec must say what data settles
   the pilot (Eluvo: session completion, time-vs-estimate, artifact downloads, felt-about-them).

## Phase 7 — the loop after launch

- Weekly: read the pilot evidence, fix wording in the register, re-run the wording sync.
- Watch costs: Kim-tier features (GPU, APIs) stay invite-only until someone with a budget
  asks for them by name.
- Keep every rung revertible (Eluvo's hosting doc has "undoing it" for each).

## The template directory shape

```
docs/
  <app>-what-this-app-is.md      Phase 0 brief
  superpowers/specs/…            dated design specs
  superpowers/plans/…            implementation plans
  launch/…                       readiness, hosting, privacy drafts
server/                          small node server (auth, sync, keys)
  test/*.test.mjs                node --test
<domain>/content/*.mjs           declarative content defs
<domain>/engine.mjs              generic engine
tools/build-site.mjs             stamps sw.js cache hash
tools/e2e/*.e2e.mjs              Playwright, 3 engines × 2 sizes
index.html … more.html           shell pages, one 430px column
manifest.webmanifest, sw.js, offline.html
```

## Traps this template exists to avoid

1. **Building the impressive thing before the validating thing** — Eluvo's live video call
   outran the 2-min check that sells; the template forces the brief's "who pays" up front 🔺.
2. **Words typed straight into code** — wording belongs in content defs + sign-off register.
3. **Framework-first** — picks tech before the machine/content split exists.
4. **Account-first** — builds passwords/email/social-login before the core loop works offline.
5. **Launch as a switch** — always a ladder; each rung with an undo step.
6. **Fitness by feelings** — define "how we know it works" per feature; measure against it
   in the pilot before adding features.
7. **Trackers and third-party CSS/JS by default** — every external script is a privacy,
   performance, and SEO tax; self-host.

## One-page clone checklist for the next app

- [ ] Brief written (user / problem / promise / scope cut / who pays)
- [ ] First 3 specs dated in docs/
- [ ] Engine + first content def walking skeleton works offline
- [ ] PWA shell installs on a phone; Lighthouse ≥ 95 on the shell
- [ ] Sign-off register started if words matter
- [ ] Test layers running in CI (unit + jsdom + 1 e2e)
- [ ] Launch ladder written down with undo steps
- [ ] Pilot plan names the people and the measure
```
