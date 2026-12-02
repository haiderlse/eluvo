// Screens shown one at a time (plan 7): the resume a section to a screen, the check-in, the monthly review. Every
// screen is built once and only hidden, so a box being typed in is never replaced.
//   pages(doc, [{ title, node }], { start, end, now, onShow }) -> { node, at(), show(n) }
//     title    the screen's heading (focus goes to it on a move); with none, focus goes to the screen
//     end      what stands in Next's place on the last screen (Save, the closing buttons)
//     now()    the time of a tap: a second tap straight after a move is the same tap, and moves nothing
//     onShow   told the screen now showing, after each move
//   same() is true straight after a move: what a screen's own buttons ask before they act, so the second half of a
//   double tap on Next does not press what has taken its place (Save, Download, Plan next month)
import { el } from '../dom.mjs';
import { button } from '../kinds-base.mjs';

const SAME_TAP = 300;

export function pages(doc, screens, opts = {}) {
  const last = screens.length - 1, clamp = (n) => Math.max(0, Math.min(last, Number.isInteger(n) ? n : 0));
  let at = clamp(opts.start), movedAt = -Infinity;
  const segs = el(doc, 'div', { class: 'jr-segs', attrs: { role: 'img' } }, screens.map(() => el(doc, 'i')));
  const titles = screens.map((s) => (s.title ? el(doc, 'h2', { class: 'jr-rm-h', attrs: { tabindex: -1 }, text: s.title }) : null));
  const wraps = screens.map((s, i) => el(doc, 'div', { class: 'jr-stack jr-rm-screen', attrs: { tabindex: -1 } }, titles[i], s.node));
  const clock = () => (typeof opts.now === 'function' ? opts.now() : null);
  const same = () => { const t = clock(); return t != null && t - movedAt < SAME_TAP; };
  const move = (by) => {
    if (same()) return;
    if (clock() != null) movedAt = clock();
    show(at + by, true);
    if (opts.onShow) opts.onShow(at);
  };
  const back = button(doc, 'jr-link', 'Back', () => move(-1)), next = button(doc, 'app-btn app-btn-plum jr-rm-next', 'Next', () => move(1));
  const end = el(doc, 'div', { class: 'jr-rm-end' }, opts.end || null);

  function show(n, focus) {
    at = clamp(n);
    wraps.forEach((w, i) => { w.hidden = i !== at; });
    Array.from(segs.childNodes).forEach((seg, i) => { seg.className = i < at ? 'jr-seg-done' : i === at ? 'jr-seg-now' : ''; });
    segs.setAttribute('aria-label', 'Part ' + (at + 1) + ' of ' + screens.length);
    back.hidden = at === 0;
    next.hidden = at === last;
    end.hidden = at !== last || !opts.end;
    if (!focus) return;
    // with no title, the screen itself: focus in its box would bring a phone's keyboard up at every Next
    const to = titles[at] || wraps[at];
    if (to && typeof to.focus === 'function') to.focus();
  }
  show(at, false);
  return { node: el(doc, 'div', { class: 'jr-stack jr-rm-pages' }, segs, wraps, el(doc, 'div', { class: 'jr-rm-foot' }, back, next, end)), at: () => at, show: (n) => show(n, false), same };
}
