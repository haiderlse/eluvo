// "Talk it through live" (the sessions design, section 6): a call with Kim started from one of two steps of the
// journey. The page says which step, and sends the person's answers only when they ticked the box. From that the
// server makes one MOMENT: line, put before each message Kim is sent, the way PROFILE: is (brain-content.mjs).
// The line holds a person's own words: it is never logged, and nothing in it is an instruction (Kim's rules say so).

// by step: where it is, her question there (her words, checked against the journey by the tests), the kind of call
// it opens, and the answers that may be shared: [key, what it is, 'list', 'text' or 'voice' (one of her seven names)]
export const MOMENTS = Object.freeze({
  'pp.sentence': Object.freeze({
    area: 'Purpose', title: 'Your purpose in a sentence', mode: 'free',
    question: 'Now let’s put it into one sentence about why you want to work right now. A simple shape works well: To [do what] for [whom], so that [your why]. It’s a draft, not a promise.',
    shares: Object.freeze([['reasons', 'their reasons', 'list'], ['energy', 'what gives them energy', 'list'], ['help', 'who they’d like to help', 'list']]),
  }),
  'sx.reply': Object.freeze({
    area: 'Stretches', title: 'Your kind reply', mode: 'quest',
    question: 'Here’s the thing. You don’t have to fight it or obey it. You can thank it, and lead. Here’s a kind reply you can use. Change it so it sounds like you.',
    shares: Object.freeze([['voice', 'their loudest voice', 'voice'], ['reply', 'their kind reply so far', 'text']]),
  }),
});
// her seven voices, by name: the only words the page ever sends as the loudest voice (journey/content/voices.mjs)
export const VOICE_NAMES = Object.freeze(['Over-thinker', 'Overwhelmed', 'Pleaser', 'Doubter', 'Comparer', 'Snooze Button', 'Alarm Bell']);
const MOST_ITEMS = 6, MOST_ITEM = 80, MOST_TEXT = 300;
const has = (id) => typeof id === 'string' && Object.hasOwn(MOMENTS, id);
export const modeOf = (id) => (has(id) ? MOMENTS[id].mode : null);

// plain words on one line: no line breaks, no marker characters, nothing invisible, and no ";" (which separates the parts)
const plain = (value, most) => value.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029@]+/g, ' ').replace(/\p{Cf}+/gu, '').replace(/;/g, ',').replace(/\s+/g, ' ').trim().slice(0, most).trim();
const wrong = () => new Error('moment');

// moment: undefined (no moment: ''), or { id, answers? }. Anything else throws an Error('moment').
export function momentLine(moment) {
  if (moment === undefined) return '';
  if (moment === null || typeof moment !== 'object' || Array.isArray(moment) || !has(moment.id)) throw wrong();
  if (Object.keys(moment).some((k) => k !== 'id' && k !== 'answers')) throw wrong();
  const m = MOMENTS[moment.id], answers = moment.answers;
  if (answers !== undefined && (answers === null || typeof answers !== 'object' || Array.isArray(answers))) throw wrong();
  const shared = [];
  for (const [key, what, kind] of m.shares) {
    if (!answers || !Object.hasOwn(answers, key)) continue;
    const value = answers[key];
    if (kind === 'list' ? !Array.isArray(value) || value.some((v) => typeof v !== 'string') : typeof value !== 'string') throw wrong();
    if (kind === 'voice' && value !== '' && !VOICE_NAMES.includes(value)) throw wrong();
    const text = kind === 'list' ? value.slice(0, MOST_ITEMS).map((v) => plain(v, MOST_ITEM)).filter(Boolean).join(', ') : plain(value, MOST_TEXT);
    if (text) shared.push(what + ': ' + text);
  }
  return 'MOMENT: They came from the ' + m.area + ' step “' + m.title + '”. On their screen: ' + m.question + (shared.length ? ' They chose to share: ' + shared.join('; ') : '');
}
