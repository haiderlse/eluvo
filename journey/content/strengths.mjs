// Strengths and skills: the doing and the being. Her ten steps as data, in the wording of the trial (version
// 1794966428-ef0b, lines 844 to 914; the eight C's from line 621). Change no wording here without an entry in
// journey/wording-changes.json.
//
// What is kept: know; areas (the parts of life picked) and exp (a record: area -> what they did there); skPeople,
// skPractical, skDigital, skOrganising (the skills ticked, their own included); conf and en (records: skill -> her
// three words); tickets; cm0 to cm5 (the six moments); cs (up to three C's); others; ser0skill, ser0ex, ser0res to
// ser2… (three examples). A later step reads only the skills still ticked: an old entry for a skill since unticked is
// ignored, never shown.
//
// `sessions`, each step's `screens` and a block's `screen` say how the session player shows her steps (plan 6; the
// sessions design, section 9): two sessions, and an activity on every screen. They change nothing she wrote.
import { at } from '../engine.mjs';
import { safeName } from '../records.mjs';
import { listJoin } from '../text.mjs';
import { PICS } from './pictures.mjs';

export const C_DESC = { Calm: 'Staying steady when things get busy', Curiosity: 'Wanting to learn and asking questions', Clarity: 'Seeing what matters and thinking clearly', Compassion: 'Caring about how others feel', Confidence: 'Trusting yourself to handle things', Courage: 'Doing things even when they feel scary', Creativity: 'Finding new ways to do things', Connectedness: 'Getting on with people and being part of a team' };
const EXP = { 'Paid work, any kind': ['Served customers', 'Handled cash', 'Stocked shelves', 'Opened or closed up', 'Trained new staff', 'Dealt with complaints'], 'School or study': ['Group projects', 'Presentations', 'Met deadlines', 'Practical subjects', 'Helped classmates'], 'Sport or teams': ['Trained regularly', 'Captained', 'Coached younger players', 'Played under pressure'], 'Volunteering': ['Events', 'Fundraising', 'Helping at a club or charity', 'Community clean-ups'], 'Caring for family': ['Looked after siblings', 'Helped an older or unwell relative', 'Cooked for the household', 'Managed appointments'], 'Around the home': ['Cooking', 'Budgeting', 'Fixing things', 'Organising'], 'Hobbies and creative': ['Music', 'Art', 'Making videos', 'Building things', 'Writing'], 'Community, culture or faith': ['Helped run events', 'Translated for family', 'Mentored younger people'] };
const SKILLS = { People: ['Communicating clearly', 'Customer service', 'Teamwork', 'Handling conflict', 'Teaching or explaining', 'Leading a group', 'Listening'], Practical: ['Cooking or food handling', 'Cleaning to a standard', 'Using tools', 'Physical work', 'Handling cash', 'Driving'], Digital: ['Typing and email', 'Spreadsheets', 'Social media', 'Video or photo editing', 'Fixing tech problems', 'Online research'], Organising: ['Planning', 'Managing time', 'Turning up reliably', 'Following instructions', 'Problem-solving', 'Budgeting'] };
const TICKETS = ['Driver’s licence (learner, provisional or full)', 'RSA (Responsible Service of Alcohol)', 'RCG (Responsible Conduct of Gambling)', 'White Card', 'First aid or CPR', 'Working with Children Check', 'Food safety or food handling', 'Forklift licence', 'None yet'];
const CMOM = [
  ['A friend is upset. What do you usually do?', [['Stay steady', 'Calm'], ['Ask questions', 'Curiosity'], ['Say it’s okay to feel that way', 'Compassion'], ['Get people around them', 'Connectedness']]],
  ['Something breaks at work in the middle of a rush.', [['Keep my head', 'Calm'], ['Find a workaround', 'Creativity'], ['Step up and deal with it', 'Courage'], ['Work out what matters most', 'Clarity']]],
  ['You’re learning something new.', [['Ask lots of questions', 'Curiosity'], ['Trust I’ll get there', 'Confidence'], ['Try my own way', 'Creativity'], ['Learn with others', 'Connectedness']]],
  ['Someone is treated unfairly.', [['Say something', 'Courage'], ['Check in on them', 'Compassion'], ['Say plainly what went wrong', 'Clarity'], ['Back myself to handle it', 'Confidence']]],
  ['What do people come to you for?', [['Calming things down', 'Calm'], ['An honest read', 'Clarity'], ['Ideas', 'Creativity'], ['A kind ear', 'Compassion']]],
  ['Something scares you a bit.', [['Do it anyway', 'Courage'], ['Get curious about it', 'Curiosity'], ['Remind myself I’ve handled things', 'Confidence'], ['Ask someone to come with me', 'Connectedness']]],
];

const CS = Object.keys(C_DESC);
const GROUPS = Object.keys(SKILLS);
const CONF = ['On my own', 'With some help', 'Still learning'];
const ENERGY = ['Gives me energy', 'Neutral', 'Drains me'];
const SER = [0, 1, 2];
const list = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []);
const said = (v) => typeof v === 'string' && v.trim() !== '';
const PARTS = Object.keys(EXP);
const partScreen = (x) => PARTS.indexOf(x) + 1;
const areasOf = (a) => PARTS.filter((x) => list(a.areas).includes(x));

// Every skill ticked, each once, in her group order. A name that cannot be kept in a record is left out.
export function allSkills(a) {
  return [...new Set(GROUPS.flatMap((g) => list(a['sk' + g])))].filter((s) => s.trim() !== '' && safeName(s));
}
export const ownSkills = (a) => allSkills(a).filter((s) => at(a.conf, s) === CONF[0]);

// Up to three C's from the six moments: most picked first, and between equals the one that came up first.
export function leanOn(a) {
  const counts = new Map();
  CMOM.forEach(([, options], i) => {
    const found = options.find((o) => o[0] === a['cm' + i]);
    if (found) counts.set(found[1], (counts.get(found[1]) || 0) + 1);
  });
  return [...counts.keys()].sort((x, y) => counts.get(y) - counts.get(x)).slice(0, 3);
}

const rows = (key, skills, options) => skills.map((s) => ({ kind: 'chips', key, at: s, heading: s, single: true, other: false, options }));
const example = (a, i) => ({ skill: a['ser' + i + 'skill'], ex: a['ser' + i + 'ex'], res: a['ser' + i + 'res'] });
const examples = (a) => SER.map((i) => example(a, i));
// The skills an example can be about: those they do on their own (all of them when there are none), and the one
// this example already names, even if it has since been unticked.
function serSkills(a, i) {
  const base = ownSkills(a).length ? ownSkills(a) : allSkills(a);
  const mine = example(a, i).skill;
  return said(mine) && !base.includes(mine) ? [...base, mine] : base;
}
// Their SER examples that have a skill and an example, as the guide's tasks are sent them.
export const serExamples = (a) => examples(a || {}).filter((x) => said(x.skill) && said(x.ex));
const someWhole = (a) => examples(a).some((x) => said(x.skill) && said(x.ex) && said(x.res));

const steps = [
  { id: 'st.both', title: 'The doing and the being', time: 'about 2 minutes',
    say: ['This part is about what you’re good at. There are two sides to it.', 'Skills are the doing: things you’ve learned to do, like customer service or using a till. Strengths are the being: who you are when you’re at your best, like staying calm or being curious.', 'Do you already know your skills and strengths?'],
    // her question stands on the second screen; the clip says her two lines before it
    screens: [{ activity: 'watch', say: [0, 1], nextLabel: 'Start', clip: 'st' }, { activity: 'one', say: [2] }],
    blocks: [{ kind: 'choice', key: 'know', screen: 1, options: ['Yes, I know them', 'I have a rough idea', 'Not yet'] }],
    complete: (a) => Boolean(a.know) },
  { id: 'st.done', title: 'What you’ve done', time: 'about 4 minutes',
    say: ['Everything counts here, not just paid work. Which parts of your life have you done things in?'],
    why: 'Skills come from everything you’ve done. Caring for family, sport and volunteering build real skills employers look for.',
    // the parts of life first, then a screen for each part picked (a part's screen is its place in her list)
    screens: [{ activity: 'few', say: [0], done: (a) => areasOf(a).length > 0 }, ...PARTS.map(() => ({ activity: 'few' }))],
    blocks: (a) => [
      { kind: 'chips', key: 'areas', options: PARTS, icons: PICS.parts, other: false, most: 8 },
      ...areasOf(a).map((x) => ({ kind: 'chips', key: 'exp', at: x, heading: x, screen: partScreen(x), options: EXP[x] })),
      ...(areasOf(a).includes('Caring for family') ? [{ kind: 'info', screen: partScreen('Caring for family'), text: 'Caring for family can be a lot to carry, and it builds real skills. If you’re a young carer, support exists for you too. Ask for support is always at the top.' }] : []),
    ],
    complete: (a) => areasOf(a).length > 0 },
  { id: 'st.skills', title: 'Skills you used', time: 'about 3 minutes',
    say: ['Here are skills that usually go with what you’ve done. Tap the ones you’ve actually used.'],
    why: 'Naming skills in the words employers use makes them easier to put on a resume and talk about in an interview.',
    screens: [{ activity: 'deck', look: { groups: true, keep: 'I’ve done this', pass: 'Not yet' } }],
    blocks: GROUPS.map((g) => ({ kind: 'chips', key: 'sk' + g, heading: g, options: SKILLS[g] })),
    complete: (a) => allSkills(a).length > 0 },
  { id: 'st.conf', title: 'How confident are you?', time: 'about 2 minutes',
    say: ['For each skill, how confident are you using it?'],
    screens: [{ activity: 'rounds' }],
    blocks: (a) => rows('conf', allSkills(a), CONF),
    complete: (a) => allSkills(a).every((s) => CONF.includes(at(a.conf, s))) },
  { id: 'st.energy', title: 'Energy check', time: 'about 2 minutes',
    say: ['For each skill you can do on your own, does using it give you energy or drain you?'],
    why: 'Some things we’re good at wear us out. The ones that are good and energising point to your strengths.',
    skip: (a) => ownSkills(a).length === 0,
    screens: [{ activity: 'rounds' }],
    blocks: (a) => rows('en', ownSkills(a), ENERGY),
    complete: (a) => ownSkills(a).every((s) => ENERGY.includes(at(a.en, s))) },
  { id: 'st.tickets', title: 'Tickets and licences', time: 'about 1 minute',
    say: ['Do you have any of these? They’re often asked for in entry-level jobs.'],
    screens: [{ activity: 'few' }],
    blocks: [{ kind: 'chips', key: 'tickets', options: TICKETS, icons: PICS.tickets }],
    complete: (a) => list(a.tickets).length > 0 },
  { id: 'st.moments', title: 'Six quick moments', time: 'about 3 minutes',
    say: ['Now the being part. In Eluvo, your strengths are the 8 C’s. Six quick moments will show which ones you lean on. Pick what you’d usually do.'],
    why: 'Asking what you do in real moments is more accurate than asking you to rate yourself.',
    // the second session opens here, with her line; the six moments follow, one at a time
    screens: [{ activity: 'watch', open: true, say: [0], nextLabel: 'Start', clip: 'sb' }, { activity: 'rounds' }],
    blocks: CMOM.map(([question, options], i) => ({ kind: 'chips', key: 'cm' + i, heading: question, screen: 1, single: true, other: false, options: options.map((o) => o[0]) })),
    complete: (a) => CMOM.every((_, i) => Boolean(a['cm' + i])) },
  { id: 'st.cs', title: 'Your strengths', time: 'about 2 minutes',
    say: (a) => ['From your answers, you seem to lean on ' + listJoin(leanOn(a)) + '.', 'Which feel most like you? Pick up to three. One is fine.'],
    enter: (a) => (a.cs == null ? { cs: leanOn(a) } : {}),
    screens: [{ activity: 'reveal' }],
    blocks: [{ kind: 'picks', key: 'cs', options: CS, desc: C_DESC, max: 3, notSure: true }],
    complete: (a) => list(a.cs).length > 0 },
  { id: 'st.others', title: 'What others see', time: 'optional',
    say: ['It’s hard to see your own strengths. Want to ask two or three people? Here’s a message you can copy and send however you like.'],
    screens: [{ activity: 'build' }],
    blocks: [
      { kind: 'copy', text: 'Hi! I’m doing an exercise about my strengths. Could you tell me about a time you saw me at my best? A sentence or two is plenty. Thanks!', label: 'Copy message' },
      { kind: 'text', key: 'others', label: 'When replies come back, paste them here (optional)', multi: true },
      { kind: 'label', small: true, text: 'You can skip this and come back later.' },
    ],
    complete: () => true },
  { id: 'st.ser', title: 'Your SER examples', time: 'about 6 minutes',
    say: ['Last step: an example for your best skills. We use SER: the Skill, an Example of when you used it, and the Result. Aim for three. You can save fewer and finish later.'],
    why: 'SER examples go straight onto your resume and become your answers in interviews.',
    // an example to a screen; the first screen is left once one example is whole, and the other two may be passed
    screens: [{ activity: 'build', say: [0], done: someWhole }, { activity: 'build' }, { activity: 'build' }],
    blocks: (a) => SER.flatMap((i) => [
      { kind: 'label', id: 'ser' + i, screen: i, text: 'Example ' + (i + 1) },
      { kind: 'select', key: 'ser' + i + 'skill', screen: i, label: 'Skill', placeholder: 'Choose a skill', options: serSkills(a, i) },
      { kind: 'text', key: 'ser' + i + 'ex', screen: i, label: 'Example: when did you use it?', multi: true, placeholder: 'At the cafe on busy Saturdays, I…' },
      { kind: 'text', key: 'ser' + i + 'res', screen: i, label: 'Result: what happened because of it?', placeholder: 'My manager put me on our busiest shifts.' },
    ]),
    complete: someWhole },
];

export const strengths = {
  id: 'st',
  title: 'Strengths and skills',
  steps,
  // As guided sessions (the sessions design, section 9): the doing, then the being.
  sessions: [
    { id: 'do', title: 'What you can do', minutes: 12, leave: 'your skills, and which you can do on your own', steps: ['st.both', 'st.done', 'st.skills', 'st.conf', 'st.energy', 'st.tickets'] },
    { id: 'be', title: 'You at your best', minutes: 12, leave: 'your strengths and up to three SER examples', steps: ['st.moments', 'st.cs', 'st.others', 'st.ser'] },
  ],
  doneTitle: () => 'Your skills and strengths.',
  doneLine: () => 'Your SER examples go into your resume and interview answers later.',
  keep: (a) => [
    { kind: 'small', text: 'Strengths: ' + list(a.cs).join(', ') },
    { kind: 'small', text: 'Skills you can do on your own: ' + (ownSkills(a).join(', ') || allSkills(a).join(', ')) },
    ...examples(a).filter((x) => said(x.skill) && said(x.ex)).map((x) => ({ kind: 'small', text: x.skill + '. ' + x.ex + ' ' + (x.res || '') })),
  ],
  summary: (a, done) => (done ? [list(a.cs).join(', '), examples(a).filter((x) => said(x.skill)).length + ' SER examples'].filter(Boolean).join(' • ') : ''),
};
