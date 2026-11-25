// Ask for support. Top to bottom: the helplines (always), Kim (an AI, and said to be one), a person. No note is taken
// and nobody is told: a follow-up by a person is offered only once there is a named responder and a response time
// (design section 6), and that is not in this version.
import { el } from '../dom.mjs';

export const HELPLINES = Object.freeze([['Emergency', '000'], ['Lifeline (24/7)', '13 11 14'], ['Kids Helpline (up to age 25)', '1800 55 1800'], ['headspace', '1800 650 890']]);
export const KIM_IS = 'Kim is an AI. She can listen and help you think. She is not a counsellor or an emergency service. She is modelled on Kim Ali’s coaching approach, and is not Kim herself.';

// Can Kim take a call right now, for this person? health: what /api/health said (or null); signedIn: /api/me answered.
export function kimState(health, signedIn) {
  if (!health || health.live !== true) return 'off';
  return health.accounts && !signedIn ? 'signin' : 'ready';
}

// "I don't know" and its short forms, on their own: a sign the question was too hard, not a wrong answer.
const STUCK = /^(i\s*(do\s*n[o'’]?t|dont)\s*know|idk|dunno|(i\s*['’]?\s*a?m\s+)?not\s+sure|no\s+idea)[\s.!?]*$/i;
export const soundsStuck = (text) => typeof text === 'string' && STUCK.test(text.trim());

function kim(doc, state) {
  // The call page does not yet open in Free chat or know where the person came from (plan 6): the link promises neither.
  const action = state === 'ready' ? el(doc, 'a', { class: 'app-btn app-btn-plum', attrs: { href: 'quest.html' } }, 'Call Kim')
    : state === 'signin' ? el(doc, 'a', { class: 'app-btn app-btn-plum', attrs: { href: 'account/index.html' } }, 'Sign in to talk to Kim')
      : el(doc, 'p', { class: 'jr-note', text: 'Kim is not available right now.' });
  return el(doc, 'section', { class: 'jr-card' },
    el(doc, 'h2', { class: 'app-h2', text: 'Talk to Kim now' }),
    el(doc, 'p', { class: 'jr-small', text: KIM_IS }),
    el(doc, 'div', { class: 'jr-row' }, action));
}

// opts.area: the area they came from (or null). opts.kim.state: 'ready' | 'signin' | 'off'.
// opts.young: they said 17 and under. Eluvo is not for them yet, so they get the helplines and no call or booking.
export function drawSupport(doc, opts) {
  return el(doc, 'div', { class: 'jr-page' },
    el(doc, 'h1', { class: 'jr-title', attrs: { tabindex: -1 }, text: 'You don’t have to do this alone' }),
    el(doc, 'section', { class: 'jr-card' },
      el(doc, 'h2', { class: 'app-h2', text: 'If you’re not safe or need to talk now' }),
      el(doc, 'ul', { class: 'jr-lines' }, HELPLINES.map(([name, number]) =>
        el(doc, 'li', null, el(doc, 'a', { class: 'jr-tel', attrs: { href: 'tel:' + number.replaceAll(' ', '') } }, name, el(doc, 'b', { text: number })))))),
    opts.young ? null : kim(doc, opts.kim.state),
    opts.young ? null : el(doc, 'section', { class: 'jr-card' },
      el(doc, 'h2', { class: 'app-h2', text: 'Talk to a person' }),
      el(doc, 'p', { class: 'jr-small', text: 'Kim Ali is a coach, and a real person. A first call is free.' }),
      el(doc, 'div', { class: 'jr-row' }, el(doc, 'a', { class: 'app-btn app-btn-line', attrs: { href: 'person.html' } }, 'Book a time with Kim Ali'))),
    el(doc, 'div', { class: 'jr-row' }, el(doc, 'a', { class: 'jr-link', attrs: { href: opts.area ? '#/' + opts.area : '#/' } }, 'Back to where I was')));
}
