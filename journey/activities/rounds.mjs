// One at a time (the sessions design, section 8: the card deck with three answers, and the scene): her rows that each
// take one answer (how confident with each skill, the energy check, the six moments) shown one row to a screenful. An
// answer moves on to the next row; Previous goes back one; after the last row, or by "See all as a list", every row
// shows as the step screen draws them, and "One at a time" returns. What is kept is her answers, row by row, unchanged.
//   A row is a chips block that takes one answer. Any other block on the screen (her note, a link) stays in view.
// Where they are in the rows is not saved: coming back, they start at the first row with no answer.
import { el } from '../dom.mjs';
import { blockSyncer } from '../screens/sync.mjs';

const SAME_TAP = 300;   // a second tap this soon after the row changed is the same tap
const isRow = (b) => (b.kind === 'chips' && b.single === true && Array.isArray(b.options)) || (b.kind === 'scale' && b.at !== undefined);   // or one of several 1 to 10s (her confidence check)
const idOf = (b) => b.id || b.key + ':' + (b.at === undefined ? '' : b.at);
const answered = (b) => b.value !== undefined && b.value !== null && b.value !== '';

export function drawRounds(doc, first, io) {
  const body = el(doc, 'div', { class: 'jr-stack' });
  const at = el(doc, 'p', { class: 'jr-deck-at', attrs: { 'aria-live': 'polite' } });
  let view = first, rows = [], index = 0, mode = 'one', changedAt = -Infinity, waiting = null;

  // the answer goes on as it is; a tap in the first moment of a new row is the tap that answered the row before
  function answer(key, value, where) {
    if (io.now() - changedAt < SAME_TAP) return;   // in her list too: the last row's answer puts the list under the finger
    if (mode === 'one') waiting = rows[index] ? idOf(rows[index]) : null;
    if (where === undefined) io.answer(key, value); else io.answer(key, value, where);
  }
  const syncer = blockSyncer(doc, body, { answer, hooks: io.hooks, now: io.now, fallback: io.fallback });
  const button = (label, onClick) => el(doc, 'button', { class: 'jr-link', attrs: { type: 'button' }, on: { click: onClick } }, label);
  const previous = button('Previous', () => { if (mode === 'one' && index > 0 && io.now() - changedAt >= SAME_TAP) { changedAt = io.now(); index -= 1; draw(false); } });
  const list = button('See all as a list', () => { if (mode === 'list') { mode = 'one'; index = Math.max(0, rows.findIndex((r) => !answered(r))); } else mode = 'list'; draw(false); });
  const node = el(doc, 'div', { class: 'jr-act-rounds' }, at, body, el(doc, 'div', { class: 'jr-row' }, previous, list));

  function read(next) {
    view = next;
    rows = view.blocks.filter(isRow);
    // the row just answered gives way to the next one, or to her list after the last
    if (waiting !== null && mode === 'one' && rows[index] && idOf(rows[index]) === waiting && answered(rows[index])) {
      changedAt = io.now();
      if (index + 1 < rows.length) index += 1; else mode = 'list';
    }
    waiting = null;
    index = Math.max(0, Math.min(index, rows.length - 1));
    if (!rows.length) mode = 'list';
  }
  function draw(firstTime) {
    const one = mode === 'one';
    syncer.sync(view.blocks.filter((b) => !one || !isRow(b) || b === rows[index]), firstTime);
    at.textContent = one ? (index + 1) + ' of ' + rows.length : '';
    at.hidden = !one;
    previous.hidden = !one;
    previous.disabled = index === 0;
    list.hidden = !rows.length;
    list.textContent = one ? 'See all as a list' : 'One at a time';
    if (doc.activeElement === previous && (previous.hidden || previous.disabled)) list.focus();
  }

  read(first);
  const open = rows.findIndex((r) => !answered(r));
  if (rows.length && open < 0) mode = 'list'; else index = Math.max(0, open);
  draw(true);
  return { node, update(next) { read(next); draw(false); } };
}
