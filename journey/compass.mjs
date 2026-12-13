// Kiran's welcome and Career Compass, from her latest trial (her words, taken as written): "Curiosity first" (where
// they are at, and their situation), six areas rated 1 to 10 with her reading of them, and an invitation. In place of
// our front door as the way in (the owner's decision of 13 December 2026). Played as a session, like the rest of the
// app (journey/content/compass.mjs, the owner's ask of 13 December 2026); its answers are kept as that session's.

// Where they are at right now: [the words, her reply].
export const WHERE = Object.freeze([
  ['I want to know what I want', 'Love that. Not knowing is the best place to start. We’ll work it out together.'],
  ['I want to grow my confidence', 'That takes guts to say. Confidence grows with small wins, and we’ll stack some up.'],
  ['I want to get a job ASAP', 'Got it. We’ll keep things moving, and make sure it’s a job that suits you.'],
  ['I want to grow my career', 'Nice. Let’s find out what you’ve got and where you want to take it.'],
  ['I’m honestly not sure', 'That’s completely fine. Most people aren’t. Let’s look around first.'],
].map(Object.freeze));
// Their situation, optional: [the words, what it means for their scores].
export const SITUATIONS = Object.freeze([['Working', 'You’re working right now, so this is about fit and growth as much as change.'], ['Studying', 'You’re studying, so it’s a good time to shape where your path leads.'], ['Looking for work', 'You’re looking for work, so these scores point to what to bring into your search.'], ['Something else or not sure', 'You’re between things right now, and that gives you room to choose.']].map(Object.freeze));
// Her six areas, each one of the areas on the map (id), in her order: each builds on the next.
export const COMPASS = Object.freeze([
  { full: 'Purpose', sub: 'Your why', id: 'pp', desc: 'gives you a reason to keep going when things get hard.', q: 'How clear are you on why you want to work right now?', ten: 'You can say in a sentence why you want to work, and it keeps you going on hard days.', link: 'Your why keeps you going through slow weeks and knock-backs, and helps you choose between jobs.', tip: ['Think of a time you felt useful or proud. What were you doing, and who did it help?', 'Finish this sentence: “Right now I want to work so that…”', 'Write your why in one sentence. It’s great for cover letters and interviews.'] },
  { full: 'Values', sub: 'What matters to you', id: 'vl', desc: 'helps you understand what matters most to you.', q: 'How clear are you about what matters most to you, and do your choices line up with it?', ten: 'You can say what matters to you, and your days and decisions mostly reflect it.', link: 'Work that matches your values is easier to stick with, and your values help you say no to poor fits.', tip: ['List three things you care about, like fairness, family or helping people.', 'Pick one value you want more of, and one small way to bring it in this week.', 'Use your top three values to compare any job in front of you.'] },
  { full: 'Goals', sub: 'What you’re aiming for', id: 'gl', desc: 'turns where you want to be into small steps you can take.', q: 'How clear are your goals for the next few months, and are you taking steps towards them?', ten: 'You have one to three goals you’re working on, and you know your next step.', link: 'Clear, small goals build momentum. Even a small step beats waiting until you’re sure.', tip: ['Choose one small thing to do this week, like looking at one job ad or one course.', 'Break your goal into three steps and put a date on the first one.', 'Check your goals each week, and celebrate the steps you’ve taken.'] },
  { full: 'Strengths and skills', sub: 'What you’re good at', name: ['Strengths', 'and skills'], id: 'st', desc: 'helps you recognise and explain the value you bring.', q: 'How well do you know what you’re good at, and could you explain it to an employer?', ten: 'You can name your skills and strengths, and give a real example of each.', link: 'Knowing your strengths makes it easier to choose what fits, and to show why you’re right for it.', tip: ['Ask two people what they come to you for. Their answers often show strengths you overlook.', 'Write down everything you’ve done: jobs, sport, caring, hobbies. Each one built skills.', 'Turn your best skills into short examples you can use in interviews.'] },
  { full: 'Stretches', sub: 'What holds you back', id: 'sx', desc: 'helps you get past the doubts and worries that hold you back.', q: 'How well do you get past things like self-doubt, worry or putting things off?', ten: 'They still show up sometimes, but they don’t stop you.', link: 'Everyone has doubts. Knowing how to handle yours makes it easier to apply, speak up and keep going.', tip: ['Notice the thought that stops you most often. Just noticing it is a first step.', 'Next time it shows up, try one small action anyway, like opening the job ad.', 'Write down what helps you push through. It’s a strength in itself.'] },
  { full: 'Roadmap', sub: 'Ready for jobs', id: 'rm', desc: 'gets you ready to go for jobs: resume, search and interviews.', q: 'How ready do you feel to go for jobs, with your resume, job search and interviews?', ten: 'Your resume is ready, you know where to look, and you’d feel okay in an interview.', link: 'Feeling ready makes it easier to apply, and to keep going after a no.', tip: ['Start a list of what you’ve done. It’s the first step to a resume.', 'Pick one job site and save three ads that interest you.', 'Practise “Tell me about yourself” out loud once this week.'] },
].map((c) => Object.freeze({ ...c, tip: Object.freeze([...c.tip]) })));

const isScore = (v) => Number.isInteger(v) && v >= 1 && v <= 10;
export const known = (list, v) => typeof v === 'string' && list.some((x) => x[0] === v);
export const ID = 'cc';   // the session's id (journey/content/compass.mjs), not one of the map's areas
// Her invitation's answers: yes, a look at the journey first, or not right now.
export const INVITE = Object.freeze(['Yes, let’s go', 'Tell me more first', 'Not right now']);

// The six scores from a session's answers (c0 to c5), each a whole number from 1 to 10, or null.
export const scoresOf = (a) => COMPASS.map((c, i) => (a && isScore(a['c' + i]) ? a['c' + i] : null));
const answersIn = (journey) => (journey && journey.areas && journey.areas[ID] && journey.areas[ID].answers) || {};

export const allRated = (sc) => sc.every(isScore);
export const average = (sc) => (sc.reduce((a, b) => a + b, 0) / sc.length).toFixed(1);
// the first highest and the first lowest, as in her trial
export const strongest = (sc) => sc.reduce((hi, v, i) => (v != null && (sc[hi] == null || v > sc[hi]) ? i : hi), 0);
export const weakest = (sc) => sc.reduce((lo, v, i) => (v != null && (sc[lo] == null || v < sc[lo]) ? i : lo), 0);

// Her reading of the six scores, led by what their situation means when they gave one.
export function reading(sc, sit) {
  const avg = sc.reduce((a, b) => a + b, 0) / sc.length, hi = strongest(sc), lo = weakest(sc);
  const lead = sit ? (SITUATIONS.find((x) => x[0] === sit) || [0, ''])[1] + ' ' : '';
  const L = COMPASS[lo].full, H = COMPASS[hi].full;
  if (avg >= 7) return lead + 'You know yourself pretty well already. This is less about fixing and more about where to grow next. ' + L + ' is your biggest opportunity right now.';
  if (avg < 5) return lead + 'A few of these feel uncertain right now. That’s really normal, and it’s useful to know, not a judgement. Instead of everything at once, let’s pick one. ' + L + ' could be a good place to start.';
  if (sc[hi] - sc[lo] >= 5) return lead + H + ' looks like one of your strongest foundations, and ' + L + ' is your biggest opportunity for growth. You can use the strong one to build the other.';
  return lead + 'Your scores are fairly balanced. Think about which area would make the biggest difference to your next step if it went up by just one point.';
}

// Her three bands; `key` names the colour (journey.css .jr-band-low, -mid, -high).
export const band = (v) => (v <= 4 ? { key: 'low', label: 'Needs the most work' } : v <= 7 ? { key: 'mid', label: 'Room to grow' } : { key: 'high', label: 'Going well' });
// The tip for a score: her first for 4 and under, her second to 7, her third above.
export const tipFor = (c, v) => c.tip[v <= 4 ? 0 : v <= 7 ? 1 : 2];

// An area's score from their compass, or null (an area not on her compass, or not rated).
export function scoreFor(journey, id) {
  const i = COMPASS.findIndex((c) => c.id === id);
  if (i < 0) return null;
  const v = scoresOf(answersIn(journey))[i];
  return v == null ? null : { area: COMPASS[i].full, v };
}
export const hasScores = (journey) => scoresOf(answersIn(journey)).some((v) => v != null);

// What she says at the start of an area they have not begun, from its score.
export function areaNote(c) {
  if (c.v <= 4) return 'In your Career Compass you rated ' + c.area + ' ' + c.v + ' out of 10. That makes this one of your best places to grow, so it’s worth taking your time here.';
  if (c.v <= 7) return 'You rated ' + c.area + ' ' + c.v + ' out of 10 in your compass. There’s room to grow, and this is where we do it.';
  return 'You rated ' + c.area + ' ' + c.v + ' out of 10 in your compass. Nice. This will help you put it into words.';
}
