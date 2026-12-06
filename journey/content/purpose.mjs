// Purpose: why you want to work right now. Her nine steps as data, in the wording of the trial (version
// 1794966428-ef0b, lines 634 to 711). Change no wording here without an entry in journey/wording-changes.json.
// `sessions`, each step's `screens` and a block's `screen` say how the session player shows her steps (journey/session.mjs):
// which screen each block is on and which activity draws it. They change nothing she wrote.
import { lc, listJoin } from '../text.mjs';
import { VOICES, VOICE_ORDER, voiceName } from './voices.mjs';
import { PICS } from './pictures.mjs';

const REASONS = ['My own money, paying my own way', 'Helping my family', 'Saving for something, like a car or moving out', 'Proving to myself I can do it', 'Being around people, somewhere to be each day', 'Learning skills for my future', 'Doing something useful', 'Routine and structure', 'Getting out of a rut'];
const SO_THAT = { 'My own money, paying my own way': 'I can pay my own way', 'Helping my family': 'I can help my family', 'Saving for something, like a car or moving out': 'I can save for something that matters to me', 'Proving to myself I can do it': 'I can prove to myself I can do it', 'Being around people, somewhere to be each day': 'I’m around people every day', 'Learning skills for my future': 'I learn skills for my future', 'Doing something useful': 'I’m doing something useful', 'Routine and structure': 'I have routine and structure in my week', 'Getting out of a rut': 'I can get out of a rut' };
const ENERGY = ['Making or building things', 'Helping someone with a problem', 'Working out puzzles or how things work', 'Organising, planning, sorting things out', 'Being active or outdoors', 'Creating art, music or content', 'Explaining or showing someone how to do something', 'Looking after people or animals', 'Fixing things that are broken', 'Talking with people and hearing their stories', 'Competing or chasing a goal', 'Researching something I’m curious about'];
const HELP = ['Kids', 'Young people my age', 'Older people', 'People with disability', 'People new to Australia', 'Customers and the public', 'My local community', 'My family', 'Animals', 'The environment', 'Workmates or small businesses', 'People going through a hard time', 'Myself, for now'];
const COMEFOR = ['Advice, or someone to talk to', 'Cheering them up', 'Fixing or building things', 'Tech help', 'Organising or planning', 'Explaining things clearly', 'An honest opinion', 'Getting things done', 'Making things look good', 'Staying calm in a crisis', 'Ideas', 'Standing up for them'];
const VERBS = ['Help', 'Support', 'Create', 'Teach', 'Protect', 'Fix', 'Connect', 'Build', 'Care for', 'Lead', 'Make'];

const NOT_SURE = 'I’m not sure';
const real = (list) => (Array.isArray(list) ? list : []).filter((x) => x !== NOT_SURE);
const custom = (a) => (a.useCustom && a.custom ? a.custom : '');

export function purposeSentence(a) {
  const doWhat = (a.doWhat || '').trim();
  if (!doWhat) return '';
  const whom = (a.whom || '').trim();
  // "I want my own money" keeps its capital: only another first letter is lower-cased
  const start = /^I(?![a-z])/.test(doWhat) ? doWhat : lc(doWhat);
  return 'To ' + start.replace(/^to /, '') + (whom ? ' for ' + whom : '') + ', so that ' + (a.why || '').trim().replace(/\.$/, '') + '.';
}

// What their four answers say, played back; empty when every answer was "I’m not sure".
function noticed(a) {
  const clean = (list) => real(list).map(lc);
  return [
    a.top ? 'Right now, you want work for ' + lc(a.top) + '.' : '',
    clean(a.energy).length ? 'You light up when you’re ' + listJoin(clean(a.energy)) + '.' : '',
    clean(a.help).length ? 'You’d like to help ' + listJoin(clean(a.help)) + '.' : '',
    clean(a.comefor).length ? 'People come to you for ' + listJoin(clean(a.comefor)) + '.' : '',
  ].filter(Boolean).join(' ');
}
const noticing = (a, ctx) => ['Here’s what I’m noticing, ' + ctx.name + '.', noticed(a), 'Does that sound like you?'].filter(Boolean);

const NO_VOICE = 'None, it felt fine';
const voiceKey = (name) => VOICE_ORDER.find((k) => voiceName(k) === name);

const steps = [
  { id: 'pp.know', title: 'Your why', time: 'about 2 minutes',
    say: ['Today we’re working on your purpose: why you want to work right now. It comes first, because your why is what keeps you going when things get hard.', 'Lots of people your age don’t know theirs yet, and that’s completely normal. Four short questions, then we’ll put it into one sentence.', 'Do you already know why you want to work?'],
    screens: [{ activity: 'watch', say: [0, 1], nextLabel: 'Start', clip: 'pp' }, { activity: 'one', say: [2] }],
    blocks: [
      { kind: 'choice', key: 'know', screen: 1, options: ['Yes, I know it', 'I have a rough idea', 'Not yet', 'What does that mean?'] },
      { kind: 'info', screen: 1, when: (a) => a.know === 'What does that mean?', text: 'It’s the reason behind wanting a job. For example: “I want my own money so I can help my family.” There’s no wrong answer.' },
      { kind: 'text', key: 'ownWords', screen: 1, multi: true, when: (a) => a.know === 'Yes, I know it', label: 'Write it in your own words. We’ll still go through the questions as a check.' },
    ],
    complete: (a) => Boolean(a.know) },
  { id: 'pp.reasons', title: 'Your why right now', time: 'about 2 minutes',
    say: ['What are your reasons for wanting work right now? Pick as many as are true. Then tell me which matters most.'],
    why: 'Your reasons for working today are real and they matter. They’re the heart of your purpose for now.',
    // the compass (plan 5): the reason that matters most sits at its centre
    screens: [{ activity: 'few', done: (a) => (a.reasons || []).length > 0 }, { activity: 'podium', look: (a) => ({ art: 'compass', centre: real(a.reasons).includes(a.top) ? a.top : '' }) }],
    blocks: [
      { kind: 'chips', key: 'reasons', options: REASONS, icons: PICS.reasons, notSure: true },
      { kind: 'label', screen: 1, when: (a) => real(a.reasons).length > 1, text: 'Which matters most right now?' },
      { kind: 'chips', key: 'top', screen: 1, single: true, other: false, icons: PICS.reasons, when: (a) => real(a.reasons).length > 1, options: (a) => real(a.reasons) },
    ],
    leave: (a) => (real(a.reasons).length === 1 ? { top: real(a.reasons)[0] } : {}),
    // a reason unpicked is not on top any more: the podium asks again (plan 4's final review)
    after: (a, key) => (key === 'reasons' && a.top && !(a.reasons || []).includes(a.top) ? { top: undefined } : {}),
    complete: (a) => (a.reasons || []).length > 0 && (real(a.reasons).length <= 1 || Boolean(a.top)) },
  { id: 'pp.energy', title: 'What gives you energy', time: 'about 2 minutes',
    say: ['Think about times you lost track of time because you were into something. What were you doing? Pick up to three. One is fine.'],
    why: 'Work that fits what energises you is easier to keep going with. If something drains you every time, it’s worth knowing before you apply.',
    screens: [{ activity: 'few', done: (a) => (a.energy || []).length > 0 }, { activity: 'few' }],
    blocks: [
      { kind: 'chips', key: 'energy', options: ENERGY, icons: PICS.energy, max: 3, notSure: true },
      { kind: 'label', screen: 1, text: 'Anything that drains you every time? (optional)' },
      { kind: 'chips', key: 'drains', screen: 1, options: ENERGY, icons: PICS.energy, max: 3, other: false },
    ],
    complete: (a) => (a.energy || []).length > 0 },
  { id: 'pp.help', title: 'Who you’d like to help', time: 'about 2 minutes',
    say: ['Most work helps someone. If you could make things a bit better for someone, who would it be? Up to three.'],
    why: 'Knowing who narrows down the kind of work that would feel worth doing.',
    screens: [{ activity: 'few' }],
    blocks: [{ kind: 'chips', key: 'help', options: HELP, icons: PICS.help, max: 3, notSure: true }],
    complete: (a) => (a.help || []).length > 0 },
  { id: 'pp.comefor', title: 'What people come to you for', time: 'about 2 minutes',
    say: ['What do friends or family come to you for? Up to three.'],
    why: 'What people already rely on you for is often a clue to what you’d be good at, and it links to your strengths later.',
    screens: [{ activity: 'few' }],
    blocks: [{ kind: 'chips', key: 'comefor', options: COMEFOR, icons: PICS.comefor, max: 3, notSure: true }],
    complete: (a) => (a.comefor || []).length > 0 },
  { id: 'pp.noticing', title: 'What I’m noticing', time: 'about 1 minute',
    say: noticing,
    screens: [{ activity: 'reveal' }],
    blocks: [{ kind: 'choice', key: 'noticing', options: ['Yes, that’s me', 'Mostly, let me change one thing', 'Not really'] }],
    // nothing to play back (every answer was "I’m not sure"): the step is passed over, not shown empty
    skip: (a) => !noticed(a),
    // "Mostly, let me change one thing" goes back as "Not really" does: their answers are kept, to change
    next: (a, index) => (a.noticing === 'Not really' || a.noticing === 'Mostly, let me change one thing' ? 1 : index + 1),
    complete: (a) => Boolean(a.noticing) },
  { id: 'pp.sentence', title: 'Your purpose in a sentence', time: 'about 3 minutes',
    say: ['Now let’s put it into one sentence about why you want to work right now. A simple shape works well: To [do what] for [whom], so that [your why]. It’s a draft, not a promise.'],
    enter: (a) => {
      const whom = real(a.help).filter((x) => x !== 'Myself, for now');
      return {
        ...(a.why == null && a.top ? { why: SO_THAT[a.top] || '' } : {}),
        ...(a.whom == null ? { whom: whom[0] ? lc(whom[0]) : '' } : {}),
      };
    },
    blocks: [
      { kind: 'label', small: true, text: 'Tap a verb to start' },
      { kind: 'starters', key: 'doWhat', options: VERBS },
      { kind: 'text', key: 'doWhat', label: 'Do what? Start with a verb, like “help customers in a busy shop”' },
      { kind: 'text', key: 'whom', label: 'For whom? (optional)' },
      { kind: 'text', key: 'why', label: 'So that… (your why, from your top reason)' },
      // on both screens: "Read it back. Is it yours?" comes with the sentence, as on her page
      { kind: 'label', small: true, screen: [0, 1], text: 'Your sentence' },
      { kind: 'sentence', screen: [0, 1], text: (a) => custom(a) || purposeSentence(a), empty: 'Your sentence will appear here.' },
      { kind: 'details', summary: 'Examples', text: '“To help customers in a busy shop, so that I can pay my own way.” • “To fix and build things for people in my area, so that I can save for my first car.” • “To look after older people, so that I can help my family.”' },
      // her ✦ button: two sentences to pick from (trial line 683); a picked one is theirs until they go back to their own
      { kind: 'ai', task: 'purpose_sentences', label: 'Suggest two sentences', offer: 'pick',
        data: (a) => ({ reasons: a.reasons, mostImportant: a.top, energy: a.energy, help: a.help, peopleComeFor: a.comefor }),
        fill: (text) => [['custom', text], ['useCustom', true]] },
      { kind: 'link', key: 'useCustom', value: false, label: 'Use the sentence I built', when: (a) => Boolean(custom(a)) },
      // "Talk it through live" (the sessions design, section 6): shown only when Kim can take a call
      { kind: 'kim', to: 'pp', label: 'Talk it through with Kim' },
      { kind: 'label', screen: 1, text: 'Read it back. Is it yours? Does it give you energy? Would it help you choose between two jobs?' },
      { kind: 'choice', key: 'tests', screen: 1, options: ['Yes', 'Mostly', 'No, let me change it'] },
    ],
    screens: [{ activity: 'build', done: (a) => Boolean(custom(a) || (a.doWhat && a.why)) }, { activity: 'one' }],
    // "No, let me change it": back to the boxes, and the question is asked again
    redo: (a) => (a.tests === 'No, let me change it' ? { screen: 0, answers: { tests: undefined } } : null),
    leave: (a) => ({ sentence: custom(a) || purposeSentence(a), status: a.tests === 'Yes' ? 'Drafted' : 'Exploring' }),
    complete: (a) => Boolean(custom(a) || (a.doWhat && a.why)) && Boolean(a.tests) },
  { id: 'pp.spoke', title: 'What spoke up', time: 'about 1 minute',
    say: ['Writing something like that can stir up a voice in your head. Did one speak up just now?'],
    why: 'Noticing which voice shows up now helps with the stretches part later.',
    screens: [{ activity: 'one' }],
    blocks: [
      { kind: 'choice', key: 'spoke', options: VOICE_ORDER.map((k) => [voiceName(k), '“' + VOICES.V[k].says + '”']).concat([[NO_VOICE]]) },
      { kind: 'info', when: (a) => Boolean(voiceKey(a.spoke)), text: (a) => 'Thanks for noticing. That voice is trying to help. A reply you can use: “' + VOICES.V[voiceKey(a.spoke)].reply + '”' },
    ],
    complete: (a) => Boolean(a.spoke) },
  { id: 'pp.test', title: 'Test it in real life', time: 'optional',
    say: ['Your why gets clearer from doing, not only thinking. Want to try one small thing in the next week? It’s optional.'],
    screens: [{ activity: 'commit', look: { quiet: ['Not right now'] } }],
    blocks: [{ kind: 'chips', key: 'test', single: true, options: ['Talk to someone who does work connected to it', 'Volunteer for a morning or a shift', 'Watch a “day in the life” video for a related job', 'Do one small thing for the people you’d like to help', 'Tell someone you trust your sentence and ask what they think', 'Not right now'] }],
    complete: (a) => Boolean(a.test) },
];

export const purpose = {
  id: 'pp',
  title: 'Purpose',
  steps,
  // As a guided session (the sessions design, section 9): one session of all nine steps.
  sessions: [{ id: 'why', title: 'Your why', minutes: 12, leave: 'your purpose in one sentence', steps: steps.map((s) => s.id) }],
  doneTitle: () => 'That’s your why, in your own words.',
  doneLine: () => 'It’s yours to keep, and you can change it any time. Next up: your values.',
  keep: (a) => [
    { kind: 'sentence', text: a.sentence || '' },
    ...(a.test && a.test !== 'Not right now' ? [{ kind: 'small', text: 'Your test this week: ' + a.test }] : []),
  ],
  summary: (a) => a.sentence || '',
};
