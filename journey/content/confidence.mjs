// Confidence Builder: her nine steps as data, in the wording of the trial (version 1794966428-ef0b, lines 1483 to
// 1548). Change no wording here without an entry in journey/wording-changes.json.
//
// What is kept: overall (1 to 10); r (a record: situation -> 1 to 10) and first (the same, as it was the first time);
// focus; vline (what their head says); add (a list of three things done anyway) and thanked; rung (a list: the
// ladder's rungs, easy to hard) and rungFor (the focus the ladder was made for); firstSure; tool; acts; take.
//
// `sessions`, each step's `screens` and a block's `screen` say how the session player shows her steps (plan 8; the
// sessions design, section 9): two sessions.
import { answersOf, at } from '../engine.mjs';
import { PICS } from './pictures.mjs';
import { lc } from '../text.mjs';
import { VOICES } from './voices.mjs';

export const SITS = Object.freeze([['Applying online', 'Filling in applications and pressing send'], ['Phoning an employer', 'Calling about a job, or returning a call'], ['Walking in with my resume', 'Asking in person if they’re hiring'], ['Talking about myself', 'Saying what I’m good at without feeling like I’m bragging'], ['Interviews', 'Answering questions face to face, by phone or on video'], ['Trial shifts', 'Working while being watched'], ['My first day at a new job', 'Meeting people and learning new things'], ['Asking for help at work', 'Speaking up when I’m unsure']]);
export const LADDERS = Object.freeze({
  'Phoning an employer': ['Write what you’ll say. The guide helps with a script.', 'Say it out loud to the guide.', 'Call a friend or family member and practise.', 'Call a shop to ask a simple question, like their opening hours.', 'Call an employer to ask about a job.'],
  'Walking in with my resume': ['Print resumes and pick three places.', 'Walk past and look in.', 'Go in as a customer.', 'Ask one place if they’re hiring.', 'Hand in a resume.'],
  'Talking about myself': ['Read my proof file out loud.', 'Say Why, What, Where to the guide.', 'Say it to someone I trust.', 'Say it in a practice interview.'],
  'Interviews': ['Gentle practice with the guide.', 'Real-level practice.', 'Practice with a person.', 'A practice interview recorded on my phone.', 'A real interview.'],
  'Trial shifts': ['Learn what a trial shift is.', 'Plan what to wear and bring.', 'Practise asking “Where would you like me to start?”', 'Do a trial shift.'],
  'My first day at a new job': ['Plan the trip and test it.', 'Prepare a hello and my name.', 'Write three questions to ask.', 'Go to my first day.'],
  'Asking for help at work': ['Write a question I might ask.', 'Practise asking the guide.', 'Ask a family member for help with something.', 'Ask a workmate or manager a question.'],
  'Applying online': ['Look at one job ad.', 'Save three jobs.', 'Fill in one application without sending it.', 'Send one application.'],
});
// What their head says, the voice it is, and her reply to it.
const VLINES = [['“I’m not good enough for this.”', 'db', 'Let’s look at your proof.'], ['“Everyone else is better than me.”', 'cp', 'You only need to be you.'], ['“My heart’s racing. I can’t.”', 'ab', 'That’s your body getting ready. It’s not a stop sign.'], ['“What if I say the wrong thing?”', 'ot', 'You don’t need perfect words. You need to start.'], ['“What if they don’t like me?”', 'pl', 'You’re finding out if they suit you, too.'], ['“I’ll do it next week.”', 'sn', 'The first step is tiny. Let’s do it now.'], ['“It’s all too much.”', 'ov', 'One rung at a time.']];
const NERVE = [['Slow breathing', 'Breathe in for four, out for six. Three times.'], ['“I’m excited”', 'Say it to yourself instead of “I’m nervous”.'], ['Feet on the floor', 'Notice your feet on the ground and your back against the chair.'], ['Your kind reply', 'Say your reply to your voice in your head.'], ['Proof check', 'Read one thing from your proof file.']];
const STORIES = ['Jordan hated phone calls. He wrote a script, practised with his sister, then called three cafes. The third one gave him a trial shift.', 'Aisha froze in her first interview. She practised her Why, What, Where out loud every day for a week. In her next interview she started strong and got a second round.', 'Mei felt she had nothing to put on her resume. She listed caring for her brothers and volunteering at a canteen, and an aged care provider called her the next week.'];
const DID = ['A first day at school or work', 'A sport game or performance', 'A presentation', 'A hard conversation', 'Travelling somewhere new'];
const ACTS = ['A clear hello and saying my name', 'Looking at the person when I talk', 'Slowing down when I speak', 'Speaking up so I can be heard', 'Sitting or standing tall', 'Asking one question', 'Saying thank you at the end'];
export const MOST_RUNGS = 6;   // her "Four to six works best"

const NAMES = SITS.map((x) => x[0]);
const said = (v) => typeof v === 'string' && v.trim() !== '';
const list = (v) => (Array.isArray(v) ? v : []);
const rated = (a, s) => { const n = at(a.r, s); return Number.isInteger(n) && n >= 1 && n <= 10 ? n : 0; };
const allRated = (a) => NAMES.every((s) => rated(a, s) > 0);
// Her suggestion: the situation they feel least sure about (the first of them, between equals).
export const suggested = (a) => [...NAMES].sort((x, y) => rated(a, x) - rated(a, y))[0];
const voiceName = (k) => (Object.hasOwn(VOICES.V, k) ? VOICES.V[k].n : '');
export const rungsOf = (a) => list(a.rung).filter(said).map((t) => t.trim());
const firstEmpty = (a) => { const i = [0, 1, 2].findIndex((n) => !said(list(a.add)[n])); return i < 0 ? 2 : i; };
// What goes into the proof file from here (trial line 1524): the things they did anyway, and what they were thanked for.
export const proofFrom = (a) => [...[0, 1, 2].map((n) => list(a.add)[n]).filter(said).map((t) => t.trim()), ...(said(a.thanked) ? ['Someone thanked me for: ' + a.thanked.trim()] : [])];

const steps = [
  { id: 'cf.start', title: 'Confidence is already in you', time: 'about 2 minutes',
    say: ['This is about confidence. Here’s something most people don’t know: confidence isn’t something you either have or you don’t. It’s already in you, as part of your Leader. Sometimes your voices crowd it out, especially the Doubter, the Comparer and the Alarm Bell.', 'So we’ll do two things. Help those voices settle, and build up proof that you can do the things that feel hard, one small step at a time.', 'Right now, how confident do you feel about finding work?'],
    screens: [{ activity: 'watch', say: [0, 1], nextLabel: 'Start', clip: 'cf' }, { activity: 'dial', say: [2] }],
    blocks: [{ kind: 'scale', key: 'overall', screen: 1 }],
    complete: (a) => Boolean(a.overall) },
  { id: 'cf.check', title: 'Your confidence check', time: 'about 3 minutes',
    say: ['Confidence changes from one situation to another. How sure do you feel about each of these?'],
    why: 'Knowing exactly which moments feel hard tells us where to start.',
    screens: [{ activity: 'rounds' }],
    blocks: SITS.map(([s, d]) => ({ kind: 'scale', key: 'r', at: s, heading: s, note: d })),
    complete: allRated },
  { id: 'cf.focus', title: 'Choose a focus', time: 'about 1 minute',
    say: (a) => ['Here’s where you’re already strong, and where we can grow. Which one would make the biggest difference this month? I’d suggest ' + lc(suggested(a)) + ', but you choose.'],
    // the first check is kept as it was, to set beside the monthly one later (trial line 1516)
    enter: (a) => (a.first == null ? { first: { ...(a.r || {}) } } : {}),
    screens: [{ activity: 'one' }],
    blocks: (a) => [
      { kind: 'bars', items: [...NAMES].sort((x, y) => rated(a, y) - rated(a, x)).map((s) => [s, rated(a, s)]), most: 10 },
      { kind: 'chips', key: 'focus', single: true, other: false, options: NAMES },
    ],
    complete: (a) => NAMES.includes(a.focus) },
  { id: 'cf.way', title: 'What gets in the way', time: 'about 3 minutes',
    say: (a) => ['When you think about ' + lc(a.focus || '') + ', what does your head say?'],
    why: 'Knowing which voice is talking helps you answer it, instead of believing it.',
    screens: [{ activity: 'one' }],
    blocks: (a, ctx) => {
      const found = VLINES.find((x) => x[0] === a.vline), sx = answersOf(ctx, 'sx');
      return [
        { kind: 'choice', key: 'vline', options: VLINES.map(([line, k]) => [line, voiceName(k)]) },
        ...(found ? [{ kind: 'info', tone: 'ok', live: true, lead: 'Reply: ', text: sx.voice === found[1] && said(sx.reply) ? '“' + sx.reply + '”' : found[2] }] : []),
      ];
    },
    complete: (a) => VLINES.some((x) => x[0] === a.vline) },
  { id: 'cf.proof', title: 'Your proof file', time: 'about 5 minutes',
    say: ['The Doubter is loud, but it’s often wrong. Let’s collect proof that you can do hard things. Proof beats a pep talk.'],
    // the second session opens here, with her line
    screens: [{ activity: 'watch', open: true, say: [0], nextLabel: 'Start', clip: 'cp' }, { activity: 'build' }],
    blocks: (a) => [
      { kind: 'label', screen: 1, text: 'Three things you were nervous about but did anyway' },
      // her ideas to tap into the first empty box; with all three filled there is nowhere for one to go
      ...([0, 1, 2].some((n) => !said(list(a.add)[n])) ? [{ kind: 'suggest', key: 'add', at: firstEmpty(a), screen: 1, options: DID }] : []),
      ...[0, 1, 2].map((n) => ({ kind: 'text', key: 'add', at: n, screen: 1, label: 'Thing ' + (n + 1) })),
      { kind: 'text', key: 'thanked', screen: 1, label: 'One thing someone has thanked you for' },
    ],
    complete: (a) => [0, 1, 2].some((n) => said(list(a.add)[n])) },
  { id: 'cf.ladder', title: 'Your confidence ladder', time: 'about 5 minutes',
    say: (a) => ['Now let’s make ' + lc(a.focus || '') + ' smaller. Here’s a ladder of steps from easy to hard. Change, add or remove rungs so it fits you. Four to six works best.'],
    why: 'Big moments feel scary because they’re big. Small steps give you wins, and each win makes the next step easier.',
    // her rungs for the focus, the first time and whenever the focus has changed since
    enter: (a) => (a.rungFor === a.focus && a.rung != null ? {} : { rung: [...(LADDERS[a.focus] || [])], rungFor: a.focus, rungs: (LADDERS[a.focus] || []).length, firstSure: null }),
    screens: [{ activity: 'build', look: (a) => ({ art: 'ladder', rungs: rungsOf(a).length }) }, { activity: 'dial' }],
    blocks: (a) => {
      const shown = Math.max(2, Math.min(MOST_RUNGS, Number.isInteger(a.rungs) ? a.rungs : rungsOf(a).length));
      return [
        ...Array.from({ length: shown }, (_, n) => ({ kind: 'text', key: 'rung', at: n, label: 'Rung ' + (n + 1) })),
        ...(shown < MOST_RUNGS ? [{ kind: 'link', key: 'rungs', value: shown + 1, label: 'Add a rung' }] : []),
        { kind: 'label', small: true, id: 'empty', text: 'To remove a rung, clear its box.' },
        { kind: 'label', screen: 1, text: 'How sure are you about the first rung?' },
        { kind: 'scale', key: 'firstSure', screen: 1 },
        ...(a.firstSure && a.firstSure < 7 ? [{ kind: 'info', screen: 1, live: true, text: 'The first rung should feel easy. Let’s make it smaller: try adding an easier first step, like “say it to the guide” or “write it down”.' }] : []),
      ];
    },
    complete: (a) => rungsOf(a).length >= 2 && Boolean(a.firstSure) },
  { id: 'cf.nerves', title: 'Nerves into fuel', time: 'about 3 minutes',
    say: ['Nerves will come. That’s normal, and it means this matters to you. Nerves and excitement feel almost the same in your body, and research found that telling yourself “I’m excited” helped people perform better. Pick a go-to tool and try it now.'],
    screens: [{ activity: 'one' }],
    blocks: [
      { kind: 'choice', key: 'tool', options: NERVE, icons: PICS.nerve },
      { kind: 'breath', start: 'Try slow breathing', stop: 'Stop', rest: 'Breathe', into: 'In… ', out: 'Out… ' },
      { kind: 'label', small: true, text: 'If nerves stop your everyday life, it’s worth talking to a GP or headspace. Ask for support is always at the top.' },
    ],
    complete: (a) => NERVE.some((x) => x[0] === a.tool) },
  { id: 'cf.acts', title: 'Confident actions', time: 'about 3 minutes',
    say: ['Here’s a secret: confidence often comes after you act, not before. Pick two small actions to practise.'],
    screens: [{ activity: 'few' }],
    blocks: [
      { kind: 'chips', key: 'acts', options: ACTS, most: 2, other: false },
      { kind: 'info', text: 'If eye contact feels hard, that’s okay. Looking near someone’s eyes, or nodding while they talk, works just as well.' },
    ],
    complete: (a) => list(a.acts).length > 0 },
  { id: 'cf.people', title: 'People like you', time: 'about 3 minutes',
    say: ['You’re not the only one who finds this hard. Here’s how a few other young people got through it.'],
    screens: [{ activity: 'build' }],
    blocks: [
      { kind: 'label', small: true, text: 'Examples, not real people' },
      { kind: 'cards', items: STORIES.map((text) => ({ text })) },
      { kind: 'text', key: 'take', label: 'What did they do that you could try?' },
    ],
    complete: () => true },
];

export const confidence = {
  id: 'cf',
  title: 'Confidence Builder',
  steps,
  // As guided sessions (the sessions design, section 9): where they are at, then the ladder.
  sessions: [
    { id: 'where', title: 'Where you’re at', minutes: 10, leave: 'the one situation to work on first', steps: ['cf.start', 'cf.check', 'cf.focus', 'cf.way'] },
    { id: 'ladder', title: 'Your ladder', minutes: 15, leave: 'a ladder of small steps', steps: ['cf.proof', 'cf.ladder', 'cf.nerves', 'cf.acts', 'cf.people'] },
  ],
  doneTitle: () => 'Your confidence ladder is ready.',
  doneLine: () => 'Climb one rung at a time. Each rung you climb goes in your proof file and grows Confidence on your map.',
  // her button on the finished screen (trial line 1548): on to the ladder, a screen of the Roadmap
  after: { label: 'Start climbing', href: '#/rm/ladder' },
  keep: (a) => [
    { kind: 'small', text: 'Focus: ' + (a.focus || '') },
    ...rungsOf(a).map((t, n) => ({ kind: 'small', text: (n + 1) + '. ' + t })),
    { kind: 'small', text: 'Go-to nerve tool: ' + (a.tool || '') + ' • Actions: ' + list(a.acts).join(', ') },
  ],
  summary: (a, done) => (done ? [a.focus, rungsOf(a).length + ' rungs'].filter(Boolean).join(' • ') : ''),
};
