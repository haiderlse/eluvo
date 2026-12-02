// The resume: what it may hold, how it is first written from what the person already answered, and its lines, in
// her wording and order from the trial (version 1794966428-ef0b, lines 1030 to 1062, 1082, 1088 and 1096).
//
// Her trial copies the foundations into the resume once and never looks again. Here only what the person has typed
// is saved: resumeOf() lays the saved fields over a fresh draft, so a field they have not touched follows their
// answers, and one they have touched is theirs.
import { text, long, flag, choice, list, record, rows } from '../schema.mjs';
import { answersOf } from '../engine.mjs';
import { lc, listJoin } from '../text.mjs';
import { C_PLAIN, V_PLAIN } from './roadmap-data.mjs';
import { allSkills, ownSkills, C_DESC } from './strengths.mjs';
import { topValues } from './values.mjs';

export const LIMITS = Object.freeze({ skills: 8, exp: 6, edu: 6, lic: 12, strengths: 6, refs: 4 });
export const RESUME = record({
  name: text(), suburb: text(), state: text(40), postcode: text(10), phone: text(30), email: text(120), keyline: text(), summary: long(),
  skills: list(text(), LIMITS.skills),
  exp: rows({ title: text(), employer: text(), suburb: text(), from: text(40), to: text(40), bullets: list(text(), 3) }, LIMITS.exp),
  edu: rows({ qual: text(), provider: text(), year: text(60) }, LIMITS.edu),
  lic: rows({ item: text(), year: text(60) }, LIMITS.lic),
  strengths: list(text(), LIMITS.strengths), extra: long(),
  refMode: choice(['request', 'list']), refs: rows({ name: text(), role: text(), contact: text() }, LIMITS.refs),
  eduFirst: flag(), ready: flag(),
});
export const BLANK = Object.freeze({
  exp: () => ({ title: '', employer: '', suburb: '', from: '', to: '', bullets: ['', '', ''] }),
  edu: () => ({ qual: '', provider: '', year: '' }),
  lic: () => ({ item: '', year: '' }),
  refs: () => ({ name: '', role: '', contact: '' }),
});

const ADJ = { Calm: 'calm', Curiosity: 'curious', Clarity: 'organised', Compassion: 'caring', Confidence: 'confident', Courage: 'willing', Creativity: 'creative', Connectedness: 'friendly' };
const arr = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []);
const plain = (table, name) => (Object.hasOwn(table, name) ? table[name] : null);
const upperFirst = (s) => s.charAt(0).toUpperCase() + s.slice(1);
// Her two cuts to a ticket's name for a resume line.
export const shortTicket = (t) => t.replace(/ \(.*\)/, '').replace('Driver’s licence', 'Driver Licence');
const tickets = (st) => arr(st.tickets).filter((t) => t !== 'None yet').map(shortTicket);

function summaryOf(st, skills, rm) {
  const words = arr(st.cs).map((c) => plain(ADJ, c)).filter(Boolean).slice(0, 2);
  const kind = upperFirst(words.length ? words.join(' and ') : 'motivated and reliable');
  const work = lc(rm.workType && rm.workType !== 'Any' ? rm.workType : 'casual or part-time');
  // with no skills yet, her "with experience in" has nothing to name: it is left out (wording change rm.resume.summary)
  const experience = skills.length ? ' with experience in ' + listJoin(skills.slice(0, 3).map(lc)) : '';
  return kind + ' young person' + experience + ', looking for ' + work + ' work as a ' + lc(arr(rm.roles)[0] || 'team member') + '.';
}

// Her starting resume, from the foundations and the aim.
export function draftResume(ctx, rm) {
  const st = answersOf(ctx, 'st');
  const skills = (ownSkills(st).length ? ownSkills(st) : allSkills(st)).slice(0, LIMITS.skills);
  const strengths = [...arr(st.cs).map((c) => plain(C_PLAIN, c)).filter(Boolean).map((p) => p[0]), ...topValues(answersOf(ctx, 'vl')).map((v) => plain(V_PLAIN, v)).filter(Boolean)].slice(0, LIMITS.strengths);
  return { name: (ctx && ctx.name) || '', suburb: '', state: '', postcode: '', phone: '', email: '', keyline: tickets(st).join('  |  '), summary: summaryOf(st, skills, rm), skills,
    exp: [BLANK.exp()], edu: [BLANK.edu()], lic: tickets(st).slice(0, LIMITS.lic).map((item) => ({ item, year: '' })), strengths, extra: '', refMode: 'request', refs: [BLANK.refs()], eduFirst: false, ready: false };
}

// The resume as it stands: what is saved, over the draft.
export function resumeOf(a, ctx) {
  const saved = a.resume && typeof a.resume === 'object' ? a.resume : {};
  return { ...draftResume(ctx, a), ...saved };
}

// Her nine sections, in her order (trial lines 1084 to 1120), and which of the first eight have something in them
// (the last, Referees, always says something). For the Roadmap's home: "5 of 8 sections".
export const RESUME_PARTS = Object.freeze(['Contact details', 'Professional summary', 'Core skills', 'Professional experience', 'Education', 'Licences, checks and certifications', 'Professional strengths', 'Additional information (optional)', 'Referees']);
const said = (v) => typeof v === 'string' && v.trim() !== '';
const rowsOf = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : []);
export function filledParts(R) {
  return [said(R.name) && (said(R.phone) || said(R.email)), said(R.summary), arr(R.skills).length > 0, rowsOf(R.exp).some((x) => said(x.title) || said(x.employer)), rowsOf(R.edu).some((x) => said(x.qual)),
    rowsOf(R.lic).some((x) => said(x.item)), arr(R.strengths).length > 0, said(R.extra)].map(Boolean);
}

// The resume as lines of [kind, text], used by the preview, the text copy and the Word file.
export function resumeLines(R) {
  const L = [];
  const head = (title) => L.push(['head', title]);
  L.push(['name', (R.name || '[Your name]').toUpperCase()]);
  L.push(['contact', [[R.suburb, R.state, R.postcode].filter(Boolean).join(' ').replace(/^(\S+) /, '$1, ') || '[Suburb, State Postcode]', R.phone || '[Phone]', R.email || '[Email]'].join('  |  ')]);
  if (R.keyline) L.push(['contact', R.keyline]);
  const skills = () => { if (R.skills.length) { head('CORE SKILLS'); L.push(['p', R.skills.join('  •  ')]); } };
  const exp = () => {
    const e = R.exp.filter((x) => x.title || x.employer);
    if (!e.length) return;
    head('PROFESSIONAL EXPERIENCE');
    for (const x of e) {
      L.push(['role', [x.title || '[Job title]', [x.employer, x.suburb].filter(Boolean).join(', ') || '[Employer]', [x.from, x.to].filter(Boolean).join(' – ') || '[Dates]'].join('  |  ')]);
      for (const b of arr(x.bullets).filter((t) => t.trim())) L.push(['bul', b]);
    }
  };
  const edu = () => { const e = R.edu.filter((x) => x.qual); if (!e.length) return; head('EDUCATION'); for (const x of e) L.push(['bul', [x.qual, x.provider, x.year].filter(Boolean).join('  |  ')]); };
  head('PROFESSIONAL SUMMARY');
  L.push(['p', R.summary || '[Two or three sentences about you and the role you’re aiming for]']);
  if (R.eduFirst) { edu(); skills(); exp(); } else { skills(); exp(); edu(); }
  const lic = R.lic.filter((x) => x.item);
  if (lic.length) { head('LICENCES, CHECKS & CERTIFICATIONS'); for (const x of lic) L.push(['bul', [x.item, x.year].filter(Boolean).join('  |  ')]); }
  if (R.strengths.length) { head('PROFESSIONAL STRENGTHS'); for (const s of R.strengths) L.push(['bul', s]); }
  if (R.extra && R.extra.trim()) { head('ADDITIONAL INFORMATION'); for (const x of R.extra.split('\n').filter((t) => t.trim())) L.push(['bul', x.trim()]); }
  head('REFEREES');
  if (R.refMode === 'request') L.push(['p', 'Available upon request']);
  else for (const x of R.refs.filter((r) => r.name)) L.push(['bul', [x.name, x.role, x.contact].filter(Boolean).join('  |  ')]);
  return L;
}
export const linesText = (L) => L.map(([kind, x]) => (kind === 'head' ? '\n' + x : kind === 'bul' ? '• ' + x : x)).join('\n');

// Each SER example as one resume bullet: the example and its result, starting with a capital and no "I ".
export function serBullets(st) {
  return [0, 1, 2].map((i) => [st['ser' + i + 'ex'], st['ser' + i + 'res']]).filter(([ex]) => typeof ex === 'string' && ex.trim())
    .map(([ex, res]) => upperFirst((ex.trim().replace(/\.$/, '') + (typeof res === 'string' && res.trim() ? ', and ' + lc(res.trim()) : '')).replace(/^I /, '')));
}

// The strengths offered to tap: the plain words for their C's (every C's when they chose none) and values, and hers.
export function strengthChoices(ctx) {
  const cs = arr(answersOf(ctx, 'st').cs).filter((c) => plain(C_PLAIN, c));
  const words = (cs.length ? cs : Object.keys(C_DESC)).flatMap((c) => plain(C_PLAIN, c) || []);
  return [...new Set([...words, ...topValues(answersOf(ctx, 'vl')).map((v) => plain(V_PLAIN, v)).filter(Boolean), 'Reliable and punctual'])];
}

// The Word file's name: the letters and digits of their name only.
export function fileName(R) {
  const parts = String((R && R.name) || '').split(/[^\p{L}\p{N}-]+/u).filter(Boolean);
  return (parts.join('_').slice(0, 60) || 'My') + '_Resume.docx';
}
