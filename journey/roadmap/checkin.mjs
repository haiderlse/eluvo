// The Roadmap's check-in, in two screens (plan 7): how it felt, as three faces, then a C or a value they showed. In the wording of the trial (version 1794966428-ef0b, lines 1222 to
// 1234; the moment picker is lines 606 to 616). What is picked and typed here is held on the screen; it goes into the
// document only with "Save check-in".
import { el, svg } from '../dom.mjs';
import { button } from '../kinds-base.mjs';
import { answersOf } from '../engine.mjs';
import { dayKey, monthKey } from '../dates.mjs';
import { planOf, weekCounts, FEEL, ADJUST } from '../content/roadmap.mjs';
import { C_DESC } from '../content/strengths.mjs';
import { metVoice } from '../content/stretches.mjs';
import { topValues } from '../content/values.mjs';
import { pick, ticks } from './parts.mjs';
import { pages } from './pages.mjs';
import { addTab } from './hub.mjs';

const small = (doc, text) => el(doc, 'p', { class: 'jr-small', text });
// A face for each of her three answers: the mouth is all that changes. Its colours are in journey.css.
const MOUTHS = { Good: 'M22 38 Q32 48 42 38', Okay: 'M23 41 L41 41', Hard: 'M22 44 Q32 35 42 44' };
const face = (doc, feel) => svg(doc, 'svg', { viewBox: '0 0 64 64', 'aria-hidden': 'true', focusable: 'false' },
  svg(doc, 'circle', { cx: 32, cy: 32, r: 28, class: 'jr-rm-face-bg' }), svg(doc, 'circle', { cx: 23, cy: 26, r: 3.5, class: 'jr-rm-face-eye' }), svg(doc, 'circle', { cx: 41, cy: 26, r: 3.5, class: 'jr-rm-face-eye' }),
  svg(doc, 'path', { d: MOUTHS[feel], class: 'jr-rm-face-mouth' }));

function drawCheckin(doc, first, actions) {
  let view = first;
  const held = { feel: null, adjust: null, moment: null };   // moment: ['C' | 'V', name]
  // these inputs change `held`, not the document
  const local = (key, widget) => ({ put: (path, value) => { held[key] = value; widget().set(value); redraw(); } });
  const faces = FEEL.map((f) => button(doc, 'jr-rm-face', '', () => { held.feel = f; redraw(); }));
  faces.forEach((b, i) => { b.appendChild(face(doc, FEEL[i])); b.appendChild(el(doc, 'span', { text: FEEL[i] })); });
  const adjust = pick(doc, { label: 'What to do about it', quiet: true, path: ['adjust'], options: ADJUST }, local('adjust', () => adjust));
  const way = el(doc, 'p', { class: 'jr-note' });
  const hard = el(doc, 'div', { class: 'jr-stack' }, way, adjust.node);
  const one = (kind, widget) => ({ put: (path, name) => { held.moment = name ? [kind, name] : null; redraw(); } });
  const cs = ticks(doc, { label: 'Your C’s', quiet: true, path: ['c'], options: Object.keys(C_DESC), single: true }, one('C'));
  const vs = ticks(doc, { label: 'Your values', quiet: true, path: ['v'], options: [], single: true }, one('V'));
  const valuesPart = el(doc, 'div', { class: 'jr-stack' }, small(doc, 'Your values'), vs.node);
  const note = el(doc, 'input', { class: 'jr-input', attrs: { id: 'jr-checkinnote', type: 'text', maxlength: 200 } });
  const says = el(doc, 'p', { class: 'jr-bubble' });

  function redraw() {
    const a = view.answers, plan = planOf(a, view.now), week = weekCounts(a, view.now), voice = metVoice(answersOf(view.ctx, 'sx'));
    const of = (n, target) => n + (target ? ' of ' + target : '');
    says.textContent = 'Hi ' + view.ctx.name + '. Here’s how it’s going since last time: ' + of(week.searches, plan.searches) + ' searches and ' + of(week.apps, plan.apps) + ' applications this week. '
      + (week.apps || week.searches ? 'That’s progress.' : 'Every week starts somewhere.');
    faces.forEach((b, i) => b.setAttribute('aria-pressed', String(held.feel === FEEL[i])));
    hard.hidden = held.feel !== 'Hard';
    way.textContent = 'What got in the way?' + (voice ? ' Was it your ' + voice.called + '? Your reply: “' + voice.reply + '”' : '');
    const top = topValues(answersOf(view.ctx, 'vl'));
    valuesPart.hidden = top.length === 0;
    cs.set(held.moment && held.moment[0] === 'C' ? held.moment[1] : null);
    vs.set(held.moment && held.moment[0] === 'V' ? held.moment[1] : null, top);
  }

  let pager = null;
  function save() {
    if (pager && pager.same()) return;   // the second half of a double tap on Next
    const a = view.answers, plan = planOf(a, view.now), week = weekCounts(a, view.now), key = monthKey(view.now);
    if (held.moment) actions.add(['moments'], { kind: held.moment[0], name: held.moment[1], note: String(note.value || '').slice(0, 200), at: view.now });
    if (held.adjust === 'Make them smaller') {   // as her trial does: no target yet counts as two
      actions.put(['plans', key, 'searches'], Math.max(1, (plan.searches || 2) - 1));
      actions.put(['plans', key, 'apps'], Math.max(1, (plan.apps || 2) - 1));
    }
    actions.add(['checkins'], { date: dayKey(view.now), ...(held.feel ? { feel: held.feel } : {}), ...(held.feel === 'Hard' && held.adjust ? { adjust: held.adjust } : {}), searches: week.searches, apps: week.apps });
    actions.say(held.moment ? 'Saved. That moment is on your map.' : 'Check-in saved.');
    actions.go('home');
  }
  redraw();
  pager = pages(doc, [
    { title: 'How did it feel?', node: el(doc, 'div', { class: 'jr-stack' }, el(doc, 'div', { class: 'jr-rm-faces', attrs: { role: 'group', 'aria-label': 'How did it feel?' } }, faces), hard) },
    { title: 'Did you show one of your C’s or values since last time?', node: el(doc, 'div', { class: 'jr-stack' }, small(doc, 'Your C’s'), cs.node, valuesPart,
      el(doc, 'div', { class: 'jr-field' }, el(doc, 'label', { attrs: { for: 'jr-checkinnote' }, text: 'What happened? (optional)' }), note)) },
  ], { now: actions.now, end: el(doc, 'button', { class: 'app-btn app-btn-plum', attrs: { type: 'button' }, on: { click: save } }, 'Save check-in') });
  return { node: el(doc, 'div', { class: 'jr-stack' },
    el(doc, 'div', { class: 'jr-guide' }, el(doc, 'div', { class: 'jr-avatar', attrs: { 'aria-hidden': 'true' } }, 'E'), el(doc, 'div', { class: 'jr-bubbles' }, says)), pager.node),
  update(next) { view = next; redraw(); } };
}

addTab('checkin', drawCheckin);
