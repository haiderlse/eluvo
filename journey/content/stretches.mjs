// Stretches: your loudest voice, and how to lead it. Her ten steps as data, in the wording of the trial (version
// 1794966428-ef0b, lines 916 to 967). Change no wording here without an entry in journey/wording-changes.json.
//
// This part is more personal, so it has its own yes: the first screen asks, "Not now" finishes the area kindly, and
// no later screen shows anything until the yes is given.
// What is kept: consent, skipped; qi (which of the seven moments is open); q0 to q6 (a voice's key, 'leader' or
// 'none') and qo0 to qo6 (the order the thoughts were shown in, set once); voice, voicePick; vname; when; job; fear;
// reply and replyFor (the voice the reply was written for); scene0, scene1; loud.
//
// `sessions`, each step's `screens` and a block's `screen` say how the session player shows her steps (plan 6; the
// sessions design, section 9): two sessions, and an activity on every screen. They change nothing she wrote. The keep
// card is never saved as an image (`noImage`).
import { DONE } from '../engine.mjs';
import { listJoin } from '../text.mjs';
import { shuffled } from '../shuffle.mjs';
import { VOICES, VOICE_ORDER, voiceName } from './voices.mjs';

const YES = 'I’m okay to look at what holds me back', NOT_NOW = 'Not now', NOT_SURE = 'I’m not sure';
const M = VOICES.MOMENTS;
const NONE = Object.freeze({ n: '', says: '', helped: '', holds: '', c: '', job: '', fear: '', reply: '' });
const isVoice = (k) => typeof k === 'string' && Object.hasOwn(VOICES.V, k);
const voiceOf = (a) => (isVoice(a.voice) ? a.voice : null);
const V = (a) => (voiceOf(a) ? VOICES.V[voiceOf(a)] : NONE);
const said = (v) => typeof v === 'string' && v.trim() !== '';
const agreed = (a) => a.consent === YES;
const met = (a) => agreed(a) && !a.skipped && Boolean(voiceOf(a));
// the scenes ask who leads: their voice's character with the Leader beside it
const withLeader = (a) => (voiceOf(a) ? { art: 'voice', who: voiceOf(a), beside: 'ld' } : null);
const named = (a) => (said(a.vname) ? a.vname.trim() : V(a).n);
const keyOfName = (name) => VOICE_ORDER.find((k) => voiceName(k) === name);
const thoughts = (i) => [...Object.keys(M[i].a), 'leader', 'none'];

// The order a moment's thoughts are shown in: the saved one when it is whole, her own order otherwise.
function orderOf(a, i) {
  const saved = a['qo' + i], all = thoughts(i);
  return Array.isArray(saved) && saved.length === all.length && all.every((k) => saved.includes(k)) ? saved : all;
}
const answerOf = (a, i) => (thoughts(i).includes(a['q' + i]) ? a['q' + i] : null);
const moment = (a) => (Number.isInteger(a.qi) ? Math.max(0, Math.min(a.qi, M.length - 1)) : 0);
const allAnswered = (a) => M.every((_, i) => answerOf(a, i));

export function voiceCounts(a) {
  const counts = {};
  M.forEach((_, i) => { const k = answerOf(a, i); if (isVoice(k)) counts[k] = (counts[k] || 0) + 1; });
  return counts;
}
// The voice that answered most: none, one, or the ones that tie.
export function loudest(a) {
  const counts = voiceCounts(a), most = Math.max(0, ...Object.values(counts));
  return Object.keys(counts).filter((k) => counts[k] === most);
}
// The first C of the voice's, as her trial cuts it: "Calm, Clarity" and "Calm, then Courage" both give Calm.
export const cToBuild = (k) => (isVoice(k) ? VOICES.V[k].c.split(',')[0].split(' then')[0] : '');

// The voices they may choose between on "Your loudest voice": the tied ones, or all seven when the Leader answered.
const choices = (a) => { const tied = loudest(a); return tied.length === 1 ? [] : tied.length ? tied : VOICE_ORDER; };
// The voice as it stands once the moments are answered: the one loudest; else the one they chose, if it is still a choice.
function settled(a) {
  const tied = loudest(a);
  if (tied.length === 1) return tied[0];
  return choices(a).includes(a.voice) ? a.voice : null;
}

function quizBlocks(a) {
  const i = moment(a), m = M[i];
  const label = (k) => (k === 'leader' ? m.leader : k === 'none' ? 'None of these sound like me' : m.a[k]);
  return [
    { kind: 'info', id: 'count', live: true, text: 'Moment ' + (i + 1) + ' of 7: ' + m.t },
    { kind: 'label', id: 'question', text: m.q },
    { kind: 'choice', id: 'q' + i, key: 'q' + i, options: orderOf(a, i).map((k) => [label(k), '', k]) },
    ...(i > 0 ? [{ kind: 'link', id: 'previous' + i, label: 'Previous moment', key: 'qi', value: i - 1 }] : []),
    ...(allAnswered(a) ? [{ kind: 'info', id: 'all', tone: 'ok', text: 'All seven done. Press Next.' }] : []),
  ];
}

function voiceBlocks(a) {
  const counts = voiceCounts(a), v = V(a), from = choices(a);
  const others = VOICE_ORDER.filter((k) => k !== voiceOf(a) && counts[k]).sort((x, y) => counts[y] - counts[x]).map(voiceName);
  return [
    ...(from.length ? [{ kind: 'choice', key: 'voicePick', options: from.map(voiceName) }] : []),
    ...(voiceOf(a) ? [
      { kind: 'label', id: 'name', text: v.n },
      { kind: 'info', id: 'says', lead: 'It says: ', text: '“' + v.says + '”' },
      { kind: 'info', id: 'helped', lead: 'How it’s helped you: ', text: v.helped },
      { kind: 'info', id: 'holds', lead: 'How it can hold you back: ', text: v.holds },
    ] : []),
    { kind: 'label', small: true, id: 'others', text: (others.length ? 'Your other voices: ' + others.join(', ') + '. ' : '') + 'We’ll work with one at a time, starting with this one.' },
  ];
}

function sceneBlocks(a) {
  const k = voiceOf(a);
  return M.filter((m) => m.a[k]).slice(0, 2).flatMap((m, i) => [
    { kind: 'label', id: 'scene' + i, screen: i, text: m.q },
    { kind: 'choice', key: 'scene' + i, screen: i, options: [[V(a).n + ': “' + m.a[k] + '”', '', 'voice'], ['Leader: “' + m.leader + '”', '', 'leader']] },
    ...(a['scene' + i] === 'voice' ? [{ kind: 'info', id: 'said' + i, screen: i, text: 'That’s honest. Try your reply: “' + (a.reply || '') + '” Now what would your Leader do?' }] : []),
    ...(a['scene' + i] === 'leader' ? [{ kind: 'info', id: 'led' + i, screen: i, tone: 'ok', text: 'That’s your Leader leading. That’s a ' + cToBuild(k) + ' moment.' }] : []),
  ]);
}
const sceneDone = (a, i) => a['scene' + i] === 'voice' || a['scene' + i] === 'leader';

const jobs = (a) => [V(a).job, 'Keep me from being embarrassed', 'Protect me from being hurt', NOT_SURE];
const fears = (a) => V(a).fear.split('•').map((s) => s.trim()).filter(Boolean).concat([NOT_SURE]);
// Opening "Your kind reply": the voice's own reply, unless they have written theirs (an untouched one follows the voice).
function replyFor(a) {
  const k = voiceOf(a), untouched = isVoice(a.replyFor) && a.reply === VOICES.V[a.replyFor].reply;
  return !said(a.reply) || (untouched && a.replyFor !== k) ? { reply: V(a).reply, replyFor: k } : {};
}

const steps = [
  { id: 'sx.consent', title: 'What sometimes gets in your way', time: 'about 3 minutes',
    say: ['When something matters, like applying for a job, more than one voice speaks up inside. One says think about it more. Another says you won’t get it. Another says do it later.', 'These voices aren’t your enemies, and they aren’t flaws. Each one formed to protect you. They just sometimes work too hard. Underneath them, everyone also has a calm, steady side that can lead. We call it the Leader.', 'This part is a bit more personal, so it gets its own yes. It’s not therapy, and we’ll keep it to work and study.'],
    // her line about the yes stands with her two answers, on the second screen; the clip says the two lines before it
    screens: [{ activity: 'watch', say: [0, 1], nextLabel: 'Start', clip: 'sx' }, { activity: 'one', say: [2] }],
    blocks: [{ kind: 'choice', key: 'consent', screen: 1, options: [YES, NOT_NOW] }],
    leave: (a) => ({ skipped: a.consent === NOT_NOW }),
    next: (a, index) => (a.consent === NOT_NOW ? DONE : index + 1),
    complete: (a) => a.consent === YES || a.consent === NOT_NOW },
  { id: 'sx.quiz', title: 'Find your loudest voice', time: 'about 4 minutes',
    say: ['Seven quick moments from looking for work. Tap the thought closest to what you’d really think. Not the one that sounds best.'],
    // the order of each moment's thoughts is set once, from the day this person started: the same when they come back
    enter: (a, ctx) => Object.fromEntries(M.map((m, i) => ['qo' + i, Array.isArray(a['qo' + i]) ? orderOf(a, i) : [...shuffled([...Object.keys(m.a), 'leader'], ctx.created + i), 'none']])),
    screens: [{ activity: 'one' }],
    blocks: quizBlocks,
    after: (a, key) => (key === 'q' + moment(a) && answerOf(a, moment(a)) && moment(a) < M.length - 1 ? { qi: moment(a) + 1 } : {}),
    complete: allAnswered },
  { id: 'sx.voice', title: 'Your loudest voice', time: 'about 3 minutes',
    say: (a) => { const tied = loudest(a); return tied.length === 0 ? ['Your Leader answered a lot. Lovely. Which voice still feels most familiar?'] : tied.length > 1 ? ['Two voices came out equally loud: ' + listJoin(tied.map(voiceName)) + '. Which feels more like you?'] : ['Your loudest voice is the ' + V(a).n + '.']; },
    enter: (a) => ({ voice: settled(a) }),
    screens: [{ activity: 'reveal', look: (a) => (voiceOf(a) ? { art: 'voice', who: voiceOf(a) } : null) }],
    blocks: voiceBlocks,
    after: (a, key) => (key === 'voicePick' && choices(a).includes(keyOfName(a.voicePick)) ? { voice: keyOfName(a.voicePick) } : {}),
    complete: (a) => Boolean(voiceOf(a)) && voiceOf(a) === settled(a) },
  { id: 'sx.name', title: 'Give it a name', time: 'optional',
    say: (a) => ['Some people like to give their ' + V(a).n + ' a name, like “the critic” or “Nervous Ned”. It can make it easier to talk back to. Totally optional.'],
    screens: [{ activity: 'build' }],
    blocks: [{ kind: 'text', key: 'vname', label: 'Name (optional)', gentle: true }],
    complete: () => true },
  { id: 'sx.when', title: 'When it shows up', time: 'about 2 minutes',
    say: (a) => ['When does your ' + named(a) + ' speak up most?'],
    // the second session opens here, on a screen of its own
    screens: [{ activity: 'watch', open: true, nextLabel: 'Start' }, { activity: 'few', say: [0] }],
    blocks: [{ kind: 'chips', key: 'when', screen: 1, options: ['Applying for jobs', 'Phone calls', 'Interviews', 'Starting something new', 'Around other people', 'When I’m tired', 'When things go wrong'], notSure: true }],
    complete: (a) => Array.isArray(a.when) && a.when.length > 0 },
  { id: 'sx.job', title: 'What it’s trying to do for you', time: 'about 2 minutes',
    say: (a) => ['If your ' + named(a) + ' could talk, what would it say it’s trying to do for you?'],
    why: 'Every voice is trying to help, even when it gets in the way. Knowing its job makes it easier to work with.',
    screens: [{ activity: 'one' }],
    blocks: [{ kind: 'choice', key: 'job', options: jobs }],
    complete: (a) => jobs(a).includes(a.job) },
  { id: 'sx.fear', title: 'What it’s worried about', time: 'about 2 minutes',
    say: ['What do you think it’s worried would happen if it stopped?'],
    screens: [{ activity: 'one' }],
    blocks: [{ kind: 'choice', key: 'fear', options: fears }],
    complete: (a) => fears(a).includes(a.fear) },
  { id: 'sx.reply', title: 'Your kind reply', time: 'about 3 minutes',
    say: ['Here’s the thing. You don’t have to fight it or obey it. You can thank it, and lead. Here’s a kind reply you can use. Change it so it sounds like you.'],
    enter: replyFor,
    screens: [{ activity: 'build' }],
    blocks: [
      { kind: 'text', key: 'reply', label: 'Your kind reply', multi: true, gentle: true },
      // the approved practice scene ("Try this with Kim"): shown only when Kim can take a call
      { kind: 'kim', to: 'sx', label: 'Try this with Kim' },
      { kind: 'info', lead: 'The C to build: ', text: (a) => V(a).c + '. Each time you lead with it, it grows on your map.' },
    ],
    complete: (a) => said(a.reply) },
  { id: 'sx.scenes', title: 'See it at work', time: 'about 4 minutes',
    say: ['Two quick scenes. Who leads: your voice, or your Leader?'],
    // a scene to a screen
    screens: [{ activity: 'one', say: [0], done: (a) => sceneDone(a, 0), look: withLeader }, { activity: 'one', look: withLeader }],
    blocks: sceneBlocks,
    complete: (a) => M.filter((m) => m.a[voiceOf(a)]).slice(0, 2).every((_, i) => a['scene' + i] === 'voice' || a['scene' + i] === 'leader') },
  { id: 'sx.loud', title: 'How loud is it now?', time: 'about 1 minute',
    say: (a) => ['After all that, how loud does your ' + named(a) + ' feel right now?'],
    screens: [{ activity: 'one' }],
    blocks: [{ kind: 'choice', key: 'loud', options: ['Quiet', 'Noticeable', 'Loud'] }],
    complete: (a) => Boolean(a.loud) },
];

// Every screen after the first is closed until the yes is given: reached by its address, it shows only the way back.
const GATE = Object.freeze([{ kind: 'link', label: 'This part needs your yes first. Go to the question.', jump: 'sx.consent' }]);
const called = (value, a, ctx) => (typeof value === 'function' ? value(a, ctx) : value);
const behindYes = (step) => ({
  ...step,
  say: (a, ctx) => (agreed(a) ? called(step.say, a, ctx) : []),
  why: (a) => (agreed(a) ? step.why : null),
  // the way back is on every screen of the step, so none is left empty
  blocks: (a, ctx) => (agreed(a) ? called(step.blocks, a, ctx) : GATE.map((g) => ({ ...g, screen: step.screens.map((s, n) => n) }))),
  complete: (a, ctx) => agreed(a) && step.complete(a, ctx),
  // no screen of the step lets them on without the yes
  screens: step.screens.map((s) => ({ ...s, done: (a, ctx) => agreed(a) && (typeof s.done === 'function' ? Boolean(s.done(a, ctx)) : true) })),
});

// The voice they met, for the Roadmap: its name, what they call it, and their reply. null when none was met.
export const metVoice = (a) => (met(a) ? { key: voiceOf(a), name: V(a).n, called: named(a), reply: a.reply || '' } : null);

const title = (a) => V(a).n + (said(a.vname) ? ' (“' + a.vname.trim() + '”)' : '');

export const stretches = {
  id: 'sx',
  title: 'Stretches',
  steps: [steps[0], ...steps.slice(1).map(behindYes)],
  // As guided sessions (the sessions design, section 9): meeting the voice, then leading it.
  sessions: [
    { id: 'meet', title: 'Meet your loudest voice', minutes: 10, leave: 'the name of your loudest voice, and how it has helped you', steps: ['sx.consent', 'sx.quiz', 'sx.voice', 'sx.name'] },
    { id: 'lead', title: 'Lead it', minutes: 12, leave: 'a kind reply to your voice', steps: ['sx.when', 'sx.job', 'sx.fear', 'sx.reply', 'sx.scenes', 'sx.loud'] },
  ],
  noImage: true,
  doneTitle: (a) => (met(a) ? 'You’ve met your ' + V(a).n + '.' : 'That’s completely fine.'),
  doneLine: (a) => (met(a)
    ? 'It comes with you onto your Roadmap. Each time it shows up and you lead anyway, that’s a C moment. Other voices can come next, one at a time.'
    : 'You can come back to this any time. One tip for now: when a voice says “don’t”, thank it and take one small step.'),
  keep: (a) => (met(a) ? [
    { kind: 'small', text: title(a) + ' says “' + V(a).says + '”' },
    { kind: 'sentence', text: a.reply || '' },
    { kind: 'small', text: 'C to build: ' + V(a).c + ' • How loud now: ' + (a.loud || '') },
  ] : []),
  summary: (a, done) => (!done ? '' : a.skipped ? 'Not now. You can come back any time.' : met(a) ? title(a) + ': ' + (a.reply || '') : ''),
};
