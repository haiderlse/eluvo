// Walking any area's sessions as a person would (plan 5), for the tests of Values and Goals as sessions.
//   walker(def, start) -> { view(j), answer(j, key, value, at), next(j), back(j), walk(j, act, until) }
//     start: a journey with the person in it (and other areas' answers, when the area reads them)
//     walk: on each screen, act(view, j, tools) gives the journey with that screen's answers in; then Next. It stops
//     before the step `until`, or when the area is done, and gives { j, seen, views }.
import { areaOf, reduce, contextOf } from '../../../journey/engine.mjs';
import { DEFS } from '../../../journey/areas.mjs';
import { viewScreen } from '../../../journey/session.mjs';

export function walker(def, now = 2) {
  const view = (j) => viewScreen(def, areaOf(j, def.id), contextOf(j, now));
  const answer = (j, key, value, at) => reduce(j, { type: 'answer', area: def.id, key, value, ...(at === undefined ? {} : { at }) }, DEFS, now);
  const next = (j) => reduce(j, { type: 'next', area: def.id, screens: true }, DEFS, now);
  const back = (j) => reduce(j, { type: 'back', area: def.id, screens: true }, DEFS, now);
  const begin = (j) => reduce(j, { type: 'start', area: def.id }, DEFS, now);
  function walk(start, act, until = null) {
    let j = begin(start);
    const seen = [], views = [];
    for (let turn = 0; turn < 80 && !areaOf(j, def.id).done; turn += 1) {
      if (view(j).stepId === until) break;
      j = act(view(j), j, { answer, view }) || j;
      const v = view(j);
      views.push(v);
      seen.push(v.stepId + '/' + v.screen + '/' + v.activity);
      const after = next(j);
      if (after === j) throw new Error('stuck on ' + seen.at(-1));
      j = after;
    }
    return { j, seen, views };
  }
  return { view, answer, next, back, begin, walk };
}
