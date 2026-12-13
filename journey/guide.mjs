// Eluvo's guide: the owner's kangaroo (13 December 2026, "this is the character"). Its face sits in the circle beside
// the guide's words; the whole kangaroo greets them where her compass begins. Decoration only: the words are always on
// the screen, so the pictures have empty alt text and the circle is hidden from screen readers.
import { el } from './dom.mjs';

export const GUIDE_FACE = 'journey/img/guide-face.webp';
export const GUIDE_FULL = 'journey/img/guide.webp';

export const guideAvatar = (doc) =>
  el(doc, 'div', { class: 'jr-avatar', attrs: { 'aria-hidden': 'true' } },
    el(doc, 'img', { attrs: { src: GUIDE_FACE, alt: '', width: '40', height: '40', decoding: 'async' } }));

// the whole kangaroo, for a session screen's drawing (journey/activities/art.mjs, { art: 'guide' })
export const guideFull = (doc) =>
  el(doc, 'div', { class: 'jr-art jr-guide-full', attrs: { 'aria-hidden': 'true' } },
    el(doc, 'img', { attrs: { src: GUIDE_FULL, alt: '', width: '353', height: '520', decoding: 'async' } }));
