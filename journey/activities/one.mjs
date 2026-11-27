// Pick one (the sessions design, section 8): her question is the screen's heading (the frame draws it), her options are
// large cards, and what follows the choice (her note, or a box for their own words) appears below it in place.
import { el } from '../dom.mjs';
import { blockSyncer } from '../screens/sync.mjs';

export function drawOne(doc, first, io) {
  const node = el(doc, 'div', { class: 'jr-act-one' });
  const syncer = blockSyncer(doc, node, { answer: io.answer, hooks: io.hooks, now: io.now, fallback: io.fallback });
  syncer.sync(first.blocks, true);
  return { node, update(next) { syncer.sync(next.blocks, false); } };
}
