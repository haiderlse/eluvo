# Eluvo app update — handoff for Claude

## Product direction

Eluvo serves young people working out what they want, looking for a first job, or preparing for a specific interview. The same person can arrive unsure on Monday and have an interview booked by Friday. Let their need today determine where they start. Keep the Map as the place they can always return to see their next action, their saved work and the broader coaching journey.

The owner asked for an independent, user-first review of the whole app and specifically wants job intake, LinkedIn details for CV creation, several CV previews, relevant experience questions, interview practice with Kim and similar-job alerts. The navigation, labels and delivery sequence below are recommendations for Claude to validate with users.

## Proposed structure across the app

| Surface | What it should help the user do | Change to make |
|---|---|---|
| Welcome and Today | Recognise their situation and take a first step | Show concrete choices early, including finding direction, making a CV, applying, preparing for an interview and getting support. Preserve existing age and guardian flows. Let users change their goal later. |
| Map | Pick up the task they came for | Lead with one specific action such as “Continue your retail assistant CV.” Place saved jobs, CVs and interview dates within reach. Keep the full map available underneath. |
| Guided foundations | Explore purpose, values, goals, strengths and stretches at their own pace | Keep session estimates, read-aloud, skip options and the promised takeaway. At completion show what the person made, where to find it and how they can use it. For example, offer to use a confirmed strength in a CV. |
| Roadmap and My jobs | Manage work toward getting a job | Give each saved vacancy its own application, CV, interview details and practice entry. Keep weekly actions, confidence work and monthly check-ins accessible alongside applications. Use task labels people recognise before they learn what “Roadmap” means. |
| Kim | Practise with the AI coach or have a free conversation | Distinguish free chat, the guided story and interview rehearsal. Show invitation or availability status at the entry point. Give practice a route back to the job or session that launched it. |
| People and support | Reach a human | Lead with the real coach, what the free call covers, its duration and how to book. Keep immediate support easy to reach. Move coach recruitment and provider information behind clearly labelled audience links. |
| Profile and More | Manage personal information, imports and settings | Make profile inputs discoverable from the task that needs them. Explain which details stay on the device, which are saved to an account, and what goes into a call. Keep install, privacy and device controls findable in More. |

## Three journeys Claude should protect

- **“I have no idea where to start.”** Choose direction, try one short foundation, leave with a sentence or example in the user's own words, then find it again the next day. Keep the existing coaching tone and low-pressure choices.
- **“I found a job I want.”** Add the vacancy, bring or build a CV, review evidence, save the application and practise with Kim. This is the owner's most developed new feature request.
- **“My interview is tomorrow and I feel stuck.”** Save whatever employer, time or location the person knows, show a short preparation checklist, and offer practice or human help. Return directly to that interview after a detour.

## Requested job and CV capability

Help a young job seeker go from “I found a job I want” to “I have a CV for it and I can talk through my experience with Kim.” A user should be able to bring a LinkedIn or other job URL, or paste the job description. They should be able to bring their own LinkedIn details into a CV, see several ways to present it, and get alerts for similar jobs. Someone applying for their first job should be able to build a CV from school, volunteering, caring responsibilities and projects.

## Where the app stands

The live walkthrough used a signed-out visitor at phone width. Selecting “I need a resume” opened the builder directly. Returning immediately to Map promoted Purpose even though the resume was unfinished. Entering an interview employer and time without a job title advanced to practice, but the jobs board remained empty. On a fresh profile the builder said most of the resume had already been written. The live Kim call required an invitation, so the conversation itself remains untested.

Start by walking those paths on https://eluvo.theclarus.org, then trace them in the repo. Existing pieces worth extending include:

- [Today recommendations](../journey/today.mjs) and [interview intake](../journey/screens/today.mjs). Check the Roadmap freshness condition and the job-title condition on Next.
- [Job tracker](../journey/roadmap/job.mjs). A job can already hold pasted ad text.
- [Account profile](../account/profile.html) and [LinkedIn sign-in](../server/auth/linkedin.mjs). The profile accepts a CV or LinkedIn profile PDF. Verify how extracted text reaches the journey and where the user can correct it. Standard LinkedIn sign-in provides basic identity claims. Employment history needs a separate import path. [LinkedIn documentation](https://learn.microsoft.com/linkedin/consumer/integrations/self-serve/sign-in-with-linkedin-v2)
- [Resume builder](../journey/roadmap/resume.mjs). Word export and copy-as-text already exist. Verify that each export matches the selected job and preview.
- [Journey entry point](../journey/main.mjs). There is an existing handoff into Kim via the call page. Trace what context currently reaches the conversation before designing the job-specific practice flow.

## Detailed application flow

1. **Add a job.** Accept a job URL or pasted description. Extract the role, employer and requirements when the listing is readable. Show the result for review. When a URL is blocked, expired or incomplete, keep the link and offer paste on the same screen. Save partial details even when the title is unknown.
2. **Bring experience once.** Offer the existing CV, a CV upload, a LinkedIn profile import or a fresh start. A clearly labelled LinkedIn PDF upload is the proposed first route. Verify any broader LinkedIn access before promising direct work-history sync.
3. **Compare the job with the evidence.** Show each important requirement with the actual line or example that supports it. Where evidence is unclear, ask one relevant question about a role, project or everyday experience. Let the user skip, edit or confirm. An absent keyword does not establish a missing skill.
4. **Save a CV for this application.** Keep approved experiences reusable across jobs. Save a distinct version for each application so tailoring one leaves other versions intact. Suggested previews are experience first, skills first and projects first. Return users directly to the unfinished application.
5. **Practise with Kim.** Launch practice from that job using its requirements and the approved CV. Ask a role-specific question, follow up on the person’s own example, give concrete feedback and allow a retry. Make call availability clear before launch.
6. **Discover similar jobs.** Let users opt in from their profile or a saved vacancy. Confirm roles, location, hours and remote preferences. Show why each vacancy matched and let the user save or dismiss it. Choose a permitted source of fresh vacancies, deduplicate listings, handle expiry, and decide delivery channel and frequency.

## Delivery order and remaining work

1. **Repair continuity across the current app.** Reproduce the dropped interview details and displaced resume recommendation on a phone. Correct the fresh-CV copy, expose Kim's availability before launch and separate job-seeker support from the coach recruitment pitch. Check browser Back, tab changes and returning the next day.
2. **Connect the existing journeys.** Give Map a clear resume action, make saved outputs findable, and connect foundations, jobs, practice and human support. Test a first-time visitor, a returning signed-out visitor and someone signing into an existing account. Verify what happens to local answers and uploaded files in each case.
3. **Deliver the tailored application flow.**

For this slice, one person brings one real vacancy and one CV or LinkedIn PDF, reviews the evidence, approves one tailored CV, exports it, and practises one answer with Kim. Include the return visit in this slice. Build alerts once a vacancy source and delivery channel are selected. The owner requested alerts and several CV presentation options. The rollout order and three specific layouts are proposals.

## Whole-app acceptance checks

- A new visitor can find a relevant first activity without understanding Eluvo's internal area names. Someone seeking direction can still complete a foundation without adding a vacancy.
- Leaving a task for another tab and returning surfaces the unfinished task. Finishing a session produces an identifiable saved outcome and a useful next action.
- A visitor can tell AI Kim from the human coach, understand access before initiating a call and reach the booking page or immediate support without entering a recruitment flow.
- On a phone, check keyboard navigation, read-aloud where offered, visible labels, browser Back, and recovery from interrupted sessions. Use the existing [pilot guide](journey/testing/2026-11-27-pilot-test-guide.md) as a starting point for observation.
- Verify account sync, shared-device sign-out, offline behavior and invited call behavior before describing them as validated. The live review covered signed-out screens at phone width.

## Application acceptance checks

- A readable URL and a pasted ad both produce a reviewable job. An unreadable URL gives a usable paste fallback.
- Someone with no prior CV can turn a real project into an approved bullet. The draft contains only claims the user can support.
- A return visit resumes the right job. Creating a second application preserves the first CV and its export.
- The selected preview and download agree. Kim can ask about the job and an approved example without asking the user to enter them again.
- Test the invited live call and the signed-in import flow end to end. Both remain unverified from the public walkthrough.

This handoff records direction and outstanding work. No application features were implemented during the review.
