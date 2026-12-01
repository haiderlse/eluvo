// Values: what matters to you, your top three. Her ten steps as data, in the wording of the trial (version
// 1794966428-ef0b, lines 711 to 781). Change no wording here without an entry in journey/wording-changes.json.
//
// What is kept: know; peak, upset, must (the moments picked); coll (every value collected, in the order tapped);
// short (three to six of them); picks (the winner of each pair so far, '' for one skipped) and pairsFor (the shortlist
// those pairs were made from); top (three places); phr (what each of the three means to them, by value); review.
// A later step never trusts an earlier answer to still hold: the shortlist is read as what is still collected, and
// the top three as what is still shortlisted.
//
// `sessions`, each step's `screens` and a block's `screen` say how the session player shows her steps (plan 5; the
// sessions design, section 9): two sessions, and an activity on every screen. They change nothing she wrote. A block's
// `deck` says where the card deck shows it (journey/activities/deck.mjs).
import { has } from '../engine.mjs';
import { VALS, VALUE_DESC, VALUE_GROUP } from './values-data.mjs';

const list = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []);
const means = (v) => (has(VALUE_DESC, v) ? VALUE_DESC[v] : '');
const collOf = (a) => list(a.coll).filter((v) => has(VALUE_DESC, v));
const shortOf = (a) => { const coll = collOf(a); return list(a.short).filter((v, i, all) => coll.includes(v) && all.indexOf(v) === i).slice(0, 6); };
const madeFrom = (short) => short.join('\n');

export function pairsOf(short) {
  return short.flatMap((a, i) => short.slice(i + 1).map((b) => [a, b]));
}

// The three that won most pairs: most wins first, the shortlist's order between equals.
export function topThree(short, picks) {
  const wins = new Map(short.map((v) => [v, 0]));
  for (const v of list(picks)) if (wins.has(v)) wins.set(v, wins.get(v) + 1);
  return [...short].sort((x, y) => wins.get(y) - wins.get(x) || short.indexOf(x) - short.indexOf(y)).slice(0, 3);
}

// The pairs answered so far, when they were made from this shortlist; none when the shortlist has changed since.
const picksOf = (a, short) => (a.pairsFor === madeFrom(short) ? list(a.picks).slice(0, pairsOf(short).length) : []);

// The top three as they stand: each place they chose, when it is still on the shortlist; the next best where it is not.
export const topValues = (a) => topOf(a);
function topOf(a) {
  const short = shortOf(a), best = topThree(short, picksOf(a, short));
  const chosen = list(a.top).slice(0, 3);
  const out = [];
  for (let i = 0; i < Math.min(3, short.length); i += 1) {
    const kept = short.includes(chosen[i]) ? chosen[i] : best.find((v) => !out.includes(v) && !chosen.includes(v)) || best.find((v) => !out.includes(v));
    out.push(kept);
  }
  return out;
}

const count = (a, screen = 0) => ({ kind: 'label', small: true, id: 'count', screen, text: collOf(a).length + ' collected' });
const KNOW_Q = 'Do you already know your values?';

function momentStep(id, title, say, why, moments, key) {
  return { id, title, time: 'about 3 minutes', say: [say], why,
    // the moments first; then their values as a deck, one card at a time
    screens: [{ activity: 'few', done: (a) => list(a[key]).length > 0 }, { activity: 'deck' }],
    blocks: (a) => [
      { kind: 'chips', key, options: moments.map((m) => m.t), max: 2, other: false },
      ...moments.filter((m) => list(a[key]).includes(m.t)).flatMap((m) => [
        { kind: 'info', id: key + ':says:' + m.t, screen: 1, deck: 'context', text: m.r || m.s || '' },
        { kind: 'label', small: true, id: key + ':tap:' + m.t, screen: 1, deck: 'list', text: 'Tap any that feel true for you now:' },
        { kind: 'chips', id: key + ':values:' + m.t, key: 'coll', screen: 1, label: m.t, options: m.v.filter((v) => has(VALUE_DESC, v)), desc: VALUE_DESC, most: 134, other: false },
      ]),
      count(a, 1),
    ],
    complete: (a) => list(a[key]).length > 0 };
}

function compareBlocks(a) {
  const short = shortOf(a), pairs = pairsOf(short), done = picksOf(a, short).length;
  if (done >= pairs.length) return [{ kind: 'info', id: 'count', live: true, text: 'All done. Press Next to see your top three.' }];
  return [
    { kind: 'info', id: 'count', live: true, text: 'Pair ' + (done + 1) + ' of ' + pairs.length },
    { kind: 'choice', id: 'pair' + done, key: 'pick', label: 'Which matters more to you right now?', options: pairs[done].map((v) => [v, means(v)]) },
    { kind: 'link', id: 'skip' + done, label: 'Too hard to choose, skip this one', key: 'pick', value: '' },
  ];
}

// After a tap on one of the two (or on "skip"): it is counted once, and the pair is done.
function picked(a) {
  const short = shortOf(a), pairs = pairsOf(short), picks = picksOf(a, short);
  const pair = pairs[picks.length];
  if (!pair || (a.pick !== '' && !pair.includes(a.pick))) return { pick: null };
  return { pick: null, pairsFor: madeFrom(short), picks: [...picks, a.pick] };
}

const steps = [
  { id: 'vl.know', title: 'What we’re looking for', time: 'about 3 minutes',
    say: ['Your values are the things you believe are important in how you live and work. When what you do matches them, life usually feels right.', 'One important thing. We’re looking for the values you have right now, the ones already steering your choices. Not the ones you’d like to have one day, and not the ones other people think you should have.', 'There’s no good or bad set of values, and you can’t get this wrong. Do you already know your values?'],
    // her question stands on the second screen; the clip says the rest, her three tests with it
    screens: [{ activity: 'watch', say: [0, 1, { line: 2, before: KNOW_Q }], nextLabel: 'Start', clip: 'vl' }, { activity: 'one', say: [{ line: 2, from: KNOW_Q }] }],
    blocks: [
      { kind: 'label', small: true, text: 'Three tests for a value that’s really yours' },
      ...VALS.criteria.map(([lead, text], i) => ({ kind: 'info', id: 'test' + i, lead: (i + 1) + '. ' + lead + ' ', text })),
      { kind: 'choice', key: 'know', screen: 1, options: ['Yes, I know them', 'I have a rough idea', 'Not yet'] },
    ],
    complete: (a) => Boolean(a.know) },
  momentStep('vl.peak', 'A time you felt proud', 'Think of a time you felt really good about yourself, or proud. What kind of moment was it? Pick up to two.', 'Moments when you felt proud usually have one of your values underneath them.', VALS.peak, 'peak'),
  momentStep('vl.upset', 'A time something bugged you', 'Now think of a time you got really frustrated or upset. What was going on? Pick up to two.', 'When something upsets us, it’s often because one of our values is being stepped on.', VALS.upset, 'upset'),
  momentStep('vl.must', 'What you must have', 'Apart from the basics, what must you have in your life to feel okay? Pick up to two.', 'The things you can’t do without point straight to your values.', VALS.must, 'must'),
  { id: 'vl.all', title: 'Look through all the values', time: 'about 5 minutes',
    say: ['Here’s the full list, in groups. Tap a group to open it, and tap any value that’s true for you right now. Words can mean different things to different people, so each one has a short description.'],
    screens: [{ activity: 'deck', look: { groups: true } }],
    blocks: (a) => [count(a), ...VALS.themes.map((t) => ({ kind: 'picks', id: 'group:' + t.id, key: 'coll', summary: t.label, options: t.v, desc: t.d, most: 134 }))],
    nextLabel: (a) => (collOf(a).length < 3 ? 'Collect at least 3' : 'Next'),
    complete: (a) => collOf(a).length >= 3 },
  { id: 'vl.short', title: 'Your shortlist', time: 'about 3 minutes',
    say: (a) => (collOf(a).length > 6
      ? ['You collected ' + collOf(a).length + '. Let’s keep the six that pass the three tests best: you already live it, it hurts when it’s missing, and you’d keep it even at a cost.']
      : ['Here are the values you collected. Untick any that don’t pass the three tests.']),
    enter: (a) => ({ short: a.short == null ? collOf(a).slice(0, 6) : shortOf(a) }),
    // the second session opens here, on a screen of its own
    screens: [{ activity: 'watch', open: true, nextLabel: 'Start' }, { activity: 'few', say: [0] }],
    blocks: (a) => [{ kind: 'picks', key: 'short', screen: 1, options: collOf(a), desc: VALUE_DESC, max: 6 }],
    nextLabel: (a) => (shortOf(a).length < 3 ? 'Keep at least 3' : 'Next'),
    complete: (a) => shortOf(a).length >= 3 },
  { id: 'vl.compare', title: 'Compare them', time: 'about 4 minutes',
    say: ['Now two at a time. Which matters more to you right now? Go with your gut.'],
    why: 'Comparing two at a time is easier than ranking a whole list, and it shows what really comes first.',
    enter: (a) => { const short = shortOf(a); return { short, pairsFor: madeFrom(short), picks: picksOf(a, short), pick: null }; },
    screens: [{ activity: 'pair', look: (a) => { const short = shortOf(a); return { done: picksOf(a, short).length, total: pairsOf(short).length }; } }],
    blocks: compareBlocks,
    after: (a, key) => (key === 'pick' ? picked(a) : {}),
    leave: (a) => ({ top: topThree(shortOf(a), picksOf(a, shortOf(a))) }),
    complete: (a) => { const short = shortOf(a); return short.length >= 3 && picksOf(a, short).length >= pairsOf(short).length; } },
  { id: 'vl.top', title: 'Your top three', time: 'about 1 minute',
    say: ['Here are your top three. Does the order feel right? You can swap any of them.'],
    enter: (a) => ({ short: shortOf(a), top: topOf(a) }),
    screens: [{ activity: 'seats', look: (a) => ({ means: Object.fromEntries(shortOf(a).map((v) => [v, means(v)])) }) }],
    blocks: (a) => topOf(a).map((v, i) => ({ kind: 'select', key: 'top', at: i, label: (i + 1) + '.', options: shortOf(a) })),
    complete: (a) => { const top = topOf(a); return top.length === 3 && new Set(top).size === 3; } },
  { id: 'vl.yours', title: 'Make them yours', time: 'about 3 minutes',
    say: ['Values can mean different things to different people. Let’s say what each one means to you. Tap a phrase or write your own.'],
    enter: (a) => ({ top: topOf(a) }),
    screens: [{ activity: 'build' }],
    blocks: (a) => topOf(a).flatMap((v) => [
      { kind: 'text', key: 'phr', at: v, label: v + ': ' + means(v) },
      { kind: 'suggest', key: 'phr', at: v, options: (VALS.statements[VALUE_GROUP[v]] || []).slice(0, 4) },
    ]),
    complete: (a) => topOf(a).every((v) => has(a.phr, v) && String(a.phr[v]).trim()) },
  { id: 'vl.review', title: 'Review with fresh eyes', time: 'now or later',
    say: ['Some people like to sleep on it and look again with fresh eyes. Others are happy to check now. Both are fine. Read them out loud. Do they feel like you today?'],
    screens: [{ activity: 'one' }],
    blocks: [{ kind: 'choice', key: 'review', options: ['Yes, these are mine', 'I’ll come back later to check', 'Let me change something'] }],
    next: (a, index) => (a.review === 'Let me change something' ? 'vl.top' : index + 1),
    complete: (a) => Boolean(a.review) },
];

export const values = {
  id: 'vl',
  title: 'Values',
  steps,
  // As guided sessions (the sessions design, section 9): collecting, then choosing.
  sessions: [
    { id: 'collect', title: 'Collect what matters', minutes: 10, leave: 'the values that feel true for you', steps: ['vl.know', 'vl.peak', 'vl.upset', 'vl.must', 'vl.all'] },
    { id: 'top', title: 'Choose your top three', minutes: 10, leave: 'your top three and what each means to you', steps: ['vl.short', 'vl.compare', 'vl.top', 'vl.yours', 'vl.review'] },
  ],
  doneTitle: () => 'Your top three values.',
  doneLine: () => 'These help you choose jobs that fit, and they become V moments on your map when you live them at work.',
  keep: (a) => topOf(a).flatMap((v, i) => [{ kind: 'strong', text: (i + 1) + '. ' + v }, { kind: 'small', text: has(a.phr, v) ? String(a.phr[v]) : '' }]),
  summary: (a, done) => (done ? topOf(a).join(' • ') : ''),
};
