// The interview someone named at the front door (the owner's go-ahead of 6 December 2026): its row for their board, at
// her "Interview" stage so her countdown opens for it (journey/roadmap/countdown.mjs), and the card the map shows for a
// job at that stage: the days to go, then, the day after, "How did it go?". The card is on the map only: nothing is
// sent and no reminder is made. Its words are ours and wait for her (journey/wording-changes.json, today.job).
import { areaOf } from './engine.mjs';
import { newJob, MOST_JOBS } from './content/roadmap.mjs';
import { dayKey, longDay } from './dates.mjs';

const said = (v, most) => (typeof v === 'string' ? v.trim().slice(0, most) : '');
const isDay = (v) => typeof v === 'string' && longDay(v) !== '';
const dayOf = (key) => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d).getTime(); };
const daysTo = (day, now) => Math.round((dayOf(day) - dayOf(dayKey(now))) / 86400000);
const heading = (job) => job.title + (job.employer ? ' at ' + job.employer : '');

// A job as they typed it at the door: { title, employer, day, time, place }. Nothing typed, no row.
export function jobRow(job, now, count) {
  const j = job && typeof job === 'object' ? job : {};
  const day = isDay(j.day) ? j.day : '', time = said(j.time, 60), place = said(j.place, 200), employer = said(j.employer, 200);
  // what they know is kept even without the job's name (found on the live site, 7 December 2026): it is then called
  // "Interview", which they can change on their board
  const title = said(j.title, 200) || (employer || day || time || place ? 'Interview' : '');
  if (!title) return null;
  const date = [day ? longDay(day) : '', time].filter(Boolean).join(', ');
  const base = newJob(title, employer, '', now, count);
  return { ...base, status: 'Interview', dates: { ...base.dates, Interview: dayKey(now) },
    iv: { ...(date ? { date } : {}), ...(place ? { place } : {}), ...(day ? { on: day } : {}) } };
}

// Put it on their board: the Roadmap is opened for them first, as visiting it does. A board that is full adds nothing.
export function addInterview(dispatch, get, job, now) {
  const count = (Array.isArray(areaOf(get(), 'rm').answers.tracker) ? areaOf(get(), 'rm').answers.tracker : []).length;
  const row = count < MOST_JOBS ? jobRow(job, now, count) : null;
  if (!row) return false;
  dispatch({ type: 'start', area: 'rm' });
  dispatch({ type: 'add', area: 'rm', path: ['tracker'], row, first: true });
  return true;
}

// The map's card for the first job at "Interview" whose countdown is not yet saved; null when there is none.
export function interviewCard(journey, now) {
  const jobs = areaOf(journey, 'rm').answers.tracker;
  const job = (Array.isArray(jobs) ? jobs : []).find((j) => j && j.status === 'Interview' && !(j.iv && j.iv.done));
  if (!job || typeof now !== 'number') return null;
  const iv = job.iv || {}, href = '#/rm/count';
  const days = isDay(iv.on) ? daysTo(iv.on, now) : null;
  if (days !== null && days < 0) return { title: 'How did it go?', line: 'Your interview for ' + heading(job) + '. Two quick questions while it’s fresh.', button: 'Tell me how it went', href };
  const title = days === null ? 'Your interview' : 'Interview ' + (days === 0 ? 'today' : days === 1 ? 'tomorrow' : 'in ' + days + ' days');
  return { title, line: heading(job) + '.' + (iv.date ? ' ' + iv.date + '.' : ''), button: 'Open my checklist', href };
}
