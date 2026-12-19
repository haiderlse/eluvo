# Privacy notice, third version: what is added when accounts, AI help and the spoken sentence are switched on

**Status:** a draft for the owner and an adviser, written 3 December 2026. Nothing here is published. It adds to
`privacy-notice-draft.md` (the notice for the site as it is today); it does not replace it. Each section below goes
into the notice only when its switch is turned on, and not before.

**The owner's answers, 18 December 2026, as in the first draft:** Eluvo is run jointly by Ali Haider and Kiran, the
computer is in Pakistan for now, the contact email is privacy@eluvo.au (not set up yet), and there is no ABN. See the
first draft's notes for what to change if the computer moves to Australia.

---

## Words for the notice

### If you make an account (goes in when accounts are turned on)

**Your map is saved to your account.** When you are signed in, each part of your map is sent to Eluvo's computer and
kept with your account, so it is there when you sign in on another phone or computer. This includes your answers in
every area, your resume details (your name, phone, email and suburb, if you typed them), the jobs you are tracking, and
your check-ins. It is still kept on your phone as well.

**Signed out, nothing changes.** Without an account, your map stays on your phone and is not sent to us.

**If two devices disagree.** If you change the same part of your map on two devices, we do not choose for you. Eluvo
shows you both and you pick one. The one you do not pick is replaced.

**A shared phone.** When you sign out, your map is cleared from that phone; it stays in your account. If the phone
could not be cleared (for example, the sign-in ended by itself), the next person to sign in is told the phone holds
answers from another account. They cannot take them: nothing of yours is sent to their account, and the only thing
they can do is clear them from the phone.

**Clearing your phone does not clear your account.** "Clear my answers from this phone" removes them from that phone
only. When you next sign in, your account's copy comes back. To remove them for good, delete your account.

**Seeing and deleting.** You can download everything Eluvo holds about you, including your map, from your profile. When
you delete your account, your map is deleted from Eluvo's computer with it, at once. Copies on your own phones stay
until you clear them there.

**Who can see it.** Ali Haider and Kiran, who run Eluvo, can see what is saved to accounts in order to run the service and to
answer a request from you. Each look at a person's information is recorded. It is not sold or shared, and it is not
used for advertising.

### If you use the AI help (goes in when the AI help is turned on)

**What it is.** In some places you can ask for help with wording: two purpose sentences, your resume summary, your
LinkedIn "About", your cover letter, tailoring an application, your "Tell me about yourself" answer, turning an example
into a STAR story, and feedback on a practice answer. It is offered only when you are signed in and have agreed to AI
help. Everything works without it.

**What is sent.** When you press one of those buttons, the answers that task needs (for example your name, your
strengths and your SER examples, or the answer you just typed) are sent from Eluvo's computer to Anthropic (Anthropic,
PBC, in the United States), whose AI writes the suggestion. Your phone number, email and address are not sent, unless
you typed them into the text you ask it to polish (your About, your cover letter or a pasted job ad). The suggestion
is shown to you; nothing is changed unless you choose to use it. There is a limit on how many you can ask for in a
day.

**What is kept.** Eluvo does not keep what was sent or the suggestion, unless you put the suggestion into your map.
(The suggestion for tailoring an application is put with that job in your map as soon as it arrives.)
Anthropic handles what it receives under its own privacy policy.

**It can be wrong.** The AI can make mistakes or invent things. Check every line is true before you use it.

### The spoken sentence (goes in when the spoken sentence is turned on)

**What it is.** In the Goals session, a recorded voice reads the opening. So that it can say your own purpose sentence
and your date too, when you press Play those two short lines are sent to Eluvo's computer, turned into sound there,
and sent back to your phone. Eluvo does not keep the words or the sound. Nothing is sent to anyone else for this. If
you would rather they were not sent, use "Read it instead" and do not press Play: the words stay on your phone.

### Talking a step through with Kim (goes in when Kim is turned on)

**What it is.** On two steps (your purpose sentence, and your kind reply in Stretches) you can start a video call with
Kim, who is an AI. Before the call, Eluvo tells you what Kim will be told.

**What is sent.** Kim is told which step you came from and the question on that screen. Your own answers are sent only
if you tick the box: for the purpose sentence, your reasons, what gives you energy and who you'd like to help; for the
kind reply, the name of your loudest voice and the reply you have written. They go from your phone to Eluvo's
computer and, with the rest of the call, to Anthropic, whose AI is Kim's. If you do not tick the box, none of your
answers are sent.

**What is kept.** Eluvo does not keep what Kim was told about the step, and nothing from the call is put into your
map. The call itself is handled as the notice says for any call with Kim.

### Overseas (replaces the paragraph in the first draft once any of the above is on)

Your account, and the map saved to it, are kept on Eluvo's computer, which is in Pakistan. The site
reaches you through Cloudflare (United States, with data centres in many countries). If you use the AI help, what that
task needs is handled by Anthropic in the United States. The details given in the coach waitlist or pilot form are
posted to Discord in the United States, as the first draft says.

---

## Notes for the owner and the adviser

1. **Checked against the code, 3 December 2026.** The account sections describe what was built and tested that day
   (`journey/sync.mjs`, `server/profile/journey-routes.mjs`): one copy per area, a person's own id on every query, the
   download and deletion, the choice between two devices, and the question asked on a shared phone. The AI help was
   built and checked against its section on 4 December 2026 (`server/guide/tasks.mjs` lists, task by task, every
   answer that may be sent; `server/guide/routes.mjs` keeps and logs nothing, and counts a person's day in memory
   only). One exception to "kept": the result of "Tailor my application" is saved with that job in the person's map,
   so they can read and copy it later; it is theirs to remove with the job. The spoken sentence was built and checked against its section the same day (`server/voice/`,
   `journey/activities/watch.mjs`): the words are sent on Play and not before, to this computer only, where a voice
   engine (Kokoro) turns them into sound; nothing is written to disk or logged.
   Talking a step through with Kim was built on 6 December 2026 (`journey/screens/kim.mjs`, `server/live/moment.mjs`):
   the box starts unticked, only the answers listed are ever sent, and the line Kim is given is not logged or stored.
   It has not been tried on a real call yet.
2. **Health and sensitive information.** The journey asks about confidence, nerves and "voices" (Stretches). With
   accounts on, those answers are held by Eluvo. The adviser should say whether this is sensitive information under
   the Privacy Act, and whether the consent asked at sign-up and before Stretches is enough for holding it.
3. **Who can see it.** The account system gives the owner's account a page that can read people's records, and logs
   each look. The words above say so plainly. If more than one person will have that access, the notice must name the
   roles. Filled in on 18 December 2026 as "Ali Haider and Kiran, who run Eluvo". Today only the owner's account has
   the page that reads people's records: if Kiran will not have it, name only Ali Haider.
4. **Under 18.** Decided by the owner on 4 December 2026: one rule for the whole site, the account system's. Someone
   17 or under may use Eluvo when a parent or guardian gives their name and agrees at sign-up; without that they are
   not let in. The notice's "18 to 25" must change to say so, and the adviser should read the parent and guardian
   words against the Children's Online Privacy Code (note 7). Built on the journey's side the same day: with accounts on, the map
   lets in a signed-in person of 17 or under whose account has that agreement, and shows anyone else of that age the
   way to it; with accounts off it turns them away as before. The author has not seen the change yet.
5. **Clearing the phone.** Done 4 December 2026 (the owner's decision): clearing removes the phone's copy only. On a
   phone whose answers are saved to an account, More now says the account keeps its copy, in place of "cannot be
   undone".
6. **Anthropic.** With an API key, what is sent for AI help is handled under Anthropic's commercial terms. The adviser
   should check the current terms on keeping and training, and whether an overseas-disclosure statement (APP 8) beyond
   the paragraph above is needed.
7. **Children's Online Privacy Code.** The OAIC's code is due by 10 December 2026. Its final wording should be read
   before accounts are opened to anyone under 18, if they ever are.
