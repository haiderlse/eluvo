// A sheet that rises from the bottom of the screen (Help me word it): a dialog over a dimmed page. Focus goes to its
// Close button and stays in it (Tab does not leave); Close, a tap on the page behind and Escape close it, and focus goes
// back where it was.
//   openDrawer(doc, host, { title, body, onClose }) -> { node, close() }
import { el } from '../dom.mjs';

let made = 0;

export function openDrawer(doc, host, { title, body, onClose }) {
  const back = doc.activeElement;
  const id = 'jr-drawer-title-' + (made += 1);
  let open = true;
  const close = el(doc, 'button', { class: 'app-btn app-btn-plum jr-drawer-close', attrs: { type: 'button' }, on: { click: () => shut() } }, 'Close');
  // tabindex -1: a click on its text puts focus on the sheet, so its keys (Tab, Escape) still reach it
  const sheet = el(doc, 'div', { class: 'jr-drawer-sheet', attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': id, tabindex: '-1' } },
    el(doc, 'h2', { class: 'jr-drawer-title', attrs: { id }, text: title }), body, close);
  const scrim = el(doc, 'button', { class: 'jr-drawer-scrim', attrs: { type: 'button', 'aria-label': 'Close', tabindex: '-1' }, on: { click: () => shut() } });
  const node = el(doc, 'div', { class: 'jr-drawer', on: { keydown: (e) => {
    if (e.key === 'Escape') { e.preventDefault(); shut(); }
    if (e.key === 'Tab') { e.preventDefault(); close.focus(); }   // its one control: focus stays in the sheet
  } } }, scrim, sheet);

  function shut() {
    if (!open) return;
    open = false;
    host.removeChild(node);
    if (onClose) onClose();
    if (back && typeof back.focus === 'function') back.focus();
  }

  host.appendChild(node);
  close.focus();
  return { node, close: shut };
}
