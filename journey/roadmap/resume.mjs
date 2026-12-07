// The kit's second section: the resume, a section to a screen (plan 7) with its page above, growing as they go and
// following every keystroke; then the whole page with her closing card, in the wording of the trial (version 1794966428-ef0b, lines 1084 to 1120). What the page shows is
// resumeOf(): the saved fields over a draft from their answers; only what they type is saved.
import { el, fill } from '../dom.mjs';
import { answersOf } from '../engine.mjs';
import { button } from '../kinds-base.mjs';
import { BLANK, LIMITS, RESUME_PARTS, resumeOf, resumeLines, linesText, serBullets, strengthChoices, fileName } from '../content/resume.mjs';
import { allSkills, serExamples } from '../content/strengths.mjs';
import { docx, DOCX_TYPE } from '../docx.mjs';
import { field, pick, ticks, toggle, rowsPart, guidePart } from './parts.mjs';
import { pages } from './pages.mjs';
import { drawPaper } from './paper.mjs';
import { addSection } from './kit.mjs';

const READY = 'Your resume is ready. Update it any time you get a new shift, course or skill.';
const NOT_YET = 'Most of your resume is already written from what you’ve told me. Check every line is true and sounds like you. I never add experience you don’t have.';
const NO_WORD = 'Word download isn’t available here. Use Copy as text.';
const small = (doc, text) => el(doc, 'p', { class: 'jr-small', text });
// One role's three bullets, and her SER examples to tap into them.
function bulletsOf(doc, i, row, examples, actions) {
  const at = (j) => ['resume', 'exp', i, 'bullets', j];
  const boxes = [0, 1, 2].map((j) => field(doc, { label: 'Bullet ' + (j + 1) + ' (start with an action word)', path: at(j), value: row.bullets[j] }, actions));
  let now = row;
  const use = (text) => { const empty = now.bullets.findIndex((b) => !String(b || '').trim()); actions.put(at(empty < 0 ? 2 : empty), text); };
  const offer = examples.length ? el(doc, 'div', { class: 'jr-stack' }, small(doc, 'Use one of your SER examples:'),
    el(doc, 'div', { class: 'jr-chips' }, examples.map((text) => button(doc, 'jr-chip', text.length > 60 ? text.slice(0, 58) + '…' : text, () => use(text))))) : null;
  return { node: el(doc, 'div', { class: 'jr-stack' }, boxes.map((b) => b.node), offer), set(next) { now = next; boxes.forEach((b, j) => b.set(next.bullets[j])); } };
}

// Have they told Eluvo anything a resume is written from: their strengths, their values, or a line of the resume itself.
const told = (view) => ['st', 'vl'].some((id) => Object.keys(answersOf(view.ctx, id)).length > 0) || Object.keys((view.answers && view.answers.resume) || {}).some((k) => k !== 'ready');

function drawResume(doc, first, outer) {
  let view = first, R = resumeOf(first.answers, first.ctx);
  // A row list or a bullet they have not touched is not saved yet: save the draft's first, then change it.
  const own = (path, whole) => { const saved = view.answers.resume || {}; if (path[0] === 'resume' && (whole || path.length > 2) && !Object.hasOwn(saved, path[1])) outer.put(['resume', path[1]], R[path[1]]); };
  const actions = { ...outer, put(path, value) { own(path, false); outer.put(path, value); }, add(path, row, front) { own(path, true); outer.add(path, row, front); }, drop(path, index) { own(path, true); outer.drop(path, index); } };
  const f = (key, label, more = {}) => field(doc, { label, path: ['resume', key], value: R[key], ...more }, actions);
  const st = () => answersOf(view.ctx, 'st');
  const boxes = { name: f('name', 'Full name', { autocomplete: 'name' }), suburb: f('suburb', 'Suburb'), state: f('state', 'State', { placeholder: 'ACT', max: 40 }), postcode: f('postcode', 'Postcode', { max: 10 }),
    phone: f('phone', 'Phone', { max: 30, autocomplete: 'tel' }), email: f('email', 'Email', { max: 120, autocomplete: 'email' }),
    keyline: f('keyline', 'Key licences and checks (optional line)', { hint: 'For example: Driver Licence | RSA | WWVP | Police Check. No photo or date of birth needed.' }),
    summary: f('summary', 'Two or three sentences: what kind of worker you are, your experience, and the role you’re aiming for.', { multi: true, max: 600 }),
    extra: f('extra', 'One per line, such as how you prefer to be contacted or a learner licence', { multi: true, max: 600 }) };
  const skills = ticks(doc, { label: 'Core skills', quiet: true, path: ['resume', 'skills'], options: [], value: R.skills, max: LIMITS.skills, other: true }, actions);
  const strengths = ticks(doc, { label: 'Professional strengths', quiet: true, path: ['resume', 'strengths'], options: [], value: R.strengths, max: LIMITS.strengths, full: 'Six is plenty.' }, actions);
  const rowsOf = (key, fields, add, remove, min, extra) => rowsPart(doc, { path: ['resume', key], fields, blank: BLANK[key], add, remove, max: LIMITS[key], min, extra }, actions);
  const exp = rowsOf('exp', [{ key: 'title', label: 'Job title' }, { key: 'employer', label: 'Employer or organisation' }, { key: 'suburb', label: 'Suburb' }, { key: 'from', label: 'From', placeholder: 'Mar 2025', max: 40 }, { key: 'to', label: 'To', placeholder: 'Present', max: 40 }],
    'Add another role', 'Remove this role', 1, (row, i) => bulletsOf(doc, i, row, serBullets(st()), actions));
  const edu = rowsOf('edu', [{ key: 'qual', label: 'Qualification', placeholder: 'Year 12 Certificate' }, { key: 'provider', label: 'School or provider' }, { key: 'year', label: 'Year', placeholder: '2025, or Commenced Feb 2026 – present', max: 60 }], 'Add education', null, 0);
  const lic = rowsOf('lic', [{ key: 'item', label: 'Item' }, { key: 'year', label: 'Year, and expiry if it has one', max: 60 }], 'Add one', null, 0);
  const refs = rowsOf('refs', [{ key: 'name', label: 'Name' }, { key: 'role', label: 'Role, organisation' }, { key: 'contact', label: 'Phone or email' }], 'Add a referee', null, 0);
  const eduFirst = toggle(doc, { label: 'Put education near the top (best if you have little work experience but recent study)', path: ['resume', 'eduFirst'], value: R.eduFirst }, actions);
  const refMode = pick(doc, { label: 'Referees', quiet: true, path: ['resume', 'refMode'], options: [['Available upon request', 'request'], ['List my referees', 'list']], value: R.refMode }, actions);
  const refList = el(doc, 'div', { class: 'jr-stack' }, refs.node, small(doc, 'Always ask your referees first.'));
  // her ✦ button under the summary (trial line 1105): a draft, theirs only if they take it
  const improve = guidePart(doc, { label: 'Improve my summary', mode: 'draft', task: 'resume_summary',
    data: () => ({ roles: view.answers.roles, industries: view.answers.industries, workType: view.answers.workType, skills: R.skills, strengths: R.strengths, serExamples: serExamples(st()), purpose: answersOf(view.ctx, 'pp').sentence, current: R.summary }),
    use: (text) => actions.put(['resume', 'summary'], text.slice(0, 600)) }, first, actions);
  const says = el(doc, 'p', { class: 'jr-bubble' });
  const preview = drawPaper(doc);
  let pager = null;
  // "ready" is the resume they have read: every line is kept as it is shown, and no longer follows their answers
  const ready = () => outer.put(['resume'], { ...R, ready: true });
  const download = () => Promise.resolve().then(() => actions.save(fileName(R), docx(resumeLines(R)), DOCX_TYPE, NO_WORD))
    .then((ok) => { if (ok) { ready(); actions.say('Resume saved. Your kit is lighting up.'); } }, () => actions.say(NO_WORD));
  // her closing buttons take Next's place on the last screen: not on the second half of a double tap on Next
  const act = (cls, label, fn) => el(doc, 'button', { class: cls, attrs: { type: 'button' }, on: { click: () => { if (!(pager && pager.same())) fn(); } } }, label);

  function update(next) {
    view = next;
    R = resumeOf(view.answers, view.ctx);
    for (const [key, box] of Object.entries(boxes)) box.set(R[key]);
    skills.set(R.skills, allSkills(st()));
    strengths.set(R.strengths, strengthChoices(view.ctx));
    exp.set(R.exp); edu.set(R.edu); lic.set(R.lic); refs.set(R.refs);
    eduFirst.set(R.eduFirst);
    refMode.set(R.refMode);
    refList.hidden = R.refMode !== 'list';
    improve.set(view);
    // "Most of your resume is already written" only when something is: for someone who has told Eluvo nothing yet,
    // the rest of her line (found on the live site, 7 December 2026)
    const line = R.ready ? READY : told(view) ? NOT_YET : NOT_YET.slice(NOT_YET.indexOf('Check every line'));
    if (says.textContent !== line) says.textContent = line;
    show();
  }
  const stack = (...kids) => el(doc, 'div', { class: 'jr-stack' }, kids);
  const bodies = [
    stack(small(doc, 'These details stay on this phone.'), boxes.name.node, boxes.suburb.node, boxes.state.node, boxes.postcode.node, boxes.phone.node, boxes.email.node, boxes.keyline.node),
    stack(boxes.summary.node, improve.node),
    stack(small(doc, 'Six to eight, with the most relevant to your target role first.'), skills.node),
    stack(small(doc, 'Paid work, work experience, volunteering, freelance work and family support roles all count. Most recent first.'), exp.node),
    stack(edu.node, eduFirst.node),
    stack(lic.node),
    stack(small(doc, 'From your top C’s and values. Tap to add or remove. Five or six is best.'), strengths.node),
    stack(boxes.extra.node),
    stack(refMode.node, refList),
  ];
  const WHOLE = bodies.length;   // the screen after her nine sections: the whole page, and her closing card
  const closing = stack(el(doc, 'div', { class: 'jr-row' }, act('app-btn app-btn-plum', 'Download as Word', download), act('app-btn app-btn-line', 'Copy as text', () => actions.copy(linesText(resumeLines(R)))),
    act('app-btn app-btn-line', 'Mark as ready', () => { ready(); actions.say('Marked as ready.'); })),
  small(doc, 'A4, one column, no tables: easy for online application systems to read.'));
  const desk = el(doc, 'div', { class: 'jr-rm-paper' }, preview.node);
  const guide = el(doc, 'div', { class: 'jr-guide' }, el(doc, 'div', { class: 'jr-avatar', attrs: { 'aria-hidden': 'true' } }, 'E'), el(doc, 'div', { class: 'jr-bubbles' }, says));
  // the page as far as the section on screen, that section marked; on the last screen, the whole page
  function show() {
    const at = pager ? pager.at() : 0;
    preview.set(resumeLines(R), at < WHOLE ? at : undefined);
    desk.className = at < WHOLE ? 'jr-rm-paper jr-rm-live' : 'jr-rm-paper';
    guide.hidden = at !== 0 && at !== WHOLE;   // her line opens the resume and closes it; it is not said above every section
  }
  const memo = first.memo || {};
  pager = pages(doc, [...bodies.map((node, i) => ({ title: RESUME_PARTS[i], node })), { title: 'Read every line. Is it true? Does it sound like you?', node: stack() }],
    { start: R.ready ? WHOLE : memo.resumeAt, end: closing, now: actions.now, onShow: (n) => { memo.resumeAt = n; show(); } });
  update(first);
  return { node: el(doc, 'div', { class: 'jr-stack' },
    guide, desk, pager.node), update };
}

addSection('resume', drawResume);
