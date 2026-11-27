// Keeping a screen's blocks in line with a newer view, touching only what changed: a block that stays keeps its node
// (so focus and the caret stay), a block that no longer applies is taken out, and a new one is put in at its place.
// Shared by the step screen (journey/screens/step.mjs) and the session's activities (journey/activities/*.mjs).
//   blockSyncer(doc, body, { answer(key, value, at), hooks, now, fallback })
//     answer     the person changed a block's answer
//     hooks      handed on to the blocks (journey/kinds.mjs), with focusKey added; hooks.jump(stepId) for a link
//     now        the clock, for the double-tap rule below
//     fallback   what takes focus when the focused block is taken out and no new block takes its place (the heading)
// A block is known by its id, or by its kind, key and at. When the block that holds focus is taken out (a pair is
// answered and the next takes its place), focus goes to the block now there, never back to the top of the page.
import { firstControl, holds } from '../dom.mjs';
import { drawBlock } from '../kinds.mjs';

export const SETTLE_MS = 400;
// A tap in the first moment of a new screen is the second half of a double tap on the screen before: it lands on whatever
// the new screen drew there (an option, a link, Back) and does nothing. Caught on its way down, it never reaches them.
//   drawnAt: when the screen was drawn (by now(), when not given)
export function ignoreFirstMoment(node, now = Date.now, drawnAt = now()) {
  node.addEventListener('click', (event) => {
    if (now() - drawnAt < SETTLE_MS) { event.preventDefault(); event.stopPropagation(); }
  }, true);
  return node;
}
const idOf = (b) => b.id || b.kind + ':' + (b.key ?? b.task ?? b.jump ?? b.text ?? b.summary ?? b.label ?? '') + (b.at === undefined ? '' : ':' + b.at);
// A choice or a link drawn in place of another one: a tap on it straight away is the second half of a double tap.
const TAPPED = new Set(['choice', 'link']);

export function blockSyncer(doc, body, { answer, hooks = {}, now = Date.now, fallback = null }) {
  let drawn = [];   // [{ id, node, update, key, at, input? }] in the order shown

  const blockHooks = {
    ...hooks,
    focusKey(key, at) { const found = drawn.find((d) => d.input && d.key === key && d.at === at); if (found) found.input.focus(); },
  };
  const answerer = (bornAt) => (key, value, at) => {
    if (bornAt !== null && now() - bornAt < SETTLE_MS) return;
    if (at === undefined) answer(key, value); else answer(key, value, at);
  };

  // Where focus goes when its block was taken out: the new block now in its place, or the nearest new one before it.
  function takesOver(old, from) {
    for (let i = from; i >= 0; i -= 1) {
      const control = old.has(drawn[i].id) ? null : firstControl(drawn[i].node);
      if (control) return control;
    }
    return null;
  }

  // Bring the drawn blocks in line with these, touching only what changed. first: the screen is being drawn.
  function sync(blocks, first) {
    const wanted = blocks.map((b) => ({ id: idOf(b), block: b }));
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
    if (lost) {
      const to = takesOver(old, Math.min(focused, drawn.length - 1)) || (fallback ? fallback() : null);
      if (to) to.focus();
    }
  }

  return { sync, focusKey: blockHooks.focusKey };
}
