// Four kinds of block for Interview Ready and Confidence Builder (plan 8): cards to read, bars, a minute to say an
// answer out loud in, and slow breathing. Each is (doc, block, onAnswer, hooks) -> { node, update(block) }, as in
// journey/kinds.mjs. None of them takes an answer.
//   hooks.every(fn, ms) -> stop()    a clock, for the tests; the page's own otherwise
import { el, fill } from './dom.mjs';
import { button } from './kinds-base.mjs';
import { icon } from './icons.mjs';

const clock = (hooks) => (hooks && typeof hooks.every === 'function' ? hooks.every : (fn, ms) => { const id = setInterval(fn, ms); return () => clearInterval(id); });

// cards: { heading, items: [{ title, text, more: [[lead, text]] }] }. Her tables and her lists of things to know, a card each.
function cards(doc, first) {
  const node = el(doc, 'div', { class: 'jr-stack jr-cards' });
  function draw(block) {
    fill(doc, node, block.heading ? el(doc, 'p', { class: 'jr-q', text: block.heading }) : null,
      (block.items || []).map((item) => el(doc, 'div', { class: 'jr-learn' }, item.icon ? icon(doc, item.icon) : null, item.title ? el(doc, 'b', { text: item.title }) : null, item.text ? el(doc, 'span', { text: item.text }) : null,
        (item.more || []).map(([lead, text]) => el(doc, 'p', { class: 'jr-small' }, el(doc, 'b', { text: lead + ': ' }), text)))));
  }
  let shown = JSON.stringify(first);
  draw(first);
  return { node, update(next) { const now = JSON.stringify(next); if (now !== shown) { shown = now; draw(next); } } };
}

const WIDTHS = ['jr-w0', 'jr-w1', 'jr-w2', 'jr-w3', 'jr-w4', 'jr-w5', 'jr-w6', 'jr-w7', 'jr-w8', 'jr-w9', 'jr-w10'];   // a bar's length, in tenths (journey.css)
// bars: { items: [[label, number]], most }. Each with its number, and a bar as long as the number is of `most`.
function bars(doc, first) {
  const node = el(doc, 'div', { class: 'jr-bars' });
  function draw(block) {
    const most = Number.isInteger(block.most) && block.most > 0 ? block.most : 10;
    fill(doc, node, (block.items || []).map(([label, n]) => {
      const tenths = Math.max(0, Math.min(10, Math.round(((Number(n) || 0) / most) * 10)));
      return el(doc, 'div', { class: 'jr-bar' }, el(doc, 'span', { text: label }), el(doc, 'i', { class: 'jr-bar-track', attrs: { 'aria-hidden': 'true' } }, el(doc, 'i', { class: 'jr-bar-fill ' + WIDTHS[tenths] })), el(doc, 'b', { text: String(n) }));
    }));
  }
  let shown = JSON.stringify(first.items);
  draw(first);
  return { node, update(next) { const now = JSON.stringify(next.items); if (now !== shown) { shown = now; draw(next); } } };
}

const LONGEST = 90;   // a minute and a half: the clock stops by itself
// timer: { start, stop, note }. Counts up from nothing each time it is started.
function timer(doc, first, onAnswer, hooks) {
  let secs = 0, halt = null, block = first;
  const time = el(doc, 'b', { class: 'jr-timer-time', attrs: { role: 'timer', 'aria-live': 'off' }, text: '0:00' });
  const show = () => { time.textContent = Math.floor(secs / 60) + ':' + String(secs % 60).padStart(2, '0'); };
  const toggle = button(doc, 'jr-add', first.start, () => (halt ? end() : begin()));
  function end() { if (halt) halt(); halt = null; toggle.textContent = block.start; }
  function begin() {
    secs = 0; show();
    toggle.textContent = block.stop;
    halt = clock(hooks)(() => { secs += 1; show(); if (secs >= LONGEST || node.isConnected === false) end(); }, 1000);
  }
  const node = el(doc, 'div', { class: 'jr-timer' }, time, first.note ? el(doc, 'span', { class: 'jr-small', text: first.note }) : null, toggle);
  return { node, update(next) { block = next; } };
}

const IN = 4, OUT = 6, TIMES = 3;   // her "Breathe in for four, out for six. Three times."
// breath: { start, stop, rest, into, out }. A ring that grows and shrinks, counting in her words.
function breath(doc, first, onAnswer, hooks) {
  let n = 0, halt = null, block = first;
  const ring = el(doc, 'div', { class: 'jr-breath', attrs: { 'aria-live': 'off' }, text: first.rest });
  const toggle = button(doc, 'jr-add', first.start, () => (halt ? end() : begin()));
  function show() {
    const at = n % (IN + OUT), inward = at < IN;
    ring.textContent = inward ? block.into + (at + 1) : block.out + (at - IN + 1);
    ring.className = 'jr-breath ' + (inward ? 'jr-breath-in' : 'jr-breath-out');
  }
  function end() { if (halt) halt(); halt = null; ring.textContent = block.rest; ring.className = 'jr-breath'; toggle.textContent = block.start; }
  function begin() {
    n = 0; show();
    toggle.textContent = block.stop;
    halt = clock(hooks)(() => { n += 1; if (n >= (IN + OUT) * TIMES || node.isConnected === false) end(); else show(); }, 1000);
  }
  const node = el(doc, 'div', { class: 'jr-breathing' }, ring, toggle);
  return { node, update(next) { block = next; } };
}

export const LEARN = { cards, bars, timer, breath };
