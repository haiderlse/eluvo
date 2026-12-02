// The Roadmap's jobs, as a board (plan 7): her six stages across the top, the jobs at the stage picked as cards moved
// on by a button, and a job opened as a sheet over the page with her help for its stage (job.mjs). Above them, as
// before: searches and applications this week, a way to log a search, and a job to add. In the wording of the trial (version 1794966428-ef0b, lines 1176 to 1192).
import { el, fill } from '../dom.mjs';
import { button } from '../kinds-base.mjs';
import { dayKey } from '../dates.mjs';
import { planOf, weekCounts, knockbacks, newJob, TRACKER_FULL, MOST_JOBS } from '../content/roadmap.mjs';
import { stat } from './parts.mjs';
import { STATUSES } from '../content/roadmap-data.mjs';
import { drawJob, moveJob, appliedAgo, stageOf, keyOf } from './job.mjs';
import { addTab } from './hub.mjs';

const arr = (v) => (Array.isArray(v) ? v : []);
const ACCEPTED = 'Accepted a job offer: ';
const SAME_TAP = 300;
const LAST_MOVE = STATUSES.indexOf('Offer');   // a job is moved on by one button as far as an offer
// What Tab can reach under a node: nothing hidden, and of a closed disclosure only its summary.
const TABBED = ['button', 'input', 'textarea', 'select', 'a', 'summary'];
function controls(node) {
  if (!node || typeof node.tagName !== 'string' || node.hidden) return [];
  const tag = node.tagName.toLowerCase(), kids = Array.from(node.childNodes || []);
  const open = tag !== 'details' || node.open || node.getAttribute('open') != null;
  return [...(TABBED.includes(tag) && node.getAttribute('tabindex') !== '-1' ? [node] : []), ...(open ? kids : kids.filter((k) => k && typeof k.tagName === 'string' && k.tagName.toLowerCase() === 'summary')).flatMap(controls)];
}
let made = 0;
// A box that is not part of the saved document: what is typed here becomes a job only when it is saved.
function loose(doc, label, max) {
  const id = 'jr-new-' + (made += 1);
  const input = el(doc, 'input', { class: 'jr-input', attrs: { id, type: 'text', maxlength: max } });
  return { input, node: el(doc, 'div', { class: 'jr-field' }, el(doc, 'label', { attrs: { for: id }, text: label }), input) };
}

function drawTracker(doc, first, outer) {
  let view = first, listed = null, movedAt = -Infinity;
  const start = first.want && STATUSES.includes(first.want.stage) ? first.want.stage : STATUSES.find((s) => arr(first.answers.tracker).some((j) => stageOf(j) === s));
  let stage = start || STATUSES[0], sheet = null;   // sheet: { id, index, card, node, title } for the job now open
  const opens = new Map();   // each job's Open button, to give focus back to
  // marking a job accepted is a Courage moment, once for that job; a job given a stage is followed there; the job
  // that is open is shut before it is taken out (a job kept without an id is named by its place, which the next takes)
  const actions = { ...outer, drop(path, index) {
    if (path[0] === 'tracker' && sheet && sheet.index === index) shut(true);
    outer.drop(path, index);
  }, put(path, value) {
    if (path[0] === 'tracker' && path[2] === 'status') stage = value;
    outer.put(path, value);
    if (path[0] !== 'tracker' || path[2] !== 'accepted' || value !== true) return;
    const note = ACCEPTED + view.answers.tracker[path[1]].title;
    if (!arr(view.answers.moments).some((m) => m.note === note)) outer.add(['moments'], { kind: 'C', name: 'Courage', note: note.slice(0, 200), at: view.now });
  } };
  const stats = el(doc, 'div', { class: 'jr-stats' });
  const knock = el(doc, 'div', { class: 'jr-warn jr-stack' });
  const title = loose(doc, 'Job title', 200), employer = loose(doc, 'Employer', 200), link = loose(doc, 'Link (optional)', 2000);
  function save() {
    const name = String(title.input.value || '').trim(), jobs = arr(view.answers.tracker);
    if (!name) { actions.say('Add the job title.'); return; }
    if (jobs.length >= MOST_JOBS) { actions.say(TRACKER_FULL); return; }
    stage = STATUSES[0];
    actions.add(['tracker'], newJob(name, String(employer.input.value || '').trim(), String(link.input.value || '').trim(), view.now, jobs.length), true);
    for (const box of [title, employer, link]) box.input.value = '';
  }
  const adder = el(doc, 'details', { class: 'jr-acc', attrs: { open: arr(first.answers.tracker).length === 0 } }, el(doc, 'summary', { text: 'Add a job you found' }),
    el(doc, 'div', { class: 'jr-stack' }, title.node, employer.node, link.node, el(doc, 'div', { class: 'jr-row' }, el(doc, 'button', { class: 'app-btn app-btn-plum', attrs: { type: 'button' }, on: { click: save } }, 'Save to my tracker'))));
  // After a job is moved the page shifts under the finger: a tap straight after it is the same tap, whatever it lands on.
  const sameTap = () => { const t = typeof actions.now === 'function' ? actions.now() : null; return t != null && t - movedAt < SAME_TAP; };
  const tabs = STATUSES.map((s) => button(doc, 'jr-rm-stage', '', () => { if (sameTap()) return; stage = s; draw(); }));
  const list = el(doc, 'div', { class: 'jr-stack' }), empty = el(doc, 'p', { class: 'jr-rm-empty' }), slot = el(doc, 'div'), behind = el(doc, 'div', { class: 'jr-stack jr-rm-behind' });
  const none = el(doc, 'div', { class: 'jr-card' }, el(doc, 'b', { text: 'No jobs saved yet' }),
    el(doc, 'p', { class: 'jr-small', text: 'When you find a job you like, add it above. Your tracker helps at every stage: tailoring your application, following up, interview prep and offers.' }));

  // A second tap straight after a job is moved is the same tap: the job that took its place stays where it is.
  function move(id) {
    if (sameTap()) return;
    if (typeof actions.now === 'function') movedAt = actions.now();
    const jobs = arr(view.answers.tracker), i = jobs.findIndex((j, n) => keyOf(j, n) === id);
    if (i < 0) return;
    moveJob(actions, i, jobs[i], STATUSES[STATUSES.indexOf(stageOf(jobs[i])) + 1], view.now);
    tabs[STATUSES.indexOf(stage)].focus();   // the button they tapped has gone with the card: focus goes to the stage the job is now at
  }
  function card([job, id]) {
    const n = STATUSES.indexOf(stageOf(job)), ago = job.status === 'Applied' ? appliedAgo(job, view.now) : null;
    const open = button(doc, 'app-btn app-btn-plum', 'Open', () => { if (!sameTap()) openJob(id); });
    opens.set(id, open);
    return el(doc, 'div', { class: 'jr-rm-job' }, el(doc, 'div', { class: 'jr-jobname' }, el(doc, 'b', { text: job.title }), job.employer ? el(doc, 'span', { class: 'jr-small', text: job.employer }) : null),
      ago ? el(doc, 'p', { class: ago.days >= 7 ? 'jr-rm-nudge' : 'jr-small', text: ago.days >= 7 ? 'It’s been ' + ago.days + ' days.' : ago.words }) : null,
      el(doc, 'div', { class: 'jr-row' }, open, n >= 0 && n < LAST_MOVE ? button(doc, 'app-btn app-btn-line', 'Move to ' + STATUSES[n + 1], () => move(id)) : null));
  }

  // ---------- a job, opened ----------
  function shut(giveFocus) {
    if (!sheet) return;
    behind.removeAttribute('inert');
    const id = sheet.id;
    sheet = null;
    fill(doc, slot);
    if (!giveFocus) return;
    const to = opens.get(id) || tabs[STATUSES.indexOf(stage)];
    if (to && typeof to.focus === 'function') to.focus();
  }
  function keys(e) {
    if (e.key === 'Escape') { e.preventDefault(); shut(true); return; }
    if (e.key !== 'Tab' || !sheet) return;
    // Tab stays in the sheet: from its last control round to its first (and back); anywhere else it goes on as usual
    const all = controls(sheet.panel), at = all.indexOf(doc.activeElement), edge = e.shiftKey ? 0 : all.length - 1;
    if (!all.length || (at !== edge && doc.activeElement !== sheet.panel && doc.activeElement !== sheet.heading)) return;
    if (at !== edge && e.shiftKey === false) return;   // from the sheet or its heading, forward is the browser's
    e.preventDefault();
    all[e.shiftKey ? all.length - 1 : 0].focus();
  }
  function openJob(id) {
    const jobs = arr(view.answers.tracker), index = jobs.findIndex((j, n) => keyOf(j, n) === id);
    if (index < 0) { shut(false); return; }
    const titleId = 'jr-job-title-' + (made += 1), job = jobs[index];
    const heading = el(doc, 'h2', { class: 'jr-drawer-title', attrs: { id: titleId, tabindex: -1 }, text: job.title });
    const panel = el(doc, 'div', { class: 'jr-drawer-sheet', attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': titleId, tabindex: -1 }, on: { keydown: keys } },
      el(doc, 'div', { class: 'jr-rm-sheethead' }, heading, button(doc, 'jr-link', 'Close', () => { if (!sameTap()) shut(true); })));
    // the second half of a double tap on Open lands in the sheet: nothing in it acts in that moment
    if (typeof actions.now === 'function') movedAt = actions.now();
    const calm = (fn) => (...args) => { if (!sameTap()) fn(...args); };
    const drawn = drawJob(doc, index, view, { ...actions, put: calm(actions.put), add: calm(actions.add), drop: calm(actions.drop) });
    panel.appendChild(drawn.node);
    sheet = { id, index, card: drawn, panel, heading };
    behind.setAttribute('inert', '');   // the board behind cannot be reached while a job is open
    fill(doc, slot, el(doc, 'div', { class: 'jr-drawer' }, el(doc, 'button', { class: 'jr-drawer-scrim', attrs: { type: 'button', 'aria-label': 'Close', tabindex: -1 }, on: { click: () => { if (!sameTap()) shut(true); } } }), panel));
    heading.focus();
  }

  function draw() {
    const a = view.answers, jobs = arr(a.tracker), here = jobs.map((j, n) => [j, keyOf(j, n)]).filter(([j]) => stageOf(j) === stage);
    tabs.forEach((b, n) => {
      const text = STATUSES[n] + ' (' + jobs.filter((j) => stageOf(j) === STATUSES[n]).length + ')';
      if (b.textContent !== text) b.textContent = text;
      b.setAttribute('aria-pressed', String(STATUSES[n] === stage));
    });
    // the cards are drawn again only when what they show changes, not at every keystroke in the sheet
    const sig = [stage, dayKey(view.now), ...here.map(([j, id]) => [id, j.title, j.employer, (j.dates && j.dates.Applied) || ''].join('\t'))].join('\n');
    if (sig !== listed) { listed = sig; opens.clear(); fill(doc, list, here.map(card)); }
    const quiet = jobs.length > 0 && here.length === 0 ? 'Nothing at “' + stage + '” yet.' : '';
    if (empty.textContent !== quiet) empty.textContent = quiet;
    empty.hidden = !quiet;
    none.hidden = jobs.length > 0;
  }

  function update(next) {
    view = next;
    const a = view.answers, jobs = arr(a.tracker), plan = planOf(a, view.now), week = weekCounts(a, view.now);
    const of = (n, target) => n + (target ? ' / ' + target : '');
    fill(doc, stats, stat(doc, 'Searches this week', of(week.searches, plan.searches)), stat(doc, 'Applications this week', of(week.apps, plan.apps)),
      stat(doc, 'Interviews', jobs.filter((j) => j.dates && j.dates.Interview).length));
    const run = knockbacks(a) >= 3, built = (view.built.cf ? 'c' : '') + (view.built.iv ? 'i' : '');
    knock.hidden = !run;
    if (run && knock.built !== built) {
      knock.built = built;
      fill(doc, knock, el(doc, 'b', { text: 'That’s a few “not this time” in a row.' }),
        el(doc, 'p', { class: 'jr-fit', text: 'That’s normal, and it’s hard. It’s not a verdict on you. Want to look at what to tweak, try the Confidence Builder, or take a short break?' }),
        el(doc, 'div', { class: 'jr-row' }, view.built.cf ? el(doc, 'a', { class: 'app-btn app-btn-plum', attrs: { href: '#/cf' } }, 'Confidence Builder') : null,
          view.built.iv ? el(doc, 'a', { class: 'app-btn app-btn-line', attrs: { href: '#/iv' } }, 'Practise interviews') : null));
    }
    draw();
    if (!sheet) return;
    const index = jobs.findIndex((j, n) => keyOf(j, n) === sheet.id);
    if (index < 0) shut(true);                                   // the open job was removed
    else if (index !== sheet.index) openJob(sheet.id);           // its place in the list changed
    else sheet.card.update(view);
  }
  update(first);
  let loggedAt = -Infinity;
  const log = () => {
    const t = typeof actions.now === 'function' ? actions.now() : null;
    if (t != null) { if (t - loggedAt < SAME_TAP) return; loggedAt = t; }   // a double tap is one search
    actions.add(['searches'], dayKey(view.now));
    actions.say('Search logged. Nice.');
  };
  fill(doc, behind, stats,
    el(doc, 'div', { class: 'jr-stack' }, el(doc, 'div', { class: 'jr-row' }, button(doc, 'app-btn app-btn-plum', '+ I did a job search', log)),
      el(doc, 'p', { class: 'jr-small', text: 'Look on SEEK, Indeed, company websites, walk in with your resume, or ask people you know.' })),
    knock, adder, el(doc, 'div', { class: 'jr-rm-stages', attrs: { role: 'group', 'aria-label': 'Stage' } }, tabs), list, empty, none);
  return { node: el(doc, 'div', { class: 'jr-stack' }, behind, slot), update };
}

addTab('tracker', drawTracker);
