// The Roadmap's second tab: this month's plan. In the wording of the trial (version 1794966428-ef0b, lines 1157 to
// 1174). The plan is kept under the month it is for, so a new month starts with a clean one.
import { el, fill } from '../dom.mjs';
import { answersOf } from '../engine.mjs';
import { monthKey, monthName } from '../dates.mjs';
import { withPlace } from '../records.mjs';
import { planOf, VOICE_WHEN, FREQ } from '../content/roadmap.mjs';
import { TIME_RANGE } from '../content/roadmap-data.mjs';
import { goalList } from '../content/goals.mjs';
import { metVoice } from '../content/stretches.mjs';
import { field, pick, ticks } from './parts.mjs';
import { addTab } from './hub.mjs';
import { character } from '../activities/characters.mjs';

const card = (doc, ...kids) => el(doc, 'div', { class: 'jr-card' }, kids);
// Their goals outside "Getting work": each gets a milestone for the month.
const otherGoals = (ctx) => goalList(answersOf(ctx, 'gl')).filter((g) => g.area && g.area !== 'Getting work');

function drawMonth(doc, first, actions) {
  const key = monthKey(first.now), base = ['plans', key], name = monthName(key);
  let plan = planOf(first.answers, first.now);
  const says = el(doc, 'p', { class: 'jr-bubble', text: 'Let’s plan ' + name + '. How much time could you give to finding work each week?' });
  const time = pick(doc, { label: 'Time each week', quiet: true, path: [...base, 'time'], options: Object.keys(TIME_RANGE), value: plan.time }, actions);
  const strong = el(doc, 'p', { class: 'jr-fit' });
  const searches = field(doc, { label: 'Job searches a week (about 20 to 30 minutes each)', path: [...base, 'searches'], value: plan.searches, numeric: true, max: 2 }, actions);
  const apps = field(doc, { label: 'Applications a week', path: [...base, 'apps'], value: plan.apps, numeric: true, max: 2 }, actions);
  const numbers = card(doc, strong, searches.node, apps.node);
  const goalsCard = card(doc);
  let goalBoxes = [], goalsFor = null;
  const voiceQ = el(doc, 'p', { class: 'jr-q' }), reply = el(doc, 'p', { class: 'jr-small' });
  const voiceWhen = ticks(doc, { label: 'When it shows up', quiet: true, path: [...base, 'voiceWhen'], options: VOICE_WHEN, value: plan.voiceWhen }, actions);
  const voicePic = el(doc, 'div', { class: 'jr-voice jr-voice-small', attrs: { 'aria-hidden': 'true' } });
  const voiceCard = card(doc, voicePic, voiceQ, voiceWhen.node, reply);
  const helper = field(doc, { label: 'Is there someone who could help this month, like checking your resume or practising an interview? (optional)', path: [...base, 'helper'], value: plan.helper }, actions);
  const freq = pick(doc, { label: 'How often would you like to check in?', path: [...base, 'freq'], options: FREQ, value: plan.freq }, actions);

  // one milestone box per goal, kept as places of one list
  function goals(ctx) {
    const list = otherGoals(ctx), made = list.map((g) => g.text).join('\n');
    if (made !== goalsFor) {
      goalsFor = made;
      goalBoxes = list.map((g, i) => field(doc, { label: 'This month’s milestone', path: [...base, 'milestones'], value: (plan.milestones || [])[i] },
        { put: (path, value) => actions.put(path, withPlace(plan.milestones, i, value)) }));
      fill(doc, goalsCard, el(doc, 'p', { class: 'jr-q', text: 'Your other goals this month' }), list.map((g, i) => el(doc, 'div', { class: 'jr-stack' }, el(doc, 'b', { class: 'jr-heading', text: g.text }), goalBoxes[i].node)));
    } else goalBoxes.forEach((b, i) => b.set((plan.milestones || [])[i]));
    goalsCard.hidden = list.length === 0;
  }

  function update(view) {
    plan = planOf(view.answers, view.now);
    time.set(plan.time);
    numbers.hidden = !plan.time;
    const range = Object.hasOwn(TIME_RANGE, plan.time) ? TIME_RANGE[plan.time] : ['', ''];
    const line = 'With ' + plan.time + ' a week, ' + range[1] + ' good applications and ' + range[0] + ' job searches a week is a strong start. The numbers are yours to choose. A few good applications beat lots of rushed ones.';
    if (strong.textContent !== line) strong.textContent = line;
    searches.set(plan.searches); apps.set(plan.apps);
    goals(view.ctx);
    const voice = metVoice(answersOf(view.ctx, 'sx'));
    voiceCard.hidden = !voice;
    if (voice && voicePic.who !== voice.key) { voicePic.who = voice.key; fill(doc, voicePic, character(doc, voice.key)); }
    if (voice) { voiceQ.textContent = 'When is your ' + voice.called + ' most likely to show up this month?'; reply.textContent = 'Your reply: “' + voice.reply + '”'; }
    voiceWhen.set(plan.voiceWhen);
    helper.set(plan.helper);
    freq.set(plan.freq);
  }
  update(first);
  const save = el(doc, 'button', { class: 'app-btn app-btn-plum', attrs: { type: 'button' }, on: { click: () => { actions.put([...base, 'set'], true); actions.say('Plan saved for ' + name + '.'); actions.go('tracker'); } } }, 'Save my plan');
  return { node: el(doc, 'div', { class: 'jr-stack' },
    el(doc, 'div', { class: 'jr-guide' }, el(doc, 'div', { class: 'jr-avatar', attrs: { 'aria-hidden': 'true' } }, 'E'), el(doc, 'div', { class: 'jr-bubbles' }, says)),
    time.node, numbers, goalsCard, voiceCard, helper.node, freq.node, el(doc, 'div', { class: 'jr-row' }, save)), update, stale: (next) => monthKey(next.now) !== key };
}

addTab('month', drawMonth);
