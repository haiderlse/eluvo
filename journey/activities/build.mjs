// Build it (the sessions design, section 8): a sentence whose parts they fill in, with the sentence first, live, in a
// card, their words highlighted; then her verbs to tap and her boxes; then "Help me word it". In this release the sheet
// holds her examples (her disclosure under the boxes); "Say it out loud" and AI drafts come with the server (section 15,
// steps 7 and 8).
//   The sentence block and the label just before it make the card (journey/activities/sentence-card.mjs); her details
//   block goes into the sheet; the rest is drawn by the block syncer, in her order, so a tapped verb fills its box and
//   puts focus in it as on the step screen.
import { el } from '../dom.mjs';
import { blockSyncer } from '../screens/sync.mjs';
import { openDrawer } from '../screens/drawer.mjs';
import { sentenceCard } from './sentence-card.mjs';

export function drawBuild(doc, first, io) {
  // the card only where the screen has a sentence, and the help only where it has her examples (Values and Goals use
  // Build it for boxes with ideas to tap)
  const card = first.blocks.some((b) => b.kind === 'sentence') ? sentenceCard(doc) : null;
  const preview = card ? card.node : null;
  const inputs = el(doc, 'div', { class: 'jr-stack' });
  const syncer = blockSyncer(doc, inputs, { answer: io.answer, hooks: io.hooks, now: io.now, fallback: io.fallback });
  const helpButton = first.blocks.some((b) => b.kind === 'details') ? el(doc, 'button', { class: 'jr-help', attrs: { type: 'button' }, on: { click: openHelp } }, 'Help me word it') : null;
  const node = el(doc, 'div', { class: 'jr-act-build' }, preview, inputs, helpButton);
  let view = first;

  function openHelp() {
    const examples = view.blocks.filter((b) => b.kind === 'details').flatMap((d) => [
      el(doc, 'h3', { text: d.summary }),
      el(doc, 'ul', null, String(d.text || '').split(' • ').filter(Boolean).map((t) => el(doc, 'li', { text: t }))),
    ]);
    openDrawer(doc, node, { title: 'Help me word it', body: el(doc, 'div', { class: 'jr-stack' }, examples) });
  }

  function sync(next, firstTime) {
    view = next;
    syncer.sync((card ? card.sync(next.blocks) : next.blocks).filter((b) => b.kind !== 'details'), firstTime);
  }

  sync(first, true);
  return { node, update(next) { sync(next, false); } };
}
