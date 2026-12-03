// The Roadmap page (redrawn in plan 7): a home base, and each of its screens opened from there with a way back. Each
// screen is its own file and is handed the same view; a change updates the open screen in place, and only another
// screen draws anew.
//   view: { tab, answers, ctx, lit (all five foundations done), built: { iv, cf }, now }
//         tab is base (the home), one of the kit's sections (aim, resume, linkedin, cover), or month, tracker, checkin, review
//         a screen is also handed `want` (what it was opened for, as go's second word: a stage of the board) when it
//         is first drawn, and `memo`, kept for as long as the page is open (the resume's place)
//   actions (answers() is added here: the document as it is now): put(path, value) · add(path, row, first) · drop(path, index) · go(tab, want) · copy(text) · save(name, data, type) · say(text) · now()
//   hooks.drawers: other screen drawers, for the tests
import { el, fill } from '../dom.mjs';
import { button } from '../kinds-base.mjs';
import { TABS, SECTIONS } from '../content/roadmap.mjs';
import { drawKit } from './kit.mjs';
import { drawHome } from './home.mjs';

const DRAWERS = { kit: drawKit, base: drawHome };
const LINE = 'Everything you’ve done so far goes into this. Your SER examples become your resume, your why and values help you choose jobs, and your voice gets a plan for application day.';
export const UNLOCKED = 'Best after your foundations. You can start here, and it gets better as you finish them.';
const KIT = SECTIONS.map((s) => s[0]);
const groupOf = (tab) => (KIT.includes(tab) ? 'kit' : tab);
const HEADINGS = { base: 'Roadmap', tracker: 'Your jobs', ladder: 'One rung at a time', count: 'Your interview', ...Object.fromEntries(SECTIONS), ...Object.fromEntries(TABS.filter((t) => t[0] !== 'kit' && t[0] !== 'tracker')) };
export const headingOf = (tab) => (Object.hasOwn(HEADINGS, tab) ? HEADINGS[tab] : HEADINGS.base);

export function drawHub(doc, first, outer, hooks = {}) {
  const drawers = hooks.drawers || DRAWERS, memo = {};
  let view = first, open = null, want = null;   // open: { group, node, update } for the screen now drawn
  // answers(): the document as it is now, for an answer that arrives after its screen has gone (a tailored job)
  const actions = { ...outer, go: (tab, at) => { want = at || null; outer.go(tab); }, answers: () => view.answers };
  const back = button(doc, 'jr-link jr-rm-back', 'Back to Roadmap', () => actions.go('base'));
  const eyebrow = el(doc, 'p', { class: 'jr-eyebrow', text: 'Your Roadmap • home base' });
  const title = el(doc, 'h1', { class: 'jr-title', attrs: { tabindex: -1 } });
  const lede = el(doc, 'p', { class: 'jr-lede', text: LINE });
  const note = el(doc, 'div');
  const panel = el(doc, 'div', { class: 'jr-stack jr-rm-panel' });
  const foot = el(doc, 'div', { class: 'jr-row' });

  function head() {
    // a screen may name itself (the countdown: the job it is for)
    const home = view.tab === 'base', heading = (open && open.group === groupOf(view.tab) && open.heading && open.heading(view)) || headingOf(view.tab);
    if (title.textContent !== heading) title.textContent = heading;
    back.hidden = home;
    eyebrow.hidden = !home;
    lede.hidden = !home;
    note.hidden = !home;   // said once, on the home
    if (note.lit !== view.lit) { note.lit = view.lit; fill(doc, note, view.lit ? null : el(doc, 'p', { class: 'jr-note', text: UNLOCKED })); }
    const built = (view.built.iv ? 'i' : '') + (view.built.cf ? 'c' : '');
    if (foot.built !== built) {
      foot.built = built;
      fill(doc, foot, view.built.iv ? el(doc, 'a', { class: 'app-btn app-btn-line', attrs: { href: '#/iv' } }, 'Interview Ready') : null,
        view.built.cf ? el(doc, 'a', { class: 'app-btn app-btn-line', attrs: { href: '#/cf' } }, 'Confidence Builder') : null);
    }
  }

  function body(moved) {
    const group = groupOf(view.tab), handed = { ...view, memo };
    // a screen made for a day or a month that has passed (the page was left open) is drawn again for today
    const stale = Boolean(open && open.group === group && open.stale && open.stale(view));
    if (open && open.group === group && !stale) { open.update(handed); return false; }
    const other = !open || open.group !== group || stale;
    const drawn = Object.hasOwn(drawers, group) ? drawers[group](doc, { ...handed, want }, actions) : null;
    want = null;
    open = drawn ? { group, ...drawn } : { group, update() {} };
    fill(doc, panel, drawn ? drawn.node : null);
    return moved && other;   // another screen, or this one drawn again for a new day: what had focus has gone
  }

  body(false);
  head();
  const node = el(doc, 'div', { class: 'jr-page jr-rm' }, back, el(doc, 'div', { class: 'jr-stack' }, eyebrow, title, lede), note, panel, foot);
  // the heading says the new screen before focus goes to it
  return { node, actions, update(next) { view = next; const gone = body(true); head(); if (gone) title.focus(); }, focus() { title.focus(); }, noteHidden: () => Boolean(note.hidden) };
}

// The other screens add themselves here (journey/roadmap/month.mjs and the rest); journey/roadmap/all.mjs loads them.
export const addTab = (group, draw) => { DRAWERS[group] = draw; };
