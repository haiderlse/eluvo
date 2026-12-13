// The eight areas of the map, in the trial's order and wording. group 'f' is a foundation, 'r' is on the Roadmap.
// built: whether the area's steps are in this version yet; DEFS holds the definitions of the built ones.
import { interview } from './content/interview.mjs';
import { confidence } from './content/confidence.mjs';
import { statusOf } from './engine.mjs';
import { purpose } from './content/purpose.mjs';
import { values } from './content/values.mjs';
import { goals } from './content/goals.mjs';
import { strengths } from './content/strengths.mjs';
import { stretches } from './content/stretches.mjs';
import { roadmap } from './content/roadmap.mjs';
import { traits } from './content/traits.mjs';
import { compass } from './content/compass.mjs';

export const AREAS = Object.freeze([
  { id: 'pp', name: 'Purpose', group: 'f', blurb: 'Why you want to work right now', built: true },
  { id: 'vl', name: 'Values', group: 'f', blurb: 'What matters to you, your top three', built: true },
  { id: 'gl', name: 'Goals', group: 'f', blurb: 'One to three career goals for three months', built: true },
  { id: 'st', name: 'Strengths and skills', group: 'f', blurb: 'The doing and the being', built: true },
  { id: 'sx', name: 'Stretches', group: 'f', blurb: 'Your loudest voice, and how to lead it', built: true },
  { id: 'rm', name: 'Roadmap', group: 'r', blurb: 'Your job-ready kit and monthly plan', built: true },
  { id: 'iv', name: 'Interview Ready', group: 'r', blurb: 'Practise, then a plan for the day', built: true },
  { id: 'cf', name: 'Confidence Builder', group: 'r', blurb: 'Grow your confidence one rung at a time', built: true },
].map(Object.freeze));

export const FOUNDATIONS = AREAS.filter((a) => a.group === 'f').map((a) => a.id);
// All five foundations are finished (a Stretches answered "Not now" counts, as it does on her map).
export const allLit = (journey) => FOUNDATIONS.every((id) => statusOf(journey, id) === 'done');
// tr, "How you tend to be" (7 December 2026), is not one of her eight areas and is not on her map: it has an address,
// and is opened from the profile.
export const DEFS = Object.freeze({ pp: purpose, vl: values, gl: goals, st: strengths, sx: stretches, rm: roadmap, iv: interview, cf: confidence, tr: traits, cc: compass });
