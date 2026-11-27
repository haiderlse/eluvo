// One step of an area: where they are, the guide's lines, why it is asked, the inputs, and Back / Save and leave /
// Next. drawStep gives back the node, update(view) for the same step with newer answers, and focus().
// update() never rebuilds what is already there: a block that stays keeps its node (so focus and the caret stay), a
// block that no longer applies is taken out, and a new one is put in at its place.
//   actions.answer(key, value, at) · actions.jump(stepId) · actions.next() · actions.back() · actions.leave()
//   hooks: handed on to the blocks (journey/kinds.mjs): ai(task), stuck(text), support(), copy(text)
// A block is known by its id, or by its kind, key and at (journey/screens/sync.mjs keeps them in line with the view).
import { el, fill } from '../dom.mjs';
import { blockSyncer, ignoreFirstMoment, SETTLE_MS } from './sync.mjs';

export function drawStep(doc, first, actions, hooks = {}) {
  const now = hooks.now || Date.now;
  const drawnAt = now();            // Next is ignored for a moment after this: the second half of a double tap
  let view = first, sent = false;   // sent: Next was pressed and the page has not answered yet

  const eyebrow = el(doc, 'p', { class: 'jr-eyebrow' });
  const time = el(doc, 'span', { class: 'jr-small' });
  const bar = el(doc, 'progress', { class: 'jr-progress' });
  const title = el(doc, 'h1', { class: 'jr-title', attrs: { tabindex: -1 } });
  const bubbles = el(doc, 'div', { class: 'jr-bubbles' });
  const whySlot = el(doc, 'div');
  const body = el(doc, 'div', { class: 'jr-body' });
  const back = el(doc, 'button', { class: 'app-btn app-btn-line', attrs: { type: 'button' }, on: { click: () => actions.back() } });
  const next = el(doc, 'button', { class: 'app-btn app-btn-plum', attrs: { type: 'button' }, on: { click: pressNext } });

  function pressNext() {
    if (sent || !view.canNext || now() - drawnAt < SETTLE_MS) return;
    sent = true;
    actions.next();
  }

  const syncer = blockSyncer(doc, body, {
    answer: (key, value, at) => (at === undefined ? actions.answer(key, value) : actions.answer(key, value, at)),
    hooks: { ...hooks, jump(to) { if (actions.jump) actions.jump(to); } },
    now,
    fallback: () => title,
  });

  function head() {
    eyebrow.textContent = view.areaTitle + ' • step ' + (view.index + 1) + ' of ' + view.total;
    time.textContent = view.time || '';
    bar.setAttribute('value', view.index + 1);
    bar.setAttribute('max', view.total);
    bar.setAttribute('aria-label', 'Step ' + (view.index + 1) + ' of ' + view.total);
    if (title.textContent !== view.title) title.textContent = view.title;
    if (bubbles.said !== view.say.join('\n')) {
      bubbles.said = view.say.join('\n');
      fill(doc, bubbles, view.say.map((line) => el(doc, 'p', { class: 'jr-bubble', text: line })));
    }
    if (whySlot.shown !== view.why) {
      whySlot.shown = view.why;
      fill(doc, whySlot, view.why ? el(doc, 'details', { class: 'jr-why' }, el(doc, 'summary', { text: 'Why I’m asking' }), el(doc, 'p', { text: view.why })) : null);
    }
    back.textContent = view.backLabel;
    next.textContent = view.nextLabel;
    next.disabled = !view.canNext;
  }

  // Bring the drawn blocks in line with the view's. first: the step is being drawn.
  const blocks = (first) => syncer.sync(view.blocks, first);

  head();
  blocks(true);
  const node = el(doc, 'div', { class: 'jr-step' },
    el(doc, 'div', { class: 'jr-head' }, el(doc, 'div', { class: 'jr-headrow' }, eyebrow, time), bar, title),
    el(doc, 'div', { class: 'jr-guide' }, el(doc, 'div', { class: 'jr-avatar', attrs: { 'aria-hidden': 'true' } }, 'E'), bubbles),
    whySlot,
    body,
    el(doc, 'div', { class: 'jr-foot' }, back,
      el(doc, 'div', { class: 'jr-grow' },
        el(doc, 'button', { class: 'jr-link', attrs: { type: 'button' }, on: { click: () => actions.leave() } }, 'Save and leave'), next)));
  ignoreFirstMoment(node, now, drawnAt);

  return {
    node,
    stepId: first.stepId,
    update(nextView) { view = nextView; sent = false; head(); blocks(false); },
    focus() { title.focus(); },
  };
}
