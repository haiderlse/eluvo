// Walking the Purpose session as a person would (plan 4), for the session's tests: two fixed people, and the screens
// they see. journey-purpose.test.mjs has the same two people for her steps.
import { newJourney, areaOf, reduce, contextOf } from '../../../journey/engine.mjs';
import { purpose } from '../../../journey/content/purpose.mjs';
import { DEFS } from '../../../journey/areas.mjs';
import { viewScreen } from '../../../journey/session.mjs';

export const SAM = {
  know: 'I have a rough idea', reasons: ['My own money, paying my own way', 'Helping my family'], top: 'My own money, paying my own way',
  energy: ['Helping someone with a problem'], drains: [], help: ['Customers and the public'], comefor: ['Cheering them up', 'Staying calm in a crisis'],
  noticing: 'Yes, that’s me', doWhat: 'help customers in a busy cafe', whom: '', why: 'I can pay my own way', tests: 'Yes',
  spoke: 'None, it felt fine', test: 'Not right now',
};
export const NOT_SURE = {
  know: 'What does that mean?', reasons: ['I’m not sure'], energy: ['I’m not sure'], help: ['I’m not sure'], comefor: ['I’m not sure'],
  noticing: 'Mostly, let me change one thing', doWhat: 'Make things', whom: 'my family', why: 'I can learn.', tests: 'Mostly',
  spoke: 'Doubter', test: 'Tell someone you trust your sentence and ask what they think',
};
export const NEXT = { type: 'next', area: 'pp', screens: true };
export const begun = () => reduce(reduce(newJourney(0), { type: 'profile', name: 'Sam', age: '18 to 25' }, DEFS, 1), { type: 'start', area: 'pp' }, DEFS, 1);
export const view = (j) => viewScreen(purpose, areaOf(j, 'pp'), contextOf(j, 2));
export const answer = (j, key, value) => reduce(j, { type: 'answer', area: 'pp', key, value }, DEFS, 4);
export const onward = (j) => reduce(j, NEXT, DEFS, 5);

// Through the session: on each screen, answer what it asks that these answers have, then Next. Stops before the step
// `until`, or when the area is done. views: each screen as shown once its answers are in.
export function sessionWalk(answers, until = null) {
  let j = begun();
  const seen = [], views = [];
  for (let turn = 0; turn < 40 && !areaOf(j, 'pp').done; turn += 1) {
    if (view(j).stepId === until) break;
    for (const b of view(j).blocks) if (b.key && b.kind !== 'starters' && Object.hasOwn(answers, b.key)) j = answer(j, b.key, answers[b.key]);
    const v = view(j);
    views.push(v);
    seen.push(v.stepId + '/' + v.screen + '/' + v.activity);
    j = onward(j);
  }
  return { j, seen, views };
}
