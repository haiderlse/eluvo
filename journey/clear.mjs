// "Clear my answers from this phone" (on the More page): asks once, then removes the journey from this browser.
// Where the answers are also saved to an account (journey/sync.mjs left its note here), only the phone's copy goes:
// the account keeps its own, and the words say so (the owner's decision, 4 December 2026).
import { el, fill } from './dom.mjs';
import { KEY } from './store.mjs';

export function wireClear(doc, box, storage) {
  const status = el(doc, 'p', { class: 'jr-small', attrs: { role: 'status' } });
  const btn = (cls, label, onClick) => el(doc, 'button', { class: cls, attrs: { type: 'button' }, on: { click: onClick } }, label);
  const inAccount = () => { try { return storage.getItem(KEY + '.sync') !== null; } catch (e) { return false; } };
  function ask() {
    status.textContent = '';
    fill(doc, box, el(doc, 'p', { class: 'jr-small', text: inAccount() ? 'This removes every answer from this phone. Your account keeps its copy: sign in and your map is back.' : 'This removes every answer saved on this phone. It cannot be undone.' }),
      el(doc, 'div', { class: 'jr-row' }, btn('app-btn app-btn-plum', 'Yes, clear them', clear), btn('app-btn app-btn-line', 'Keep them', idle)), status);
  }
  function clear() {
    try { const kept = inAccount(); storage.removeItem(KEY); storage.removeItem(KEY + '.bad'); idle(); status.textContent = kept ? 'Cleared from this phone. Your account still has your answers.' : 'Cleared. Your map starts fresh.'; }
    catch (e) { idle(); status.textContent = 'This browser would not let the answers be cleared.'; }
  }
  function idle() {
    fill(doc, box, btn('app-btn app-btn-line app-wide', 'Clear my answers from this phone', ask), status);
  }
  idle();
}
