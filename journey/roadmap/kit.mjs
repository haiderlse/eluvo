// The job-ready kit: her four sections as chips, and the first of them, "What you're aiming for". In the wording of
// the trial (version 1794966428-ef0b, lines 1006 to 1028). The other three sections are their own files.
import { el, fill } from '../dom.mjs';
import { answersOf } from '../engine.mjs';
import { NOT_SURE } from '../text.mjs';
import { button } from '../kinds-base.mjs';
import { SECTIONS, WORK_TYPES, TRAVEL, kitStatus } from '../content/roadmap.mjs';
import { INDUSTRIES } from '../content/roadmap-data.mjs';
import { topValues } from '../content/values.mjs';
import { guide, pick, ticks } from './parts.mjs';

const list = (v) => (Array.isArray(v) ? v : []);
const NOT_SURE_NOTE = 'That’s okay. Lots of people aren’t. Try a “finding my direction” route this month: talk to three people about their jobs, watch “day in the life” videos, or try a volunteer day. Your resume can still be built meanwhile.';
const roleChoices = (a) => list(a.industries).flatMap((i) => (Object.hasOwn(INDUSTRIES, i) ? INDUSTRIES[i] : []));
const card = (doc, ...kids) => el(doc, 'div', { class: 'jr-card' }, kids);
const line = (doc, lead) => { const words = el(doc, 'span'); return { node: el(doc, 'p', { class: 'jr-fit' }, el(doc, 'b', { text: lead }), words), set(text) { if (words.textContent !== text) words.textContent = text; } }; };

function drawAim(doc, first, actions) {
  const industries = ticks(doc, { label: 'Industry', path: ['industries'], options: Object.keys(INDUSTRIES), value: first.answers.industries, max: 2, notSure: true, other: true }, actions);
  const unsure = el(doc, 'p', { class: 'jr-note', text: NOT_SURE_NOTE });
  const roles = ticks(doc, { label: 'Which roles interest you? Up to three. One is fine.', path: ['roles'], options: roleChoices(first.answers), value: first.answers.roles, max: 3, other: true }, actions);
  const why = line(doc, 'Your why: '), values = line(doc, 'Your values: '), strengths = line(doc, 'Your strengths: ');
  const work = pick(doc, { label: 'What kind of work suits you right now?', path: ['workType'], options: WORK_TYPES, value: first.answers.workType }, actions);
  const travel = pick(doc, { label: 'How far could you travel to work?', path: ['travel'], options: TRAVEL, value: first.answers.travel }, actions);
  const rolesCard = card(doc, roles.node);
  const fit = card(doc, el(doc, 'p', { class: 'jr-q', text: 'How it fits you' }), el(doc, 'p', { class: 'jr-small', text: 'A quick look, not a verdict. You decide.' }),
    why.node, values.node, strengths.node, work.node, travel.node,
    el(doc, 'div', { class: 'jr-row' }, el(doc, 'button', { class: 'app-btn app-btn-plum', attrs: { type: 'button' }, on: { click: () => actions.go('resume') } }, 'Next: your resume')));

  function update(view) {
    const a = view.answers, picked = list(a.industries), sure = picked.filter((i) => i !== NOT_SURE);
    industries.set(a.industries);
    roles.set(a.roles, roleChoices(a));
    unsure.hidden = !picked.includes(NOT_SURE);
    rolesCard.hidden = sure.length === 0;   // an industry of their own has no list of roles: they type them
    fit.hidden = list(a.roles).length === 0 || sure.length === 0;
    why.set(answersOf(view.ctx, 'pp').sentence || 'not done yet');
    values.set(topValues(answersOf(view.ctx, 'vl')).join(', ') || 'not done yet');
    strengths.set(list(answersOf(view.ctx, 'st').cs).join(', ') || 'not done yet');
    work.set(a.workType);
    travel.set(a.travel);
  }
  update(first);
  const node = el(doc, 'div', { class: 'jr-stack' },
    guide(doc, 'Let’s get clear on what you’re aiming for. Which industry would you like to work in? Pick one or two. Your industry and role shape your resume, your LinkedIn headline, your search words and your cover letter.'),
    card(doc, industries.node, unsure), rolesCard, fit);
  return { node, update };
}

const DRAWERS = { aim: drawAim };
// The other sections add themselves here (journey/roadmap/resume.mjs, letters.mjs).
export const addSection = (id, draw) => { DRAWERS[id] = draw; };

export function drawKit(doc, first, actions) {
  let open = null;   // { id, node, update } for the section now drawn
  const slot = el(doc, 'div', { class: 'jr-stack' });
  const chips = SECTIONS.map(([id]) => button(doc, 'jr-chip', '', () => actions.go(id)));
  function update(view) {
    const a = view.answers, kit = kitStatus(a);
    const done = { aim: list(a.roles).length > 0, resume: kit.resume, linkedin: kit.linkedin, cover: kit.cover };
    SECTIONS.forEach(([id, label], i) => {
      const text = (done[id] ? '✓ ' : '') + label;
      if (chips[i].textContent !== text) chips[i].textContent = text;
      chips[i].setAttribute('aria-pressed', String(view.tab === id));
    });
    if (open && open.id === view.tab) { open.update(view); return; }
    const drawn = Object.hasOwn(DRAWERS, view.tab) ? DRAWERS[view.tab](doc, view, actions) : null;
    open = drawn ? { id: view.tab, ...drawn } : { id: view.tab, update() {} };
    fill(doc, slot, drawn ? drawn.node : null);
  }
  update(first);
  return { node: el(doc, 'div', { class: 'jr-stack' }, el(doc, 'div', { class: 'jr-chips', attrs: { role: 'group', 'aria-label': 'Parts of your kit' } }, chips), slot), update };
}
