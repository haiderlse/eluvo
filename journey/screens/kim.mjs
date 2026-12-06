// "Talk it through live" (the sessions design, section 6): the screen between a step and a call with Kim. It says she
// is an AI, what she will be told, and asks, with a box that starts unticked, whether she may also hear their answers.
// It hands off one way: nothing comes back from the call, and they finish the step themselves.
//   drawKimMoment(doc, { area }, { call(share), back() })
//   momentFor(area, answers, share) -> { id, answers? }: what the call page is left, and the server checks (server/live/moment.mjs)
import { el } from '../dom.mjs';
import { NOT_SURE } from '../text.mjs';
import { VOICES } from '../content/voices.mjs';
import { KIM_IS } from './support.mjs';

const said = (v) => typeof v === 'string' && v.trim() !== '';
const picked = (v) => (Array.isArray(v) ? v.filter((x) => said(x) && x !== NOT_SURE) : []);
const kept = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => (Array.isArray(v) ? v.length : said(v))));

// by area: the step it belongs to, the screen's lines, and the answers of that area that may be shared
export const KIM_MOMENTS = Object.freeze({
  pp: Object.freeze({
    id: 'pp.sentence', title: 'Talk it through with Kim',
    told: 'Kim will know you are working on your purpose sentence.',
    box: 'Also tell Kim what I’ve picked so far: my reasons, what gives me energy and who I’d like to help.',
    after: 'Nothing from the call is saved to your map. You write your sentence yourself afterwards.',
    shares: (a) => ({ reasons: picked(a.reasons), energy: picked(a.energy), help: picked(a.help) }),
  }),
  sx: Object.freeze({
    id: 'sx.reply', title: 'Try this with Kim',
    told: 'Kim will take you through a short story where a voice speaks up and you practise answering it.',
    box: 'Also tell Kim which voice is my loudest and the reply I’ve written.',
    after: 'Nothing from the call is saved to your map.',
    shares: (a) => ({ voice: typeof a.voice === 'string' && Object.hasOwn(VOICES.V, a.voice) ? VOICES.V[a.voice].n : '', reply: said(a.reply) ? a.reply.trim() : '' }),
  }),
});
export const isKimMoment = (area) => typeof area === 'string' && Object.hasOwn(KIM_MOMENTS, area);

export function momentFor(area, answers, share) {
  if (!isKimMoment(area)) return null;
  const m = KIM_MOMENTS[area], mine = share ? kept(m.shares(answers || {})) : {};
  return Object.keys(mine).length ? { id: m.id, answers: mine } : { id: m.id };
}

export function drawKimMoment(doc, view, actions) {
  const m = KIM_MOMENTS[view.area];
  const box = el(doc, 'input', { class: 'jr-check', attrs: { id: 'jr-kimshare', type: 'checkbox' } });
  return el(doc, 'div', { class: 'jr-kim' },
    el(doc, 'h1', { class: 'jr-title', attrs: { tabindex: -1 }, text: m.title }),
    el(doc, 'p', { class: 'jr-note', text: KIM_IS }),
    el(doc, 'p', { class: 'jr-lede', text: m.told }),
    el(doc, 'div', { class: 'jr-switch' }, box, el(doc, 'label', { attrs: { for: 'jr-kimshare' }, text: m.box })),
    el(doc, 'p', { class: 'jr-small', text: m.after }),
    el(doc, 'div', { class: 'jr-row' },
      el(doc, 'button', { class: 'app-btn app-btn-plum', attrs: { type: 'button' }, on: { click: () => actions.call(Boolean(box.checked)) } }, 'Call Kim'),
      el(doc, 'button', { class: 'app-btn app-btn-line', attrs: { type: 'button' }, on: { click: () => actions.back() } }, 'Not now')));
}
