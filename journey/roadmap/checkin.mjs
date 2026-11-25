// The Roadmap's fourth tab: the weekly check-in. In the wording of the trial (version 1794966428-ef0b, lines 1222 to
// 1234; the moment picker is lines 606 to 616). What is picked and typed here is held on the screen; it goes into the
// document only with "Save check-in".
import { el } from '../dom.mjs';
import { answersOf } from '../engine.mjs';
import { dayKey, monthKey } from '../dates.mjs';
import { planOf, weekCounts, FEEL, ADJUST } from '../content/roadmap.mjs';
import { C_DESC } from '../content/strengths.mjs';
import { metVoice } from '../content/stretches.mjs';
import { topValues } from '../content/values.mjs';
import { pick, ticks } from './parts.mjs';
import { addTab } from './hub.mjs';

const small = (doc, text) => el(doc, 'p', { class: 'jr-small', text });

function drawCheckin(doc, first, actions) {
  let view = first;
  const held = { feel: null, adjust: null, moment: null };   // moment: ['C' | 'V', name]
  // these inputs change `held`, not the document
  const local = (key, widget) => ({ put: (path, value) => { held[key] = value; widget().set(value); redraw(); } });
  const feel = pick(doc, { label: 'How did it feel?', path: ['feel'], options: FEEL }, local('feel', () => feel));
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
    hard.hidden = held.feel !== 'Hard';
    way.textContent = 'What got in the way?' + (voice ? ' Was it your ' + voice.called + '? Your reply: “' + voice.reply + '”' : '');
    const top = topValues(answersOf(view.ctx, 'vl'));
    valuesPart.hidden = top.length === 0;
    cs.set(held.moment && held.moment[0] === 'C' ? held.moment[1] : null);
    vs.set(held.moment && held.moment[0] === 'V' ? held.moment[1] : null, top);
  }

  function save() {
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
  return { node: el(doc, 'div', { class: 'jr-stack' },
    el(doc, 'div', { class: 'jr-guide' }, el(doc, 'div', { class: 'jr-avatar', attrs: { 'aria-hidden': 'true' } }, 'E'), el(doc, 'div', { class: 'jr-bubbles' }, says)),
    feel.node, hard,
    el(doc, 'div', { class: 'jr-card' }, el(doc, 'p', { class: 'jr-q', text: 'Did you show one of your C’s or values since last time?' }), small(doc, 'Your C’s'), cs.node, valuesPart,
      el(doc, 'div', { class: 'jr-field' }, el(doc, 'label', { attrs: { for: 'jr-checkinnote' }, text: 'What happened? (optional)' }), note)),
    el(doc, 'div', { class: 'jr-row' }, el(doc, 'button', { class: 'app-btn app-btn-plum', attrs: { type: 'button' }, on: { click: save } }, 'Save check-in'))),
  update(next) { view = next; redraw(); } };
}

addTab('checkin', drawCheckin);
