// Pick one (the sessions design, section 8): her question is the screen's heading (the frame draws it), her options are
// large cards, and what follows the choice (her note, or a box for their own words) appears below it in place. When the
// screen holds their sentence ("Read it back. Is it yours?"), it comes first, in its card (./sentence-card.mjs).
import { el } from '../dom.mjs';
import { blockSyncer } from '../screens/sync.mjs';
import { sentenceCard } from './sentence-card.mjs';

export function drawOne(doc, first, io) {
  const card = first.blocks.some((b) => b.kind === 'sentence') ? sentenceCard(doc) : null;
  const node = el(doc, 'div', { class: 'jr-act-one' }, card ? card.node : null);
  const syncer = blockSyncer(doc, node, { answer: io.answer, hooks: io.hooks, now: io.now, fallback: io.fallback });
  const rest = (blocks) => (card ? card.sync(blocks) : blocks);
  syncer.sync(rest(first.blocks), true);
  return { node, update(next) { syncer.sync(rest(next.blocks), false); } };
}
