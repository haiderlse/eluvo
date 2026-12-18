# Privacy notice for the public site: a draft

**Status:** a draft for you and an adviser, written 27 November 2026 and reviewed against the live site and the law on
28 November. It was brought up to date on 30 November, when the site moved from GitHub to Eluvo's own computer behind
Cloudflare and Kim became reachable by invitation (the notes at the end). It is not on the site, and it is not legal
advice. The owner's three answers were filled in on 18 December 2026 (see the first note); the only square brackets
left are the date, which is set when it goes on the site. It is written for the site as it runs at
eluvo.theclarus.org: the map, More and the information pages are open to everyone, and calls with Kim are for people
who were given an access code. If accounts go public, a second notice applies (see the notes).

---

## Your privacy on Eluvo

**Who we are.** Eluvo is run jointly by Ali Haider and Kiran. For any question about your privacy, or to make a
complaint, email privacy@eluvo.au and we will reply within 30 days.

**Your map stays on your phone.** Your name, your age group and every answer on your map are saved in this browser, on
this phone. They are not sent to us, and we cannot see them. You can clear them under More, This phone, or by clearing
this browser's data. If you share the phone, anyone who opens Eluvo on it can see them.

**What else is kept on your phone.** The app keeps a copy of its own pages and fonts so it opens without a connection.
"Read this to me" uses your phone's own voice, so the words stay on your phone. A picture or file of your sentence that
you save goes to your phone's downloads. Eluvo never keeps calls, camera pictures or sound.

**No tracking.** Eluvo does not use cookies, analytics or advertising, and no page loads anything from another site.

**Who else is involved.**
- The site runs on a computer that Eluvo looks after. Eluvo's computer is in Pakistan. That computer keeps no record
  of your visit.
- The site reaches you through Cloudflare (Cloudflare, Inc., in the United States, with data centres in many
  countries). Cloudflare carries every page between that computer and your phone. Like any such service, it records
  the address of each device that visits, for security. On some visits your browser also sends Cloudflare a technical
  report: which of the site's files a page used, or that a page failed to load. See Cloudflare's Privacy Policy.
- *If you join the coach waitlist or ask for a pilot* (these forms go in only when the forms are shown): your name,
  email and what you told us in the form are kept on Eluvo's computer. A notice with the same details is posted to a
  private channel on Discord (Discord Inc., in the United States), so that the people who run Eluvo see it and can
  reply. We use them only to reply to you about the waitlist or the pilot, and we delete them when you ask.
- When you book a session with Kim Ali, the booking page is run by Cal.com (Cal.com, Inc., in the United States).
  What you enter there goes to Cal.com and to Kim Ali under Cal.com's terms.
- *If you were given an access code to call Kim:* Kim in a call is a computer program. She is not Kim Ali, the coach
  you can book on Professionals. A call connects your phone to Eluvo's computer. What you say is turned into text
  there. That text, what you type, and still pictures from your camera are sent to Anthropic (in the United States) so
  that Kim can reply. Her voice and her face are made on Eluvo's computer. Eluvo does not keep the sound, the pictures
  or the words of a call. Anthropic handles what it receives under its own privacy policy.

**Overseas.** Eluvo's computer is in Pakistan, so the site and its pages are handled there. Because of the services
above, information about your visit can also be handled in the United States, and the details you give in the coach
waitlist or pilot form are posted to Discord in the United States. In a call, what you say and show is
handled on Eluvo's computer in Pakistan and by Anthropic in the United States.

**Seeing, changing or clearing what you told us.** Your map's answers are on your phone, so you can see, change or clear
them at any time. For anything else, email us at privacy@eluvo.au.

**Complaints.** Email us at privacy@eluvo.au first, and allow 30 days for a reply. If you are not happy with our reply, you
can complain to the Office of the Australian Information Commissioner (OAIC): oaic.gov.au, or call 1300 363 992.

**Young people.** Eluvo is for people aged 18 to 25. If you are 17 or under, the app does not go further. Instead it
suggests a careers adviser at school and Kids Helpline (1800 55 1800).

**Changes.** When what Eluvo does changes, we change this notice and say when.

[Date of this version]

---

## Notes for you and the adviser

- **The owner's answers, 18 December 2026:** Eluvo is run jointly by Ali Haider and Kiran; the computer is in
  Pakistan for now; the contact email is privacy@eluvo.au; there is no ABN. Before the notice goes on the site:
  - **The mailbox.** privacy@eluvo.au is not set up yet. The notice promises a reply within 30 days, so the mailbox
    must exist, and be read, before the notice is published.
  - **Kiran's full name.** A notice usually names the people responsible in full. Add her surname if she agrees to it.
  - **No ABN.** The notice now names no business. If Eluvo is set up as a business later, name it and its ABN in "Who
    we are".
  - **If the computer moves to Australia.** The country is named in exactly three places, each as "in Pakistan": the
    second point of "Who else is involved" and the first and last sentences of "Overseas". To move it, write
    "in Australia" in the first; in "Overseas", delete its first sentence and change "on Eluvo's computer in Pakistan"
    to "on Eluvo's computer in Australia". The APP 8 note below then applies only to Cloudflare and Anthropic.
- **Checked again on 30 November 2026, at eluvo.theclarus.org** (how the hosting works is in
  `docs/launch/2026-11-30-hosting.md`):
  - Eluvo's computer keeps no record of visits: the server writes its start-up lines and its errors to a log, and no
    line about a visit;
  - a visit to the map sends the server one question, whether Kim is switched on, and none of the person's answers;
  - no cookie was set on the map, More, Professionals or the call page;
  - each page arrives exactly as the server sends it, and no page contacts another site. This holds only while the
    server sends its files with `no-transform`: without it, Cloudflare added a visitor-analytics script and a bot
    check to every page of the domain, and "No tracking" would be untrue. A test keeps the header in place;
  - Cloudflare still asks the browser for technical reports: when a page fails to load, and on a share of page loads
    a list of the files the page ran. You can switch these off for the whole domain in your Cloudflare dashboard
    (Network Error Logging, and client-side script monitoring); then that sentence of the notice can go;
  - Kim refuses anyone without the access code (her routes answer 401);
  - in a call, speech is turned into text on Eluvo's computer, Kim's brain is started so that it keeps no record of
    the conversation, and nothing in the call's code writes to the disk.
- **Kim's brain runs on your personal Claude subscription today.** Its consumer terms are not the terms of
  Anthropic's paid API: how long Anthropic keeps a conversation, and whether it may be used to improve its models,
  depend on that account's settings. Before the access code goes to anyone but you, move her to an Anthropic API key
  (`LLM_BACKEND=anthropic`), and ask the adviser to read Anthropic's commercial terms for the notice.
- **Checked against the live site, 28 November 2026,** on the site itself and on Chrome for Android. These still hold:
  - the map's content security policy lets it contact only its own site, and the fonts are Eluvo's own;
  - the offline copy works: with the phone in airplane mode, the map and More still open;
  - "Read this to me" read with the phone's own "English Australia" voice, and never picks a voice from the internet;
  - "Save as an image" put the picture in the phone's Downloads;
  - someone who picks "17 and under" sees "Not yet, but soon", with a careers adviser at school and Kids Helpline;
  - the booking link on Professionals goes to Cal.com (`cal.com/coach-kim`).
- **Does the Privacy Act apply?** Many small businesses (turnover under $3 million) are exempt, but some kinds of
  business are not. As of 28 November 2026 that exemption is still law. The second round of Privacy Act reforms is
  still only an exposure draft, and commentators differ on whether it removes the exemption. Whether or not the
  Act applies, a notice like this is good practice.
- **Information handled outside Australia.** The computer is in Pakistan, so every visit, and every call, is handled
  outside Australia on Eluvo's own computer as well as by Cloudflare and Anthropic. Ask the adviser what APP 8 (sending
  personal information overseas) asks of Eluvo, and whether Pakistan's own rules on data apply to a computer there.
- **What APP 1.4 asks a privacy policy to cover, and where this draft does it:**
  - the kinds of information kept ("Your map stays on your phone", "What else is kept");
  - how it is collected and held (the same);
  - why (keeping your map; the call, if switched on);
  - how to see and correct it ("Seeing, changing or clearing");
  - how to complain ("Complaints");
  - whether information goes overseas, and to which countries ("Overseas").
- **Coming on 10 December 2026:**
  - APP 1.7 to 1.9 add a privacy-policy item about computer programs that make or help make decisions that
    significantly affect people. Eluvo makes no such decisions today: the age question only points under-18s
    elsewhere, and "What I'm noticing" only reflects their own answers. Add a line saying so if the adviser thinks it is
    needed.
  - The OAIC must register the Children's Online Privacy Code by then. Its exposure draft came out on 31 March 2026; no
    registered code was found on 28 November. Eluvo turns under-18s away and keeps the map on the phone. Read the code
    once it is registered.
- **Calls with Kim are on, by invitation, since 30 November.** The notice now says plainly that Kim in a call is a
  computer program, and how that differs from booking Kim Ali, the coach, on Professionals. Before calls open to
  everyone, the notice, the eSafety rules for AI companions and the call page's own wording need the adviser.
- **The accounts' notice (`server/profile/privacy-v2.txt`)** is shown only when accounts are switched on. It is headed
  "Draft. Needs legal review before any pilot." and still says "C-Quest privacy notice", an older name. Update it before
  accounts go public. Its terms (`terms-v2.txt`) need the same review.
- **The coach and pilot forms (connected 18 December 2026, still hidden):** each sign-up is kept on Eluvo's computer
  (`signups.sqlite` in the server's data folder, readable only by the account that runs the server) and a notice with
  the same details is posted to the #eluvo-signups channel by the Clarus bot (`server/signups.mjs`). Before the forms
  are shown: make that channel private to the people who run Eluvo (the notice says "private"), and ask the adviser
  whether Discord's terms and APP 8 need more than the sentence in "Overseas". The forms ask only for a name, an email
  and the form's own choices; nothing from the map is sent.

**Sources:**
- [Cloudflare: privacy policy](https://www.cloudflare.com/privacypolicy/)
- [OAIC: lodge a privacy complaint](https://www.oaic.gov.au/privacy/privacy-complaints/lodge-a-privacy-complaint-with-us)
- [OAIC: guide to developing an APP privacy policy](https://www.oaic.gov.au/privacy/privacy-guidance-for-organisations-and-government-agencies/more-guidance/guide-to-developing-an-app-privacy-policy)
- [OAIC: APP 1 guidelines](https://www.oaic.gov.au/privacy/australian-privacy-principles/australian-privacy-principles-guidelines/chapter-1-app-1-open-and-transparent-management-of-personal-information)
- [OAIC: draft Children's Online Privacy Code consultation](https://www.oaic.gov.au/engage-with-us/consultations/draft-childrens-online-privacy-code-consultation-for-industry,-civil-society,-academia)
- [OAIC: APP 1.7 to 1.9 transparency fact sheet](https://www.oaic.gov.au/__data/assets/pdf_file/0021/269013/APP-1.7-1.9-Transparency-Obligation-Fact-Sheet.PDF)
- [Allens: what APP entities need to know about the APP 1 amendments](https://allens.com.au/insights-news/insights/2026/06/automated-decision-making-transparency-what-app-entities-need-to-know-about-the-app-1-amendments/)
- [HSF Kramer: the draft tranche 2 Privacy Act reforms](https://www.hsfkramer.com/pt_BR/insights/2026-09/the-draft-tranche-2-privacy-act-reforms-whats-there-whats-new-and-whats-missing)
