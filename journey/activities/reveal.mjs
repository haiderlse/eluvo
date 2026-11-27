// The reveal (the sessions design, section 8): the app shows what it noticed from earlier answers, as her "Here’s what
// I’m noticing" does. Her lines: the greeting as the lede, what she noticed in a card with their words highlighted (only
// when she noticed something), and her question; then her answers, drawn large as in Pick one. The card rises in once.
import { el, fill } from '../dom.mjs';
import { blockSyncer } from '../screens/sync.mjs';

export function drawReveal(doc, first, io) {
  const title = el(doc, 'h1', { class: 'jr-title', attrs: { tabindex: -1 } });
  const greet = el(doc, 'p', { class: 'jr-lede' });
  const card = el(doc, 'div');
  const question = el(doc, 'p', { class: 'jr-q' });
  const answers = el(doc, 'div', { class: 'jr-act-one' });
  const syncer = blockSyncer(doc, answers, { answer: io.answer, hooks: io.hooks, now: io.now, fallback: () => title });

  function lines(view) {
    const say = view.say;
    title.textContent = view.title;
    greet.textContent = say[0] || '';
    question.textContent = say.length > 1 ? say[say.length - 1] : '';
    const noticed = say.length > 2 ? say.slice(1, -1).join(' ') : '';
    if (card.shown !== noticed) {
      card.shown = noticed;
      fill(doc, card, noticed ? el(doc, 'div', { class: 'jr-reveal' }, el(doc, 'p', null, el(doc, 'span', { class: 'jr-mark', text: noticed }))) : null);
    }
  }

  lines(first);
  syncer.sync(first.blocks, true);
  return {
    node: el(doc, 'div', { class: 'jr-act-reveal' }, title, greet, card, question, answers),
    update(next) { lines(next); syncer.sync(next.blocks, false); },
  };
}
