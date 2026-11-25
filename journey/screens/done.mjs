// An area is finished: it is lit up, her closing lines, the keep card to copy, the way on to the next foundation, and
// a way to go through it again.
//   actions.copy(text) · actions.download(fileName, text) · actions.restart()
//   actions.next: { id, name } of the next foundation not yet done, or null
import { el } from '../dom.mjs';

const LOOK = { sentence: 'jr-sentence', strong: 'jr-strong' };

export function drawDone(doc, def, area, ctx, actions) {
  const keep = def.keep(area.answers, ctx).filter((k) => k.text);
  const copyText = keep.map((k) => k.text).join('\n');
  const next = actions.next;
  return el(doc, 'div', { class: 'jr-page' },
    el(doc, 'div', { class: 'jr-donehead' },
      el(doc, 'span', { class: 'jr-lit', attrs: { 'aria-hidden': 'true' } }, '✓'),
      el(doc, 'div', { class: 'jr-stack' },
        el(doc, 'p', { class: 'jr-eyebrow', text: def.title + ' is lit up' }),
        el(doc, 'h1', { class: 'jr-title', attrs: { tabindex: -1 }, text: def.doneTitle ? def.doneTitle(area.answers, ctx) : 'Nice work, ' + ctx.name + '.' }))),
    def.doneLine ? el(doc, 'p', { class: 'jr-lede', text: def.doneLine(area.answers, ctx) }) : null,
    keep.length ? el(doc, 'div', { class: 'jr-card' },
      el(doc, 'p', { class: 'jr-eyebrow', text: 'Your keep card' }),
      keep.map((k) => el(doc, 'p', { class: LOOK[k.kind] || 'jr-small', text: k.text })),
      el(doc, 'div', { class: 'jr-row' },
        el(doc, 'button', { class: 'jr-add', attrs: { type: 'button' }, on: { click: () => actions.copy(copyText) } }, 'Copy'),
        el(doc, 'button', { class: 'jr-add', attrs: { type: 'button' }, on: { click: () => { if (actions.download) actions.download('Eluvo-' + def.title.replaceAll(' ', '-') + '.txt', copyText + '\n'); } } }, 'Download'))) : null,
    el(doc, 'div', { class: 'jr-row' },
      next ? el(doc, 'a', { class: 'app-btn app-btn-plum', attrs: { href: '#/' + next.id } }, 'Next: ' + next.name) : null,
      el(doc, 'a', { class: next ? 'app-btn app-btn-line' : 'app-btn app-btn-plum', attrs: { href: '#/' } }, 'Back to my map'),
      el(doc, 'button', { class: 'jr-link', attrs: { type: 'button' }, on: { click: () => actions.restart() } }, 'Go through it again')));
}
