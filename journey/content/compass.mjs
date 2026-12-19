// Kiran's welcome and Career Compass as a session, played like every other (the owner's ask of 13 December 2026:
// "design the compass like we do it for the rest of the app"): her Curiosity first as cards to pick, her six ratings on
// the dial, her compass as a picture with her reading, one small idea, and her invitation. Her words throughout
// (journey/compass.mjs); what is ours is in journey/wording-changes.json (compass.*). It is not one of the map's
// areas: it opens after the name and age, and from the map.
import { WHERE, SITUATIONS, COMPASS, INVITE, ID, known, scoresOf, allRated, reading, strongest, weakest, average, tipFor } from '../compass.mjs';

const FULL = COMPASS.map((c) => c.full);
const GUIDE = { art: 'guide' };   // Eluvo's guide, the kangaroo, as her spark greets them in her trial
const rated = (a) => allRated(scoresOf(a));
const focusOf = (a) => { const i = FULL.indexOf(a.focus); return i >= 0 ? i : weakest(scoresOf(a)); };
const lowest = (a) => COMPASS[weakest(scoresOf(a))];

const steps = [
  { id: 'cc.where', title: 'Curiosity first', time: 'about 1 minute',
    say: (a, ctx) => ['Hey ' + ctx.name + '. Before anything else, I’m curious about you.', 'Where are you at right now?', 'And what’s your situation at the moment? (optional)', 'Anything else you’d like me to know? (optional)'],
    screens: [{ activity: 'one', say: [0, 1], done: (a) => known(WHERE, a.where), look: GUIDE }, { activity: 'one', say: [2] }, { activity: 'one', say: [3] }],
    blocks: [
      { kind: 'choice', key: 'where', screen: 0, options: WHERE.map((w) => w[0]) },
      { kind: 'info', screen: 0, live: true, when: (a) => known(WHERE, a.where), text: (a) => WHERE.find((w) => w[0] === a.where)[1] },
      { kind: 'choice', key: 'sit', screen: 1, options: SITUATIONS.map((s) => s[0]) },
      { kind: 'text', key: 'more', screen: 2, multi: true, label: 'Anything else you’d like me to know? (optional)', placeholder: 'Totally optional' },
    ],
    complete: (a) => known(WHERE, a.where) },
  { id: 'cc.intro', title: 'Your Career Compass', time: 'about 1 minute',
    say: ['Next, let’s get a quick picture of where you’re at. You’ll rate the same six areas we’ll work on together on your map, from 1 to 10.', 'No right or wrong scores, and it takes about two minutes. It works whether you’re working, studying, looking or not sure yet.'],
    screens: [{ activity: 'watch', nextLabel: 'Start the compass', clip: 'cc' }],   // the kangaroo says it (tools/clips/roo_clip.py)
    blocks: [{ kind: 'details', summary: 'Why the Career Compass is powerful',
      text: 'Unlike career quizzes that focus on job titles or personality types, the Career Compass looks at the foundations behind every decision you make about your future. They’re the same six areas on your Eluvo map, and each one builds on the next: '
        + COMPASS.map((c) => c.full + ' (' + c.sub.toLowerCase() + ') ' + c.desc).join(' ') + ' The goal isn’t a perfect score. It’s knowing yourself a bit better. When you know where you are today, it’s much easier to decide what to do next.' }],
    complete: () => true },
  { id: 'cc.rate', title: 'Career Compass', time: 'about 2 minutes',
    say: COMPASS.map((c) => c.q),
    screens: COMPASS.map((c, i) => ({ activity: 'dial', say: [i], done: (a) => scoresOf(a)[i] != null })),
    blocks: COMPASS.flatMap((c, i) => [
      { kind: 'label', screen: i, id: 'n' + i, small: true, text: 'Career Compass • ' + (i + 1) + ' of ' + COMPASS.length },
      { kind: 'scale', key: 'c' + i, screen: i, heading: c.full, name: c.full, low: 'Far from it', high: 'Fully there', note: c.sub },
      { kind: 'info', screen: i, lead: 'A 10 looks like: ', text: c.ten },
    ]),
    complete: rated },
  { id: 'cc.result', title: 'Here’s where you stand right now', time: 'about 2 minutes',
    say: (a) => (rated(a) ? [reading(scoresOf(a), a.sit), 'Thanks for being honest. This isn’t a score to fix. It’s where you’re starting from.', 'Tap an area for one small idea', 'The one thing I want to focus on next is…'] : []),
    screens: [{ activity: 'few', say: [0, 1] }, { activity: 'one', say: [2] }, { activity: 'one', say: [3] }],
    blocks: (a) => {
      if (!rated(a)) return [];
      const sc = scoresOf(a), hi = strongest(sc), lo = weakest(sc), f = focusOf(a), F = COMPASS[f];
      return [
        { kind: 'wheel', screen: 0, scores: sc, caption: 'The centre is 0 and the edge is 10. A fuller shape means higher scores.' },
        { kind: 'cards', screen: 0, items: [{ title: 'Strongest', text: COMPASS[hi].full + ', ' + sc[hi] }, { title: 'Biggest opportunity', text: COMPASS[lo].full + ', ' + sc[lo] }] },
        { kind: 'label', screen: 0, id: 'avg', small: true, text: 'Average: ' + average(sc) + ' out of 10' },
        { kind: 'choice', key: 'focus', screen: 1, options: FULL },
        { kind: 'info', screen: 1, live: true, lead: F.full + ', ' + sc[f] + ' out of 10. ', text: tipFor(F, sc[f]) + ' Why it matters: ' + F.link },
        { kind: 'text', key: 'next', screen: 2, multi: true, label: 'The one thing I want to focus on next is…', placeholder: 'Write your answer here' },
        { kind: 'label', screen: 2, id: 'shape', small: true, text: 'This isn’t about a perfect shape. It’s about understanding yourself more clearly, and seeing where you want to grow.' },
      ];
    },
    complete: rated },
  { id: 'cc.invite', title: 'An invitation', time: 'about 1 minute',
    say: (a, ctx) => ['So here’s my question, ' + ctx.name + '.', 'Would you be up for a self-exploration journey with me? We’ll figure out what matters to you, what you’re good at and what holds you back, then find a direction for your career that actually fits.',
      rated(a) ? 'Your compass says ' + lowest(a).full + ' (' + lowest(a).sub.toLowerCase() + ') is your biggest opportunity. It’s on your map, and we’ll give it extra attention.' : 'Small steps, at your pace.', 'You can stop any time.'],
    screens: [{ activity: 'one', say: [0, 1, 2, 3], look: GUIDE, done: (a) => a.journey === INVITE[0] || a.journey === INVITE[2] }],
    blocks: [
      { kind: 'choice', key: 'journey', options: INVITE },
      { kind: 'cards', when: (a) => a.journey === INVITE[1], heading: 'What the journey looks like', items: [
        { title: 'Five foundations', text: 'About 20 minutes each: Purpose (why you want to work), Values (what matters to you), Goals (what you’re aiming for), Strengths and skills (what you’re good at) and Stretches (the voices that hold you back).' },
        { title: 'Then the Roadmap', text: 'Your resume, job search, interview practice and confidence, month by month, until you land a job that suits you.' },
        { title: 'And me, getting brighter', text: 'As each foundation lights up on your map. You can redo the compass any time to see how far you’ve come.' }] },
      { kind: 'info', live: true, when: (a) => a.journey === INVITE[2], text: 'No stress at all. I’ll be right here when you’re ready. Your compass is saved.' },
    ],
    // her button for "Not right now"; otherwise the session's own last button
    nextLabel: (a) => (a.journey === INVITE[2] ? 'Just look around for now' : null),
    complete: (a) => a.journey === INVITE[0] || a.journey === INVITE[2] },
];

export const compass = {
  id: ID,
  title: 'Your Career Compass',
  steps,
  sessions: [{ id: 'compass', title: 'Your Career Compass', minutes: 5, leave: 'a picture of where you stand in six areas, and one thing to focus on next', steps: steps.map((s) => s.id) }],
  noImage: true,
  doneTitle: () => 'Your compass is saved.',
  doneLine: (a) => (a.journey === INVITE[2] ? 'No stress at all. I’ll be right here when you’re ready.' : 'Small steps, at your pace. You can redo the compass any time to see how far you’ve come.'),
  after: { href: '#/', label: 'See my map' },
  keep: (a) => (rated(a) ? COMPASS.map((c, i) => ({ kind: 'small', text: c.full + ': ' + scoresOf(a)[i] + ' out of 10' })) : []),
  summary: (a, done) => (done && rated(a) ? 'Strongest: ' + COMPASS[strongest(scoresOf(a))].full + ' • Biggest opportunity: ' + lowest(a).full : ''),
};
