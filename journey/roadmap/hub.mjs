// The Roadmap page: her heading and line, five tabs, and the open tab drawn under them. Each tab is its own file and
// is handed the same view; a change updates the open tab in place, and only a change of tab draws another.
//   view: { tab, answers, ctx, lit (all five foundations done), built: { iv, cf }, now }
//         tab is one of the kit's sections (aim, resume, linkedin, cover) or month, tracker, checkin, review
//   actions: put(path, value) · add(path, row, first) · drop(path, index) · go(tab) · copy(text) · save(name, data, type) · say(text)
//   hooks.drawers: other tab drawers, for the tests
import { el, fill } from '../dom.mjs';
import { TABS, SECTIONS, kitStatus } from '../content/roadmap.mjs';
import { drawKit } from './kit.mjs';

const DRAWERS = { kit: drawKit };
const LINE = 'Everything you’ve done so far goes into this. Your SER examples become your resume, your why and values help you choose jobs, and your voice gets a plan for application day.';
export const UNLOCKED = 'Best after your foundations. You can start here, and it gets better as you finish them.';
const KIT = SECTIONS.map((s) => s[0]);
const groupOf = (tab) => (KIT.includes(tab) ? 'kit' : tab);
const KEYS = { ArrowRight: 1, ArrowLeft: -1 };

export function drawHub(doc, first, actions, hooks = {}) {
  const drawers = hooks.drawers || DRAWERS;
  let view = first, open = null;   // open: { group, node, update } for the tab now drawn
  const title = el(doc, 'h1', { class: 'jr-title', attrs: { tabindex: -1 } });
  const note = el(doc, 'div');
  const panel = el(doc, 'div', { class: 'jr-stack', attrs: { role: 'tabpanel' } });
  const foot = el(doc, 'div', { class: 'jr-row' });
  const tabs = TABS.map(([id]) => el(doc, 'button', { class: 'jr-tab', attrs: { type: 'button', role: 'tab', id: 'jr-tab-' + id }, on: { click: () => actions.go(id) } }));
  tabs.forEach((tab, i) => tab.addEventListener('keydown', (e) => {
    const to = e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : e.key in KEYS ? (i + KEYS[e.key] + tabs.length) % tabs.length : -1;
    if (to < 0) return;
    e.preventDefault();
    tabs[to].focus();
  }));

  function head() {
    const group = groupOf(view.tab), kit = kitStatus(view.answers), jobs = (view.answers.tracker || []).length;
    const heading = group === 'kit' ? 'Your job-ready kit' : TABS.find((t) => t[0] === group)[1];
    if (title.textContent !== heading) title.textContent = heading;
    TABS.forEach(([id, label], i) => {
      const text = label + (id === 'kit' ? ' (' + kit.done + '/' + kit.total + ')' : id === 'tracker' && jobs ? ' (' + jobs + ')' : '');
      if (tabs[i].textContent !== text) tabs[i].textContent = text;
      tabs[i].setAttribute('aria-selected', String(id === group));
      tabs[i].setAttribute('tabindex', id === group ? 0 : -1);
    });
    panel.setAttribute('aria-labelledby', 'jr-tab-' + group);
    if (note.lit !== view.lit) { note.lit = view.lit; fill(doc, note, view.lit ? null : el(doc, 'p', { class: 'jr-note', text: UNLOCKED })); }
    const built = (view.built.iv ? 'i' : '') + (view.built.cf ? 'c' : '');
    if (foot.built !== built) {
      foot.built = built;
      fill(doc, foot, view.built.iv ? el(doc, 'a', { class: 'app-btn app-btn-line', attrs: { href: '#/iv' } }, 'Interview Ready') : null,
        view.built.cf ? el(doc, 'a', { class: 'app-btn app-btn-line', attrs: { href: '#/cf' } }, 'Confidence Builder') : null);
    }
  }

  function body() {
    const group = groupOf(view.tab);
    // a tab made for a day or a month that has passed (the page was left open) is drawn again for today
    if (open && open.group === group && !(open.stale && open.stale(view))) { open.update(view); return; }
    const drawn = Object.hasOwn(drawers, group) ? drawers[group](doc, view, actions) : null;
    open = drawn ? { group, ...drawn } : { group, update() {} };
    fill(doc, panel, drawn ? drawn.node : null);
  }

  head();
  body();
  const node = el(doc, 'div', { class: 'jr-page' },
    el(doc, 'div', { class: 'jr-stack' }, el(doc, 'p', { class: 'jr-eyebrow', text: 'Your Roadmap • home base' }), title, el(doc, 'p', { class: 'jr-lede', text: LINE })),
    note,
    el(doc, 'div', { class: 'jr-tabs', attrs: { role: 'tablist', 'aria-label': 'Parts of your Roadmap' } }, tabs),
    panel, foot);
  return { node, update(next) { view = next; head(); body(); }, focus() { title.focus(); } };
}

// The other tabs add themselves here (journey/roadmap/month.mjs and the rest); journey/roadmap/all.mjs loads them.
export const addTab = (group, draw) => { DRAWERS[group] = draw; };
