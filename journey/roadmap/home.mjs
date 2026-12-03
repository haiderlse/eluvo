// The Roadmap's home base (plan 7; the sessions design, section 9): the resume as a page filling in, this week against
// the plan, the jobs by stage, the four kit sessions and the monthly rhythm. Everything here opens a screen of the
// Roadmap; nothing is typed here.
import { el, fill } from '../dom.mjs';
import { button } from '../kinds-base.mjs';
import { dayKey, monthKey, monthName } from '../dates.mjs';
import { SECTIONS, TABS, kitStatus, planOf, weekCounts, climbOf } from '../content/roadmap.mjs';
import { STATUSES } from '../content/roadmap-data.mjs';
import { RESUME_PARTS, filledParts, resumeOf, resumeLines } from '../content/resume.mjs';
import { drawPaper } from './paper.mjs';
import { stageOf } from './job.mjs';
import { answersOf } from '../engine.mjs';

const arr = (v) => (Array.isArray(v) ? v : []);
const READY = 'Your resume is ready. Update it any time you get a new shift, course or skill.';
const MINUTES = { aim: 'About 5 minutes', resume: 'About 15 minutes', linkedin: 'About 5 minutes', cover: 'About 5 minutes' };
const labelOf = (id) => TABS.find((t) => t[0] === id)[1];
const SAME_TAP = 300;

// One number of the week: how many, of how many planned, with a pip for each.
function count(doc, what) {
  const n = el(doc, 'b', { class: 'jr-rm-n' }), pips = el(doc, 'div', { class: 'jr-rm-pips', attrs: { 'aria-hidden': 'true' } });
  return { node: el(doc, 'div', { class: 'jr-rm-count' }, n, el(doc, 'span', { class: 'jr-small', text: what }), pips),
    set(done, target) {
      const text = done + (target ? ' of ' + target : '');
      if (n.textContent === text) return;
      n.textContent = text;
      fill(doc, pips, Array.from({ length: Math.min(12, Math.max(done, target || 0)) }, (_, i) => el(doc, 'i', { class: i < done ? 'jr-rm-pip-on' : '' })));
    } };
}

// A row that opens a screen: its name, a line under it, and a word for where it stands.
function row(doc, title, open) {
  const sub = el(doc, 'span', { class: 'jr-small' }), badge = el(doc, 'span', { class: 'jr-rm-badge' });
  const node = el(doc, 'button', { class: 'jr-rm-go', attrs: { type: 'button' }, on: { click: open } }, el(doc, 'span', { class: 'jr-rm-go-t' }, el(doc, 'b', { text: title }), sub), badge);
  return { node, set(line, word) { if (sub.textContent !== line) sub.textContent = line; sub.hidden = !line; if (badge.textContent !== word) badge.textContent = word; badge.hidden = !word; badge.className = 'jr-rm-badge' + (word === 'Done' ? ' jr-rm-done' : ''); } };
}

const block = (doc, heading, ...kids) => el(doc, 'section', { class: 'jr-stack jr-rm-block' }, el(doc, 'h2', { class: 'jr-rm-h', text: heading }), kids);

export function drawHome(doc, first, actions) {
  let view = first, loggedAt = -Infinity, staged = null;
  const paper = drawPaper(doc), cap = el(doc, 'b', { class: 'jr-rm-cap' }), ready = el(doc, 'p', { class: 'jr-small', text: READY }), todos = el(doc, 'div', { class: 'jr-rm-todos' });
  const onward = button(doc, 'app-btn app-btn-plum', '', () => actions.go('resume'));
  const searches = count(doc, 'searches'), apps = count(doc, 'applications');
  const log = () => {
    const t = typeof actions.now === 'function' ? actions.now() : null;
    if (t != null) { if (t - loggedAt < SAME_TAP) return; loggedAt = t; }   // a double tap is one search
    actions.add(['searches'], dayKey(view.now));
    actions.say('Search logged. Nice.');
  };
  const stages = el(doc, 'div', { class: 'jr-rm-stages' }), none = el(doc, 'p', { class: 'jr-small', text: 'No jobs saved yet' });
  const kit = SECTIONS.map(([id, title]) => ({ id, ...row(doc, title, () => actions.go(id)) }));
  const climb = row(doc, 'One rung at a time', () => actions.go('ladder'));
  const month = row(doc, labelOf('month'), () => actions.go('month')), checkin = row(doc, labelOf('checkin'), () => actions.go('checkin')), review = row(doc, labelOf('review'), () => actions.go('review'));

  function update(next) {
    view = next;
    const a = view.answers, R = resumeOf(a, view.ctx), filled = filledParts(R), k = kitStatus(a), plan = planOf(a, view.now), week = weekCounts(a, view.now), name = monthName(monthKey(view.now));
    paper.set(resumeLines(R));
    const caption = R.ready ? '' : 'Your resume: ' + filled.filter(Boolean).length + ' of ' + filled.length + ' sections';
    if (cap.textContent !== caption) cap.textContent = caption;
    cap.hidden = R.ready;
    ready.hidden = !R.ready;
    const missing = R.ready ? '' : RESUME_PARTS.filter((_, i) => filled[i] === false).join('\n');
    if (todos.listed !== missing) { todos.listed = missing; fill(doc, todos, missing ? missing.split('\n').map((t) => el(doc, 'span', { class: 'jr-rm-todo', text: t })) : null); }
    todos.hidden = !missing;
    const word = R.ready ? 'See the whole page' : 'Keep going';
    if (onward.textContent !== word) onward.textContent = word;
    searches.set(week.searches, plan.searches);
    apps.set(week.apps, plan.apps);
    const jobs = arr(a.tracker), at = STATUSES.map((s) => [s, jobs.filter((j) => stageOf(j) === s).length]).filter((x) => x[1] > 0), sig = at.join('|');
    if (staged !== sig) { staged = sig; fill(doc, stages, at.map(([s, n]) => button(doc, 'jr-rm-stage', s + ' (' + n + ')', () => actions.go('tracker', { stage: s })))); }
    stages.hidden = at.length === 0;
    none.hidden = at.length > 0;
    const done = { aim: k.aim, resume: k.resume, linkedin: k.linkedin, cover: k.cover };
    for (const r of kit) r.set(MINUTES[r.id], done[r.id] ? 'Done' : r.id === 'linkedin' ? 'Optional' : '');
    month.set(plan.set ? 'Plan saved for ' + name : '', plan.set ? 'Done' : '');
    checkin.set('Thirty seconds', '');
    review.set('Look back at ' + name, '');
    // Confidence Builder's ladder, once it is built
    const cf = answersOf(view.ctx, 'cf'), c = climbOf(a, cf);
    climb.node.hidden = !(view.built.cf && view.built.cfDone && c.ladder.length > 0);
    climb.set(c.ticks.filter(Boolean).length + ' of ' + c.ladder.length + ' rungs climbed', c.next === -1 && c.ladder.length ? 'Done' : '');
  }
  update(first);
  const node = el(doc, 'div', { class: 'jr-stack jr-rm-home' },
    el(doc, 'div', { class: 'jr-rm-desk' }, el(doc, 'div', { class: 'jr-rm-paper' }, paper.node), todos, el(doc, 'div', { class: 'jr-rm-caprow' }, cap, ready, onward)),
    block(doc, 'This week', el(doc, 'div', { class: 'jr-rm-week' }, searches.node, apps.node),
      el(doc, 'div', { class: 'jr-row' }, button(doc, 'app-btn app-btn-plum', '+ I did a job search', log), button(doc, 'app-btn app-btn-line', labelOf('checkin'), () => actions.go('checkin')))),
    block(doc, 'Your jobs', stages, none, el(doc, 'div', { class: 'jr-row' }, button(doc, 'app-btn app-btn-line', 'Open my jobs', () => actions.go('tracker')))),
    block(doc, 'Your job-ready kit', kit.map((r) => r.node)),
    block(doc, 'Your rhythm', month.node, checkin.node, review.node, climb.node));
  return { node, update };
}
