// What the person said would help most today (the front door; the owner's go-ahead of 6 December 2026). The words
// are ours and wait for her (journey/wording-changes.json, today.door). Each entry: [the value kept, the words shown].
// It is kept on the phone as journey.today, never in an area, and only decides what the map offers first.
export const NEEDS = Object.freeze([
  ['interview', 'I have an interview coming up'],
  ['resume', 'I need a resume'],
  ['apply', 'I want help finding and applying for jobs'],
  ['stuck', 'I’m stuck getting started'],
  ['direction', 'I don’t know what I want yet'],
].map(Object.freeze));
// For someone stuck: what makes it hard, in plain words. Not her seven voices: Stretches asks first before those.
export const HARD = Object.freeze([
  ['start', 'I’m not sure where to start'],
  ['offer', 'I can’t see what I have to offer'],
  ['rejection', 'I’m worried I’ll get knocked back'],
  ['much', 'It all feels like too much'],
  ['nervous', 'Calls and interviews make me nervous'],
  ['practical', 'Something practical is in the way'],
].map(Object.freeze));
export const PRACTICAL = Object.freeze([
  ['hours', 'The days or hours I can work'],
  ['travel', 'Getting there'],
  ['money', 'Money to get started'],
  ['papers', 'ID, documents or a phone'],
  ['caring', 'Looking after someone'],
  ['health', 'My health or energy'],
].map(Object.freeze));
// For an interview: when it is. It decides how much of Interview Ready is done first (journey/content/interview.mjs).
export const WHEN = Object.freeze([
  ['soon', 'Today or tomorrow'],
  ['week', 'In the next week'],
  ['later', 'Later than that'],
  ['none', 'I don’t have a date yet'],
].map(Object.freeze));

const NONE = Object.freeze({ need: null, hard: null, practical: Object.freeze([]) });
const known = (list, value) => typeof value === 'string' && list.some((x) => x[0] === value);

// The two-minute check (the owner's go-ahead, 7 December 2026): the front door's answers, named. `name` is the
// providers page's own words, so a cohort view counts the same seven; `mine` and `line` are what the person sees.
// Only someone who said something is in the way gets a name: an interview, a resume or applying is a task, not a
// barrier. "Does that fit?" is theirs to answer (FITS), and a new answer at the front door asks it again.
// The words are ours and wait for hers (journey/wording-changes.json, today.check).
export const BARRIERS = Object.freeze([
  { id: 'direction', name: 'No clear direction', mine: 'Not knowing what you want yet',
    line: 'Most people your age are here. The first job is a direction, not applications.' },
  { id: 'howto', name: 'A how-to gap', mine: 'Not knowing where to start',
    line: 'Nobody teaches the how-to of getting a job. Not knowing it is normal, and it can be learnt one piece at a time.' },
  { id: 'offer', name: 'Can’t see what they offer', mine: 'Not seeing what you have to offer',
    line: 'Plenty of people have strengths they can’t see, because nobody has helped them count them.' },
  { id: 'rejection', name: 'Bracing for another no', mine: 'Bracing for another no',
    line: 'Expecting a no is your mind trying to protect you. It keeps you safe, and it can keep you stuck.' },
  { id: 'much', name: 'Too much at once', mine: 'Too much at once',
    line: 'When it’s all too much, the answer isn’t more. It’s one thing, small enough for this week.' },
  { id: 'nerves', name: 'Nerves on the day', mine: 'Nerves on calls and interviews',
    line: 'Nerves mean it matters to you. Confidence grows with practice, one small step at a time.' },
  { id: 'life', name: 'Life outside is taking the room', mine: 'Life outside taking the room',
    line: null },   // the practical line on the map already says it, and where a person can help
].map(Object.freeze));
export const FITS = Object.freeze(['yes', 'no']);
const BY_HARD = Object.freeze({ start: 'howto', offer: 'offer', rejection: 'rejection', much: 'much', nervous: 'nerves', practical: 'life' });

// The barrier a kept value names, or null.
export function barrierOfToday(t) {
  const id = t.need === 'direction' ? 'direction' : t.need === 'stuck' ? BY_HARD[t.hard] : null;
  return id ? BARRIERS.find((b) => b.id === id) : null;
}

// A value as it may be kept: only the choices above, what makes it hard only for someone stuck (and someone stuck
// only once they have said it), the practical things only for "something practical", when it is only for an interview.
export function cleanToday(value) {
  const v = value && typeof value === 'object' ? value : {};
  const kept = cleanNeed(v);
  // whether the name fits: only for an answer that names one
  return FITS.includes(v.fit) && barrierOfToday(kept) ? { ...kept, fit: v.fit } : kept;
}
function cleanNeed(v) {
  if (!known(NEEDS, v.need)) return NONE;
  if (v.need !== 'stuck') return { need: v.need, hard: null, practical: [], ...(v.need === 'interview' && known(WHEN, v.when) ? { when: v.when, ...(Number.isFinite(v.at) ? { at: v.at } : {}) } : {}) };
  if (!known(HARD, v.hard)) return NONE;
  const practical = v.hard === 'practical' && Array.isArray(v.practical) ? [...new Set(v.practical.filter((p) => known(PRACTICAL, p)))] : [];
  return { need: 'stuck', hard: v.hard, practical };
}
// May this action's value be kept: no need at all (taking it away), or a need that is one of the choices.
export const todayAllowed = (value) => Boolean(value) && typeof value === 'object' && (value.need == null || known(NEEDS, value.need));
