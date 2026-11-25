// The Roadmap's fifth tab: the monthly review. In the wording of the trial (version 1794966428-ef0b, lines 1236 to
// 1249). The three answers are kept under the month they are about.
//   view.moments: every C and V moment of the journey (journey/proof.mjs), for the month's count
import { el, fill } from '../dom.mjs';
import { monthKey, monthName } from '../dates.mjs';
import { monthCounts } from '../content/roadmap.mjs';
import { field, guide, stat } from './parts.mjs';
import { addTab } from './hub.mjs';

const BOXES = [['well', 'What went well?'], ['way', 'What got in the way?'], ['change', 'What will you change next month?']];
const arr = (v) => (Array.isArray(v) ? v : []);

function drawReview(doc, first, actions) {
  const key = monthKey(first.now);
  let view = first;
  const rowOf = () => arr(view.answers.reviews).findIndex((r) => r.month === key);
  // the first thing typed makes this month's row; after that each box is one of its fields
  const boxes = BOXES.map(([name, label]) => field(doc, { label, path: ['reviews', name], multi: true, max: 600 },
    { put: (path, value) => { const at = rowOf(); if (at < 0) actions.add(['reviews'], { month: key, [name]: value || '' }); else actions.put(['reviews', at, name], value); } }));
  const stats = el(doc, 'div', { class: 'jr-stats' });
  const note = el(doc, 'p', { class: 'jr-note' });
  const check = el(doc, 'a', { class: 'app-btn app-btn-line', attrs: { href: '#/cf' } }, 'Monthly confidence check');
  const act = (cls, label, to) => el(doc, 'button', { class: cls, attrs: { type: 'button' }, on: { click: () => actions.go(to) } }, label);

  function update(next) {
    view = next;
    const a = view.answers, n = monthCounts(a, key, arr(view.moments)), row = arr(a.reviews)[rowOf()] || {};
    fill(doc, stats, [['Searches', n.searches], ['Applications', n.apps], ['Replies', n.replies], ['Interviews', n.interviews], ['Offers', n.offers], ['C and V moments', n.moments]].map(([label, value]) => stat(doc, label, value)));
    BOXES.forEach(([name], i) => boxes[i].set(row[name]));
    note.textContent = 'Anything new to add to your resume, like a shift, a course or a new skill?' + (a.linkedin && a.linkedin.has === 'Not now' ? ' And want another look at LinkedIn?' : '');
    check.hidden = !(view.built.cf && view.built.cfDone);
  }
  update(first);
  return { node: el(doc, 'div', { class: 'jr-stack' }, guide(doc, 'That’s ' + monthName(key) + '. Let’s look back before we plan the next one.'), stats, boxes.map((b) => b.node), note,
    el(doc, 'div', { class: 'jr-row' }, act('app-btn app-btn-line', 'Update my resume', 'resume'), check, act('app-btn app-btn-plum', 'Plan next month', 'month'))), update, stale: (next) => monthKey(next.now) !== key };
}

addTab('review', drawReview);
