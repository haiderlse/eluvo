// The drawings (plan 5): one object per session that the person's answers change. A screen's look names one:
//   { art: 'compass', centre }                     Purpose: the reason that matters most sits at its centre
//   { art: 'runway', date, goal, first }           Goals: from today to the date, the goal above, the first step on it
//   { art: 'cards' }                               Values: a hand of cards (the opening clip)
//   { art: 'plane', at }                           Interview Ready: how far the answer has flown, 0 to 4
//   { art: 'ladder', rungs }                       Confidence Builder: a rung for each of theirs
//   { art: 'voice', who, beside }                  Stretches: the character of a voice (its key); beside: 'ld' puts the Leader next to it
// A drawing is decoration (aria-hidden): whatever it shows is also said on the screen itself.
//   drawArt(doc, look) -> { node, update(look) }, or null for no drawing.
import { el, fill, svg } from '../dom.mjs';
import { character } from './characters.mjs';
import { guideFull } from '../guide.mjs';

function compass(doc) {
  const ticks = Array.from({ length: 8 }, (_, i) => svg(doc, 'line', { x1: 60, y1: 8, x2: 60, y2: i % 2 ? 14 : 18, transform: 'rotate(' + i * 45 + ' 60 60)' }));
  const dial = svg(doc, 'svg', { viewBox: '0 0 120 120', class: 'jr-compass-dial', focusable: 'false' },
    svg(doc, 'circle', { cx: 60, cy: 60, r: 54, class: 'jr-compass-ring' }), svg(doc, 'g', { class: 'jr-compass-ticks' }, ticks),
    svg(doc, 'g', { class: 'jr-compass-needle' }, svg(doc, 'path', { d: 'M60 14 L68 60 L60 106 L52 60 Z' }), svg(doc, 'path', { d: 'M60 14 L68 60 L52 60 Z', class: 'jr-compass-north' })));
  const centre = el(doc, 'p', { class: 'jr-compass-centre' });
  const node = el(doc, 'div', { class: 'jr-art jr-compass', attrs: { 'aria-hidden': 'true' } }, dial, centre);
  function update(look) {
    const words = typeof look.centre === 'string' ? look.centre : '';
    if (centre.shown === words) return;
    centre.shown = words;
    fill(doc, centre, words ? el(doc, 'span', { class: 'jr-mark', text: words }) : null);
    if (words) node.setAttribute('data-set', '1'); else node.removeAttribute('data-set');
  }
  return { node, update };
}

const footprint = (doc) => svg(doc, 'svg', { viewBox: '0 0 24 24', class: 'jr-runway-foot', focusable: 'false' },
  svg(doc, 'path', { d: 'M9 3c2.5 0 4 2.6 4 6.2 0 2.6-.9 4.8-.9 6.6 0 1.5-1.2 2.7-2.9 2.7s-3-1.2-3-2.7c0-1.9-1.2-3.7-1.2-6.6C5 5.6 6.5 3 9 3z' }),
  svg(doc, 'circle', { cx: 17.5, cy: 17.5, r: 3 }));

function runway(doc) {
  const goal = el(doc, 'p', { class: 'jr-runway-goal' });
  const step = el(doc, 'span', { class: 'jr-runway-step' });
  const from = el(doc, 'span', { text: 'Today' }), to = el(doc, 'span', { class: 'jr-runway-date' });
  const node = el(doc, 'div', { class: 'jr-art jr-runway', attrs: { 'aria-hidden': 'true' } },
    goal, el(doc, 'div', { class: 'jr-runway-line' }, footprint(doc), step), el(doc, 'div', { class: 'jr-runway-ends' }, from, to));
  function update(look) {
    const words = (v) => (typeof v === 'string' ? v.trim() : '');
    if (to.textContent !== words(look.date)) to.textContent = words(look.date);
    if (goal.shown !== words(look.goal)) {
      goal.shown = words(look.goal);
      fill(doc, goal, goal.shown ? el(doc, 'span', { class: 'jr-mark', text: goal.shown }) : null);
      goal.hidden = !goal.shown;
    }
    if (step.textContent !== words(look.first)) step.textContent = words(look.first);
    step.hidden = !words(look.first);
    if (words(look.first)) node.setAttribute('data-step', '1'); else node.removeAttribute('data-step');
  }
  return { node, update };
}

function cards(doc) {
  const node = el(doc, 'div', { class: 'jr-art jr-fan', attrs: { 'aria-hidden': 'true' } }, el(doc, 'i'), el(doc, 'i'), el(doc, 'i'));
  return { node, update() {} };
}

// Stretches: the character of their voice, and the Leader beside it where the screen is about who leads.
function voice(doc) {
  const node = el(doc, 'div', { class: 'jr-art jr-voice', attrs: { 'aria-hidden': 'true' } });
  let drawn = null;
  function update(look) {
    const who = typeof look.who === 'string' ? look.who : '', beside = typeof look.beside === 'string' ? look.beside : '';
    if (who + '/' + beside === drawn) return;
    drawn = who + '/' + beside;
    node.setAttribute('data-who', who);
    const first = character(doc, who);
    fill(doc, node, first, first && beside ? character(doc, beside) : null);
  }
  return { node, update };
}

// Eluvo's guide, the owner's kangaroo, whole
const guide = (doc) => ({ node: guideFull(doc), update() {} });

const ART = { compass, runway, cards, plane, ladder, voice, guide };

// Interview Ready: the answer as a flight. Why takes off, What cruises, Where comes in, the closing line lands (her
// "Land the plane", trial line 1309). `at` is how far it has come, 0 to 4; journey.css places the plane for each.
function plane(doc) {
  const dot = (cx, cy, n, label, word) => [svg(doc, 'circle', { cx, cy, r: 15, class: 'jr-plane-dot', 'data-n': n }), svg(doc, 'text', { x: cx, y: cy + 4, 'text-anchor': 'middle', class: 'jr-plane-label', 'data-n': n }, label),
    svg(doc, 'text', { x: cx, y: cy + 32, 'text-anchor': 'middle', class: 'jr-plane-word' }, word)];
  const sky = svg(doc, 'svg', { viewBox: '0 0 390 200', focusable: 'false' },
    svg(doc, 'rect', { x: 0, y: 166, width: 390, height: 34, class: 'jr-plane-ground' }), svg(doc, 'rect', { x: 300, y: 160, width: 84, height: 8, rx: 2, class: 'jr-plane-strip' }),
    svg(doc, 'path', { d: 'M30 150 C 90 150, 110 60, 190 52 S 280 70, 352 150', class: 'jr-plane-path' }),
    dot(70, 150, 1, 'Why', 'Take off'), dot(190, 52, 2, 'What', 'Cruise'), dot(300, 112, 3, 'Where', 'Landing'),
    svg(doc, 'g', { class: 'jr-plane-craft' }, svg(doc, 'path', { d: 'M-14 4 L10 4 L16 0 L10 -4 L-2 -4 L-8 -12 L-12 -12 L-9 -4 L-14 -4 Z' })));
  const node = el(doc, 'div', { class: 'jr-art jr-plane', attrs: { 'aria-hidden': 'true', 'data-at': '0' } }, sky);
  return { node, update(look) { node.setAttribute('data-at', String(Number.isInteger(look.at) ? Math.max(0, Math.min(4, look.at)) : 0)); } };
}

// Confidence Builder: a ladder with a rung for each of theirs, the first at the bottom.
function ladder(doc) {
  const node = el(doc, 'div', { class: 'jr-art jr-ladder', attrs: { 'aria-hidden': 'true' } });
  let drawn = -1;
  function update(look) {
    const n = Number.isInteger(look.rungs) ? Math.max(0, Math.min(8, look.rungs)) : 0;
    if (n === drawn) return;
    drawn = n;
    fill(doc, node, Array.from({ length: n }, (_, i) => el(doc, 'i', { class: 'jr-ladder-rung' }, String(n - i))));
  }
  return { node, update };
}

export function drawArt(doc, look) {
  const make = look && typeof look.art === 'string' && Object.hasOwn(ART, look.art) ? ART[look.art] : null;
  if (!make) return null;
  const art = make(doc);
  art.update(look);
  return { node: art.node, update(next) { if (next && next.art === look.art) art.update(next); } };
}
