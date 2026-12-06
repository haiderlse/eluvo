// Goals: one to three career goals for three months. Her nine steps as data, in the wording of the trial (version
// 1794966428-ef0b, lines 783 to 842). Change no wording here without an entry in journey/wording-changes.json.
//
// A person may set up to three goals, each walked through steps 3 to 9. What is kept: know; areas; count (how many
// goals there are) and gi (which one is open, from 0); for goal n the answers g{n}area, g{n}pic, g{n}text, g{n}hands,
// g{n}why, g{n}voice, g{n}ifthen, g{n}first, g{n}when, g{n}sure, and g{n}made (the wording we wrote for them, so we
// know whether they have changed it); then more, checkin, checkinAt (when to remind them, or null) and again.
//
// `sessions`, each step's `screens` and a block's `screen` say how the session player shows her steps (plan 5; the
// sessions design, section 9): one session, an activity on every screen, and the runway as the drawing of the goal, the
// first step and the dial. They change nothing she wrote.
import { DONE, answersOf } from '../engine.mjs';
import { lc } from '../text.mjs';
import { inThreeMonths, daysOn } from '../dates.mjs';
import { VOICES, VOICE_ORDER, voiceName } from './voices.mjs';
import { topValues } from './values.mjs';
import { PICS } from './pictures.mjs';

// Each area's pictures of three months on, and the goal each one becomes.
export const GOAL_AREAS = Object.freeze({
  'Getting work': [['I got a job', 'Get a casual or part-time job'], ['I’m getting more shifts', 'Get more regular shifts'], ['I’ve had some interviews', 'Get to at least two interviews']],
  'Study and training': [['I started a course', 'Start a short course'], ['I got a ticket', 'Get a ticket like an RSA or White Card'], ['I’m studying and working casual on the side', 'Start my course and find casual work on the side']],
  'Skills for work': [['I learnt a new skill', 'Learn one new skill for work'], ['I’m more confident with customers', 'Practise talking with customers until it feels easier'], ['I can use the software', 'Learn the basics of a program used at work']],
  'Finding my direction': [['I tried two kinds of work', 'Try two kinds of work, like a trial or a volunteer day'], ['I talked to people in jobs I like', 'Talk to three people about their jobs'], ['I know what I want to try', 'Choose one kind of work to aim for']],
  'Getting work-ready': [['My resume is done', 'Finish my resume and have it checked'], ['I’ve practised interviews', 'Do two practice interviews'], ['I have two references', 'Ask two people to be my referees']],
  'Getting to work': [['I have my learner licence', 'Get my learner licence'], ['I know how I’ll get to work', 'Plan and test how I’ll get to work']],
});
export const IFTHEN = Object.freeze({
  ot: 'If I’ve been thinking about it for 20 minutes, then I’ll take one small step.',
  ov: 'If it feels like too much, then I’ll do just the first small part.',
  pl: 'If someone asks for my time on a planned day, then I’ll say I can help after I’ve done my step.',
  db: 'If I think I’m not good enough, then I’ll read my SER examples.',
  cp: 'If I start comparing, then I’ll look at what I’ve already done.',
  sn: 'If I want to put it off, then I’ll set a timer for five minutes and start.',
  ab: 'If my heart starts racing, then I’ll take three slow breaths and do the first small part.',
});
const MOST = 3;
const ADD = 'Add another goal', ENOUGH = 'That’s enough for now', READY = 'I’ll come back when I’m ready';
const CHECK_DAYS = { 'In a week': 7, 'In two weeks': 14, 'In a month': 30 };
const FIELDS = ['area', 'pic', 'text', 'hands', 'why', 'voice', 'ifthen', 'first', 'when', 'sure'];

const list = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []);
const said = (v) => typeof v === 'string' && v.trim() !== '';
const countOf = (a) => (Number.isInteger(a.count) && a.count >= 1 ? Math.min(a.count, MOST) : 1);
const open = (a) => (Number.isInteger(a.gi) && a.gi >= 0 ? Math.min(a.gi, countOf(a) - 1) : 0);
const key = (name) => (a) => 'g' + open(a) + name;
const get = (a, name, n = open(a)) => a['g' + n + name];
const areasOf = (a) => list(a.areas).filter((x) => Object.hasOwn(GOAL_AREAS, x)).slice(0, 2);
const areaOfGoal = (a) => (areasOf(a).includes(get(a, 'area')) ? get(a, 'area') : areasOf(a)[0]);
const pictures = (area) => (Object.hasOwn(GOAL_AREAS, area) ? GOAL_AREAS[area] : []);
const date = (ctx) => inThreeMonths(ctx && ctx.now);
const voiceKey = (name) => VOICE_ORDER.find((k) => voiceName(k) === name);
const moreToCome = (a) => open(a) < countOf(a) - 1;                    // goals already set after the open one
const canGoOn = (a) => moreToCome(a) || countOf(a) < MOST;
const GOAL_Q = 'Do you already have a goal in mind?';
// The runway (journey/activities/art.mjs): from today to the date, the open goal above it, its first step on it.
const runway = (a, ctx) => ({ art: 'runway', date: date(ctx), goal: said(get(a, 'text')) ? get(a, 'text') : '', first: said(get(a, 'first')) ? get(a, 'first') : '' });

// The goals that have wording, in order.
export function goalList(a) {
  return [0, 1, 2].filter((n) => n < countOf(a) && said(get(a, 'text', n))).map((n) => Object.fromEntries(FIELDS.map((f) => [f, get(a, f, n)])));
}

// The wording we start them with: her second phrase for the picture (or their own picture), and the date.
function startOf(a, ctx) {
  const pic = get(a, 'pic') || '';
  const found = pictures(areaOfGoal(a)).find((x) => x[0] === pic);
  return (found ? found[1] : pic) + ' by ' + date(ctx);
}

// A new area for the goal lets go of a picture that belongs to another area (their own picture is kept).
function areaChanged(a) {
  const pic = get(a, 'pic'), now = pictures(areaOfGoal(a)).map((x) => x[0]);
  const fromAnother = Object.values(GOAL_AREAS).some((all) => all.some((x) => x[0] === pic));
  return fromAnother && !now.includes(pic) ? { [key('pic')(a)]: null } : {};
}

function whyOptions(a, ctx) {
  const top = topValues(answersOf(ctx, 'vl'));
  return [
    ...(answersOf(ctx, 'pp').sentence ? ['It moves me toward my why'] : []),
    ...(top.length ? ['It fits my values (' + top.join(', ') + ')'] : []),
    'It’ll make my life easier', 'Someone else wants me to',
  ];
}

// Leaving "Another goal?": when to check in, and which goal (if any) is walked next.
function onward(a, ctx) {
  const days = Object.hasOwn(CHECK_DAYS, a.checkin) ? CHECK_DAYS[a.checkin] : 0;
  const checkinAt = days ? daysOn(ctx.now, days) : null;
  if (a.more !== ADD || !canGoOn(a)) return { checkinAt, again: false };
  const n = countOf(a), gi = open(a);
  if (moreToCome(a)) return { checkinAt, again: true, more: null, gi: gi + 1 };
  // a new goal, unless the last one was never written: that one is used again, so there is never a gap
  return said(get(a, 'text', n - 1)) ? { checkinAt, again: true, more: null, count: n + 1, gi: n } : { checkinAt, again: true, more: null, gi: n - 1 };
}

// Back at "Another goal?" from a later goal's first screen: the goal before it is the open one again, and a goal that
// was never begun is not counted.
function stepBack(a) {
  const gi = open(a), n = countOf(a);
  if (gi <= 0) return {};
  const empty = !get(a, 'pic') && !said(get(a, 'text'));
  return { gi: gi - 1, ...(empty && gi === n - 1 ? { count: n - 1 } : {}) };
}

const steps = [
  { id: 'gl.start', title: 'Your goals for three months', time: 'about 2 minutes',
    say: (a, ctx) => { const why = answersOf(ctx, 'pp').sentence; return ['Today we’re working on your career goals for the next three months. Your goals are the smaller steps that connect you to your why' + (why ? ': “' + why + '”' : '') + '.', 'Not your whole life plan. Just what you’d like to be different with work, study or skills by around ' + date(ctx) + '. Do you already have a goal in mind?']; },
    enter: () => ({ gi: 0 }),
    // her question stands on the second screen; the clip says the rest, and pauses for their why and for the date
    screens: [{ activity: 'watch', say: [0, { line: 1, before: GOAL_Q }], nextLabel: 'Start', clip: 'gl', look: (a, ctx) => ({ art: 'runway', date: date(ctx) }) },
      { activity: 'one', say: [{ line: 1, from: GOAL_Q }] }],
    blocks: [{ kind: 'choice', key: 'know', screen: 1, options: ['Yes, I know what I want', 'I have a rough idea', 'Not yet'] }],
    complete: (a) => Boolean(a.know) },
  { id: 'gl.areas', title: 'Pick your areas', time: 'about 2 minutes',
    say: ['Which part of your career would you most like to move forward in the next three months? Pick one or two.'],
    why: 'Trying to change everything at once rarely works. One or two areas gives your goals focus.',
    screens: [{ activity: 'few' }],
    blocks: [
      { kind: 'chips', key: 'areas', options: Object.keys(GOAL_AREAS), icons: PICS.goalAreas, max: 2, other: false },
      { kind: 'info', when: (a) => list(a.areas).includes('Study and training'), text: 'If you choose a course, you can start it and still look for casual work on the side.' },
    ],
    complete: (a) => areasOf(a).length > 0 },
  { id: 'gl.picture', title: 'Picture it', time: 'about 2 minutes',
    say: (a, ctx) => ['Imagine it’s ' + date(ctx) + ' and you’re pleased with how things went. What happened?' + (open(a) ? ' (Goal ' + (open(a) + 1) + ')' : '')],
    // the goal's area is one still picked, and a picture from an area since unpicked is let go
    enter: (a) => ({ count: countOf(a), gi: open(a), [key('area')(a)]: areaOfGoal(a), ...areaChanged(a) }),
    screens: [{ activity: 'one' }],
    blocks: (a) => [
      ...(areasOf(a).length > 1 ? [{ kind: 'choice', key: key('area'), options: areasOf(a) }] : []),
      { kind: 'label', id: 'area', text: areaOfGoal(a) || '' },
      { kind: 'chips', key: key('pic'), options: pictures(areaOfGoal(a)).map((x) => x[0]), icons: PICS.goalPictures, single: true },
    ],
    after: (a, k) => (k === key('area')(a) ? areaChanged(a) : {}),
    complete: (a) => Boolean(get(a, 'pic')) },
  { id: 'gl.goal', title: 'Your goal', time: 'about 3 minutes',
    say: ['Let’s turn that into a clear goal with a date. I’ve made a start. Change it however you like.'],
    enter: (a, ctx) => { const text = get(a, 'text'), start = startOf(a, ctx); return !text || text === get(a, 'made') ? { [key('text')(a)]: start, [key('made')(a)]: start } : {}; },
    screens: [{ activity: 'build', done: (a) => said(get(a, 'text')), look: runway }, { activity: 'one', look: runway }],
    blocks: [
      { kind: 'text', key: key('text'), label: 'My goal', multi: true },
      { kind: 'label', screen: 1, text: 'Is this in your hands? Does it depend on what you do, not on other people?' },
      { kind: 'choice', key: key('hands'), screen: 1, options: ['Yes', 'Partly', 'No, it depends on others'] },
      { kind: 'info', screen: 1, when: (a) => Boolean(get(a, 'hands')) && get(a, 'hands') !== 'Yes', text: 'Let’s reshape it. For example, “Get a job” depends on employers, but “Apply for 10 jobs and do 2 practice interviews” is in your hands. What could you do that makes it more likely?' },
    ],
    // not in their hands: her note asks them to reshape it, so they are taken back to the box, once for each goal
    redo: (a) => (get(a, 'hands') && get(a, 'hands') !== 'Yes' && !get(a, 'asked') ? { screen: 0, answers: { [key('asked')(a)]: true } } : null),
    complete: (a) => said(get(a, 'text')) && Boolean(get(a, 'hands')) },
  { id: 'gl.why', title: 'Why it matters', time: 'about 1 minute',
    say: ['Why does this goal matter to you?'],
    why: 'Your goals are the steps toward your why. Goals linked to what you care about are the ones people stick with.',
    screens: [{ activity: 'few' }],
    blocks: [
      { kind: 'chips', key: key('why'), options: whyOptions, notSure: true },
      { kind: 'info', when: (a) => { const why = list(get(a, 'why')); return why.length === 1 && why[0] === 'Someone else wants me to'; }, text: 'That’s honest. Is there any part of it you want for yourself? Goals we choose ourselves are easier to keep.' },
    ],
    complete: (a) => list(get(a, 'why')).length > 0 },
  { id: 'gl.block', title: 'What might get in the way', time: 'about 2 minutes',
    say: ['Which voice might show up and try to stop you?'],
    // a voice is theirs to name or not: Stretches, which introduces the voices and asks first, comes later
    screens: [{ activity: 'one' }, { activity: 'build' }],
    blocks: [
      { kind: 'choice', key: key('voice'), options: VOICE_ORDER.map((k) => [voiceName(k), '“' + VOICES.V[k].says + '”']) },
      { kind: 'text', key: key('ifthen'), screen: 1, when: (a) => Boolean(voiceKey(get(a, 'voice'))), label: 'Your if-then plan', multi: true, hint: 'If-then plans make it much more likely you’ll follow through.' },
      { kind: 'info', screen: 1, text: 'If something outside you gets in the way, like money, transport or time: that’s real. What part of it is in your hands? Build a small solution into your first step.' },
    ],
    // as her trial does: choosing a voice writes that voice's plan into the box
    after: (a, k) => (k === key('voice')(a) && voiceKey(get(a, 'voice')) ? { [key('ifthen')(a)]: IFTHEN[voiceKey(get(a, 'voice'))] } : {}),
    complete: () => true },
  { id: 'gl.first', title: 'Your first step', time: 'about 2 minutes',
    say: ['What’s one small thing you could do this week to get started?'],
    screens: [{ activity: 'commit', look: runway }],
    blocks: [
      { kind: 'text', key: key('first'), label: 'First step', placeholder: 'For example: book my RSA course' },
      { kind: 'label', text: 'When?' },
      { kind: 'choice', key: key('when'), options: ['Today', 'Tomorrow', 'This week'] },
    ],
    complete: (a) => said(get(a, 'first')) && Boolean(get(a, 'when')) },
  { id: 'gl.sure', title: 'How sure are you?', time: 'about 1 minute',
    say: ['How sure are you that you’ll reach this goal, from 1 to 10?'],
    screens: [{ activity: 'dial', look: runway }],
    blocks: [
      { kind: 'scale', key: key('sure') },
      { kind: 'info', when: (a) => get(a, 'sure') > 0 && get(a, 'sure') < 7, text: 'Under 7 often means the goal is a bit big. Want to make it smaller?' },
      { kind: 'link', when: (a) => get(a, 'sure') > 0 && get(a, 'sure') < 7, label: 'Make it smaller', jump: 'gl.goal' },
    ],
    complete: (a) => Boolean(get(a, 'sure')) },
  { id: 'gl.more', title: 'Another goal?', time: 'about 1 minute',
    say: ['Would you like to add another goal? You can have one, two or three. One is plenty.'],
    // here by the phone's Back button from a goal that was never written: the goal before it is the open one
    enter: (a) => (said(get(a, 'text')) ? {} : stepBack(a)),
    returned: stepBack,
    screens: [{ activity: 'one' }],
    blocks: (a) => [
      canGoOn(a) ? { kind: 'choice', key: 'more', options: [ADD, ENOUGH] } : { kind: 'info', text: 'That’s three goals, the most we suggest.' },
      { kind: 'label', text: 'When would you like me to check in?' },
      { kind: 'choice', key: 'checkin', options: [...Object.keys(CHECK_DAYS), READY] },
    ],
    leave: onward,
    next: (a) => (a.again ? 'gl.picture' : DONE),
    nextLabel: (a) => (a.more === ADD && canGoOn(a) ? 'Next' : 'Finish'),
    complete: (a) => Boolean(a.checkin) && (!canGoOn(a) || Boolean(a.more)) },
];

export const goals = {
  id: 'gl',
  title: 'Goals',
  steps,
  // As a guided session (the sessions design, section 9): one session of all nine steps; a second goal goes round again.
  sessions: [{ id: 'next', title: 'Your next three months', minutes: 12, leave: 'a goal, a first step and a plan for when it gets hard', steps: steps.map((s) => s.id) }],
  doneTitle: () => 'Your goals are set.',
  doneLine: (a) => (a.checkin === READY ? 'Come back when you’re ready.' : 'I’ll check in ' + lc(a.checkin || '') + '.') + ' Your goals become your Roadmap later.',
  keep: (a) => goalList(a).flatMap((g) => [
    { kind: 'strong', text: g.text },
    { kind: 'small', text: 'First step: ' + (g.first || '') + ' (' + lc(g.when || '') + ')' },
    { kind: 'small', text: g.ifthen || '' },
  ]),
  summary: (a, done) => (done ? goalList(a).map((g) => g.text).join(' • ') : ''),
};
