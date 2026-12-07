// The front door: "What would help most today?", shown after the welcome and from the map's "Change what I need
// today". One tap for three of the answers; someone stuck is asked what makes it hard, and "something practical" what;
// someone with an interview is asked when it is.
// The words are ours and wait for her (journey/wording-changes.json, today.door).
//   actions.choose({ need, hard, practical })   their answer; need null is "Show me everything instead"
import { el } from '../dom.mjs';
import { NEEDS, HARD, PRACTICAL, WHEN, todayOf } from '../today.mjs';

const option = (doc, label, pressed, onClick) => el(doc, 'button', { class: 'jr-opt', attrs: { type: 'button', 'aria-pressed': String(pressed) }, on: { click: onClick } }, label);
const quiet = (doc, label, onClick) => el(doc, 'div', { class: 'jr-row' }, el(doc, 'button', { class: 'jr-link', attrs: { type: 'button' }, on: { click: onClick } }, label));

export function drawToday(doc, journey, actions) {
  const was = todayOf(journey);
  let picked = [...was.practical];
  const show = (n) => { stages.forEach((s, i) => { s.hidden = i !== n; }); const h = stages[n].firstChild; if (h && h.focus) h.focus({ preventScroll: true }); };

  const needs = NEEDS.map(([value, label]) => option(doc, label, was.need === value, () => (value === 'stuck' ? show(1) : value === 'interview' ? show(3) : actions.choose({ need: value }))));
  const when = WHEN.map(([value, label]) => option(doc, label, was.when === value, () => { asked = value; if (value === 'none') actions.choose({ need: 'interview', when: value }); else show(4); }));
  // the job, for their board and her countdown: every box may be left empty
  let asked = was.when || null;
  const box = (label, type) => { const input = el(doc, 'input', { class: 'jr-input', attrs: { type, maxlength: type === 'text' ? 200 : null } }); return { input, node: el(doc, 'label', { class: 'jr-field' }, el(doc, 'span', { text: label }), input) }; };
  const boxes = { title: box('The job', 'text'), employer: box('Who it’s with', 'text'), day: box('The day', 'date'), time: box('The time', 'text'), place: box('Where, or the link', 'text') };
  const typed = () => Object.fromEntries(Object.entries(boxes).map(([key, b]) => [key, String(b.input.value || '').trim()]));
  const hard = HARD.map(([value, label]) => option(doc, label, was.hard === value, () => (value === 'practical' ? show(2) : actions.choose({ need: 'stuck', hard: value }))));
  const things = PRACTICAL.map(([value, label]) => {
    const b = option(doc, label, picked.includes(value), () => {
      picked = picked.includes(value) ? picked.filter((p) => p !== value) : [...picked, value];
      b.setAttribute('aria-pressed', String(picked.includes(value)));
    });
    return b;
  });

  const stages = [
    el(doc, 'div', { class: 'jr-stack' },
      el(doc, 'h1', { class: 'jr-title', attrs: { tabindex: -1 }, text: 'What would help most today?' }),
      el(doc, 'p', { class: 'jr-lede', text: 'Pick one. It only changes what your map suggests first, and you can change it any time.' }),
      el(doc, 'div', { class: 'jr-opts', attrs: { role: 'group', 'aria-label': 'What would help most today?' } }, needs),
      quiet(doc, 'Show me everything instead', () => actions.choose({ need: null }))),
    el(doc, 'div', { class: 'jr-stack' },
      el(doc, 'h2', { class: 'jr-title', attrs: { tabindex: -1 }, text: 'What makes it hard to get started?' }),
      el(doc, 'p', { class: 'jr-lede', text: 'There are no wrong answers. Pick the one that fits best.' }),
      el(doc, 'div', { class: 'jr-opts', attrs: { role: 'group', 'aria-label': 'What makes it hard to get started?' } }, hard),
      quiet(doc, 'Back', () => show(0))),
    el(doc, 'div', { class: 'jr-stack' },
      el(doc, 'h2', { class: 'jr-title', attrs: { tabindex: -1 }, text: 'What’s in the way?' }),
      el(doc, 'p', { class: 'jr-lede', text: 'Pick any that are true. You don’t have to explain.' }),
      el(doc, 'div', { class: 'jr-opts', attrs: { role: 'group', 'aria-label': 'What’s in the way?' } }, things),
      el(doc, 'div', { class: 'jr-row' }, el(doc, 'button', { class: 'app-btn app-btn-plum', attrs: { type: 'button' }, on: { click: () => actions.choose({ need: 'stuck', hard: 'practical', practical: picked }) } }, 'See my map')),
      quiet(doc, 'Back', () => show(1))),
    el(doc, 'div', { class: 'jr-stack' },
      el(doc, 'h2', { class: 'jr-title', attrs: { tabindex: -1 }, text: 'When is your interview?' }),
      el(doc, 'p', { class: 'jr-lede', text: 'So we do the right things first.' }),
      el(doc, 'div', { class: 'jr-opts', attrs: { role: 'group', 'aria-label': 'When is your interview?' } }, when),
      quiet(doc, 'Back', () => show(0))),
    el(doc, 'div', { class: 'jr-stack' },
      el(doc, 'h2', { class: 'jr-title', attrs: { tabindex: -1 }, text: 'Tell me a bit about it' }),
      el(doc, 'p', { class: 'jr-lede', text: 'Skip anything you don’t know yet. It goes on your jobs board, with a checklist for the day.' }),
      Object.values(boxes).map((b) => b.node),
      el(doc, 'div', { class: 'jr-row' }, el(doc, 'button', { class: 'app-btn app-btn-plum', attrs: { type: 'button' }, on: { click: () => { const job = typed(); actions.choose({ need: 'interview', when: asked, ...(Object.values(job).some(Boolean) ? { job } : {}) }); } } }, 'Next')),
      quiet(doc, 'Skip this', () => actions.choose({ need: 'interview', when: asked })),
      quiet(doc, 'Back', () => show(3))),
  ];
  stages[1].hidden = true;
  stages[2].hidden = true;
  stages[3].hidden = true;
  stages[4].hidden = true;
  return el(doc, 'div', { class: 'jr-page' }, stages);
}
