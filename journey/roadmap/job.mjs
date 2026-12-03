// One job, opened from the board (plan 7: it is drawn in a sheet over the board): its title, her six stages, and what she offers at each stage. In the wording of the
// trial (version 1794966428-ef0b, lines 1193 to 1220). The part under the stages is drawn again only when the stage
// (or what it shows) changes, so a box being typed in is never replaced.
//   drawJob(doc, i, view, actions) -> { node, update(view) }      i: the job's place in the tracker
import { el, fill } from '../dom.mjs';
import { answersOf } from '../engine.mjs';
import { button } from '../kinds-base.mjs';
import { dayKey, daysBetween } from '../dates.mjs';
import { safeLink, followUp, feedbackAsk } from '../content/roadmap.mjs';
import { STATUSES, FIT, CHECKLIST } from '../content/roadmap-data.mjs';
import { resumeOf } from '../content/resume.mjs';
import { metVoice } from '../content/stretches.mjs';
import { topValues } from '../content/values.mjs';
import { copyBox, field, ticks, toggle } from './parts.mjs';

const small = (doc, text) => el(doc, 'p', { class: 'jr-small', text });
const para = (doc, text) => el(doc, 'p', { class: 'jr-fit', text });
const applied = (job) => (job.dates && job.dates.Applied) || '';
const nameOf = (view) => resumeOf(view.answers, view.ctx).name || view.ctx.name || '';

// What is under the stages, by stage. Each gives { nodes, set(job) }.
const STAGE = {
  Saved(doc, i, job, view, actions) {
    const fit = ticks(doc, { label: 'Quick fit check', quiet: true, path: ['tracker', i, 'fit'], options: FIT, value: job.fit }, actions);
    const ad = field(doc, { label: 'Paste the job ad, or what it asks for', path: ['tracker', i, 'ad'], value: job.ad, multi: true, max: 4000 }, actions);
    const check = ticks(doc, { label: 'Checklist', quiet: true, path: ['tracker', i, 'check'], options: CHECKLIST, value: job.check }, actions);
    const voice = metVoice(answersOf(view.ctx, 'sx'));
    return { nodes: [small(doc, 'Quick fit check'), fit.node,
      el(doc, 'details', { class: 'jr-acc' }, el(doc, 'summary', { text: 'Get this application ready' }), el(doc, 'div', { class: 'jr-stack' }, ad.node, small(doc, 'Checklist'), check.node,
        voice ? el(doc, 'p', { class: 'jr-note', text: 'Before you send: “' + voice.reply + '”' }) : null, small(doc, 'You send it yourself, then mark it Applied. Eluvo never applies for you.')))],
    set(next) { fit.set(next.fit); ad.set(next.ad); check.set(next.check); } };
  },
  Applied(doc, i, job, view, actions) {
    const days = daysBetween(applied(job), view.now), future = applied(job) > dayKey(view.now);
    if (days >= 7 && !future) return { nodes: [small(doc, 'It’s been ' + days + ' days. Here’s a short, polite follow-up you can send:'), copyBox(doc, followUp(job, nameOf(view)), 'Copy', actions)], set() {} };
    return { nodes: [small(doc, 'Applied ' + (days ? days + ' day' + (days > 1 ? 's' : '') + ' ago' : 'today') + '. If you haven’t heard back in a week or two, I’ll help you follow up.')], set() {} };
  },
  // her countdown for this interview (plan 9: a screen of the Roadmap, kept with this job)
  Interview: (doc, i, job, view, actions) => ({ nodes: [view.built.iv ? el(doc, 'div', { class: 'jr-row' }, button(doc, 'app-btn app-btn-plum', 'Get ready with Interview Ready', () => actions.go('count', { job: keyOf(job, i) }))) : null], set() {} }),
  Offer(doc, i, job, view, actions) {
    const top = topValues(answersOf(view.ctx, 'vl'));
    const accepted = toggle(doc, { label: 'I’ve accepted this job', path: ['tracker', i, 'accepted'], value: job.accepted }, actions);
    return { nodes: [el(doc, 'div', { class: 'jr-note jr-ok' }, el(doc, 'b', { text: 'Congratulations!' }),
      para(doc, 'Before you say yes: does it fit your values' + (top.length ? ' (' + top.join(', ') + ')' : '') + ', and the hours and travel you wanted? You decide.'), accepted.node)], set(next) { accepted.set(next.accepted); } };
  },
  'Not this time': (doc, i, job, view, actions) => ({ nodes: [para(doc, 'That’s part of it, and it’s not a verdict on you.'),
    el(doc, 'details', { class: 'jr-acc' }, el(doc, 'summary', { text: 'Ask for feedback (optional)' }), copyBox(doc, feedbackAsk(job, nameOf(view)), 'Copy', actions))], set() {} }),
};
// When the part under the stages must be drawn again.
const shows = (job, view) => [job.status, job.status === 'Applied' ? applied(job) + ':' + dayKey(view.now) : '', job.title, job.employer, view.built.iv, nameOf(view),
  (metVoice(answersOf(view.ctx, 'sx')) || {}).reply, topValues(answersOf(view.ctx, 'vl')).join()].join('|');

// The stage a job is at, and a name for it on the board. A job kept without a stage or an id (an older save) is at
// her first stage and named by its place.
export const stageOf = (job) => (STATUSES.includes(job && job.status) ? job.status : STATUSES[0]);
export const keyOf = (job, i) => (job && typeof job.id === 'string' && job.id ? job.id : 'n' + i);
// A job moved to a stage: the stage, and the day it first got there.
export function moveJob(actions, i, job, status, now) {
  actions.put(['tracker', i, 'status'], status);
  if (!(job.dates && job.dates[status])) actions.put(['tracker', i, 'dates', status], dayKey(now));
}
// How long since they applied, in her words for it (trial line 1205); a day ahead (the clock was set back) is today.
export function appliedAgo(job, now) {
  const days = daysBetween(applied(job), now), future = applied(job) > dayKey(now);
  return { days: future ? 0 : days, words: 'Applied ' + (days && !future ? days + ' day' + (days > 1 ? 's' : '') + ' ago' : 'today') };
}

export function drawJob(doc, i, first, actions) {
  let view = first, job = first.answers.tracker[i], under = null, shown = null;
  const head = el(doc, 'div', { class: 'jr-jobhead' });
  const extras = el(doc, 'div', { class: 'jr-stack' });
  const move = (status) => moveJob(actions, i, job, status, view.now);
  const stages = STATUSES.map((s) => button(doc, 'jr-chip', s, () => move(s)));
  function update(next) {
    view = next;
    job = view.answers.tracker[i];
    const link = safeLink(job.link), title = [job.title, job.employer, job.link].join('\n');
    if (head.shown !== title) {
      head.shown = title;
      fill(doc, head, el(doc, 'div', { class: 'jr-jobname' }, el(doc, 'b', { text: job.title }), job.employer ? el(doc, 'span', { class: 'jr-small jr-jobsep', text: ' • ' }) : null, job.employer ? el(doc, 'span', { class: 'jr-small', text: job.employer }) : null),
        // only a plain web address is a link; anything else they typed is shown as the text it is
        link ? el(doc, 'a', { class: 'jr-link', attrs: { href: link, target: '_blank', rel: 'noopener noreferrer' } }, 'Open ad') : job.link ? el(doc, 'p', { class: 'jr-small', text: job.link }) : null);
    }
    stages.forEach((b, n) => b.setAttribute('aria-pressed', String(job.status === STATUSES[n])));
    const now = shows(job, view);
    if (now === shown) { under.set(job); return; }
    shown = now;
    under = Object.hasOwn(STAGE, job.status) ? STAGE[job.status](doc, i, job, view, actions) : { nodes: [], set() {} };
    fill(doc, extras, under.nodes);
  }
  update(first);
  const node = el(doc, 'div', { class: 'jr-job' }, head, el(doc, 'div', { class: 'jr-chips', attrs: { role: 'group', 'aria-label': 'Status' } }, stages), extras,
    el(doc, 'div', { class: 'jr-row jr-end' }, button(doc, 'jr-link', 'Remove', () => actions.drop(['tracker'], i))));
  return { node, update };
}
