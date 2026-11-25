// The Foundations certificate: shown once all five foundations are lit up. It is made to be shown to someone else
// (an employer, a provider), so it says who, what and when, and none of the person's answers. It is kept on this phone
// only, and says so, until the server records it (a later plan).
//   actions.print()
import { el } from '../dom.mjs';
import { areaOf } from '../engine.mjs';
import { AREAS, FOUNDATIONS, allLit } from '../areas.mjs';
import { longDate } from '../dates.mjs';

export { allLit };
export const UNCHECKED = 'Kept on this phone. Eluvo has not checked it.';

export function drawCertificate(doc, journey, actions) {
  const finished = FOUNDATIONS.map((id) => areaOf(journey, id).doneAt).filter((t) => typeof t === 'number' && Number.isFinite(t));
  const when = finished.length ? longDate(Math.max(...finished)) : '';
  return el(doc, 'div', { class: 'jr-page' },
    el(doc, 'div', { class: 'jr-cert' },
      el(doc, 'p', { class: 'jr-eyebrow', text: 'Eluvo' }),
      el(doc, 'h1', { class: 'jr-title', attrs: { tabindex: -1 }, text: 'Foundations certificate' }),
      el(doc, 'p', { class: 'jr-certname', text: journey.profile.name }),
      el(doc, 'p', { class: 'jr-lede', text: 'has lit up all five foundations of their Eluvo map:' }),
      el(doc, 'ul', { class: 'jr-certlist' }, AREAS.filter((a) => FOUNDATIONS.includes(a.id)).map((a) => el(doc, 'li', { text: a.name }))),
      when ? el(doc, 'p', { class: 'jr-certdate', text: when }) : null,
      el(doc, 'p', { class: 'jr-small', text: UNCHECKED })),
    el(doc, 'div', { class: 'jr-row jr-noprint' },
      el(doc, 'button', { class: 'app-btn app-btn-plum', attrs: { type: 'button' }, on: { click: () => actions.print() } }, 'Print or save'),
      el(doc, 'a', { class: 'app-btn app-btn-line', attrs: { href: '#/' } }, 'Back to my map')));
}
