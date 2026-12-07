// The profile, "Sam, so far" (the owner's go-ahead of 7 December 2026): the home of "Know myself". One page of what a
// person has worked out about themselves, made only from their own answers on this phone: their why, their values, how
// they tend to be, their strengths, and their loudest voice with their reply. A part not yet done is a way in to it.
// Its own words are ours and wait for the author (journey/wording-changes.json, me.profile).
import { el } from '../dom.mjs';
import { areaOf, statusOf } from '../engine.mjs';
import { DEFS } from '../areas.mjs';
import { topValues } from '../content/values.mjs';
import { allSkills } from '../content/strengths.mjs';
import { metVoice } from '../content/stretches.mjs';
import { readingsOf } from '../content/traits.mjs';

const said = (v) => typeof v === 'string' && v.trim() !== '';
const arr = (v) => (Array.isArray(v) ? v.filter(said) : []);
const DOUBTED = 'You said the result didn’t sound like you. You can do the statements again.';
// Each part: its heading, its area, and what that area's answers say, as lines (none when there is nothing to show).
const PARTS = [
  ['My why', 'pp', (a) => (said(a.sentence) ? [a.sentence.trim()] : [])],
  ['My values', 'vl', (a) => topValues(a)],
  ['How I tend to be', 'tr', (a) => (a.fits === 'Not really' ? [] : readingsOf(a).map((r) => r.name))],
  ['My strengths', 'st', (a) => [arr(a.cs).join(' • '), allSkills(a).slice(0, 5).join(' • ')].filter(said)],
  ['My loudest voice', 'sx', (a) => { const v = metVoice(a); return v ? [v.called, ...(said(v.reply) ? ['My reply: “' + v.reply + '”'] : [])] : []; }],
];

export function partsOf(journey) {
  return PARTS.map(([title, id, read]) => {
    const area = areaOf(journey, id), status = statusOf(journey, id);
    const lines = status === 'done' ? read(area.answers) : [];
    const minutes = (DEFS[id].sessions || []).reduce((sum, s) => sum + s.minutes, 0);
    return { title, id, href: '#/' + id, status, lines, filled: lines.length > 0, minutes,
      note: id === 'tr' && status === 'done' && area.answers.fits === 'Not really' ? DOUBTED : '' };
  });
}

export function drawProfile(doc, journey) {
  const parts = partsOf(journey), filled = parts.filter((p) => p.filled).length;
  const part = (p) => el(doc, 'section', { class: 'jr-card jr-me-part' },
    el(doc, 'h2', { class: 'app-h2', text: p.title }),
    p.filled ? p.lines.map((line) => el(doc, 'p', { class: 'jr-fit', text: line })) : null,
    p.note ? el(doc, 'p', { class: 'jr-small', text: p.note }) : null,
    !p.filled && !p.note && p.minutes ? el(doc, 'p', { class: 'jr-small', text: 'About ' + p.minutes + ' minutes' }) : null,
    el(doc, 'div', { class: 'jr-row' }, el(doc, 'a', { class: p.filled ? 'jr-link' : 'app-btn app-btn-line', attrs: { href: p.href } },
      p.filled ? 'Change' : p.note ? 'Do them again' : p.status === 'partial' ? 'Carry on' : 'Start')));
  return el(doc, 'div', { class: 'jr-page jr-me' },
    el(doc, 'p', { class: 'jr-eyebrow', text: 'Know myself' }),
    el(doc, 'h1', { class: 'jr-title', attrs: { tabindex: -1 }, text: journey.profile.name + ', so far' }),
    el(doc, 'p', { class: 'jr-lede', text: filled + ' of ' + parts.length + ' parts of your profile are filled in. Do them in any order.' }),
    parts.map(part),
    el(doc, 'div', { class: 'jr-row' }, el(doc, 'a', { class: 'jr-link', attrs: { href: '#/' } }, 'Back to my map')));
}
