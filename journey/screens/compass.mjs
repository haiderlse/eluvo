// At the opening of an area not begun, what her Career Compass said about it (her words, journey/compass.mjs).
import { el } from '../dom.mjs';
import { scoreFor, areaNote, band } from '../compass.mjs';

// What she says at the start of an area they have not begun, from its score; null with no score for it.
export function compassNote(doc, journey, id) {
  const s = scoreFor(journey, id);
  if (!s) return null;
  return el(doc, 'div', { class: 'jr-guide jr-cc-note', attrs: { role: 'note', 'aria-label': 'Your compass score: ' + band(s.v).label } },
    el(doc, 'div', { class: 'jr-avatar', attrs: { 'aria-hidden': 'true' } }, 'E'),
    el(doc, 'div', { class: 'jr-bubbles' }, el(doc, 'p', { class: 'jr-bubble', text: areaNote(s) })));
}
