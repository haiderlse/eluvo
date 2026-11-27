// The opening screen of a session (the sessions design, section 5): the area, the session, its minutes, what they will
// leave with, the guide's words, and what the session holds. In this release the guide's words are her lines as text:
// "Read it instead" stands in for the clip (section 15). Later and Start are the frame's (journey/screens/session.mjs).
import { el, fill } from '../dom.mjs';

export function drawWatch(doc, first, io) {
  const s = first.session;
  const lines = el(doc, 'div', { class: 'jr-guidelines' });
  const said = (view) => {
    const words = view.say.join('\n');
    if (lines.said !== words) { lines.said = words; fill(doc, lines, view.say.map((line) => el(doc, 'p', { text: line }))); }
  };
  said(first);
  const node = el(doc, 'div', { class: 'jr-act-watch' },
    el(doc, 'p', { class: 'jr-eyebrow', text: first.areaTitle }),
    el(doc, 'h1', { class: 'jr-title', attrs: { tabindex: -1 }, text: s ? s.title : first.title }),
    s ? el(doc, 'p', { class: 'jr-watch-time', text: 'About ' + s.minutes + ' minutes' }) : null,
    s ? el(doc, 'p', { class: 'jr-lede', text: 'You’ll leave with ' + s.leave + '.' }) : null,
    el(doc, 'section', { class: 'jr-guidecard', attrs: { 'aria-label': 'Eluvo guide' } }, el(doc, 'p', { class: 'jr-guidename', text: 'Eluvo guide' }), lines),
    s ? el(doc, 'section', { class: 'jr-holds' }, el(doc, 'h2', { class: 'jr-holds-title', text: 'In this session' }),
      el(doc, 'ol', null, s.holds.map((title) => el(doc, 'li', { text: title })))) : null);
  return { node, update(next) { said(next); } };
}
