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

// A value as it may be kept: only the choices above, what makes it hard only for someone stuck (and someone stuck
// only once they have said it), the practical things only for "something practical", when it is only for an interview.
export function cleanToday(value) {
  const v = value && typeof value === 'object' ? value : {};
  if (!known(NEEDS, v.need)) return NONE;
  if (v.need !== 'stuck') return { need: v.need, hard: null, practical: [], ...(v.need === 'interview' && known(WHEN, v.when) ? { when: v.when, ...(Number.isFinite(v.at) ? { at: v.at } : {}) } : {}) };
  if (!known(HARD, v.hard)) return NONE;
  const practical = v.hard === 'practical' && Array.isArray(v.practical) ? [...new Set(v.practical.filter((p) => known(PRACTICAL, p)))] : [];
  return { need: 'stuck', hard: v.hard, practical };
}
// May this action's value be kept: no need at all (taking it away), or a need that is one of the choices.
export const todayAllowed = (value) => Boolean(value) && typeof value === 'object' && (value.need == null || known(NEEDS, value.need));
