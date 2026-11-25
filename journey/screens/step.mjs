// One step of an area: where they are, the guide's lines, why it is asked, the inputs, and Back / Save and leave /
// Next. drawStep gives back the node, update(view) for the same step with newer answers, and focus().
// update() never rebuilds what is already there: a block that stays keeps its node (so focus and the caret stay), a
// block that no longer applies is taken out, and a new one is put in at its place.
//   actions.answer(key, value) · actions.next() · actions.back() · actions.leave()
//   hooks: handed on to the blocks (journey/kinds.mjs): ai(task), stuck(text), support()
import { el, fill } from '../dom.mjs';
import { drawBlock } from '../kinds.mjs';

const SETTLE_MS = 400;
const idOf = (b) => b.kind + ':' + (b.key ?? b.task ?? b.text ?? b.summary ?? '');

export function drawStep(doc, first, actions, hooks = {}) {
  const now = hooks.now || Date.now;
  const drawnAt = now();            // Next is ignored for a moment after this: the second half of a double tap
  let view = first, sent = false;   // sent: Next was pressed and the page has not answered yet
  let drawn = [];                   // [{ id, node, update, input? }] in the order shown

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

  const blockHooks = {
    ...hooks,
    focusKey(key) { const found = drawn.find((d) => d.id === 'text:' + key); if (found && found.input) found.input.focus(); },
  };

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

  // Bring the drawn blocks in line with the view's, touching only what changed.
  function blocks() {
    const wanted = view.blocks.map((b) => ({ id: idOf(b), block: b }));
    const keep = new Set(wanted.map((w) => w.id));
    for (const d of drawn) if (!keep.has(d.id)) body.removeChild(d.node);
    const old = new Map(drawn.filter((d) => keep.has(d.id)).map((d) => [d.id, d]));
    const now = wanted.map((w) => {
      const had = old.get(w.id);
      if (had) { had.update(w.block); return had; }
      return { id: w.id, ...drawBlock(doc, w.block, (key, value) => actions.answer(key, value), blockHooks) };
    });
    // put each new node before the next one that was already there
    for (let i = now.length - 1; i >= 0; i -= 1) {
      if (!old.has(now[i].id)) body.insertBefore(now[i].node, i + 1 < now.length ? now[i + 1].node : null);
    }
    drawn = now;
  }

  head();
  blocks();
  const node = el(doc, 'div', { class: 'jr-step' },
    el(doc, 'div', { class: 'jr-head' }, el(doc, 'div', { class: 'jr-headrow' }, eyebrow, time), bar, title),
    el(doc, 'div', { class: 'jr-guide' }, el(doc, 'div', { class: 'jr-avatar', attrs: { 'aria-hidden': 'true' } }, 'E'), bubbles),
    whySlot,
    body,
    el(doc, 'div', { class: 'jr-foot' }, back,
      el(doc, 'div', { class: 'jr-grow' },
        el(doc, 'button', { class: 'jr-link', attrs: { type: 'button' }, on: { click: () => actions.leave() } }, 'Save and leave'), next)));

  return {
    node,
    stepId: first.stepId,
    update(nextView) { view = nextView; sent = false; head(); blocks(); },
    focus() { title.focus(); },
  };
}
