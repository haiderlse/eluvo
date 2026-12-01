// The drawings (plan 5): one object per session that the person's answers change. A screen's look names one:
//   { art: 'compass', centre }                     Purpose: the reason that matters most sits at its centre
//   { art: 'runway', date, goal, first }           Goals: from today to the date, the goal above, the first step on it
//   { art: 'cards' }                               Values: a hand of cards (the opening clip)
// A drawing is decoration (aria-hidden): whatever it shows is also said on the screen itself.
//   drawArt(doc, look) -> { node, update(look) }, or null for no drawing.
import { el, fill, svg } from '../dom.mjs';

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

const ART = { compass, runway, cards };

export function drawArt(doc, look) {
  const make = look && typeof look.art === 'string' && Object.hasOwn(ART, look.art) ? ART[look.art] : null;
  if (!make) return null;
  const art = make(doc);
  art.update(look);
  return { node: art.node, update(next) { if (next && next.art === look.art) art.update(next); } };
}
