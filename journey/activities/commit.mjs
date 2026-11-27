// Commit (the sessions design, section 8): one small thing to try. Her options as action cards, one at a time, with her
// box for one of their own. Options the screen's look names as quiet (her "Not right now") are drawn quieter.
import { el } from '../dom.mjs';
import { blockSyncer } from '../screens/sync.mjs';

export function drawCommit(doc, first, io) {
  const node = el(doc, 'div', { class: 'jr-act-commit' });
  const syncer = blockSyncer(doc, node, { answer: io.answer, hooks: io.hooks, now: io.now, fallback: io.fallback });
  const quieten = (view) => {
    const quiet = view.look && Array.isArray(view.look.quiet) ? view.look.quiet : [];
    const all = (n) => [n, ...Array.from(n.childNodes || []).flatMap((k) => (typeof k.tagName === 'string' ? all(k) : []))];
    for (const b of all(node)) {
      if (b.tagName && b.tagName.toLowerCase() === 'button' && quiet.includes(b.textContent) && !b.className.split(' ').includes('jr-quiet')) b.className += ' jr-quiet';
    }
  };
  syncer.sync(first.blocks, true);
  quieten(first);
  return { node, update(next) { syncer.sync(next.blocks, false); quieten(next); } };
}
