// The Roadmap: your job-ready kit and monthly plan. It is a sheet (journey/sheet.mjs): one document, not a run of
// steps. This file says what the document may hold and works out what the page shows from it; the screens are in
// journey/roadmap/. Her wording is the trial's (version 1794966428-ef0b, lines 969 to 1249).
import { text, long, number, flag, choice, list, record, rows, table } from '../schema.mjs';
import { dayKey, monthKey, weekStart } from '../dates.mjs';
import { STATUSES, FIT, CHECKLIST, TIME_RANGE } from './roadmap-data.mjs';

export const TABS = Object.freeze([['kit', 'Job-ready kit'], ['month', 'This month'], ['tracker', 'Tracker'], ['checkin', 'Check-in'], ['review', 'Monthly review']]);
export const SECTIONS = Object.freeze([['aim', 'What you’re aiming for'], ['resume', 'Your resume'], ['linkedin', 'LinkedIn (optional)'], ['cover', 'Cover letter starter']]);
export const WORK_TYPES = Object.freeze(['Casual', 'Part-time', 'Full-time', 'Any']);
export const TRAVEL = Object.freeze(['Close to home', 'Up to 30 minutes', 'Up to an hour', 'Anywhere']);
export const HAS_LINKEDIN = Object.freeze(['Yes', 'No, let’s set one up', 'Not now']);
export const VOICE_WHEN = Object.freeze(['Searching', 'Applying', 'Phone calls', 'Interviews', 'Hearing back']);
export const FREQ = Object.freeze(['Every week', 'Every two weeks', 'Just the monthly review', 'I’ll come back when I’m ready']);
export const FEEL = Object.freeze(['Good', 'Okay', 'Hard']);
export const ADJUST = Object.freeze(['Keep my targets', 'Make them smaller', 'Ask someone to help']);

const day = () => text(10);
const PLAN = record({ time: choice(Object.keys(TIME_RANGE)), searches: number(0, 99), apps: number(0, 99), milestones: list(text(), 3), voiceWhen: list(choice(VOICE_WHEN), 5), helper: text(), freq: choice(FREQ), set: flag() });
const JOB = { id: text(24), title: text(), employer: text(), link: text(500), status: choice(STATUSES), dates: record(Object.fromEntries(STATUSES.map((s) => [s, day()]))),
  fit: list(choice(FIT), 3), ad: long(4000), check: list(choice(CHECKLIST), 4), accepted: flag() };

// What the document may hold. Every field is optional. `resume` is filled in by journey/content/resume.mjs.
export const fieldsOf = (resume) => ({
  sec: choice(SECTIONS.map((s) => s[0])),
  industries: list(text(60), 2), roles: list(text(), 3), workType: choice(WORK_TYPES), travel: choice(TRAVEL),
  resume,
  linkedin: record({ has: choice(HAS_LINKEDIN), headline: text(), about: long(1200), status: choice(['done']) }),
  cover: record({ text: long(3000), ready: flag() }),
  plans: table(PLAN, 36, /^\d{4}-\d{2}$/),
  tracker: rows(JOB, 100),
  searches: list(day(), 400, true),
  checkins: rows({ date: day(), feel: choice(FEEL), adjust: choice(ADJUST), searches: number(0, 999), apps: number(0, 999) }, 120, true),
  reviews: rows({ month: text(7), well: long(), way: long(), change: long() }, 36, true),
  moments: rows({ kind: choice(['C', 'V']), name: text(60), note: text(), at: number(0, 9e15) }, 200, true),
});

const arr = (v) => (Array.isArray(v) ? v : []);
const dated = (job, status) => (job && job.dates && typeof job.dates[status] === 'string' ? job.dates[status] : '');
// Her two cuts to a ticket's name for a resume line.
export const shortTicket = (t) => t.replace(/ \(.*\)/, '').replace('Driver’s licence', 'Driver Licence');

// Which kit pieces are ready. LinkedIn is optional: it is ticked, and never one of the three.
export function kitStatus(a) {
  const aim = arr(a.industries).length > 0 && arr(a.roles).length > 0;
  const resume = Boolean(a.resume && a.resume.ready), cover = Boolean(a.cover && a.cover.ready);
  return { done: [aim, resume, cover].filter(Boolean).length, total: 3, aim, resume, linkedin: Boolean(a.linkedin && a.linkedin.status === 'done'), cover };
}

export const planOf = (a, now) => (a.plans && Object.hasOwn(a.plans, monthKey(now)) ? a.plans[monthKey(now)] : {});

// This week's searches, and jobs marked Applied this week (the week starts on Monday, the phone's own).
export function weekCounts(a, now) {
  const from = dayKey(weekStart(now));
  return { searches: arr(a.searches).filter((d) => d >= from).length, apps: arr(a.tracker).filter((j) => dated(j, 'Applied') >= from && dated(j, 'Applied') !== '').length };
}

// "Not this time" in a row, most recent first: an interview or an offer since then ends the run.
export function knockbacks(a) {
  const ended = arr(a.tracker).filter((j) => dated(j, 'Not this time') || dated(j, 'Offer') || dated(j, 'Interview'))
    .map((j) => ({ status: j.status, date: dated(j, j.status) }))
    .sort((x, y) => y.date.localeCompare(x.date));
  const stop = ended.findIndex((x) => x.status !== 'Not this time');
  return stop < 0 ? ended.length : stop;
}

// A month's numbers for the review. moments: the journey's, when handed in; the Roadmap's own otherwise.
export function monthCounts(a, key, moments = arr(a.moments)) {
  const n = (status) => arr(a.tracker).filter((j) => dated(j, status).startsWith(key)).length;
  return {
    searches: arr(a.searches).filter((d) => d.startsWith(key)).length, apps: n('Applied'),
    replies: n('Heard back') + n('Interview') + n('Offer'), interviews: n('Interview'), offers: n('Offer'),
    moments: moments.filter((m) => monthKey(m.at) === key).length,
  };
}

export const makeRoadmap = (resume) => ({
  id: 'rm',
  title: 'Roadmap',
  sheet: true,
  // its addresses: the kit's four sections and the four other tabs; `kit` (or nothing) opens the section last open
  tabs: Object.freeze([...SECTIONS.map((s) => s[0]), ...TABS.slice(1).map((t) => t[0])]),
  opens: (a) => (SECTIONS.some((s) => s[0] === a.sec) ? a.sec : 'aim'),
  schema: record(fieldsOf(resume)),
  // her rule: lit when all three kit pieces are ready, in progress once opened
  lit: (a) => (kitStatus(a).done === 3 ? 'done' : 'partial'),
  seed: () => ({}),
  summary: (a) => { const k = kitStatus(a), jobs = arr(a.tracker).length; return k.done ? k.done + ' of ' + k.total + ' kit pieces ready' + (jobs ? ' • ' + jobs + ' jobs tracked' : '') : ''; },
});
// Until the resume's own schema is written (journey/content/resume.mjs), the resume holds only whether it is ready.
export const roadmap = makeRoadmap(record({ ready: flag() }));
