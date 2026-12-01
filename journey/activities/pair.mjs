// This or that (the sessions design, section 8): two of their values as two large cards, her count above, her way to
// skip below, and a bar for how far through the pairs they are (look.done of look.total; decoration: her count says it).
import { el, fill } from '../dom.mjs';
import { blockSyncer } from '../screens/sync.mjs';

export function drawPair(doc, first, io) {
  const bar = el(doc, 'div', { class: 'jr-pair-bar', attrs: { 'aria-hidden': 'true' } });
  const body = el(doc, 'div', { class: 'jr-stack' });
  const syncer = blockSyncer(doc, body, { answer: io.answer, hooks: io.hooks, now: io.now, fallback: io.fallback });
  function sync(view, firstTime) {
    const look = view.look || {}, total = Number.isInteger(look.total) ? Math.min(look.total, 30) : 0, done = Number.isInteger(look.done) ? look.done : 0;
    if (bar.childNodes.length !== total) fill(doc, bar, Array.from({ length: total }, () => el(doc, 'i')));
    Array.from(bar.childNodes).forEach((seg, n) => { seg.className = n < done ? 'jr-seg-done' : n === done ? 'jr-seg-now' : ''; });
    bar.hidden = !total;
    syncer.sync(view.blocks, firstTime);
  }
  sync(first, true);
  return { node: el(doc, 'div', { class: 'jr-act-pair' }, bar, body), update(next) { sync(next, false); } };
}
