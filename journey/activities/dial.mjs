// The dial (the sessions design, section 8): her 1 to 10 scale as ten large buttons, with whatever she says about the
// number under it (her note and her link, when the number is low).
import { el } from '../dom.mjs';
import { blockSyncer } from '../screens/sync.mjs';

export function drawDial(doc, first, io) {
  const node = el(doc, 'div', { class: 'jr-act-dial' });
  const syncer = blockSyncer(doc, node, { answer: io.answer, hooks: io.hooks, now: io.now, fallback: io.fallback });
  syncer.sync(first.blocks, true);
  return { node, update(next) { syncer.sync(next.blocks, false); } };
}
