// Eluvo's guide: the owner's kangaroo (13 December 2026, "this is the character"). Its face sits in the circle beside
// the guide's words; the whole kangaroo greets them where her compass begins. Decoration only: the words are always on
// the screen, so the pictures have empty alt text and the circle is hidden from screen readers.
import { el } from './dom.mjs';

export const GUIDE_FACE = 'journey/img/guide-face.webp';
export const GUIDE_FULL = 'journey/img/guide.webp';

export const guideAvatar = (doc) =>
  el(doc, 'div', { class: 'jr-avatar', attrs: { 'aria-hidden': 'true' } },
    el(doc, 'img', { attrs: { src: GUIDE_FACE, alt: '', width: '40', height: '40', decoding: 'async' } }));

// The whole kangaroo, for a session screen's drawing (journey/activities/art.mjs, { art: 'guide' }). It hops in, waves,
// then blinks now and then (her pictures, made in Gemini; tools/clips/roo_frames.py lines them up). Every frame is in
// the box from the start, one showing at a time, so none is fetched mid-hop. With reduced motion it stands still.
//   o.later(fn, ms) -> cancel   the clock (the page's own by default) · o.still: no movement (also when there is no clock) · o.random() for blinks
export const ROO = 'journey/img/roo/';
export const ROO_FRAMES = ['rest', 'blink', 'wave-a', 'wave-b', 'crouch', 'air', 'land'];
const HOP = [['crouch', 140], ['air', 240], ['land', 140], ['rest', 700], ['wave-a', 200], ['wave-b', 200], ['wave-a', 200], ['wave-b', 200]];
const BLINK = 150;

const reduced = (doc) => {
  const win = doc.defaultView;
  return Boolean(win && win.matchMedia && win.matchMedia('(prefers-reduced-motion: reduce)').matches);
};

export function guideFull(doc, o = {}) {
  const still = o.still ?? (reduced(doc) || !(o.later || (doc.defaultView && doc.defaultView.setTimeout)));   // no clock: still
  const box = el(doc, 'div', { class: 'jr-art jr-guide-full', attrs: { 'aria-hidden': 'true' } });
  if (still) {
    box.appendChild(el(doc, 'img', { attrs: { src: GUIDE_FULL, alt: '', width: '353', height: '520', decoding: 'async' } }));
    return box;
  }
  const later = o.later || ((fn, ms) => { const id = doc.defaultView.setTimeout(fn, ms); return () => doc.defaultView.clearTimeout(id); });
  const random = o.random || Math.random;
  const frames = Object.fromEntries(ROO_FRAMES.map((f) => [f, el(doc, 'img', { attrs: { src: ROO + f + '.webp', alt: '', width: '263', height: '360' } })]));
  const show = (name) => { for (const [f, img] of Object.entries(frames)) img.hidden = f !== name; };
  for (const img of Object.values(frames)) box.appendChild(img);
  // a run of frames, each held for its time, then `then`; it stops for good once the screen has gone
  const run = (list, then) => {
    const [[name, ms], ...rest] = list;
    show(name);
    later(() => { if (box.isConnected === false) return; if (rest.length) run(rest, then); else then(); }, ms);
  };
  const idle = () => run([['rest', 2500 + random() * 2500], ['blink', BLINK]], idle);
  run(HOP, idle);
  return box;
}
