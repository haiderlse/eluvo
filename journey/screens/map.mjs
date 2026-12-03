// The map: the picture that lights up, the next step, and the same progress as a plain list. The list is the way in
// (real links, in order); the picture is one labelled image that says the same thing. Her wording and her picture's
// layout, from the trial; areas whose steps are not in this version yet say "Coming next".
import { el, svg } from '../dom.mjs';
import { areaOf, statusOf } from '../engine.mjs';
import { planOf, weekCounts } from '../content/roadmap.mjs';
import { momentsOf } from '../proof.mjs';
import { AREAS, DEFS, FOUNDATIONS, allLit } from '../areas.mjs';
import { cardOf } from '../session.mjs';

export const UNSAVED = 'Your answers can’t be saved on this phone right now.';
const TAGS = { none: 'Not started', partial: 'In progress', done: 'Done', soon: 'Coming next' };
const SAID = { none: 'not started', partial: 'in progress', done: 'done', soon: 'coming next' };
const SHORT = { pp: 'Why', vl: 'Values', gl: 'Goals', st: 'Skills', sx: 'Voice', rm: 'Kit', iv: 'Interview', cf: 'Confidence' };
const SPOT = { pp: [110, 92], vl: [205, 70], gl: [300, 100], st: [150, 170], sx: [262, 175], rm: [112, 318], iv: [215, 372], cf: [292, 404] };
const ROAD = 'M205 228 C205 270 120 280 110 320 C100 360 200 360 230 380 C260 400 300 410 330 430';

const stateOf = (journey, area) => (area.built ? statusOf(journey, area.id) : 'soon');
// a finished area opens its finished screen; a sheet (the Roadmap) has none, and always opens itself
const hrefOf = (journey, area) => '#/' + area.id + (statusOf(journey, area.id) === 'done' && !DEFS[area.id].sheet ? '/done' : '');
const mapName = (area) => area.name.replace(' and skills', '').replace(' Builder', '');

function picture(doc, journey, go) {
  const label = 'Your Eluvo map. Areas light up as you finish them. ' + AREAS.map((a) => a.name + ': ' + SAID[stateOf(journey, a)] + '.').join(' ');
  const text = (x, y, cls, words) => svg(doc, 'text', { x, y, 'text-anchor': 'middle', class: cls }, words);
  const spots = AREAS.map((a) => {
    const [x, y] = SPOT[a.id], state = stateOf(journey, a);
    const g = svg(doc, 'g', { 'aria-hidden': 'true' },
      state === 'done' ? svg(doc, 'circle', { cx: x, cy: y, r: 31, class: 'jr-glow' }) : null,
      svg(doc, 'circle', { cx: x, cy: y, r: 24, class: 'jr-spot' + (state === 'none' ? '' : ' jr-spot-' + state) }),
      text(x, y + 4, SHORT[a.id].length > 7 ? 'jr-spotname jr-spotname-long' : 'jr-spotname', SHORT[a.id]),
      text(x, y + 40, 'jr-mapname', mapName(a)));
    if (a.built && go) g.addEventListener('click', () => go(hrefOf(journey, a)));
    return g;
  });
  return svg(doc, 'svg', { viewBox: '0 0 400 470', class: 'jr-mapsvg', role: 'img', 'aria-label': label },
    svg(doc, 'path', { d: 'M40 120 C40 40 150 20 205 30 C290 40 365 60 360 140 C356 215 290 230 205 228 C120 226 40 205 40 120 Z', class: 'jr-land' }),
    text(200, 20, 'jr-maplabel', 'FOUNDATIONS'),
    svg(doc, 'path', { d: ROAD, class: 'jr-road' }),
    svg(doc, 'path', { d: ROAD, class: 'jr-roadline' }),
    text(300, 262, 'jr-maplabel', 'ROADMAP'),
    svg(doc, 'line', { x1: 345, y1: 400, x2: 345, y2: 445, class: 'jr-pole' }),
    svg(doc, 'path', { d: 'M345 400 L375 410 L345 420 Z', class: 'jr-flag' }),
    text(352, 462, 'jr-mapname', 'Your job'),
    spots);
}

function row(doc, journey, area) {
  const state = stateOf(journey, area);
  const summary = area.built ? DEFS[area.id].summary(areaOf(journey, area.id).answers, state === 'done') : '';
  const kids = [
    el(doc, 'span', { class: 'jr-dot' + (state === 'partial' || state === 'done' ? ' jr-dot-' + state : ''), attrs: { 'aria-hidden': 'true' } }, state === 'done' ? '✓' : ''),
    el(doc, 'span', { class: 'jr-keeptext' }, el(doc, 'b', { text: area.name }), el(doc, 'span', { class: 'jr-sum', text: summary || area.blurb })),
    el(doc, 'span', { class: 'jr-tag' + (state === 'done' ? ' jr-tag-done' : ''), text: TAGS[state] }),
  ];
  return el(doc, 'li', null, area.built
    ? el(doc, 'a', { class: 'jr-keeprow', attrs: { href: hrefOf(journey, area) } }, kids)
    : el(doc, 'div', { class: 'jr-keeprow' }, kids));
}

// The next step: for an area shown as sessions, its session's card (the sessions design, section 5): the session, its
// minutes and what they will leave with, or Carry on once begun.
function sessionCard(doc, area, card) {
  return el(doc, 'div', { class: 'jr-next' },
    el(doc, 'p', { class: 'jr-next-k', text: card.kicker }),
    el(doc, 'h2', { class: 'jr-next-t', text: card.title }),
    el(doc, 'p', { class: 'jr-next-l', text: card.line }),
    el(doc, 'a', { class: 'jr-next-go', attrs: { href: '#/' + area.id } }, card.button));
}

function nextStep(doc, journey) {
  const area = AREAS.find((a) => a.group === 'f' && statusOf(journey, a.id) !== 'done') || AREAS.find((a) => a.group === 'r');
  const card = area.built ? cardOf(DEFS[area.id], areaOf(journey, area.id)) : null;
  if (card) return sessionCard(doc, area, card);
  const begun = area.built && statusOf(journey, area.id) === 'partial';
  return el(doc, 'div', { class: 'jr-card' },
    el(doc, 'p', { class: 'jr-eyebrow', text: 'Next step' }),
    el(doc, 'h2', { class: 'app-h2', text: area.name }),
    el(doc, 'p', { class: 'jr-small', text: area.blurb }),
    el(doc, 'div', { class: 'jr-row' }, area.built
      ? el(doc, 'a', { class: 'app-btn app-btn-gold', attrs: { href: '#/' + area.id } }, begun ? 'Carry on' : 'Start')
      : el(doc, 'span', { class: 'jr-tag', text: TAGS.soon })));
}

// The goals check-in they asked for: shown from the day it falls due. A time that is not a number (they chose to come
// back when ready), or one still ahead, shows nothing.
function checkin(doc, journey, opts) {
  const goals = areaOf(journey, 'gl'), due = goals.answers.checkinAt;
  if (!goals.done || typeof due !== 'number' || !Number.isFinite(due) || typeof opts.now !== 'number' || due > opts.now) return null;
  return el(doc, 'div', { class: 'jr-card' },
    el(doc, 'p', { class: 'jr-eyebrow', text: 'Check-in' }),
    el(doc, 'h2', { class: 'app-h2', text: 'Time to check in on your goals.' }),
    el(doc, 'div', { class: 'jr-row' },
      // looking at the goals is the check-in: the card does not come back unless they ask again
      el(doc, 'a', { class: 'app-btn app-btn-gold', attrs: { href: '#/gl/done' }, on: { click: () => { if (opts.seen) opts.seen(); } } }, 'See my goals'),
      el(doc, 'button', { class: 'jr-link', attrs: { type: 'button' }, on: { click: () => { if (opts.later) opts.later(); } } }, 'Later')));
}

// "This week": once this month's Roadmap plan is saved, this week's searches and applications against what they chose.
// No streaks, no weeks missed, as her document says.
function thisWeek(doc, journey, opts) {
  const rm = areaOf(journey, 'rm').answers;
  if (typeof opts.now !== 'number') return null;
  const plan = planOf(rm, opts.now), week = weekCounts(rm, opts.now);
  if (!plan.set) return null;
  const of = (n, target, what) => n + (target ? ' of ' + target : '') + ' ' + what;
  return el(doc, 'div', { class: 'jr-card' },
    el(doc, 'p', { class: 'jr-eyebrow', text: 'This week' }),
    el(doc, 'h2', { class: 'app-h2', text: of(week.searches, plan.searches, 'searches') + ' • ' + of(week.apps, plan.apps, 'applications') }),
    el(doc, 'div', { class: 'jr-row' },
      el(doc, 'a', { class: 'app-btn app-btn-gold', attrs: { href: '#/rm/tracker' } }, 'Open my tracker'),
      el(doc, 'a', { class: 'app-btn app-btn-line', attrs: { href: '#/rm/checkin' } }, 'Check in')));
}

// As under her picture: how many C and V moments are on the map so far.
function moments(doc, journey) {
  const n = momentsOf(journey).length;
  return n ? el(doc, 'p', { class: 'jr-moments', text: '✦ ' + n + ' C and V moment' + (n > 1 ? 's' : '') }) : null;
}

function certificate(doc, journey) {
  if (!allLit(journey)) return null;
  return el(doc, 'div', { class: 'jr-card' },
    el(doc, 'p', { class: 'jr-eyebrow', text: 'Certificate' }),
    el(doc, 'h2', { class: 'app-h2', text: 'Your foundations are lit up.' }),
    el(doc, 'div', { class: 'jr-row' }, el(doc, 'a', { class: 'app-btn app-btn-gold', attrs: { href: '#/certificate' } }, 'See your certificate')));
}

// Their purpose sentence, once they have one, in their words and highlighted (Look C: the person's own words first).
function yourWhy(doc, journey) {
  const sentence = areaOf(journey, 'pp').answers.sentence;
  if (typeof sentence !== 'string' || !sentence) return null;
  return el(doc, 'div', { class: 'jr-why-mine' },
    el(doc, 'p', { class: 'jr-small', text: 'Your why, in your words' }),
    el(doc, 'p', { class: 'jr-why-line' }, el(doc, 'span', { class: 'jr-mark', text: sentence })));
}

// Saving to their account (journey/sync.mjs), for a signed-in person: a line saying where things stand, and, where
// this device and their account each have a different copy of an area, both, for them to pick. Nothing is said to
// someone signed out.
//   opts.sync: { on, pending, offline, conflicts: [{ id, name, mine, theirs, when }], choose(id, 'mine' | 'theirs') }
export function syncNote(doc, sync) {
  if (!sync || !sync.on) return null;
  // answers left on this phone by another account: nothing is sent or shown of them until this person says
  if (sync.foreign) return el(doc, 'div', { class: 'jr-card jr-sync-pick' },
    el(doc, 'h2', { class: 'app-h2', text: 'There were answers on this phone before you signed in.' }),
    el(doc, 'p', { class: 'jr-fit', text: 'Are they yours? If they are, they will be saved to your account. If not, they are cleared from this phone and nothing of them is sent.' }),
    el(doc, 'div', { class: 'jr-row' },
      el(doc, 'button', { class: 'app-btn app-btn-line', attrs: { type: 'button' }, on: { click: () => sync.claim(true) } }, 'Yes, they’re mine'),
      el(doc, 'button', { class: 'app-btn app-btn-line', attrs: { type: 'button' }, on: { click: () => sync.claim(false) } }, 'No, clear them')));
  const picks = sync.conflicts.map((c) => el(doc, 'div', { class: 'jr-card jr-sync-pick' },
    el(doc, 'h2', { class: 'app-h2', text: c.name + ' is different on another device.' }),
    el(doc, 'p', { class: 'jr-small', text: 'Nothing has been changed. Which one do you want to keep? The other one is replaced.' }),
    el(doc, 'p', { class: 'jr-fit', text: 'On this device: ' + c.mine }),
    el(doc, 'p', { class: 'jr-fit', text: 'In your account: ' + c.theirs + (c.when ? ', saved ' + c.when : '') }),
    el(doc, 'div', { class: 'jr-row' },
      el(doc, 'button', { class: 'app-btn app-btn-line', attrs: { type: 'button' }, on: { click: () => sync.choose(c.id, 'mine') } }, 'Keep this device’s'),
      el(doc, 'button', { class: 'app-btn app-btn-line', attrs: { type: 'button' }, on: { click: () => sync.choose(c.id, 'theirs') } }, 'Keep my account’s'))));
  const refused = Array.isArray(sync.refused) ? sync.refused : [];
  const line = sync.signedOut ? 'You’re signed out. Your answers are on this phone only.'
    : refused.length ? refused.join(', ') + ' couldn’t be saved to your account. It is still on this phone.'
      : sync.offline ? 'Not sent to your account yet. It will go when you’re back online.'
        : sync.pending ? 'Saving to your account…' : 'Saved to your account.';
  // the line is a status, so a change in it is read out; a card arriving is said through it too
  return el(doc, 'div', { class: 'jr-stack' }, el(doc, 'p', { class: 'jr-small jr-sync-note', attrs: { role: 'status' }, text: picks.length ? 'Your map is different in your account. Choose below.' : line }), picks);
}

// opts.saving: false when the browser is not keeping the answers. opts.go(address): a tap on the picture.
// opts.now: the time, for the goals check-in. opts.later(): put the check-in off. opts.seen(): they went to look.
export function drawMap(doc, journey, opts = {}) {
  const done = FOUNDATIONS.filter((id) => statusOf(journey, id) === 'done').length;
  const week = thisWeek(doc, journey, opts);
  const greeting = done === FOUNDATIONS.length ? 'Your foundations are lit up.' : done ? done + ' of 5 foundations done.' : 'Let’s light up your map.';
  return el(doc, 'div', { class: 'jr-page' },
    opts.saving === false ? el(doc, 'p', { class: 'jr-warn', attrs: { role: 'status' }, text: UNSAVED }) : null,
    el(doc, 'div', { class: 'jr-stack' },
      el(doc, 'p', { class: 'jr-eyebrow', text: 'Your map' }),
      el(doc, 'h1', { class: 'jr-title', attrs: { tabindex: -1 }, text: 'Hi ' + journey.profile.name + '. ' + greeting }),
      yourWhy(doc, journey),
      el(doc, 'p', { class: 'jr-lede', text: 'Each area lights up when you finish it. Changing an answer later is growth, not lost progress.' })),
    el(doc, 'div', { class: 'jr-sync' }, syncNote(doc, opts.sync)),
    el(doc, 'div', { class: 'jr-card jr-mapcard' }, picture(doc, journey, opts.go), moments(doc, journey)),
    week || checkin(doc, journey, opts),   // one reminder at a time: the Roadmap's week takes the place of the goals check-in
    certificate(doc, journey),
    nextStep(doc, journey),
    el(doc, 'ul', { class: 'jr-keep' }, AREAS.map((a) => row(doc, journey, a))));
}
