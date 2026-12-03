// The proof bank and the C and V moments. Her trial adds to two lists as a person goes (S.moments, S.proof); here both
// are worked out from the saved answers, so nothing is kept twice and nothing can drift. Oldest first.
//   momentsOf(journey) -> [{ kind: 'C' | 'V', name, note, at }]
//   proofOf(journey)   -> [{ text, at, auto: true }]
import { areaOf } from './engine.mjs';
import { metVoice, cToBuild } from './content/stretches.mjs';
import { proofFrom } from './content/confidence.mjs';
import { lc } from './text.mjs';

const arr = (v) => (Array.isArray(v) ? v : []);
const byTime = (x, y) => x.at - y.at;
// Noon on a saved day ('2026-11-22'), as a time; 0 when it is not a day.
function noonOf(day) {
  const found = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(day));
  return found ? new Date(Number(found[1]), Number(found[2]) - 1, Number(found[3]), 12).getTime() : 0;
}

export function momentsOf(journey) {
  const sx = areaOf(journey, 'sx'), voice = sx.done ? metVoice(sx.answers) : null;
  const met = voice ? [{ kind: 'C', name: cToBuild(sx.answers.voice), note: 'Answered my ' + voice.name + ' with a kind reply', at: sx.doneAt || 0 }] : [];
  const own = arr(areaOf(journey, 'rm').answers.moments).map((m) => ({ kind: m.kind, name: m.name || '', note: m.note || '', at: m.at || 0 }));
  // her line for a ladder built (trial line 1544)
  const cf = areaOf(journey, 'cf');
  const built = cf.done && cf.answers.focus ? [{ kind: 'C', name: 'Confidence', note: 'Built my confidence ladder for ' + lc(cf.answers.focus), at: cf.doneAt || 0 }] : [];
  // each rung climbed grows Confidence (trial line 1561)
  const climbed = arr((areaOf(journey, 'rm').answers.climb || {}).done).map((d) => ({ kind: 'C', name: 'Confidence', note: d.t || '', at: d.at || 0 }));
  return [...met, ...built, ...climbed, ...own].sort(byTime);
}

export function proofOf(journey) {
  const st = areaOf(journey, 'st'), rm = areaOf(journey, 'rm').answers;
  const ser = st.done ? [0, 1, 2].map((i) => ({ skill: st.answers['ser' + i + 'skill'], ex: st.answers['ser' + i + 'ex'], res: st.answers['ser' + i + 'res'] }))
    .filter((x) => x.skill && x.ex).map((x) => ({ text: x.skill + ': ' + x.ex + ' ' + (x.res || ''), at: st.doneAt || 0, auto: true })) : [];
  const applied = arr(rm.tracker).filter((j) => j.dates && j.dates.Applied)
    .map((j) => ({ text: 'Applied for ' + j.title + (j.employer ? ' at ' + j.employer : ''), at: noonOf(j.dates.Applied), auto: true }));
  const moments = momentsOf(journey).map((m) => ({ text: (m.kind === 'C' ? m.name + ' moment: ' : 'Lived my value of ' + m.name + ': ') + m.note, at: m.at, auto: true }));
  // what they did anyway, and what they were thanked for (Confidence Builder's proof step, once it is finished)
  const cf = areaOf(journey, 'cf');
  const did = cf.done ? proofFrom(cf.answers).map((text) => ({ text, at: cf.doneAt || 0, auto: true })) : [];
  // a practice interview done (trial line 1431)
  const iv = areaOf(journey, 'iv');
  const practised = iv.done && iv.answers.plevel ? [{ text: 'Did a ' + lc(iv.answers.plevel) + ' practice interview', at: iv.doneAt || 0, auto: true }] : [];
  // what they add themselves, and what someone said of them (Confidence Builder's home); a rung climbed is among the moments
  const added = arr((rm.climb || {}).proof).map((x) => ({ text: x.text || '', at: x.at || 0 }));
  return [...ser, ...did, ...practised, ...applied, ...added, ...moments].sort(byTime);
}
