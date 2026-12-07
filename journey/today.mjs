// What the map offers first: what the person said would help today, then what their answers say, then the order the
// map always had. Nothing here closes an area: it is a suggestion, and every area can be opened from the map.
import { areaOf, statusOf } from './engine.mjs';
import { AREAS } from './areas.mjs';
import { NEEDS, HARD, PRACTICAL, WHEN, BARRIERS, cleanToday, barrierOfToday } from './today-data.mjs';
import { lc, listJoin } from './text.mjs';

export { NEEDS, HARD, PRACTICAL, WHEN, BARRIERS };
export const todayOf = (journey) => cleanToday(journey && journey.today);
// What looks to be in the way, from what they said at the front door (the two-minute check), or null.
export const barrierOf = (journey) => barrierOfToday(todayOf(journey));

const byId = (id) => AREAS.find((a) => a.id === id);
// title: what the map's card calls it, when that is not the area's own name (their resume, inside the Roadmap)
const offer = (id, href, title) => ({ area: byId(id), href: href || '#/' + id, ...(title ? { title } : {}) });
const open = (journey, id) => statusOf(journey, id) !== 'done';
const HARD_TO = { start: 'pp', offer: 'st', rejection: 'cf', much: 'gl', nervous: 'cf', practical: 'gl' };
const INTERVIEW_GOALS = ['I’ve had some interviews', 'I’ve practised interviews'];
const NERVOUS_TIMES = ['Interviews', 'Phone calls'];

// What they asked for today, while it is still to do. The Roadmap is never "finished": it is offered until opened.
function fromToday(journey) {
  const t = todayOf(journey);
  const fresh = statusOf(journey, 'rm') === 'none';
  if (t.need === 'interview') return open(journey, 'iv') ? offer('iv') : null;
  // their resume: until it is ready (opening it once does not finish it: found on the live site, 7 December 2026)
  const resume = areaOf(journey, 'rm').answers.resume;
  if (t.need === 'resume') return resume && resume.ready ? null : offer('rm', '#/rm/resume', 'Your resume');
  if (t.need === 'apply') return fresh ? offer('rm') : null;
  if (t.need === 'direction') return open(journey, 'pp') ? offer('pp') : null;
  if (t.need === 'stuck') return open(journey, HARD_TO[t.hard]) ? offer(HARD_TO[t.hard]) : null;
  return null;
}

// What their answers so far point to: a goal about interviews, a voice that is loud or shows up at interviews and calls.
function fromAnswers(journey) {
  const goals = areaOf(journey, 'gl'), voice = areaOf(journey, 'sx');
  if (goals.done && open(journey, 'iv') && [0, 1, 2].some((n) => INTERVIEW_GOALS.includes(goals.answers['g' + n + 'pic']))) return offer('iv');
  const when = Array.isArray(voice.answers.when) ? voice.answers.when : [];
  if (voice.done && open(journey, 'cf') && (voice.answers.loud === 'Loud' || when.some((w) => NERVOUS_TIMES.includes(w)))) return offer('cf');
  return null;
}

// The order the map always had: the first foundation not finished, then the Roadmap.
const usual = (journey) => { const a = AREAS.find((x) => x.group === 'f' && open(journey, x.id)) || AREAS.find((x) => x.group === 'r'); return offer(a.id); };

export const recommend = (journey) => fromToday(journey) || fromAnswers(journey) || usual(journey);

// The practical things they said are in the way, as a line for the map; '' when there are none.
export function practicalLine(journey) {
  const t = todayOf(journey);
  const said = t.practical.map((p) => lc(PRACTICAL.find((x) => x[0] === p)[1]));
  return said.length ? 'You said something practical is in the way: ' + listJoin(said) + '. That’s real. A person who can help is one tap away, under Ask for support.' : '';
}
