// The three seats (the sessions design, section 9: "Reveal: a podium; move any up or down; her pick-lists become
// buttons"). Her three pick-lists (select blocks, one per place) are three numbered seats, the first the largest, each
// with what the value means (look.means); the rest of the shortlist waits below. A tap picks one up; a tap on another
// swaps the two. A swap between two seats is two answers, worked out before the first is sent, so no value is ever
// left in two places once both are in. Focus stays on the seat or the value tapped.
import { el, fill } from '../dom.mjs';
import { blockSyncer } from '../screens/sync.mjs';

export const SWAP_LINE = 'Tap one, then tap another to swap them.';
const isSeat = (b) => b.kind === 'select' && Number.isInteger(b.at);

export function drawSeats(doc, first, io) {
  const head = el(doc, 'div', { class: 'jr-stack' });
  const syncer = blockSyncer(doc, head, { answer: io.answer, hooks: io.hooks, now: io.now, fallback: io.fallback });
  const row = el(doc, 'div', { class: 'jr-seats', attrs: { role: 'group', 'aria-label': 'Your top three' } });
  const bench = el(doc, 'div', { class: 'jr-bench', attrs: { role: 'group', 'aria-label': 'The rest of your shortlist' } });
  let view = first, held = null;   // held: { seat: n } or { value }, the one picked up

  const blocks = () => view.blocks.filter(isSeat);
  const meansOf = (v) => (view.look && view.look.means && Object.hasOwn(view.look.means, v) ? view.look.means[v] : '');
  const same = (a, b) => Boolean(a && b) && a.seat === b.seat && a.value === b.value;

  function tap(next) {
    if (!held) { held = next; draw(); return; }
    const from = held, seats = blocks();
    held = null;
    if (same(from, next)) { draw(); return; }
    const sends = [];
    if (from.seat !== undefined && next.seat !== undefined) {
      const a = seats[from.seat], b = seats[next.seat];
      sends.push([b.key, a.value, b.at], [a.key, b.value, a.at]);
    } else if (from.seat !== undefined || next.seat !== undefined) {
      const seat = seats[from.seat !== undefined ? from.seat : next.seat], value = from.seat !== undefined ? next.value : from.value;
      sends.push([seat.key, value, seat.at]);
    }
    draw();
    for (const [key, value, at] of sends) io.answer(key, value, at);
  }

  function draw() {
    const seats = blocks(), seated = seats.map((b) => b.value);
    // the buttons are drawn again: note which one had focus, by its place or its value, to put focus back
    const active = doc.activeElement, seatHad = Array.from(row.childNodes).indexOf(active), benchHad = Array.from(bench.childNodes).includes(active) ? active.textContent : null;
    fill(doc, row, seats.map((b, n) => {
      const means = meansOf(b.value);
      return el(doc, 'button', { class: n === 0 ? 'jr-seat jr-seat-first' : 'jr-seat', attrs: { type: 'button', 'aria-pressed': String(Boolean(held && held.seat === n)),
        'aria-label': (n + 1) + '. ' + (b.value || '') + (means ? ': ' + means : '') }, on: { click: () => tap({ seat: n }) } },
      el(doc, 'span', { class: 'jr-seat-n', text: String(n + 1) }), el(doc, 'span', { class: 'jr-seat-name', text: b.value || '' }),
      means ? el(doc, 'small', { class: 'jr-seat-means', text: means }) : null);
    }));
    const rest = seats.length ? seats[0].options.filter((v) => !seated.includes(v)) : [];
    fill(doc, bench, rest.map((v) => el(doc, 'button', { class: 'jr-bench-one', attrs: { type: 'button', 'aria-pressed': String(Boolean(held && held.value === v)) }, on: { click: () => tap({ value: v }) } }, v)));
    bench.hidden = !rest.length;
    if (seatHad >= 0 && row.childNodes[seatHad]) row.childNodes[seatHad].focus();
    else if (benchHad !== null) {
      const to = Array.from(bench.childNodes).find((b) => b.textContent === benchHad) || row.childNodes[seated.indexOf(benchHad)] || row.childNodes[0];
      if (to) to.focus();
    }
  }

  function sync(next, firstTime) {
    view = next;
    syncer.sync(view.blocks.filter((b) => !isSeat(b)), firstTime);
    draw();
  }
  sync(first, true);
  return { node: el(doc, 'div', { class: 'jr-act-seats' }, head, el(doc, 'p', { class: 'jr-small', text: SWAP_LINE }), row, bench), update(next) { sync(next, false); } };
}
