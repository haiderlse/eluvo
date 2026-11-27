// Their sentence in a card, their words highlighted (the sessions design, section 8): on the build screen, live as they
// write it, and on the screen after it, where she asks "Read it back. Is it yours?". The screen's sentence block and
// her label just before it make the card.
//   sentenceCard(doc) -> { node, sync(blocks) -> the blocks the card did not take }
import { el, fill } from '../dom.mjs';

export function sentenceCard(doc) {
  const heading = el(doc, 'p', { class: 'jr-small' });
  const line = el(doc, 'p', { class: 'jr-sentence', attrs: { 'aria-live': 'polite' } });
  const node = el(doc, 'div', { class: 'jr-build-preview' }, heading, line);
  function sync(blocks) {
    const at = blocks.findIndex((b) => b.kind === 'sentence');
    const sentence = at >= 0 ? blocks[at] : null;
    const label = at > 0 && blocks[at - 1].kind === 'label' ? blocks[at - 1] : null;
    heading.textContent = label ? label.text : '';
    heading.hidden = !label;
    const words = sentence ? sentence.text || '' : '';
    if (line.shown !== words) {
      line.shown = words;
      fill(doc, line, words ? el(doc, 'span', { class: 'jr-mark', text: words }) : el(doc, 'span', { class: 'jr-build-empty', text: sentence ? sentence.empty || '' : '' }));
    }
    return blocks.filter((b) => b !== sentence && b !== label);
  }
  return { node, sync };
}
