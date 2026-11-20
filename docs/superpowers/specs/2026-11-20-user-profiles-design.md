# C-Quest user accounts and profiles

Date: 2026-11-20. Status: draft for approval.

## 1. Intent

C-Quest will have many users. Each user needs a profile of the fields in the owner's data dictionary (`C-Quest-schema.xlsx`, "Draft 2, 15 November 2026": 74 fields across six stages, plus lists and a "Do not collect" tab). Part of the profile is collected up front at sign-up (stage 1). The rest is built from what the person says to Ali during sessions.

The owner wants the data to be right, and the profile to fill in as people use the product.

**Rollout:**
- Build now with the owner as the only user. Replies stay on the owner's Claude subscription.
- Design so that a pilot with other users can switch on soon without rework. Consent, under-18 handling, export and delete, the API-key route, and the access code are all in from the start.

## 2. Decisions made by the owner (2026-11-20)

| Topic | Decision |
|---|---|
| Who uses it first | Both: the owner first, and ready for a pilot soon. |
| Sign-in | Email and password. |
| 17 and under | Allowed, with guardian consent recorded (name, agreement, date). |
| Keeping conversation text | Until the person deletes their account. |
| Scope of this build | The database, sign-up and admin view cover all six stages. Ali fills what today's C-Quest story reaches. New conversation content for stages 2 and 5 is a later, separate step. |
| How fields get filled from conversation | **C: a summary at the end of each session.** When a session ends for any reason (normal end, a dropped connection, a timeout, a crash), what was said is turned into profile fields. A session that could not be processed is processed later: when that person next starts a session, or when the server restarts. |
| Parts-work consent (`consent_parts_work`) | Asked **at sign-up**, alongside terms, privacy and AI. |
| Does Ali use the profile | **Yes, the stage-1 basics**, every turn: first name, age band, situation, experience level, story world, pace and accessibility preferences. Never the sensitive fields. |
| Ages | **All ages, the same experience for everyone.** Under-18s need guardian consent at sign-up; after that, nothing differs. *(The owner's decision. The sheet recommends extra child-safety checks for minors; flagged for the legal review in §4.)* |
| CV and LinkedIn | At sign-up (optional) and at any time later: **upload a CV**, **sign in with LinkedIn**, and **connect a LinkedIn profile**. See §6.9. |

## 3. Goals, non-goals, anti-goals

**Goals**
- A person signs up with email and password, gives the stage-1 answers and consents, and has a saved profile on the server.
- Every Live and text session is saved against the person, as it happens: the conversation text, the turns and the story state.
- After each session, a summary step fills the profile fields that the conversation supports. Every value is checked against the data dictionary before it is saved.
- A dropped or crashed session still gets processed, either the next time the person starts a session or when the server restarts. Nothing said is lost.
- The person can see their profile, download all their data, and delete their account and everything linked to it, from day one.
- The owner has an admin page: the users, each profile, which fields are filled, filled-by (form, session summary, or person-edited), and support flags.

**Non-goals for this build**
- New conversation content for stages 2 (values, purpose, goals) and 5 (career strategy). The fields exist and are filled when a conversation happens to supply them, but Ali does not yet run those quests.
- Coach accounts and sharing, beyond storing the person's `share_with_coach` choice.
- An email-sending service: no verification emails and no self-service password reset. Resets go through the admin for now.
- A hosted database: SQLite on this machine.
- Demographics collection screens. The field exists, but there is no UI until a funder needs it.

**Anti-goals (failures, even if it works)**
- Saving anything on the "Do not collect" list: date of birth, surname as a field, home address, government identifiers, diagnoses and medication, the origins of fears or past harm, criminal history, visa status, photos or ID documents, an emergency contact.
- Camera pictures or audio reaching the database. Pictures are never stored, which keeps today's rule.
- A sensitive field saved without its consent (for example stage-3 parts data without `consent_parts_work`).
- One person's data visible to another person.
- The summary step inventing facts the person never said.

## 4. Constraints
- **One machine.** The Node server (`server/server.mjs`), the Live services, and the Cloudflare Tunnel for a pilot. One live video call at a time, because of the GPU. Others get "Ali is with someone right now", or the text version.
- **The subscription.** The owner's Claude subscription may only serve the owner. Any other user's replies, and the summary step for their sessions, must use the Anthropic API key (`LLM_BACKEND=anthropic`, which exists already). The server picks the backend per user: the owner's account may use `claude-code`; every other account uses `anthropic`, and with no API key configured, other users cannot start sessions.
- **Australian privacy law.** Disability, health and Indigenous status are sensitive information and need explicit consent. The privacy notice must be reviewed before the pilot. The sheet flags this; this build provides the mechanisms, not the legal sign-off.
- **The Claude artifact version** (claude.ai) is unchanged: no accounts there.
- **Privacy rules from Live stay:** frames and audio are never stored; no content in logs.

## 5. Approaches considered (for filling fields from conversation)
- **A. Ali writes profile updates in his hidden state line.** No extra calls. But his instructions grow by the whole field list, which slows every reply and risks the story. Rejected.
- **B. A second, small model reads each turn afterwards.** Fresh and reliable, at one small call per turn. Not chosen by the owner.
- **C. A summary at the end of each session (chosen).** The cheapest option. The profile updates once per session. With session text saved as it happens, and catch-up processing, a dropped call loses nothing.

## 6. Design

### 6.1 The data dictionary drives the database
- A script, `tools/profile/import-schema.mjs`, reads `C-Quest-schema.xlsx` and writes `server/profile/schema.json`. The JSON is committed and reviewed like code. The owner re-runs the script when the sheet changes.
- Per field it records: stage; name; label; type (text with a maximum length, choice, multiple choice, yes/no with date and version, list, record with sub-fields, number, file, system); allowed values (from the Lists tab); requirement (Essential, Optional, Built in the game, System); sensitivity (No, Personal, Sensitive, Sensitive by default); and when it is collected.
- The xlsx parser is a small dependency, or a minimal reader of the xlsx XML. An xlsx file is a zip of XML; the builder's call.
- One validator, `validateField(name, value)`, enforces types, lengths and allowed values, for every write: the form, the summary step and the person's own edits.
- The "Do not collect" tab becomes a deny-list that the summary step and the validator both enforce.

### 6.2 Storage: SQLite on this machine
- The file is `server/data/cquest.db`. It is gitignored, readable only by its owner (mode 0600), and lives outside the web root.
- Use Node's built-in `node:sqlite` if the installed Node version has it; otherwise one small, well-known dependency.
- Tables, in outline:
  - `users`: id (a UUID), email, password hash, created, last active, role (`owner`, `admin`, `user`), stage.
  - `consents`: user, kind, value, version, date. This covers terms, privacy, AI, guardian, parts work and sharing.
  - `profile_fields`: user, field, value (JSON), source (`form`, `session`, `person`), session id, updated.
  - `profile_records`: user, record type (`foundation_quests`, `parts`, `c_stories`, `work_history`, `roles_shared`, `tasks`, `task_inner_log`, `outcomes`, `support_flags`), record id, data (JSON), source, session id, updated.
  - `sessions`: id, user, mode (`quest` or `free`), channel (`live` or `text`), started, ended, end reason, summary status (`pending`, `done`, `failed`), attempts.
  - `turns`: session, index, role, text, created. Text only.
- Writes are small and per turn. A session's text is safe even if the server dies mid-call.
- Delete removes every row linked to the user, in one transaction.

### 6.3 Accounts and sign-in
- **Sign-up:**
  1. email and password: at least 10 characters, checked against a short common-password list;
  2. first name;
  3. age band;
  4. the three required consents (terms, privacy, AI), with versions;
  5. if 17 and under, the guardian's name and agreement;
  6. the stage-1 choices (start option, situation, experience level, story world; pace, accessibility and referral optional).

  It uses the sheet's exact labels and allowed values.
- **Passwords** are hashed with Node's built-in `crypto.scrypt` (per-user salt, strong parameters). Never logged.
- **Sessions:** an HttpOnly, Secure (when served over HTTPS), SameSite=Strict cookie holding a random session token. The token is stored hashed on the server, and expires after 30 days of no use. Log out deletes it.
- **Login** is rate-limited per visitor and per email, with a short lockout after repeated failures, using the existing limiter.
- **CSRF:** every state-changing request checks the `Origin` header against the site's own origin (the existing allowed-origins rule), on top of the SameSite cookie.
- **The live WebSocket** authenticates with the same cookie at upgrade. The access code stays as an extra gate for pilots.
- **The owner account** is the one whose email equals `OWNER_EMAIL` in `server/.env`. Only that account may use the `claude-code` backend and see the admin page.
- **Password reset:** the admin page can set a one-time reset link for a user. The admin copies it and sends it to the person. There is no email sending in this build.

### 6.4 Sessions are saved as they happen
- Each Live call and each text chat (the cartoon page's `/api/chat`) creates a `sessions` row for the signed-in person, with its mode (C-Quest or Free chat) and channel.
- Each user turn and each Ali reply (the spoken text only, as the client already saves it) is written to `turns` when it happens. The `@@STATE` story state is kept on the session row.
- The page's history and story state now come from the server, not `localStorage`. The page keeps a local copy only as a cache.
- On sign-in, an existing `localStorage` C-Quest story is offered for import once ("Bring your saved story into your account?"), for the owner's earlier testing.

### 6.5 The session summary step
- **When it runs:**
  - a session ends normally (End pressed, the socket closes cleanly);
  - the socket drops, the heartbeat fails, or the call cap is reached;
  - the server restarts: every `pending` session older than 10 minutes, or one whose socket is no longer alive, is processed at start-up;
  - the person starts a new session: any of their `pending` sessions are processed first, in the background, without delaying the new call;
  - an `ended` session with `failed` status is retried up to 3 times, with backoff, then left for the admin.
- **What it does:** one model call per session, with these inputs:
  - the session's turns, as text;
  - the person's current profile;
  - the list of fields it may fill: only the fields whose consent rules are met, never the deny-list, never System fields;
  - the allowed values per field;
  - firm instructions: use only what the person clearly said or chose; never infer sensitive facts; prefer leaving a field empty over guessing; quote their own words for free-text fields; and for each value, say which turn it came from.
- **Output:** a JSON object of field updates and record additions, each with the turn index it is based on. Use structured output: the Anthropic API's tool or JSON schema mode, or with the CLI, the same strict JSON check that `@@STATE` uses.
- **Saving:**
  - Each update goes through `validateField`. Anything invalid, on the deny-list, or not allowed by consent is dropped and counted, not saved.
  - Values the person typed into a form, or edited themselves, are never overwritten by a summary. A summary only fills empty fields, appends records, or updates fields that a previous summary set.
  - Every saved value records `source = session` and the session id, so the admin can trace it.
- **Today's story fields map without a model call.** These values in Ali's `@@STATE` are copied into the profile when the session is summarised, validated the same way:
  - `voice` → a `parts` record's `part_voice`;
  - `reply` → `kind_reply`;
  - `skill` → `c_to_build`;
  - `action` → a `tasks` record;
  - `prediction` → `task_inner_log`'s "what the part predicted".
- **Free chat sessions** are saved and summarised the same way, and may fill any allowed field the conversation supports (the builder must not treat free chat as exempt from consent rules). *(Controller's call: the owner wants the profile built from conversations; free chat is a conversation.)*
- **Model:** Haiku by default (`PROFILE_MODEL`, default `claude-haiku-5-5`), on the same per-user backend rule: the owner may use the subscription, and everyone else uses the API key.
- **Support flags:** if a session set `support: true` (Ali's crisis or ask-for-a-human rules), the summary creates a `support_flags` record with status `open`, so the admin page shows it. Who responds, and how fast, is the owner's open decision (sheet: "Who responds").

### 6.6 What the person can do
- A **"Your profile"** page: everything stored, grouped by stage, in plain language, with the source shown ("from sign-up", "from your session on 20 Nov"). They can edit or clear any value (it then becomes `source = person`).
- **Download my data:** a JSON file of every row linked to them (profile, records, sessions with their turns, consents). `data_export_requested_at` is recorded.
- **Delete my account:** a confirmation, then everything linked to the user id is deleted immediately (and the deletion time is kept in a separate, content-free audit row). They are signed out.
- **Consents** can be changed at any time on the profile page. Turning off `consent_ai` stops new AI sessions (the page says so). Turning off `consent_parts_work` stops stage-3 fields being filled, and offers to delete the existing ones.

### 6.7 Admin page (owner and admins only)
- The users list: first name, age band, stage, last active, open support flags.
- Per user: every field and record, its value, source, session and date; the Essential fields still missing per stage; the sessions with their summary status (with a "re-run summary" button); and their transcripts. Viewing transcripts is logged in an access log with no content: who viewed what, and when.
- Set a one-time password reset link.
- No bulk export of other people's data in this build.

### 6.9 CV upload, and LinkedIn
**CV upload (`resume_file`, Sensitive by default)**
- Optional at sign-up and on the profile page. Accepted formats are PDF and Word (.docx), up to 5 MB.
- The file is stored outside the web root, under `server/data/files/<user id>/`, and readable only by its owner. Encrypting it at rest with a key held in `server/.env` is the builder's call: do it if it is cheap. Only the person and the admin can download it, and it is deleted with the account.
- **Extraction.** The text is extracted on the server (PDF text, or the .docx XML) and passed through the same summary step as a session, limited to the stage-5 fields:
  - `work_history`;
  - `highest_qualification`;
  - `field_of_study`;
  - `tickets_licences`;
  - `has_resume` (set to "Yes, …").
- **Never copied out of the file**, as the sheet says: surname, address, phone, date of birth, photo, referees. The deny-list and validator enforce this. The extracted text itself is not stored; only the validated fields are.
- A scanned CV with no text layer gets a plain message ("we couldn't read this file; you can still add your work history by hand"). No OCR in this build.

**Sign in with LinkedIn**
- An extra sign-in button, using LinkedIn's standard "Sign In with LinkedIn using OpenID Connect".
- It gives only the person's name, email and profile picture. **The picture is discarded**, because photos are on the "Do not collect" list. The email links to, or creates, the account. A new account still goes through the stage-1 questions and consents.
- It needs a LinkedIn developer app, which the owner creates (free). The client id and secret go in `server/.env` as `LINKEDIN_CLIENT_ID` and `LINKEDIN_CLIENT_SECRET`, and the redirect URL is registered on the app.
- LinkedIn requires the redirect URL to be registered exactly. For a pilot that means the tunnel's public HTTPS address. The button is hidden until those settings exist.
- Use the OIDC state and nonce parameters, and PKCE if LinkedIn supports it for this flow.

**Connect a LinkedIn profile**
- LinkedIn does not let ordinary apps read a person's work history, education or skills through its API. Those endpoints are limited to approved partners. So "connect the profile" means two things the person does:
  1. paste their profile link (`linkedin_url`, which sets `has_linkedin` to Yes);
  2. optionally upload LinkedIn's own "Save to PDF" export of their profile, which goes through the same extraction as a CV.
- The page explains this in one plain line.

### 6.8 Privacy notice and consent text
- The plain-language texts are versioned files (`server/profile/terms-v1.md`, `privacy-v1.md`; the builder may need another extension if the doc hook blocks `.md`).
- The privacy notice states exactly:
  - what is stored, including the conversation text, kept until the account is deleted;
  - that camera pictures and audio are not stored;
  - that what they say is sent to Anthropic to write replies and to summarise the session;
  - who can see it;
  - how to download or delete it.
- It is marked "draft, needs legal review before any pilot".

## 6.10 Settled during review (the controller's calls; the owner may correct them)
- **Consent → field map.**
  - `consent_ai`: required for any session and for the summary step at all.
  - `consent_parts_work`: required for every stage-3 and stage-4 field and record (`parts` and its `part_*` sub-fields, `feeling_toward_part`, `c_kit`, `c_to_build`, `c_stories`, `c_level`, `kind_reply`), and for `task_inner_log`.
  - `support_needs` and `demographics` each need their own explicit consent, which has no screen in this build, so the summary step never fills them.
  - `resume_file` is only ever set by an upload (§6.9).
  - `support_flags` and `out_of_scope_flag` are safety records, always written when triggered, with no consent needed.
  - Everything else is allowed once the sign-up consents are given.
- **Sign-in is required** to use Ali on the page the server serves. The GitHub Pages copy stays a static demo, unchanged. The cartoon page's `/api/chat` requires a signed-in user too.
- **Free chat** is the mode designed in `.superpowers/sdd/round1/task-2.5-brief.md`. It is built before or with this work, and its sessions carry `mode = free`.
- **Text sessions.** A typed-chat session ends after 30 minutes with no message, or when the page closes (a `sendBeacon` to an end-session route). Each person has ONE continuing C-Quest story whose state carries across sessions; it is stored on the server per user. "Start over" begins a fresh story state, and the old sessions and profile stay.
- **The owner's typed chat** uses the subscription too: `/api/chat` goes through the same per-user brain rule as Live.
- **Admin is the owner only** in this build. The `admin` role is reserved but unused. The owner can read transcripts, and every view is written to the access log.
- **Ali's small real-life action** is saved as a `tasks` record of a new type, **"Small action"**. This is added to the schema's task types; the owner should add it to the spreadsheet too, and the import script keeps it if the sheet lacks it.
- **How Ali gets the profile.** A short `PROFILE:` line (the stage-1 basics only) is prepended to each user message by the server, the same way `STATE SO FAR` is today. Ali's `RULES` gain one sentence telling him to use it, and that sentence goes in the shared part, so the claude.ai artifact (which has no profile) is unaffected.

## 7. What is left to the builder
- The exact table columns and indexes, and migrations (a simple numbered-SQL approach is fine).
- The xlsx reading method.
- The page layouts for sign-up, profile and admin, in the site's existing style. A plain page is acceptable; the forms must be accessible.
- The summary prompt's wording, within §6.5's rules; it must include worked examples of "leave it empty".
- The tests: unit tests for the validator, deny-list, consent gating and summary merging, using fakes for the model; integration tests for sign-up, login, the CSRF and origin check, export and delete; and a test that a dropped socket leaves a `pending` session that is processed on the next start.
