// The card deck (the sessions design, section 8): her lists of values one card at a time. Keep, or Not me; a swipe does
// the same (right keeps, left passes; up and down still scroll the page); Undo goes back a card; "See all as a list" is her blocks as the step screen draws
// them, and "One at a time" returns. What is kept is her list, as a tap on her chips would leave it.
//   The cards are the options of the screen's list blocks (chips or picks that take many answers), in her order, each
//   with what it means (block.desc). A block marked deck: 'context' (a moment's reply) shows above the cards of the list
//   after it; one marked deck: 'list' shows only with the list. Any other block shows always (her count line).
//   look.groups: her groups are tiles first, with how many are kept in each; a tile opens that group's cards, and its
//   last card returns to the tiles. Without groups, the last card opens the list.
//   look.keep, look.pass: the session's own words for the two buttons ("I’ve done this", "Not yet"); a card already
//   kept is then marked in the words of look.keep.
// A card already kept says Kept, and its second button is then "Take it out". Undo takes back its own card only.
// Where they are in the cards is not saved: the list is.
import { el, fill, holds } from '../dom.mjs';
import { blockSyncer } from '../screens/sync.mjs';
import { asList } from '../kinds-base.mjs';

const SWIPE = 60;        // how far a finger must travel, in pixels, to count as a swipe
const SAME_TAP = 300;    // a second tap this soon after a card changed is the same tap
const HAND = 5;          // the most cards the hand shows
const isList = (b) => (b.kind === 'chips' || b.kind === 'picks') && !b.single && Array.isArray(b.options);

export function drawDeck(doc, first, io) {
  const top = el(doc, 'div', { class: 'jr-stack' });
  // a tap in the first moment after a card was decided is that same tap: the last card puts her list under the finger
  const answer = (key, value, where) => { if (io.now() - changedAt < SAME_TAP) return; if (where === undefined) io.answer(key, value); else io.answer(key, value, where); };
  const syncer = blockSyncer(doc, top, { answer, hooks: io.hooks, now: io.now, fallback: io.fallback });
  const context = el(doc, 'p', { class: 'jr-deck-context' });
  const inGroup = el(doc, 'p', { class: 'jr-deck-in' });
  const name = el(doc, 'p', { class: 'jr-deck-name' });
  const means = el(doc, 'p', { class: 'jr-deck-means' });
  const at = el(doc, 'p', { class: 'jr-deck-at' });
  const keptMark = el(doc, 'p', { class: 'jr-deck-kept' });
  const card = el(doc, 'div', { class: 'jr-deck-card', attrs: { 'aria-live': 'polite' } }, inGroup, name, means, keptMark, at);
  const button = (cls, label, onClick) => el(doc, 'button', { class: cls, attrs: { type: 'button' }, on: { click: onClick } }, label);
  const keepButton = button('jr-deck-keep', '', () => decide(true));
  const noButton = button('jr-deck-no', '', () => decide(false));
  const undoButton = button('jr-link', 'Undo', undo);
  const groupsButton = button('jr-link', 'See the groups', () => { mode = 'groups'; draw(); });
  const listButton = button('jr-link', 'See all as a list', () => { mode = mode === 'list' ? back() : 'list'; draw(); });
  const stage = el(doc, 'div', { class: 'jr-deck-stage' }, context, card, el(doc, 'div', { class: 'jr-deck-buttons' }, noButton, keepButton));
  const tiles = el(doc, 'div', { class: 'jr-deck-groups', attrs: { role: 'group', 'aria-label': 'Groups' } });
  const hand = el(doc, 'div', { class: 'jr-hand', attrs: { 'aria-hidden': 'true' } });
  const node = el(doc, 'div', { class: 'jr-act-deck' }, top, stage, tiles, el(doc, 'div', { class: 'jr-row' }, undoButton, groupsButton, listButton), hand);

  let view = first, lists = [], mode = 'cards', group = 0, index = 0, changedAt = -Infinity;
  const undone = [];   // [{ group, index, key, option, change }] the cards decided, newest last

  const words = () => { const l = view.look || {}; return { keep: l.keep || 'Keep', pass: l.pass || 'Not me', kept: l.keep || 'Kept' }; };
  const titleOf = (b) => b.summary || b.label || b.heading || '';
  const grouped = () => Boolean(view.look && view.look.groups) && lists.length > 1;
  const back = () => (grouped() ? 'groups' : 'cards');
  // the cards being gone through: one group's, or every list's in order
  function run() {
    const from = grouped() ? [lists[group]].filter(Boolean) : lists;
    return from.flatMap((l) => l.block.options.map((option) => ({ option, list: l })));
  }
  function read(next) {
    view = next;
    let saying = '';
    lists = [];
    for (const b of view.blocks) {
      if (b.deck === 'context') saying = b.text || '';
      else if (isList(b)) lists.push({ block: b, context: saying });
    }
    if (group >= lists.length) group = 0;
    index = Math.max(0, Math.min(index, run().length - 1));   // a list that became shorter
  }

  // The card is decided. A swipe left on a card already kept only moves on: taking a value out needs its button.
  function decide(keep, swipe = false) {
    const cards = run(), now = io.now();
    if (mode !== 'cards' || index >= cards.length || now - changedAt < SAME_TAP) return;
    changedAt = now;
    const { option, list } = cards[index], had = asList(list.block.value), has = had.includes(option);
    const change = keep === has || (swipe && has) ? null : keep ? 'added' : 'removed';
    undone.push({ group, index, key: list.block.key, option, change });
    index += 1;
    if (index >= cards.length) { mode = grouped() ? 'groups' : 'list'; index = 0; }
    draw();
    if (change) io.answer(list.block.key, keep ? [...had, option] : had.filter((v) => v !== option));
  }
  // Undo takes back its own card only: what was picked in the list meanwhile stays.
  function undo() {
    const last = undone.pop();
    if (!last) return;
    changedAt = io.now();
    group = last.group; index = last.index; mode = 'cards';
    const list = lists.find((l) => l.block.key === last.key), now = list ? asList(list.block.value) : [];
    draw();
    if (last.change === 'added' && now.includes(last.option)) io.answer(last.key, now.filter((v) => v !== last.option));
    if (last.change === 'removed' && !now.includes(last.option)) io.answer(last.key, [...now, last.option]);
  }
  // A swipe. A mouse or a pen: pointer events. A finger: touch events, which the browser still sends while it decides
  // whether the page is being scrolled (it would cancel a pointer). Mostly sideways, or it is a scroll and not a swipe.
  let downAt = null;
  const swiped = (dx, dy) => { if (Math.abs(dx) >= SWIPE && Math.abs(dx) > 2 * Math.abs(dy)) decide(dx > 0, true); };
  const point = (e) => { const t = e.changedTouches && e.changedTouches[0] ? e.changedTouches[0] : e; return { x: t.clientX, y: t.clientY || 0 }; };
  const down = (e) => { downAt = point(e); };
  const up = (e) => { if (!downAt) return; const from = downAt, to = point(e); downAt = null; swiped(to.x - from.x, to.y - from.y); };
  card.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'touch') down(e); });
  card.addEventListener('pointerup', (e) => { if (e.pointerType !== 'touch') up(e); });
  card.addEventListener('touchstart', down, { passive: true });
  card.addEventListener('touchend', up);

  const tileOf = new Map();
  function tile(n) {
    if (!tileOf.has(n)) tileOf.set(n, button('jr-deck-group', '', () => { group = n; index = 0; mode = 'cards'; draw(); }));
    return tileOf.get(n);
  }

  function draw() {
    const cards = mode === 'cards' ? run() : [];
    if (mode === 'cards' && !cards.length) mode = lists.length ? back() === 'groups' ? 'groups' : 'list' : 'list';
    const inCards = mode === 'cards', inList = mode === 'list', inGroups = mode === 'groups';
    syncer.sync(view.blocks.filter((b) => (inList ? true : !isList(b) && !b.deck)), false);
    stage.hidden = !inCards;
    if (inCards) {
      const { option, list } = cards[Math.min(index, cards.length - 1)];
      const desc = list.block.desc && Object.hasOwn(list.block.desc, option) ? list.block.desc[option] : '';
      context.textContent = list.context; context.hidden = !list.context;
      inGroup.textContent = grouped() ? titleOf(list.block) : ''; inGroup.hidden = !inGroup.textContent;
      name.textContent = option;
      means.textContent = desc; means.hidden = !desc;
      at.textContent = (index + 1) + ' of ' + cards.length;
      const kept = asList(list.block.value).includes(option);
      if (kept) card.setAttribute('data-kept', '1'); else card.removeAttribute('data-kept');
      keptMark.hidden = !kept;
      const w = words(), no = kept ? 'Take it out' : w.pass;
      if (noButton.textContent !== no) noButton.textContent = no;
      if (keepButton.textContent !== w.keep) keepButton.textContent = w.keep;
      if (keptMark.textContent !== w.kept) keptMark.textContent = w.kept;
    }
    tiles.hidden = !inGroups;
    if (inGroups) {
      lists.forEach((l, n) => {
        const kept = l.block.options.filter((o) => asList(l.block.value).includes(o)).length;
        const label = titleOf(l.block) + (kept ? ' (' + kept + ')' : '');
        if (tile(n).textContent !== label) tile(n).textContent = label;
      });
      if (tiles.childNodes.length !== lists.length) fill(doc, tiles, lists.map((l, n) => tile(n)));
    }
    undoButton.disabled = !undone.length;
    groupsButton.hidden = !(inCards && grouped());
    listButton.textContent = inList ? 'One at a time' : 'See all as a list';
    const mine = lists.flatMap((l) => l.block.options);
    const kept = [...new Set(lists.flatMap((l) => asList(l.block.value)))].filter((v) => mine.includes(v));
    fill(doc, hand, kept.slice(-HAND).map((v) => el(doc, 'span', { text: v })));
    hand.hidden = inList || !kept.length;
    // focus is never left on a control that has gone (hidden, or Undo with nothing to undo)
    const active = doc.activeElement;
    const gone = active && holds(node, active) && (active.hidden || active.disabled || (stage.hidden && holds(stage, active)) || (tiles.hidden && holds(tiles, active)));
    if (gone) (inCards ? keepButton : inGroups ? tile(group) : listButton).focus();
  }

  read(first);
  mode = back();
  syncer.sync([], true);
  draw();
  return { node, update(next) { read(next); draw(); } };
}
