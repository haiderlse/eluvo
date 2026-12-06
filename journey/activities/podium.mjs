// The podium (the sessions design, section 9: "which matters most, shown as a podium"): their own picks as cards, and
// the one that matters most rises to the top with "Matters most". The screen's single-choice chips block is drawn here;
// her label above it goes through the block syncer. A tap on another card swaps; a tap on the one on top changes nothing.
// The cards are kept by label, so moving them keeps the same nodes, and focus is put back on the card that moved.
import { el, fill } from '../dom.mjs';
import { blockSyncer } from '../screens/sync.mjs';
import { icon } from '../icons.mjs';

const pickOf = (view) => view.blocks.find((b) => b.kind === 'chips' && b.single) || null;

export function drawPodium(doc, first, io) {
  const head = el(doc, 'div', { class: 'jr-podium-head' });
  const list = el(doc, 'div', { class: 'jr-podium', attrs: { role: 'group', 'aria-label': 'Which matters most' } });
  // the space keeps "Matters most" a word of its own where the card is read as one line (a screen reader, a copy)
  const badge = el(doc, 'span', { class: 'jr-badge', text: ' Matters most' });
  const syncer = blockSyncer(doc, head, { answer: io.answer, hooks: io.hooks, now: io.now, fallback: io.fallback });
  const cards = new Map();
  let block = null;

  const tap = (label) => { if (block && block.value !== label) io.answer(block.key, label); };
  const card = (label) => {
    if (!cards.has(label)) {
      cards.set(label, el(doc, 'button', { class: 'jr-podium-card', attrs: { type: 'button', 'aria-pressed': 'false' }, on: { click: () => tap(label) } },
        // her choice's icon, when the block has one for it (journey/content/pictures.mjs), beside her words
        el(doc, 'span', { class: 'jr-podium-line' }, block && block.icons && Object.hasOwn(block.icons, label) ? icon(doc, block.icons[label]) : null, el(doc, 'span', { class: 'jr-podium-text', text: label }))));
    }
    return cards.get(label);
  };

  function sync(view, firstTime) {
    block = pickOf(view);
    syncer.sync(view.blocks.filter((b) => b !== block), firstTime);
    const options = block ? block.options : [];
    const top = block && options.includes(block.value) ? block.value : null;
    const order = top ? [top, ...options.filter((o) => o !== top)] : options;
    const had = doc.activeElement;
    fill(doc, list, order.map(card));
    for (const label of order) card(label).setAttribute('aria-pressed', String(label === top));
    if (top) card(top).appendChild(badge); else if (badge.parentNode) badge.parentNode.removeChild(badge);
    if (had && [...cards.values()].includes(had) && doc.activeElement !== had) had.focus();
  }

  sync(first, true);
  return { node: el(doc, 'div', { class: 'jr-act-podium' }, head, list), update(next) { sync(next, false); } };
}
