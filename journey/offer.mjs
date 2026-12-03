// Her ✦ button (the server plan, part 3): it asks the server's guide for one of her eight tasks and offers what comes
// back. Nothing a person typed is changed unless they choose it. "Thinking…" and the line for no answer are hers
// (the trial, version 1794966428-ef0b, lines 263 and 267).
//   drawOffer(doc, { label, mode, ask, use, failed }) -> { node }
//     ask() -> Promise<string|null>    the answer, or null when there is none
//     mode 'pick'    its first two lines as buttons; use(line) on a tap (her two purpose sentences)
//          'draft'   the answer shown, with Use this draft (use(text)) and Keep mine. use() may give false: nothing
//                    could be taken from it, and the draft stays for them to read
//          'show'    the answer shown (feedback)
//          'keep'    use(text) at once: the page keeps it and shows it itself
//     failed()       what the page does when there was no answer (optional)
// The button is never disabled while it works (it would drop the keyboard's focus): it is marked aria-disabled and a
// second press does nothing. The words that arrive, and her line for no answer, are in status regions that are in the
// page from the start, so a screen reader hears them come; the buttons under a draft are not inside one.
import { el, fill } from './dom.mjs';
import { button } from './kinds-base.mjs';
import { AI_FAILED } from './text.mjs';

export { AI_FAILED };
const THINKING = 'Thinking…';
export const linesOf = (text) => (typeof text === 'string' ? text.split('\n').map((s) => s.trim()).filter(Boolean) : []);

export function drawOffer(doc, o) {
  let busy = false;
  const label = '✦ ' + o.label;
  const press = button(doc, 'jr-ai', label, run);
  const said = el(doc, 'p', { class: 'jr-hint jr-ai-said', attrs: { role: 'status' } });
  const words = el(doc, 'div', { class: 'jr-ai-words', attrs: { role: 'status' } });
  const offer = el(doc, 'div', { class: 'jr-ai-offer' });
  const clear = (refocus) => { fill(doc, words, []); fill(doc, offer, []); if (refocus) press.focus(); };
  const paras = (text) => linesOf(text).map((t) => el(doc, 'p', { class: 'jr-ai-text', text: t }));

  function show(text) {
    if (o.mode === 'keep') { o.use(text); return; }
    if (o.mode === 'pick') { fill(doc, offer, linesOf(text).slice(0, 2).map((line) => button(doc, 'jr-opt', line, () => o.use(line)))); return; }
    fill(doc, words, paras(text));
    if (o.mode === 'show') return;
    fill(doc, offer, el(doc, 'div', { class: 'jr-row' },
      button(doc, 'app-btn app-btn-plum', 'Use this draft', () => { if (o.use(text) !== false) clear(true); }),
      button(doc, 'app-btn app-btn-line', 'Keep mine', () => clear(true))));
  }
  function run() {
    if (busy) return;
    busy = true;
    press.setAttribute('aria-disabled', 'true');
    press.textContent = THINKING;
    said.textContent = '';
    clear(false);
    let asking;
    try { asking = Promise.resolve(o.ask()); } catch (e) { asking = Promise.resolve(null); }
    asking.then((text) => (typeof text === 'string' && text.trim() ? text.trim() : null), () => null).then((text) => {
      busy = false;
      press.removeAttribute('aria-disabled');
      press.textContent = label;
      if (text === null) { said.textContent = AI_FAILED; if (o.failed) o.failed(); return; }
      show(text);
    });
  }
  return { node: el(doc, 'div', { class: 'jr-ai-box' }, el(doc, 'div', { class: 'jr-row' }, press), said, words, offer) };
}
