// Eluvo's guide: a kangaroo (the owner's ask of 13 December 2026), drawn as the voices' characters are
// (journey/activities/characters.mjs, roo). The circle beside the guide's words shows its head. Decoration only:
// hidden from screen readers, as the words are always on the screen.
import { el } from './dom.mjs';
import { character } from './activities/characters.mjs';

export const guideAvatar = (doc) => el(doc, 'div', { class: 'jr-avatar', attrs: { 'aria-hidden': 'true' } }, character(doc, 'roo', '44 6 72 72', 'jr-guide-art'));
