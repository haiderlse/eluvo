// The Roadmap's third tab: the job tracker. Searches and applications this week, a way to log a search, a job to add,
// and each job on its own card. In the wording of the trial (version 1794966428-ef0b, lines 1176 to 1192).
import { el, fill } from '../dom.mjs';
import { button } from '../kinds-base.mjs';
import { dayKey } from '../dates.mjs';
import { planOf, weekCounts, knockbacks, newJob, TRACKER_FULL, MOST_JOBS } from '../content/roadmap.mjs';
import { stat } from './parts.mjs';
import { drawJob } from './job.mjs';
import { addTab } from './hub.mjs';

const arr = (v) => (Array.isArray(v) ? v : []);
const ACCEPTED = 'Accepted a job offer: ';
let made = 0;
// A box that is not part of the saved document: what is typed here becomes a job only when it is saved.
function loose(doc, label, max) {
  const id = 'jr-new-' + (made += 1);
  const input = el(doc, 'input', { class: 'jr-input', attrs: { id, type: 'text', maxlength: max } });
  return { input, node: el(doc, 'div', { class: 'jr-field' }, el(doc, 'label', { attrs: { for: id }, text: label }), input) };
}

function drawTracker(doc, first, outer) {
  let view = first, cards = [], listed = null;
  // marking a job accepted is a Courage moment, once for that job
  const actions = { ...outer, put(path, value) {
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
    actions.add(['tracker'], newJob(name, String(employer.input.value || '').trim(), String(link.input.value || '').trim(), view.now, jobs.length), true);
    for (const box of [title, employer, link]) box.input.value = '';
  }
  const adder = el(doc, 'details', { class: 'jr-acc', attrs: { open: arr(first.answers.tracker).length === 0 } }, el(doc, 'summary', { text: 'Add a job you found' }),
    el(doc, 'div', { class: 'jr-stack' }, title.node, employer.node, link.node, el(doc, 'div', { class: 'jr-row' }, el(doc, 'button', { class: 'app-btn app-btn-plum', attrs: { type: 'button' }, on: { click: save } }, 'Save to my tracker'))));
  const list = el(doc, 'div', { class: 'jr-stack' });
  const none = el(doc, 'div', { class: 'jr-card' }, el(doc, 'b', { text: 'No jobs saved yet' }),
    el(doc, 'p', { class: 'jr-small', text: 'When you find a job you like, add it above. Your tracker helps at every stage: tailoring your application, following up, interview prep and offers.' }));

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
    // the cards are drawn again only when the jobs themselves change (one added or removed), not when one is edited
    const ids = jobs.map((j) => j.id).join('\n');
    if (ids !== listed) { listed = ids; cards = jobs.map((_, i) => drawJob(doc, i, view, actions)); fill(doc, list, cards.map((c) => c.node)); } else cards.forEach((c) => c.update(view));
    none.hidden = jobs.length > 0;
  }
  update(first);
  const log = () => { actions.add(['searches'], dayKey(view.now)); actions.say('Search logged. Nice.'); };
  return { node: el(doc, 'div', { class: 'jr-stack' }, stats,
    el(doc, 'div', { class: 'jr-stack' }, el(doc, 'div', { class: 'jr-row' }, button(doc, 'app-btn app-btn-plum', '+ I did a job search', log)),
      el(doc, 'p', { class: 'jr-small', text: 'Look on SEEK, Indeed, company websites, walk in with your resume, or ask people you know.' })),
    knock, adder, list, none), update };
}

addTab('tracker', drawTracker);
