// The Roadmap: your job-ready kit and monthly plan. It is a sheet (journey/sheet.mjs): one document, not a run of
// steps. This file says what the document may hold and works out what the page shows from it; the screens are in
// journey/roadmap/. Her wording is the trial's (version 1794966428-ef0b, lines 969 to 1249).
import { text, long, number, flag, choice, list, record, rows, table } from '../schema.mjs';
import { dayKey, longDay, monthKey, weekStart } from '../dates.mjs';
import { STATUSES, FIT, CHECKLIST, TIME_RANGE } from './roadmap-data.mjs';
import { RESUME, shortTicket, resumeOf } from './resume.mjs';
import { C_PLAIN } from './roadmap-data.mjs';
import { answersOf } from '../engine.mjs';
import { lc, listJoin, NOT_SURE } from '../text.mjs';
import { topValues } from './values.mjs';

export { shortTicket };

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
const JOB = { id: text(24), title: text(), employer: text(), link: text(2000), status: choice(STATUSES), dates: record(Object.fromEntries(STATUSES.map((s) => [s, day()]))),
  fit: list(choice(FIT), 3), ad: long(4000), check: list(choice(CHECKLIST), 4), accepted: flag() };

// What the document may hold. Every field is optional. The resume's own fields are in journey/content/resume.mjs.
export const fieldsOf = (resume) => ({
  sec: choice(SECTIONS.map((s) => s[0])),
  industries: list(text(60), 2), roles: list(text(), 3), workType: choice(WORK_TYPES), travel: choice(TRAVEL),
  resume,
  linkedin: record({ has: choice(HAS_LINKEDIN), headline: text(), about: long(1200), status: choice(['done']) }),
  cover: record({ text: long(3000), ready: flag() }),
  plans: table(PLAN, 36, /^\d{4}-\d{2}$/),
  tracker: rows(JOB, 100),   // MOST_JOBS
  searches: list(day(), 400, true),
  checkins: rows({ date: day(), feel: choice(FEEL), adjust: choice(ADJUST), searches: number(0, 999), apps: number(0, 999) }, 120, true),
  reviews: rows({ month: text(7), well: long(), way: long(), change: long() }, 36, true),
  moments: rows({ kind: choice(['C', 'V']), name: text(60), note: text(), at: number(0, 9e15) }, 200, true),
});

const arr = (v) => (Array.isArray(v) ? v : []);
const dated = (job, status) => (job && job.dates && typeof job.dates[status] === 'string' ? job.dates[status] : '');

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

// ---------- her starting wording for LinkedIn and the cover letter (trial lines 1124, 1125 and 1146) ----------
const strings = (v) => arr(v).filter((x) => typeof x === 'string');
const serExamples = (st) => [0, 1, 2].map((i) => ({ skill: st['ser' + i + 'skill'], ex: st['ser' + i + 'ex'], res: st['ser' + i + 'res'] })).filter((x) => typeof x.ex === 'string' && x.ex.trim());

export function draftHeadline(rm, ctx) {
  const st = answersOf(ctx, 'st'), R = resumeOf(rm, ctx);
  // the industry up to its first comma, as she cuts it; none when there is none to name (wording change rm.linkedin.headline)
  const industry = strings(rm.industries).filter((i) => i !== NOT_SURE).map((i) => lc(i).split(',')[0])[0];
  const looking = ['Looking for', lc(rm.workType && rm.workType !== 'Any' ? rm.workType : 'casual'), industry, 'work'].filter(Boolean).join(' ') + (R.suburb ? ' in ' + R.suburb : '');
  return [strings(rm.roles)[0] || 'Customer service', ...strings(st.tickets).filter((t) => t !== 'None yet').slice(0, 2).map(shortTicket), looking].join(' | ');
}

export function draftAbout(rm, ctx) {
  const st = answersOf(ctx, 'st'), why = answersOf(ctx, 'pp').sentence, top = topValues(answersOf(ctx, 'vl')), R = resumeOf(rm, ctx);
  const cs = strings(st.cs).filter((c) => c !== NOT_SURE);
  return [
    why ? 'What drives me: ' + why.replace(/^To /, 'I want to ') : '',
    cs.length ? 'People know me as someone who ' + listJoin(cs.map((c) => lc(Object.hasOwn(C_PLAIN, c) ? C_PLAIN[c][0] : c))) + '.' : '',
    R.skills.length ? 'My skills include ' + listJoin(R.skills.slice(0, 4).map(lc)) + '.' : '',
    top.length ? 'I care about ' + listJoin(top.map(lc)) + '.' : '',
    'I’m looking for ' + lc(strings(rm.roles)[0] || 'entry-level') + ' roles where I can learn and grow.',
  ].filter(Boolean).join(' ');
}

export function draftCover(rm, ctx) {
  const st = answersOf(ctx, 'st'), why = answersOf(ctx, 'pp').sentence, R = resumeOf(rm, ctx);
  const examples = serExamples(st).slice(0, 2).map((x) => 'I have experience in ' + lc(x.skill || '') + '. ' + x.ex.trim() + (typeof x.res === 'string' && x.res.trim() ? ' ' + x.res.trim() : '')).join(' ');
  return ['Dear Hiring Manager,', '',
    'I’m writing to apply for the [role] position at [employer]. ' + (why ? 'I’m looking for work ' + lc(why.replace(/^To /, 'where I can ')) : 'I’m keen to start my working life with a team like yours.'), '',
    examples || 'I bring [two examples of your skills].', '',
    'I’m available to start [when] and would welcome the chance to talk with you. Thank you for considering my application.', '',
    'Kind regards,', R.name || (ctx && ctx.name) || ''].join('\n');
}
// What LinkedIn and the cover letter hold as they stand: what is saved, over her starting wording.
export const linkedinOf = (rm, ctx) => { const L = rm.linkedin || {}; return { ...L, headline: Object.hasOwn(L, 'headline') ? L.headline : draftHeadline(rm, ctx), about: Object.hasOwn(L, 'about') ? L.about : draftAbout(rm, ctx) }; };
export const coverOf = (rm, ctx) => { const C = rm.cover || {}; return { ...C, text: Object.hasOwn(C, 'text') ? C.text : draftCover(rm, ctx) }; };

// ---------- the tracker ----------
// A link a person typed, as it may be opened: only a plain web address. '' for anything else (it is shown as text).
export const safeLink = (link) => (typeof link === 'string' && link.length <= 2000 && /^https?:\/\/[^\s\u0000-\u001F]+$/i.test(link) ? link : '');
// A new job, saved today. Its id is made from the time and how many jobs there are: nothing random.
export const newJob = (title, employer, link, now, count) => ({ id: 'j' + Math.floor(now).toString(36) + count.toString(36), title, employer, link, status: 'Saved', dates: { Saved: dayKey(now) } });
// Her two messages to copy (trial lines 1210 and 1214). The date is written out in full, not in the phone's short form.
export const followUp = (job, name) => 'Hi, I applied for the ' + job.title + ' role' + (job.employer ? ' at ' + job.employer : '') + ' on ' + longDay(dated(job, 'Applied')) + ' and wanted to check in. I’m still very interested and happy to provide anything else you need. Thanks, ' + name;
export const feedbackAsk = (job, name) => 'Hi, thanks for letting me know about the ' + job.title + ' role. If you have a moment, I’d really appreciate any feedback that could help me with future applications. Thanks again, ' + name;
export const TRACKER_FULL = 'Remove a job you’ve finished with to add another.';
export const MOST_JOBS = 100;

const makeRoadmap = (resume) => ({
  id: 'rm',
  title: 'Roadmap',
  sheet: true,
  // its addresses: the kit's four sections and the four other tabs; `kit` (or nothing) opens the section last open
  // `base` is the Roadmap's own home (plan 7): where #/rm opens. It is last, so the kit's four keep their places.
  tabs: Object.freeze([...SECTIONS.map((s) => s[0]), ...TABS.slice(1).map((t) => t[0]), 'base']),
  home: 'base',
  opens: (a) => (SECTIONS.some((s) => s[0] === a.sec) ? a.sec : 'aim'),
  schema: record(fieldsOf(resume)),
  // her rule: lit when all three kit pieces are ready, in progress once opened
  lit: (a) => (kitStatus(a).done === 3 ? 'done' : 'partial'),
  seed: () => ({}),
  summary: (a) => { const k = kitStatus(a), jobs = arr(a.tracker).length; return k.done ? k.done + ' of ' + k.total + ' kit pieces ready' + (jobs ? ' • ' + jobs + ' jobs tracked' : '') : ''; },
});
export const roadmap = makeRoadmap(RESUME);
