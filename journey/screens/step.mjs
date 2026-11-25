// One step of an area: where they are, the guide's lines, why it is asked, the inputs, and Back / Save and leave /
// Next. drawStep gives back the node, update(view) for the same step with newer answers, and focus().
// update() never rebuilds what is already there: a block that stays keeps its node (so focus and the caret stay), a
// block that no longer applies is taken out, and a new one is put in at its place.
//   actions.answer(key, value, at) · actions.jump(stepId) · actions.next() · actions.back() · actions.leave()
//   hooks: handed on to the blocks (journey/kinds.mjs): ai(task), stuck(text), support(), copy(text)
// A block is known by its id, or by its kind, key and at. When the block that holds focus is taken out (a pair is
// answered and the next takes its place), focus goes to the block now there, never back to the top of the page.
import { el, fill, firstControl, holds } from '../dom.mjs';
import { drawBlock } from '../kinds.mjs';

const SETTLE_MS = 400;
const idOf = (b) => b.id || b.kind + ':' + (b.key ?? b.task ?? b.jump ?? b.text ?? b.summary ?? b.label ?? '') + (b.at === undefined ? '' : ':' + b.at);
// A choice or a link drawn in place of another one: a tap on it straight away is the second half of a double tap.
const TAPPED = new Set(['choice', 'link']);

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
    jump(to) { if (actions.jump) actions.jump(to); },
    focusKey(key, at) { const found = drawn.find((d) => d.input && d.key === key && d.at === at); if (found) found.input.focus(); },
  };
  const answerer = (bornAt) => (key, value, at) => {
    if (bornAt !== null && now() - bornAt < SETTLE_MS) return;
    if (at === undefined) actions.answer(key, value); else actions.answer(key, value, at);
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

  // Bring the drawn blocks in line with the view's, touching only what changed. first: the step is being drawn.
  function blocks(first) {
    const wanted = view.blocks.map((b) => ({ id: idOf(b), block: b }));
    const keep = new Set(wanted.map((w) => w.id));
    const focused = first ? -1 : drawn.findIndex((d) => holds(d.node, doc.activeElement));
    const lost = focused >= 0 && !keep.has(drawn[focused].id);
    for (const d of drawn) if (!keep.has(d.id)) body.removeChild(d.node);
    const old = new Map(drawn.filter((d) => keep.has(d.id)).map((d) => [d.id, d]));
    const next = wanted.map((w) => {
      const had = old.get(w.id);
      if (had) { had.update(w.block); return had; }
      const born = !first && TAPPED.has(w.block.kind) ? now() : null;
      return { id: w.id, key: w.block.key, at: w.block.at, ...drawBlock(doc, w.block, answerer(born), blockHooks) };
    });
    // put each new node before the next one that was already there
    for (let i = next.length - 1; i >= 0; i -= 1) {
      if (!old.has(next[i].id)) body.insertBefore(next[i].node, i + 1 < next.length ? next[i + 1].node : null);
    }
    drawn = next;
    if (lost) (takesOver(old, Math.min(focused, drawn.length - 1)) || title).focus();
  }

  // Where focus goes when its block was taken out: the new block now in its place, or the nearest new one before it.
  function takesOver(old, from) {
    for (let i = from; i >= 0; i -= 1) {
      const control = old.has(drawn[i].id) ? null : firstControl(drawn[i].node);
      if (control) return control;
    }
    return null;
  }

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

  return {
    node,
    stepId: first.stepId,
    update(nextView) { view = nextView; sent = false; head(); blocks(false); },
    focus() { title.focus(); },
  };
}
