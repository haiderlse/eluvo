// An area is finished: it is lit up, her closing lines, and the keep card to copy or go through again.
//   actions.copy(text) · actions.restart()
import { el } from '../dom.mjs';

export function drawDone(doc, def, area, ctx, actions) {
  const keep = def.keep(area.answers).filter((k) => k.text);
  const copyText = keep.map((k) => k.text).join('\n');
  return el(doc, 'div', { class: 'jr-page' },
    el(doc, 'div', { class: 'jr-donehead' },
      el(doc, 'span', { class: 'jr-lit', attrs: { 'aria-hidden': 'true' } }, '✓'),
      el(doc, 'div', { class: 'jr-stack' },
        el(doc, 'p', { class: 'jr-eyebrow', text: def.title + ' is lit up' }),
        el(doc, 'h1', { class: 'jr-title', attrs: { tabindex: -1 }, text: def.doneTitle ? def.doneTitle(area.answers, ctx) : 'Nice work, ' + ctx.name + '.' }))),
    def.doneLine ? el(doc, 'p', { class: 'jr-lede', text: def.doneLine(area.answers) }) : null,
    keep.length ? el(doc, 'div', { class: 'jr-card' },
      el(doc, 'p', { class: 'jr-eyebrow', text: 'Your keep card' }),
      keep.map((k) => el(doc, 'p', { class: k.kind === 'sentence' ? 'jr-sentence' : 'jr-small', text: k.text })),
      el(doc, 'div', { class: 'jr-row' }, el(doc, 'button', { class: 'jr-add', attrs: { type: 'button' }, on: { click: () => actions.copy(copyText) } }, 'Copy'))) : null,
    el(doc, 'div', { class: 'jr-row' },
      el(doc, 'a', { class: 'app-btn app-btn-plum', attrs: { href: '#/' } }, 'Back to my map'),
      el(doc, 'button', { class: 'jr-link', attrs: { type: 'button' }, on: { click: () => actions.restart() } }, 'Go through it again')));
}
