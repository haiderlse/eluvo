// The countdown for a booked interview (plan 9): her Part B, in the wording of the trial (version 1794966428-ef0b,
// lines 1438 to 1480), her four stages a screen each. It is opened from a job at Interview on the board, and what is
// written here is kept with that job (tracker[i].iv). Her switch for a message on the morning is left out: nothing
// here can send one.
//   view.want.job   the job's name on the board (job.mjs keyOf); remembered while the page is open (view.memo)
import { el } from '../dom.mjs';
import { answersOf } from '../engine.mjs';
import { button } from '../kinds-base.mjs';
import { drawBlock } from '../kinds.mjs';
import { dayKey } from '../dates.mjs';
import { IV_HOW, DAY_BEFORE, WEAR, WEAR_ELSE, confirmMsg, thanksMsg } from '../content/roadmap.mjs';
import { resumeOf } from '../content/resume.mjs';
import { C_DESC } from '../content/strengths.mjs';
import { metVoice } from '../content/stretches.mjs';
import { topValues } from '../content/values.mjs';
import { field, pick, ticks } from './parts.mjs';
import { pages } from './pages.mjs';
import { keyOf } from './job.mjs';
import { addTab } from './hub.mjs';

const arr = (v) => (Array.isArray(v) ? v : []);
const said = (v) => typeof v === 'string' && v.trim() !== '';
const small = (doc, text) => el(doc, 'p', { class: 'jr-small', text });
const q = (doc, text) => el(doc, 'p', { class: 'jr-q', text });
const lead = (doc, bold, text) => el(doc, 'p', { class: 'jr-fit' }, el(doc, 'b', { text: bold }), text);
const stack = (doc, ...kids) => el(doc, 'div', { class: 'jr-stack' }, kids);
const STAGES = ['1. As soon as it’s booked', '2. The day before', '3. On the day', '4. After the interview'];
const EMP = ['What they do', 'Something you like about them', 'Anything recent, in the news or on their socials'];
// their STAR stories, by the question each answers
const starsOf = (ctx) => { const a = answersOf(ctx, 'iv'); return [0, 1, 2].map((i) => a['star' + i + 'q']).filter(said).map((x) => 'STAR: ' + x); };
// the interview's day has passed (they gave the day at the front door): the countdown opens on "After the interview"
const after = (iv, now) => typeof iv.on === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(iv.on) && iv.on < dayKey(now);
const headingOf = (job) => job.title + (job.employer ? ' at ' + job.employer : '');

function drawCount(doc, first, actions) {
  const memo = first.memo || {};
  const jobs0 = arr(first.answers.tracker);
  const wanted = (first.want && first.want.job) || memo.countJob;
  // the job it was opened for; by its address alone, the first job at Interview. A job asked for that has gone is gone:
  // another is never taken up in its place.
  const id = wanted != null ? (jobs0.some((j, n) => keyOf(j, n) === wanted) ? wanted : null) : (() => { const n = jobs0.findIndex((j) => j.status === 'Interview'); return n < 0 ? null : keyOf(jobs0[n], n); })();
  memo.countJob = id;
  let view = first;
  const indexOf = (v) => arr(v.answers.tracker).findIndex((j, n) => keyOf(j, n) === id);
  if (id == null || indexOf(first) < 0) {
    return { node: stack(doc, el(doc, 'p', { class: 'jr-note', text: 'That job isn’t in your tracker any more.' }), el(doc, 'div', { class: 'jr-row' }, button(doc, 'app-btn app-btn-line', 'Open my jobs', () => actions.go('tracker')))), update() {}, heading: () => null };
  }
  const i = indexOf(first), at = (key) => ['tracker', i, 'iv', key];
  const jobOf = (v) => arr(v.answers.tracker)[indexOf(v)] || {}, ivOf = (v) => jobOf(v).iv || {};
  const nameOf = (v) => resumeOf(v.answers, v.ctx).name || v.ctx.name || '';
  const f = (key, label, more = {}) => field(doc, { label, path: at(key), value: ivOf(first)[key], ...more }, actions);
  const boxes = { date: f('date', 'Date and time'), type: f('type', 'Type (phone, video, face to face, trial shift)'), place: f('place', 'Where, or the link'), who: f('who', 'Who you’ll meet, if known'),
    emp0: f('emp0', EMP[0]), emp1: f('emp1', EMP[1]), emp2: f('emp2', EMP[2]), what: f('what', 'What', { multi: true, max: 1200 }), where: f('where', 'Where (why this job is your next step)', { multi: true, max: 1200 }),
    travel: f('travel', 'Getting there: how will you get there and when will you leave? Aim to arrive ten minutes early.', { max: 400 }), well: f('well', 'What went well?', { multi: true }), diff: f('diff', 'What would you do differently?', { multi: true }) };
  const copy = (make) => { const text = el(doc, 'p', { class: 'jr-copytext' }); return { node: stack(doc, text, el(doc, 'div', { class: 'jr-row' }, button(doc, 'jr-add', 'Copy', () => actions.copy(text.textContent)))), set(v) { const now = make(v); if (text.textContent !== now) text.textContent = now; } }; };
  const confirm = copy((v) => confirmMsg(jobOf(v), ivOf(v), nameOf(v))), thanks = copy((v) => thanksMsg(jobOf(v), ivOf(v), nameOf(v)));
  const stars = ticks(doc, { label: 'Your STAR stories to have ready', quiet: true, path: at('stars'), options: starsOf(first.ctx), value: ivOf(first).stars }, actions);
  const starsPart = stack(doc, q(doc, 'Your STAR stories to have ready'), stars.node);
  const wear = el(doc, 'p', { class: 'jr-fit' });
  const checks = ticks(doc, { label: STAGES[1], quiet: true, path: at('checks'), options: DAY_BEFORE, value: ivOf(first).checks }, actions);
  const loud = el(doc, 'p', { class: 'jr-note' });
  const breath = drawBlock(doc, { kind: 'breath', start: 'Try it now', stop: 'Stop', rest: 'Breathe', into: 'In… ', out: 'Out… ' }, () => {}, {});
  const how = pick(doc, { label: 'You did it. Whatever happens next, that took courage. How did it go?', path: at('how'), options: IV_HOW, value: ivOf(first).how }, actions);
  // the moment is held on the screen until Save, as on the check-in
  let moment = null;
  const one = (kind) => ({ put: (path, name) => { moment = name ? [kind, name] : null; sync(); } });
  const cs = ticks(doc, { label: 'Your C’s', quiet: true, path: ['c'], options: Object.keys(C_DESC), single: true }, one('C'));
  const vs = ticks(doc, { label: 'Your values', quiet: true, path: ['v'], options: [], single: true }, one('V'));
  const valuesPart = stack(doc, small(doc, 'Your values'), vs.node);
  let pager = null;
  function save() {
    if (pager && pager.same()) return;   // the second half of a double tap on Next
    const job = jobOf(view), before = Boolean(ivOf(view).done);
    actions.put(at('done'), dayKey(view.now));
    // the moment is for the interview, once: saving again after a change adds no other
    if (!before) actions.add(['moments'], moment ? { kind: moment[0], name: moment[1], note: ('Interview for ' + job.title).slice(0, 200), at: view.now } : { kind: 'C', name: 'Courage', note: ('Went to an interview for ' + job.title).slice(0, 200), at: view.now });
    actions.say('Saved. That’s on your map.');
    actions.go('tracker');
  }

  function sync() {
    const iv = ivOf(view), ivAnswers = answersOf(view.ctx, 'iv'), voice = metVoice(answersOf(view.ctx, 'sx')), top = topValues(answersOf(view.ctx, 'vl'));
    for (const [key, box] of Object.entries(boxes)) box.set(key === 'what' || key === 'where' ? (iv[key] ?? ivAnswers[key] ?? '') : iv[key]);
    confirm.set(view); thanks.set(view);
    const mine = starsOf(view.ctx);
    stars.set(iv.stars, mine);
    starsPart.hidden = mine.length === 0;
    const industry = arr(view.answers.industries)[0], dress = Object.hasOwn(WEAR, industry) ? WEAR[industry] : WEAR_ELSE;
    if (wear.textContent !== dress) wear.textContent = dress;
    checks.set(iv.checks);
    loud.hidden = !voice;
    const line = voice ? 'Your ' + voice.called + ' might be loud tonight. That’s normal. Your reply: “' + voice.reply + '”' : '';
    if (loud.textContent !== line) loud.textContent = line;
    how.set(iv.how);
    cs.set(moment && moment[0] === 'C' ? moment[1] : null);
    vs.set(moment && moment[0] === 'V' ? moment[1] : null, top);
    valuesPart.hidden = top.length === 0;
  }
  sync();
  pager = pages(doc, [
    { title: STAGES[0], node: stack(doc, boxes.date.node, boxes.type.node, boxes.place.node, boxes.who.node, q(doc, 'Confirm it'), confirm.node,
      q(doc, 'Find three things about the employer'), boxes.emp0.node, boxes.emp1.node, boxes.emp2.node, q(doc, 'Tailor your Why, What, Where for this job'), boxes.what.node, boxes.where.node,
      starsPart, q(doc, 'What to wear'), wear, boxes.travel.node) },
    { title: STAGES[1], node: stack(doc, checks.node, loud) },
    { title: STAGES[2], node: stack(doc, lead(doc, 'A calming routine for the waiting room: ', 'three slow breaths, in for four and out for six • feet on the floor • say your kind reply in your head.'), breath.node,
      lead(doc, 'In the interview: ', 'Smile and say hello • Start strong with Why, What, Where • Land the plane: a clear last line, then stop • It’s okay to pause and think • It’s okay to ask them to repeat a question • Ask your two questions • Thank them.'),
      lead(doc, 'For a trial shift: ', 'Arrive early • Ask where things are • Keep busy • Ask if you’re unsure • Thank them at the end.')) },
    { title: STAGES[3], node: stack(doc, how.node, q(doc, 'Thank-you message to send within a day'), thanks.node, boxes.well.node, boxes.diff.node,
      q(doc, 'Did you show one of your C’s or values today? Courage usually counts.'), small(doc, 'Your C’s'), cs.node, valuesPart) },
  ], { start: memo.countAt && memo.countFor === id ? memo.countAt : after(ivOf(first), first.now) ? 3 : 0, now: actions.now, onShow: (n) => { memo.countAt = n; memo.countFor = id; },
    end: el(doc, 'button', { class: 'app-btn app-btn-plum', attrs: { type: 'button' }, on: { click: save } }, 'Save and update my tracker') });
  const node = stack(doc,
    el(doc, 'div', { class: 'jr-guide' }, el(doc, 'div', { class: 'jr-avatar', attrs: { 'aria-hidden': 'true' } }, 'E'), el(doc, 'div', { class: 'jr-bubbles' }, el(doc, 'p', { class: 'jr-bubble', text: 'You’ve got an interview! That’s a big step, and it means your application worked. Let’s get ready, one stage at a time.' }))),
    pager.node,
    el(doc, 'div', { class: 'jr-row' }, first.built.iv ? el(doc, 'a', { class: 'app-btn app-btn-line', attrs: { href: '#/iv' } }, 'Practise for this one') : null, button(doc, 'jr-link', 'Open my jobs', () => actions.go('tracker'))));
  return { node, update(next) { view = next; if (indexOf(next) !== i) return; sync(); }, heading: (v) => (indexOf(v) === i ? headingOf(jobOf(v)) : null),
    // the job has gone, or moved in the list: the screen is drawn again for where it is now
    stale: (next) => indexOf(next) !== i };
}

addTab('count', drawCount);
