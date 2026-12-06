// Interview Ready: her nine steps as data, in the wording of the trial (version 1794966428-ef0b, lines 1250 to 1357).
// Change no wording here without an entry in journey/wording-changes.json.
//
// What is kept: feel; quiz0, quiz1 (the two quiz answers); why, what, where, close (Tell me about yourself); whyKind;
// star0q, star0s, star0t, star0a, star0r to star2… (up to three STAR stories); tricky (the questions picked) and
// trickyAns (a record: question -> their answer); myq (their questions for them).
//
// `sessions`, each step's `screens` and a block's `screen` say how the session player shows her steps (plan 8; the
// sessions design, section 9): two sessions. Her AI drafts ("Draft it for me", "Turn it into STAR") wait for the server.
import { dayKey } from '../dates.mjs';
import { answersOf } from '../engine.mjs';
import { lc, NOT_SURE, AI_FAILED } from '../text.mjs';
import { metVoice } from './stretches.mjs';
import { topValues } from './values.mjs';
import { PICS } from './pictures.mjs';

export const QBANK = Object.freeze({
  open: ['Tell me about yourself', 'Why do you want this job?', 'What are your strengths?', 'What skills would you bring?', 'Why should we hire you?'],
  star: ['Tell me about a time you worked in a team', 'Tell me about a time you dealt with a difficult customer', 'Tell me about a time you worked under pressure', 'Tell me about a time you made a mistake', 'Tell me about a time you solved a problem', 'Tell me about a time you learned something quickly'],
  tricky: ['What’s your weakness?', 'Why is there a gap in your resume?', 'Why did you leave your last job?', 'What’s your availability?', 'What are your salary expectations?'],
  ind: {
    'Hospitality and food': ['How would you handle a busy rush?', 'What would you do if a customer complained about their meal?', 'How do you keep things clean and safe?'],
    'Retail and customer service': ['What does good customer service mean to you?', 'How would you help a customer who can’t find something?', 'How would you deal with an upset customer?'],
    'Health, aged care and disability support': ['Why do you want to support people?', 'How would you respect someone’s privacy and dignity?', 'How do you stay patient?'],
    'Early childhood and education': ['Why do you want to work with children?', 'How would you help a child who’s upset?', 'How do you keep children safe?'],
    'Construction, trades and labouring': ['What does safety on site mean to you?', 'What tools or machinery have you used?', 'How do you go with early starts and physical work?'],
    'Warehousing, logistics and driving': ['How do you make sure orders are accurate?', 'How do you go with physical work and standing all day?', 'How do you stay safe?'],
    'Office and administration': ['What computer programs have you used?', 'How do you organise your work?', 'How do you keep information private?'],
    'Animal care, outdoor and land work': ['What experience do you have with animals or outdoor work?', 'How do you go working in all weather?'],
    'Creative, media and events': ['Tell me about a project you’re proud of', 'How do you take feedback on your work?'],
    'Technology and IT': ['How would you explain a tech problem to someone who isn’t techy?', 'Tell me about something you taught yourself'],
  },
});
export const TRICKY = Object.freeze({
  'What’s your weakness?': 'Name a real one that won’t stop you doing the job, and what you’re doing about it. “I used to be shy with customers, so I’ve been practising starting conversations.”',
  'Why is there a gap in your resume?': 'Short, honest and forward-looking. “I was finishing my course and helping at home. Now I’m ready to work and keen to start.”',
  'Why did you leave your last job?': 'Stay positive. “It was a seasonal role” or “I wanted more hours.” Never criticise a past employer.',
  'What’s your availability?': 'Know it before you go. Be honest about days you can’t work.',
  'What are your salary expectations?': 'For most entry-level jobs: “I’m happy with the award rate for the role.”',
});
const CLOSERS = ['That’s why I’m really excited about this role.', 'That’s what brings me here today.', 'I’d love the chance to bring that to your team.', 'So this job feels like a great next step for me.'];
const FEEL = ['I’ve done a few and I’m okay', 'I’ve done one or two and found them hard', 'I’ve never had one', 'They make me really nervous'];
// Her three things an interview question is trying to find out, with the questions that ask each.
const THREE = [
  ['Can you do the job?', 'What experience do you have? • Tell me about a time you served a difficult customer.'],
  ['Will you turn up and try hard?', 'What’s your availability? • Why do you want this job?'],
  ['Will you fit in with the team?', 'Tell me about yourself. • Tell me about a time you helped a teammate.'],
];
// The quiz (the sessions design, section 9): one of her own questions, and which of her three things it asks.
const QUIZ = [['What’s your availability?', 1], ['Tell me about a time you helped a teammate.', 2]];
const TYPES = [
  ['Phone', 'A short call, often to check you’re interested and available.', 'Find a quiet spot and have your resume in front of you.'],
  ['Video', 'Like face to face, on a screen.', 'Test the link and your sound. Look at the camera.'],
  ['Face to face', 'One or more people ask you questions, usually 15 to 45 minutes.', 'Arrive ten minutes early. Smile and say hello to everyone.'],
  ['Group', 'Several candidates together, often doing an activity.', 'Include others and listen. They’re watching teamwork.'],
  ['Trial shift', 'You work for an hour or a few hours so they can see you in action. Common in hospitality and retail.', 'Keep busy, ask questions, ask what to wear. Longer trials should be paid; check with Fair Work if unsure.'],
];
const POINTS = [
  ['Why (15 sec)', 'Why you like this kind of work. Work, not your life story.', '“What I enjoy most is…” • “I’ve always liked…”'],
  ['What (30 sec)', 'Experience that fits this job, one highlight, one or two strengths.', '“I’ve worked as…” • “One thing I’m proud of is…” • “People say I’m…”'],
  ['Where (15 sec)', 'Where you want to go, and why this job is your next step. Always finish here.', '“Now I’m looking for…” • “That’s why I applied for…”'],
];
const MYQ = ['What does a normal day or shift look like?', 'What do you like most about working here?', 'What training do new staff get?', 'What would make someone great in this role?', 'What are the next steps after this interview?', 'Who would I be working with?'];
const STARS = [0, 1, 2];
const PARTS = [['s', 'Situation'], ['t', 'Task'], ['a', 'Action'], ['r', 'Result']];

const said = (v) => typeof v === 'string' && v.trim() !== '';
const list = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []);
// Their one-minute answer as it stands: Why, What, Where, then the closing line.
export const aboutText = (a) => [a.why, a.what, a.where, a.close].filter(said).map((x) => x.trim()).join(' ');
const sers = (ctx) => { const st = answersOf(ctx, 'st'); return [0, 1, 2].map((i) => ({ skill: st['ser' + i + 'skill'], ex: st['ser' + i + 'ex'], res: st['ser' + i + 'res'] })).filter((x) => said(x.skill) && said(x.ex)); };
const star = (a, i) => Object.fromEntries([['q', a['star' + i + 'q']], ...PARTS.map(([k]) => [k, a['star' + i + k]])]);
const hasStar = (a, i) => said(star(a, i).q) && PARTS.some(([k]) => said(star(a, i)[k]));
// A STAR story's source: the example of theirs that its Situation box still holds, once a question is chosen.
const starFrom = (a, i, mine) => (said(a['star' + i + 'q']) && said(a['star' + i + 's']) ? mine.filter((x) => x.ex.trim() === a['star' + i + 's'].trim()).slice(0, 1) : []);
// What "Draft it for me" is sent, by her names for it.
const aboutData = (ctx) => { const pp = answersOf(ctx, 'pp'), st = answersOf(ctx, 'st'), rm = answersOf(ctx, 'rm');
  return { name: ctx ? ctx.name : '', purpose: pp.sentence, energy: pp.energy, values: topValues(answersOf(ctx, 'vl')), strengths: st.cs, serExamples: sers(ctx), roles: rm.roles, industries: rm.industries, workType: rm.workType }; };
// A draft that came back as labelled lines ("WHY: …"): the answers it becomes, for the parts it gave. A model may
// write a label in bold or in another case, and a part over more than one line: lines up to the next label are its.
//   pairs: [[the label, or a list of labels that mean the same, the answer's key]]
function parted(text, pairs) {
  const keyOf = new Map(pairs.flatMap(([words, key]) => [].concat(words).map((w) => [w.toUpperCase(), key])));
  const got = new Map();
  let at = null;
  for (const line of String(text).split('\n')) {
    const m = /^[\s*_#>-]*([A-Za-z]+)[\s*_]*:[\s*_]*(.*)$/.exec(line);
    if (m && keyOf.has(m[1].toUpperCase())) { at = keyOf.get(m[1].toUpperCase()); if (!got.has(at)) got.set(at, []); if (m[2].trim()) got.get(at).push(m[2].trim()); }
    else if (at && line.trim()) got.get(at).push(line.trim());
  }
  return pairs.map(([, key]) => [key, (got.get(key) || []).join(' ')]).filter(([, v]) => v);
}
const picked = (a) => QBANK.tricky.filter((q) => list(a.tricky).includes(q));
// How far the flight has come: Why takes off, What cruises, Where comes in, and the closing line lands.
const flight = (a) => ({ art: 'plane', at: said(a.close) ? 4 : said(a.where) ? 3 : said(a.what) ? 2 : said(a.why) ? 1 : 0 });

// ---------- the practice room (trial lines 1380 to 1432) ----------
const TELL = QBANK.open[0], THEIRS = 'Do you have any questions for us?';
const LEVELS = [['Gentle', 'Easy questions, lots of help'], ['Real', 'Like an actual interview'], ['Challenge', 'A few tricky ones']];
const MOST_QUESTIONS = 7;
const isStar = (q) => /^tell me about a time|^give me an example/i.test(q);
// The questions of this practice. Her trial picks at random; here the pick turns with each practice done, so the same
// practice always asks the same questions (a reload does not change them) and the next one asks others.
export function practiceQuestions(a, ctx) {
  const n = Number.isInteger(a.practices) ? a.practices : 0, turn = (items, by = 0) => items[(n + by) % items.length];
  const ind = Object.hasOwn(QBANK.ind, list(answersOf(ctx, 'rm').industries)[0]) ? QBANK.ind[list(answersOf(ctx, 'rm').industries)[0]] : [];
  const qs = [TELL];
  const fresh = (items) => items.filter((q) => !qs.includes(q));   // never a question already in this practice
  const ask = (items, first) => { const left = fresh(items); qs.push(first && left.includes(first) ? first : turn(left)); };
  ask(QBANK.open.slice(1));
  if (a.plevel === LEVELS[0][0]) ask(QBANK.open.slice(1), ind[0] ? undefined : 'What are your strengths?');
  else { ask(QBANK.star); ask(QBANK.open.slice(2)); }
  if (ind.length) qs[qs.length - 1] = fresh(ind).length ? turn(fresh(ind)) : qs[qs.length - 1];   // their industry's question, when they have one
  if (a.plevel === LEVELS[2][0]) { ask(QBANK.tricky); ask(QBANK.star); }
  return [...qs, THEIRS];
}
// The shape an answer should take, in her words for it.
export const SHAPES = Object.freeze(['Why, What, Where, then land the plane', 'STAR: Situation, Task, Action, Result', 'Ask one or two of your questions', 'Short, honest and forward-looking', 'SER: Skill, Example, Result']);
export const shapeOf = (q) => SHAPES[q === TELL ? 0 : isStar(q) ? 1 : q.startsWith('Do you have') ? 2 : Object.hasOwn(TRICKY, q) ? 3 : 4];
const CLEAN = Object.fromEntries([['pans', []], ['pconf', null], ['ploud', null], ...Array.from({ length: MOST_QUESTIONS }, (_, i) => ['pfb' + i, null])]);

const freshPractice = (a) => (a.pfresh === true ? {} : { ...CLEAN, pfresh: true });
// "I want to …" from their purpose sentence, whichever way they began it.
const wantTo = (sentence) => 'I want to ' + lc(sentence.trim().replace(/^(To|I want to|I’d like to) /i, '').replace(/\.$/, '')) + '.';

// Her starting words for Why, What and Where, from what they have already said (trial lines 1297 to 1300).
function starts(a, ctx) {
  const pp = answersOf(ctx, 'pp'), rm = answersOf(ctx, 'rm'), ser = sers(ctx)[0], energy = list(pp.energy)[0];
  const role = list(rm.roles)[0];
  return {
    ...(a.why == null ? { why: 'I’m ' + ((ctx && ctx.name) || '') + '. ' + (energy && energy !== NOT_SURE ? 'What I enjoy most is ' + lc(energy) + '.' : 'What I enjoy most is …') } : {}),
    ...(a.what == null ? { what: ser ? 'I’ve got experience in ' + lc(ser.skill) + '. ' + ser.ex.trim() + ' ' + (ser.res || '') : 'I’ve worked as … One thing I’m proud of is …' } : {}),
    ...(a.where == null ? { where: 'Now I’m looking for ' + (role ? lc(rm.workType && rm.workType !== 'Any' ? rm.workType + ' ' : '') + 'work as a ' + lc(role) : 'my next step') + ', and …' } : {}),
  };
}

// A shorter way through for an interview that is close (the owner's go-ahead of 6 December 2026): the front door asks
// when it is (journey/today-data.mjs, WHEN). Today or tomorrow: her one-minute answer, her questions to ask, then the
// practice room. In the next week: also why this job, the stories and getting ready to practise. Her steps are
// unchanged; the others wait, and are all there again once they say the interview is later, or change what they need.
// It ends by itself (found in review the same day): three days after "today or tomorrow" and eight after "in the next
// week"; the day after the interview they named, when they gave its day; and at once on "Do all of Interview Ready".
// What it left out is then there again for a step still ahead, and is listed when the area is finished (`later`).
const DAY_MS = 86400000, LASTS = { soon: 3, week: 8 };
function whenOf(a, ctx) {
  const t = ctx && ctx.today;
  if (!t || t.need !== 'interview' || !Object.hasOwn(LASTS, t.when) || (a && a.all)) return null;
  if (!Number.isFinite(t.at) || !Number.isFinite(ctx.now) || ctx.now - t.at > LASTS[t.when] * DAY_MS) return null;
  const jobs = answersOf(ctx, 'rm').tracker;
  const days = (Array.isArray(jobs) ? jobs : []).filter((j) => j && j.status === 'Interview' && j.iv && typeof j.iv.on === 'string').map((j) => j.iv.on);
  if (days.length && days.every((day) => day < dayKey(ctx.now))) return null;
  return t.when;
}
const close = (a, ctx) => whenOf(a, ctx) !== null;
const soon = (a, ctx) => whenOf(a, ctx) === 'soon';
const FOUNDATIONS = ['pp', 'st', 'gl'];

const steps = [
  { id: 'iv.start', title: 'Interviews', time: 'about 2 minutes',
    say: ['Interviews are where lots of people feel most nervous. That’s completely normal, and it gets easier with practice. We’ll get you ready one piece at a time.', 'How do you feel about interviews?'],
    screens: [{ activity: 'watch', say: [0], nextLabel: 'Start', clip: 'iv' }, { activity: 'one', say: [1] }, { activity: 'few' }],
    blocks: (a, ctx) => {
      const reply = answersOf(ctx, 'sx').reply;
      return [
        // the short way can be left for the whole of it at any time (the wireframes of 6 December 2026)
        ...(close(a, ctx) ? [{ kind: 'link', screen: 0, key: 'all', value: true, label: 'Do all of Interview Ready' }] : []),
        { kind: 'choice', key: 'feel', screen: 1, options: FEEL },
        ...(a.feel === FEEL[3] ? [
          { kind: 'info', screen: 1, text: 'Thanks for telling me. We’ll go slowly' + (said(reply) ? ', and here’s your reply for your voice: “' + reply + '”' : '.') },
          { kind: 'link', screen: 1, href: '#/cf', label: 'Try the Confidence Builder first' },
        ] : []),
        { kind: 'cards', screen: 2, heading: 'Three tests for a good answer', items: [
          { title: '1. It’s true and it’s yours. ', text: 'Your own example, in your own words.' },
          { title: '2. It answers the question. ', text: 'Not a different one.' },
          { title: '3. It’s about a minute. ', text: 'Long enough to give an example, short enough to keep them listening.' },
        ] },
      ];
    },
    complete: (a) => Boolean(a.feel) },
  { id: 'iv.types', skip: close, wait: close, title: 'Types of interview', time: 'about 3 minutes',
    say: ['Interviews come in a few different shapes. Knowing what to expect takes some of the nerves away.'],
    screens: [{ activity: 'few' }],
    blocks: [{ kind: 'cards', items: TYPES.map(([title, text, tip]) => ({ title, text, icon: PICS.interviewTypes[title], more: [['One tip', tip]] })) }],
    complete: () => true },
  { id: 'iv.asking', skip: close, wait: close, title: 'What they’re really asking', time: 'about 2 minutes',
    say: ['Here’s a secret. Almost every interview question is trying to find out one of three things.'],
    // her three things, then the quiz: which of the three is this question asking? (two of her own questions)
    screens: [{ activity: 'few', say: [0] }, ...QUIZ.map(() => ({ activity: 'one' }))],
    blocks: (a) => [
      { kind: 'cards', items: THREE.map(([title, text]) => ({ title, more: [['Questions that ask it', text]] })) },
      ...QUIZ.flatMap(([question, right], i) => [
        { kind: 'label', screen: i + 1, text: 'Which of the three is this asking?' },
        { kind: 'label', screen: i + 1, id: 'quiz' + i, text: '“' + question + '”' },
        { kind: 'choice', key: 'quiz' + i, screen: i + 1, options: THREE.map((x) => x[0]) },
        ...(a['quiz' + i] ? [{ kind: 'info', screen: i + 1, tone: a['quiz' + i] === THREE[right][0] ? 'ok' : undefined, live: true, text: a['quiz' + i] === THREE[right][0] ? 'Yes.' : 'It’s asking: ' + THREE[right][0] }] : []),
      ]),
    ],
    complete: (a) => QUIZ.every((_, i) => Boolean(a['quiz' + i])) },
  { id: 'iv.about', title: 'Tell me about yourself: Why, What, Where', time: 'the most important step',
    // her second line opens on what they have already done: said only to someone who has done all three
    say: (a, ctx) => ['This is the most important question to prepare. It’s usually the first one, and it sets the tone for the whole interview. Get this one right and the rest feels easier.', (FOUNDATIONS.every((id) => ctx && Array.isArray(ctx.done) && ctx.done.includes(id)) ? 'You’ve already worked out your why, your strengths and your goals, so we’ll use all three. ' : '') + 'Three points, about one minute, then land the plane with a closing line.'],
    why: 'It’s their first real impression of you. A clear, confident start settles your nerves, and theirs. And interviewers often ask about whatever you mention, so you get to choose where the conversation goes.',
    enter: starts,
    // the three points, then the closing line, then saying it out loud; the flight follows what is filled in
    screens: [
      { activity: 'build', say: [0, 1], look: flight, done: (a) => said(a.why) && said(a.what) && said(a.where) },
      { activity: 'one', look: flight, done: (a) => said(a.close) },
      { activity: 'few' },
    ],
    blocks: (a, ctx) => [
      ...POINTS.flatMap(([point, what, starters], i) => [
        { kind: 'text', key: ['why', 'what', 'where'][i], label: ['Why', 'What', 'Where'][i], multi: true },
        { kind: 'info', lead: point + ': ', text: what + ' ' + starters },
      ]),
      // her ✦ button (trial line 1303): a draft of the three points, theirs only if they take it
      { kind: 'ai', task: 'about_me', label: 'Draft it for me', offer: 'draft', data: aboutData(ctx), fill: (text) => parted(text, [['WHY', 'why'], ['WHAT', 'what'], ['WHERE', 'where']]) },
      { kind: 'label', screen: 1, text: 'Land the plane' },
      { kind: 'info', screen: 1, text: 'Think of your answer as a flight. Why is take-off, What is the cruise, and Where is coming in to land. The landing is one clear closing line. Then stop, and smile.' },
      { kind: 'label', screen: 1, small: true, text: 'When we’re nervous, we keep talking because we don’t know how to stop. “Um, yeah, so… that’s about it” is circling the airport. A clear last line, then silence, sounds confident even if you don’t feel it.' },
      { kind: 'label', screen: 1, id: 'close', text: 'Pick your closing line' },
      { kind: 'chips', key: 'close', screen: 1, single: true, options: CLOSERS },
      { kind: 'label', screen: [1, 2], id: 'whole', text: 'Your whole answer' },
      { kind: 'info', screen: [1, 2], id: 'answer', text: aboutText(a) },
      { kind: 'info', screen: 1, id: 'keep', lead: 'Keep in: ', text: 'Things that relate to the job • One real highlight or result • Strengths you can back up • Why you want this job' },
      { kind: 'info', screen: 1, id: 'leave', lead: 'Leave out: ', text: 'Your whole life story • Reading your resume line by line • Age, relationships, health or family details • Anything negative about past jobs or people' },
      { kind: 'info', screen: 2, id: 'aloud', text: 'Say it out loud now. Keep the three words, Why, What, Where, in your head, not every word.' },
      { kind: 'timer', screen: 2, start: 'Start the minute', stop: 'Stop', note: 'About a minute is plenty.' },
    ],
    complete: (a) => said(a.why) && said(a.what) && said(a.where) && said(a.close) },
  { id: 'iv.whyjob', skip: soon, wait: soon, title: 'Why this job?', time: 'about 3 minutes',
    say: ['They’ll often ask why you want this job. A good answer has two parts: why this kind of work, and why this place.'],
    enter: (a, ctx) => { const why = answersOf(ctx, 'pp').sentence; return a.whyKind == null ? { whyKind: said(why) ? wantTo(why) : '' } : {}; },
    // the second session opens here, with her line
    screens: [{ activity: 'watch', open: true, say: [0], nextLabel: 'Start', clip: 'iw' }, { activity: 'build' }],
    blocks: [
      { kind: 'text', key: 'whyKind', screen: 1, label: 'Why this kind of work (from your purpose and values)', multi: true },
      { kind: 'info', screen: 1, text: 'Why this place: find one thing you genuinely like about each employer, from their website, their reviews, or going in as a customer. You’ll add it for each job when an interview is booked.' },
    ],
    complete: (a) => said(a.whyKind) },
  { id: 'iv.shapes', skip: soon, wait: soon, title: 'Two shapes: SER and STAR', time: 'about 15 minutes, can be split',
    say: ['There are two kinds of questions you’ll hear a lot, and each has its own shape.', 'Open questions, like “What are your strengths?”, use SER: Skill, Example, Result. “Tell me about a time…” questions use STAR: Situation, Task, Action, Result. Your SER examples are the stories behind both.'],
    // her two shapes first; then a STAR story to a screen: the first is left once it is begun, the other two may be passed
    screens: [{ activity: 'few', say: [0, 1] }, { activity: 'build', done: (a) => hasStar(a, 0) }, { activity: 'build' }, { activity: 'build' }],
    blocks: (a, ctx) => {
      const mine = sers(ctx);
      return [
        { kind: 'label', id: 'ser', text: 'Open questions: SER' },
        ...(mine.length ? mine.map((x, n) => ({ kind: 'info', id: 'ser' + n, lead: 'For “What are your strengths?”' + ' ', text: '“One of my strengths is ' + lc(x.skill) + '. ' + x.ex.trim() + ' ' + (x.res || '') + '”' }))
          : [{ kind: 'info', id: 'noser', text: 'Your SER examples from the strengths flow show here.' }]),
        { kind: 'label', id: 'star', text: '“Tell me about a time…” questions: STAR' },
        { kind: 'cards', heading: 'Example STAR answer', items: [
          { title: 'S: ', text: '“At the cafe, a customer was upset because her order was wrong and she was running late.” ' },
          { title: 'T: ', text: '“I needed to fix it fast.” ' },
          { title: 'A: ', text: '“I listened, apologised, remade it straight away and gave her a voucher.” ' },
          { title: 'R: ', text: '“She thanked me and came back the next week.”' },
        ] },
        { kind: 'info', id: 'tell', text: 'How to tell which shape: if it starts with “Tell me about a time” or “Give me an example of when”, use STAR. If it asks what you’re like or what you offer, use SER. Then land the plane with a closing line.' },
        ...STARS.flatMap((i) => [
          { kind: 'label', screen: i + 1, id: 'star' + i, text: 'Build a STAR story' },
          { kind: 'select', key: 'star' + i + 'q', screen: i + 1, label: 'Question', placeholder: 'Choose a question', options: QBANK.star },
          ...(mine.length ? [{ kind: 'label', screen: i + 1, id: 'from' + i, small: true, text: 'Start from one of your SER examples:' },
            { kind: 'suggest', key: 'star' + i + 's', screen: i + 1, options: mine.map((x) => x.ex.trim()) }] : []),
          ...PARTS.map(([k, label]) => ({ kind: 'text', key: 'star' + i + k, screen: i + 1, label, multi: k === 'a' })),
          // her ✦ button (trial line 1336), once there is a question and one of their examples to turn
          ...starFrom(a, i, mine).map((src) => ({ kind: 'ai', task: 'star', label: 'Turn it into STAR', offer: 'draft', screen: i + 1,
            data: { question: a['star' + i + 'q'], skill: src.skill, example: src.ex, result: src.res }, fill: (text) => parted(text, PARTS.map(([k, word]) => [[k, word], 'star' + i + k])) })),
        ]),
      ];
    },
    complete: (a) => hasStar(a, 0) },
  { id: 'iv.tricky', skip: close, wait: close, title: 'Tricky questions', time: 'about 5 minutes',
    say: ['Some questions feel tricky. They’re easier with a plan. Pick the ones you’re worried about.'],
    // the questions first, then a screen for each one picked, with her tip (a question's screen is its place in her list)
    screens: [{ activity: 'few', say: [0] }, ...QBANK.tricky.map(() => ({ activity: 'build' }))],
    blocks: (a) => [
      { kind: 'chips', key: 'tricky', options: QBANK.tricky, other: false, most: QBANK.tricky.length },
      ...picked(a).flatMap((q) => { const screen = QBANK.tricky.indexOf(q) + 1; return [
        { kind: 'label', screen, id: 'q' + screen, text: q },
        { kind: 'label', screen, id: 'tip' + screen, small: true, text: TRICKY[q] },
        { kind: 'text', key: 'trickyAns', at: q, screen, label: 'Your answer', multi: true },
      ]; }),
    ],
    complete: () => true },
  { id: 'iv.myq', title: 'Your questions for them', time: 'about 2 minutes',
    say: ['At the end, they’ll ask if you have any questions. Asking one or two shows you’re interested. Pick two.'],
    screens: [{ activity: 'few' }],
    blocks: [{ kind: 'chips', key: 'myq', options: MYQ, most: 2 }],
    complete: (a) => list(a.myq).length > 0 },
  { id: 'iv.ready', skip: soon, wait: soon, title: 'Ready to practise', time: 'about 10 minutes',
    say: ['Now let’s put it together. Practice is what makes the biggest difference. Every practice starts with “Tell me about yourself”.'],
    screens: [{ activity: 'few' }],
    blocks: [{ kind: 'info', text: 'Press Finish, then open the practice room. You’ll get practice cards and a self-check for each answer.' }],
    nextLabel: 'Finish',
    complete: () => true },
  { id: 'iv.room', title: 'Mock interview', time: 'about 10 minutes',
    say: ['I’ll ask one question at a time. Answer as if you’re really there. ' + 'After each answer you’ll do a quick self-check.' + ' Every practice starts with “Tell me about yourself”.'],
    // a practice begun is kept until it is finished; the next one starts clean
    enter: freshPractice,
    // the third session opens here, with her line
    screens: [{ activity: 'watch', open: true, say: [0], nextLabel: 'Start', clip: 'ir' }, { activity: 'one', nextLabel: 'Start practice' }],
    blocks: [
      { kind: 'label', screen: 1, id: 'type', text: 'Type' },
      { kind: 'choice', key: 'ptype', screen: 1, options: ['Phone', 'Face to face', 'Video'] },
      { kind: 'label', screen: 1, id: 'level', text: 'Level' },
      { kind: 'choice', key: 'plevel', screen: 1, options: LEVELS },
    ],
    complete: (a) => Boolean(a.ptype) && LEVELS.some((x) => x[0] === a.plevel) },
  { id: 'iv.practice', title: 'One question at a time', time: 'about 10 minutes',
    say: [],
    enter: freshPractice,   // opened by its own address after a practice (the phone's Forward), it starts clean too
    // a question to a screen (Pick a few draws her peek as a disclosure; Build it would put it behind Help me word it)
    screens: Array.from({ length: MOST_QUESTIONS }, () => ({ activity: 'few' })),
    blocks: (a, ctx) => {
      const qs = practiceQuestions(a, ctx);
      return qs.flatMap((q, i) => [
        { kind: 'label', screen: i, id: 'q' + i, text: q },
        { kind: 'label', screen: i, id: 'at' + i, small: true, text: 'Question ' + (i + 1) + ' of ' + qs.length + ' • ' + (a.ptype || '') + ' • ' + (a.plevel || '') },
        { kind: 'label', screen: i, id: 'shape' + i, small: true, text: 'Shape: ' + shapeOf(q) },
        ...(q === TELL && aboutText(a) ? [{ kind: 'details', screen: i, summary: 'Peek at your prepared answer', text: aboutText(a) }] : []),
        { kind: 'text', key: 'pans', at: i, screen: i, label: 'Your answer (type it, or say it out loud and jot the key points)', multi: true },
        // 'failed': the guide was asked and gave no answer; her line for that stays above the self-check
        ...(a['pfb' + i] === true || a['pfb' + i] === 'failed'
          ? [...(a['pfb' + i] === 'failed' ? [{ kind: 'info', screen: i, id: 'nofb' + i, live: true, text: AI_FAILED }] : []), { kind: 'cards', screen: i, heading: 'Self-check:', items: [{ text: 'Did it follow the shape (' + shapeOf(q) + ')?' }, { text: 'Was it about a minute?' }, { text: 'Did you land the plane with a clear closing line?' }, { text: 'Does it sound like you?' }] }]
          // with the guide there and an answer typed, Get feedback asks it (trial line 1411); with no answer from it,
          // her self-check takes its place, as it does with no guide
          : ctx && ctx.guide && said(list(a.pans)[i]) ? [{ kind: 'ai', screen: i, task: 'feedback', label: 'Get feedback', offer: 'show', data: { question: q, answer: a.pans[i], shape: shapeOf(q) }, failed: ['pfb' + i, 'failed'] }]
            : [{ kind: 'link', screen: i, key: 'pfb' + i, value: true, label: 'Get feedback' }]),
      ]);
    },
    complete: () => true },
  { id: 'iv.after', title: 'You did it.', time: 'about 1 minute',
    say: ['That took courage. Practice is what makes the biggest difference.'],
    leave: (a) => (a.pfresh === true ? { pfresh: false, practices: (Number.isInteger(a.practices) ? a.practices : 0) + 1 } : {}),
    screens: [{ activity: 'dial' }],
    blocks: (a, ctx) => {
      const voice = metVoice(answersOf(ctx, 'sx'));
      return [
        { kind: 'label', id: 'sure', text: 'How sure do you feel about interviews now?' },
        { kind: 'scale', key: 'pconf' },
        ...(voice ? [{ kind: 'label', id: 'loud', text: 'How loud was your ' + voice.called + '?' }, { kind: 'choice', key: 'ploud', options: ['Quiet', 'Noticeable', 'Loud'] }] : []),
      ];
    },
    nextLabel: 'Save and finish',
    complete: () => true },
];

// A step that may wait is marked as seen when it is opened, so what the short way left out can be offered afterwards.
const WAITS = steps.filter((st) => st.wait).map((st) => st.id);
const marked = steps.map((st) => (st.wait ? { ...st, enter: (a, ctx) => ({ ...(st.enter ? st.enter(a, ctx) : {}), saw: [...new Set([...(Array.isArray(a.saw) ? a.saw : []), st.id])] }) } : st));

export const interview = {
  id: 'iv',
  title: 'Interview Ready',
  steps: marked,
  // her steps the short way left out: [title, the step's address], for the finished screen
  later: (a) => marked.map((st, n) => [st, n]).filter(([st]) => WAITS.includes(st.id) && !(Array.isArray(a.saw) && a.saw.includes(st.id))).map(([st, n]) => [st.title, '#/iv/' + (n + 1)]),
  // As guided sessions (the sessions design, section 9): getting ready, then the answers.
  sessions: [
    { id: 'ready', title: 'Get ready', minutes: 15, minutesFor: (ctx, a) => (close(a, ctx) ? 10 : 0), leave: 'your answer to “Tell me about yourself”', steps: ['iv.start', 'iv.types', 'iv.asking', 'iv.about'] },
    { id: 'answers', title: 'Your answers', minutes: 20, minutesFor: (ctx, a) => (soon(a, ctx) ? 3 : 0), leave: 'your answers to the questions that come up most', steps: ['iv.whyjob', 'iv.shapes', 'iv.tricky', 'iv.myq', 'iv.ready'] },
    // her practice room; the area is done, and lit, after the first full practice (trial line 1432)
    { id: 'room', title: 'Practice room', minutes: 10, leave: 'one full practice behind you', steps: ['iv.room', 'iv.practice', 'iv.after'] },
  ],
  doneTitle: () => 'Your interview answers are ready.',
  doneLine: () => 'Saved. Interview ready is lit on your map.',
  // from the finished screen, another practice (any number of times)
  again: { label: 'Practise again', step: 'iv.room' },
  keep: (a) => { const n = STARS.filter((i) => hasStar(a, i)).length; return [
    { kind: 'small', text: 'Tell me about yourself: ' + aboutText(a) },
    ...(n ? [{ kind: 'small', text: n + ' STAR stor' + (n > 1 ? 'ies' : 'y') + ' • Questions to ask: ' + list(a.myq).join(' ') }] : []),
  ]; },
  summary: (a, done) => (done ? [STARS.filter((i) => hasStar(a, i)).length + ' STAR stories', list(a.myq).length + ' questions to ask'].join(' • ') : ''),
};
