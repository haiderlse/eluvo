// Build it (the sessions design, section 8): a sentence whose parts they fill in, with the sentence first, live, in a
// card, their words highlighted; then her verbs to tap and her boxes; then "Help me word it". In this release the sheet
// holds her examples (her disclosure under the boxes); "Say it out loud" and AI drafts come with the server (section 15,
// steps 7 and 8).
//   The sentence block and the label just before it make the card; her details block goes into the sheet; the rest is
//   drawn by the block syncer, in her order, so a tapped verb fills its box and puts focus in it as on the step screen.
import { el, fill } from '../dom.mjs';
import { blockSyncer } from '../screens/sync.mjs';
import { openDrawer } from '../screens/drawer.mjs';

function parts(blocks) {
  const at = blocks.findIndex((b) => b.kind === 'sentence');
  const sentence = at >= 0 ? blocks[at] : null;
  const label = at > 0 && blocks[at - 1].kind === 'label' ? blocks[at - 1] : null;
  const help = blocks.filter((b) => b.kind === 'details');
  const rest = blocks.filter((b) => b !== sentence && b !== label && !help.includes(b));
  return { sentence, label, help, rest };
}

export function drawBuild(doc, first, io) {
  const heading = el(doc, 'p', { class: 'jr-small' });
  const line = el(doc, 'p', { class: 'jr-sentence', attrs: { 'aria-live': 'polite' } });
  const preview = el(doc, 'div', { class: 'jr-build-preview' }, heading, line);
  const inputs = el(doc, 'div', { class: 'jr-stack' });
  const syncer = blockSyncer(doc, inputs, { answer: io.answer, hooks: io.hooks, now: io.now, fallback: io.fallback });
  const helpButton = el(doc, 'button', { class: 'jr-help', attrs: { type: 'button' }, on: { click: openHelp } }, 'Help me word it');
  const node = el(doc, 'div', { class: 'jr-act-build' }, preview, inputs, helpButton);
  let view = first;

  function openHelp() {
    const examples = parts(view.blocks).help.flatMap((d) => [
      el(doc, 'h3', { text: d.summary }),
      el(doc, 'ul', null, String(d.text || '').split(' • ').filter(Boolean).map((t) => el(doc, 'li', { text: t }))),
    ]);
    openDrawer(doc, node, { title: 'Help me word it', body: el(doc, 'div', { class: 'jr-stack' }, examples) });
  }

  function sync(next, firstTime) {
    view = next;
    const { sentence, label, rest } = parts(next.blocks);
    heading.textContent = label ? label.text : '';
    heading.hidden = !label;
    const words = sentence ? sentence.text || '' : '';
    if (line.shown !== words) {
      line.shown = words;
      fill(doc, line, words ? el(doc, 'span', { class: 'jr-mark', text: words }) : el(doc, 'span', { class: 'jr-build-empty', text: sentence ? sentence.empty || '' : '' }));
    }
    syncer.sync(rest, firstTime);
  }

  sync(first, true);
  return { node, update(next) { sync(next, false); } };
}
