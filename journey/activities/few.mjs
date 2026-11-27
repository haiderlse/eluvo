// Pick a few (the sessions design, section 8): her options as tiles, two to a row, with her "I’m not sure", her box for
// something else and her limit, all as the chips kind draws them (journey/kinds.mjs). A label on the screen (her
// optional second question) is its question.
import { el } from '../dom.mjs';
import { blockSyncer } from '../screens/sync.mjs';

export function drawFew(doc, first, io) {
  const node = el(doc, 'div', { class: 'jr-act-few' });
  const syncer = blockSyncer(doc, node, { answer: io.answer, hooks: io.hooks, now: io.now, fallback: io.fallback });
  syncer.sync(first.blocks, true);
  return { node, update(next) { syncer.sync(next.blocks, false); } };
}
