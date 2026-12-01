// One screen of a session (the sessions design, section 5): leave, read aloud and Ask for support on top; a part for each
// of the session's steps; the step's title, her lines and her why; the activity; and Back (Later on the opening screen)
// beside the main button. drawSession gives back the node, its key, update(view) for the same screen with newer
// answers, and focus().
//   actions.answer(key, value, at) · actions.next() · actions.back() · actions.leave()
//   hooks: what a step's blocks take (journey/kinds.mjs: stuck, support, copy, heavy, gentle) and now, plus
//     supportHref       where Ask for support goes
//     speak(text, done) read the words aloud; done() when the reading ends by itself, done('no voice') when the
//                       phone has no voice of its own to read with                     (optional)
//     hush()            stop reading                                                    (optional)
//     audio(src), frame(fn)   the page's Audio and animation frame, for a clip (journey/activities/watch.mjs)  (optional)
// Leaving, Back and Next all hush first: a reading, or a clip, never carries on over another screen. hush() is given back
// too, for the page to call when it replaces the screen itself (the phone's own Back).
import { el, fill, svg, firstTag } from '../dom.mjs';
import { blockSyncer, ignoreFirstMoment, SETTLE_MS } from './sync.mjs';
import { speechOf } from '../session.mjs';
import { ACTIVITIES } from '../activities/index.mjs';
import { drawArt } from '../activities/art.mjs';

const cross = (doc) => svg(doc, 'svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true', focusable: 'false' },
  svg(doc, 'path', { d: 'M6 6l12 12M18 6L6 18', fill: 'none', stroke: 'currentColor', 'stroke-width': '2.6', 'stroke-linecap': 'round' }));

// A screen whose activity has no file yet: her blocks as the step screen draws them.
function drawPlain(doc, first, io) {
  const node = el(doc, 'div', { class: 'jr-act-plain' });
  const syncer = blockSyncer(doc, node, { answer: io.answer, hooks: io.hooks, now: io.now, fallback: io.fallback });
  syncer.sync(first.blocks, true);
  return { node, update(next) { syncer.sync(next.blocks, false); } };
}

export function drawSession(doc, first, actions, hooks = {}) {
  const now = hooks.now || Date.now;
  const drawnAt = now();            // the main button is ignored for a moment after this: the second half of a double tap
  let view = first, sent = false;   // sent: it was pressed and the page has not answered yet
  let reading = false, readingId = 0, activity = null;

  // its label says what a press does (Read this to me, Stop reading), so it has no pressed state as well
  const read = hooks.speak ? el(doc, 'button', { class: 'jr-s-read', attrs: { type: 'button' }, on: { click: toggleRead } }) : null;
  function syncRead() {
    if (!read) return;
    read.textContent = reading ? 'Stop reading' : 'Read this to me';
    read.className = reading ? 'jr-s-read jr-reading' : 'jr-s-read';
  }
  // a line that says why nothing was read (there, and empty, until then: a screen reader hears it when it changes)
  const said = read ? el(doc, 'p', { class: 'jr-s-said', attrs: { role: 'status' } }) : null;
  function hush() {
    readingId += 1;   // a reading stopped here never resets the button later
    reading = false;
    syncRead();
    if (hooks.hush) hooks.hush();
    if (activity && activity.hush) activity.hush();   // a clip that is playing
  }
  function toggleRead() {
    if (reading) { hush(); return; }
    if (activity && activity.hush) activity.hush();   // not two voices at once: a clip stops for the reading
    const id = (readingId += 1);
    reading = true;
    syncRead();
    said.textContent = '';
    hooks.speak(speechOf(view), (why) => {
      if (id !== readingId) return;
      reading = false;
      syncRead();
      if (why === 'no voice') said.textContent = 'This phone has no voice to read with. You can add one in its settings.';
    });
  }
  const leave = () => { hush(); actions.leave(); };

  const act = first.activity && Object.hasOwn(ACTIVITIES, first.activity) ? ACTIVITIES[first.activity] : { draw: drawPlain, ownHead: false };
  const title = act.ownHead ? null : el(doc, 'h1', { class: 'jr-title', attrs: { tabindex: -1 } });
  const lines = act.ownHead ? null : el(doc, 'div', { class: 'jr-s-lines' });
  const segs = el(doc, 'div', { class: 'jr-segs', attrs: { role: 'img' } });
  const whySlot = el(doc, 'div');
  const back = el(doc, 'button', { class: 'jr-link', attrs: { type: 'button' }, on: { click: () => { if (view.opening) { leave(); return; } hush(); actions.back(); } } });
  const main = el(doc, 'button', { class: 'app-btn app-btn-plum jr-s-next', attrs: { type: 'button' }, on: { click: pressMain } });
  function pressMain() {
    if (sent || !view.canNext || now() - drawnAt < SETTLE_MS) return;
    sent = true;
    hush();
    actions.next();
  }

  const io = {
    answer: (key, value, at) => (at === undefined ? actions.answer(key, value) : actions.answer(key, value, at)),
    leave, hooks, now,
    fallback: () => title || firstTag(activity.node, 'h1'),
  };
  activity = act.draw(doc, first, io);
  // the screen's drawing (journey/activities/art.mjs), above the activity; Watch draws its own, on its stage
  const art = first.activity !== 'watch' ? drawArt(doc, first.look) : null;

  function head() {
    const s = view.session;
    if (s) {
      if (segs.childNodes.length !== s.parts) fill(doc, segs, Array.from({ length: s.parts }, () => el(doc, 'i')));
      Array.from(segs.childNodes).forEach((seg, n) => { seg.className = n < s.part - 1 ? 'jr-seg-done' : n === s.part - 1 ? 'jr-seg-now' : ''; });
      segs.setAttribute('aria-label', 'Part ' + s.part + ' of ' + s.parts);
    }
    if (title && title.textContent !== view.title) title.textContent = view.title;
    if (lines && lines.said !== view.say.join('\n')) {
      lines.said = view.say.join('\n');
      fill(doc, lines, view.say.map((line) => el(doc, 'p', { class: 'jr-lede', text: line })));
    }
    if (whySlot.shown !== view.why) {
      whySlot.shown = view.why;
      fill(doc, whySlot, view.why ? el(doc, 'details', { class: 'jr-why' }, el(doc, 'summary', { text: 'Why I’m asking' }), el(doc, 'p', { text: view.why })) : null);
    }
    back.textContent = view.opening ? 'Later' : 'Back';
    main.textContent = view.nextLabel;
    main.disabled = !view.canNext;
  }

  syncRead();
  head();
  const node = el(doc, 'div', { class: 'jr-s' },
    el(doc, 'div', { class: 'jr-s-top' },
      el(doc, 'button', { class: 'jr-s-x', attrs: { type: 'button', 'aria-label': 'Leave. Your answers are kept.' }, on: { click: leave } }, cross(doc)),
      read,
      el(doc, 'a', { class: 'jr-s-support', attrs: { href: hooks.supportHref || '#/support' } }, 'Ask for support')),
    said,
    view.session ? segs : null,
    title ? el(doc, 'div', { class: 'jr-s-head' }, title, lines) : null,
    whySlot,
    art ? art.node : null,
    el(doc, 'div', { class: 'jr-s-act' }, activity.node),
    el(doc, 'div', { class: 'jr-s-foot' }, back, main));
  ignoreFirstMoment(node, now, drawnAt);

  return {
    node,
    key: 'screen:' + first.stepId + ':' + first.screen,
    update(nextView) { view = nextView; sent = false; head(); if (art) art.update(nextView.look); activity.update(nextView); },
    hush,
    focus() { const h = title || firstTag(activity.node, 'h1'); if (h) h.focus({ preventScroll: true }); },
  };
}
