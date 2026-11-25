// The proof bank and the C and V moments. Her trial adds to two lists as a person goes (S.moments, S.proof); here both
// are worked out from the saved answers, so nothing is kept twice and nothing can drift. Oldest first.
//   momentsOf(journey) -> [{ kind: 'C' | 'V', name, note, at }]
//   proofOf(journey)   -> [{ text, at, auto: true }]
import { areaOf } from './engine.mjs';
import { metVoice, cToBuild } from './content/stretches.mjs';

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
  return [...met, ...own].sort(byTime);
}

export function proofOf(journey) {
  const st = areaOf(journey, 'st'), rm = areaOf(journey, 'rm').answers;
  const ser = st.done ? [0, 1, 2].map((i) => ({ skill: st.answers['ser' + i + 'skill'], ex: st.answers['ser' + i + 'ex'], res: st.answers['ser' + i + 'res'] }))
    .filter((x) => x.skill && x.ex).map((x) => ({ text: x.skill + ': ' + x.ex + ' ' + (x.res || ''), at: st.doneAt || 0, auto: true })) : [];
  const applied = arr(rm.tracker).filter((j) => j.dates && j.dates.Applied)
    .map((j) => ({ text: 'Applied for ' + j.title + (j.employer ? ' at ' + j.employer : ''), at: noonOf(j.dates.Applied), auto: true }));
  const moments = momentsOf(journey).map((m) => ({ text: (m.kind === 'C' ? m.name + ' moment: ' : 'Lived my value of ' + m.name + ': ') + m.note, at: m.at, auto: true }));
  return [...ser, ...applied, ...moments].sort(byTime);
}
