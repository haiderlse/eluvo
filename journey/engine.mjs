// The journey's engine: what a person has answered, which step they are on, and what a step shows. Pure functions,
// with no browser in them, so the same file runs in the page and in the tests. Nothing is ever changed in place:
// every function gives back a new object, and the same object when nothing changed.
//
// A journey:  { v: 1, created, profile: { name, age }, areas: { [areaId]: Area } }
// An area:    { step, hist, started, done, doneAt, answers }
// An area's definition (journey/content/*.mjs) is described in docs/superpowers/plans/2026-11-25-journey-1-*.md.

export const AGES = Object.freeze(['17 and under', '18 to 25', '26 to 40', '41 and over']);
export const LIMITS = Object.freeze({ name: 40, text: 200, long: 600, items: 12 });

const UNDER_18 = AGES[0];
const KEY = /^[a-zA-Z][a-zA-Z0-9]{0,39}$/;   // an answer's name: never __proto__ or the like
const EMPTY_AREA = Object.freeze({ step: 0, hist: [], started: false, done: false, doneAt: null, answers: {} });

export function newJourney(now) {
  return { v: 1, created: now, profile: { name: '', age: '' }, areas: {} };
}

export function areaOf(journey, id) {
  const saved = journey && journey.areas && Object.hasOwn(journey.areas, id) ? journey.areas[id] : null;
  const a = saved || EMPTY_AREA;
  return { step: a.step, hist: [...a.hist], started: a.started, done: a.done, doneAt: a.doneAt, answers: { ...a.answers } };
}

export function statusOf(journey, id) {
  const a = areaOf(journey, id);
  return a.done ? 'done' : a.started ? 'partial' : 'none';
}

export const tooYoung = (journey) => journey.profile.age === UNDER_18;
export const ready = (journey) => Boolean(journey.profile.name) && AGES.includes(journey.profile.age) && !tooYoung(journey);

// The highest step a person may open: where they are or have been, and anywhere once the area is done.
export function furthest(def, area) {
  if (area.done) return def.steps.length - 1;
  return Math.min(def.steps.length - 1, Math.max(area.step, ...area.hist));
}

const withArea = (journey, id, area) => ({ ...journey, areas: { ...journey.areas, [id]: area } });
const patched = (answers, patch) => (patch && typeof patch === 'object' ? { ...answers, ...patch } : answers);
// The defaults a step fills in when it opens.
const entered = (def, index, answers) => (def.steps[index].enter ? patched(answers, def.steps[index].enter(answers)) : answers);

function blockFor(def, area, key) {
  const here = def.steps[area.step].blocks.find((b) => b.key === key);
  if (here) return here;
  for (const step of def.steps) {
    const found = step.blocks.find((b) => b.key === key);
    if (found) return found;
  }
  return null;
}

// What is kept of an answer: text cut to its limit, a list cut to LIMITS.items, and nothing that is not plain data.
function kept(value, block) {
  const limit = block && block.kind === 'text' && !block.multi ? LIMITS.text : LIMITS.long;
  if (typeof value === 'string') return value.slice(0, limit);
  if (Array.isArray(value)) return value.filter((v) => typeof v === 'string').slice(0, LIMITS.items).map((v) => v.slice(0, LIMITS.text));
  if (value === null || typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value))) return value;
  return undefined;
}

function setProfile(journey, action) {
  const name = typeof action.name === 'string' ? action.name.trim().slice(0, LIMITS.name) : '';
  const age = action.age;
  if (age !== '' && !AGES.includes(age)) return journey;
  if (name === journey.profile.name && age === journey.profile.age) return journey;
  return { ...journey, profile: { name, age } };
}

function answer(journey, def, area, action) {
  if (typeof action.key !== 'string' || !KEY.test(action.key)) return journey;
  const value = kept(action.value, blockFor(def, area, action.key));
  if (value === undefined) return journey;
  return withArea(journey, def.id, { ...area, answers: { ...area.answers, [action.key]: value } });
}

function next(journey, def, area, now) {
  const step = def.steps[area.step];
  if (!step.complete(area.answers)) return journey;
  const answers = step.leave ? patched(area.answers, step.leave(area.answers)) : area.answers;
  const to = step.next ? step.next(answers, area.step) : area.step + 1;
  if (!Number.isInteger(to) || to < 0) return journey;
  if (to >= def.steps.length) return withArea(journey, def.id, { ...area, answers, started: true, done: true, doneAt: area.doneAt ?? now });
  return withArea(journey, def.id, { ...area, started: true, hist: [...area.hist, area.step], step: to, answers: entered(def, to, answers) });
}

function back(journey, def, area) {
  if (!area.hist.length) return journey;
  const to = area.hist[area.hist.length - 1];
  return withArea(journey, def.id, { ...area, hist: area.hist.slice(0, -1), step: to });
}

function goto(journey, def, area, step) {
  if (!Number.isInteger(step) || step < 0 || step > furthest(def, area) || step === area.step) return journey;
  return withArea(journey, def.id, { ...area, step, hist: area.hist.filter((h) => h < step), answers: entered(def, step, area.answers) });
}

export function reduce(journey, action, defs, now) {
  if (!action || typeof action.type !== 'string') return journey;
  if (action.type === 'clear') return newJourney(now);
  if (action.type === 'profile') return setProfile(journey, action);
  const def = typeof action.area === 'string' && Object.hasOwn(defs, action.area) ? defs[action.area] : null;
  if (!def) return journey;
  const area = areaOf(journey, def.id);
  if (action.type === 'start') return area.started ? journey : withArea(journey, def.id, { ...area, started: true, answers: entered(def, area.step, area.answers) });
  if (action.type === 'answer') return answer(journey, def, area, action);
  if (action.type === 'next') return next(journey, def, area, now);
  if (action.type === 'back') return back(journey, def, area);
  if (action.type === 'goto') return goto(journey, def, area, action.step);
  if (action.type === 'restart') return withArea(journey, def.id, { ...area, step: 0, hist: [], answers: entered(def, 0, area.answers) });
  return journey;
}

const called = (value, answers, ctx) => (typeof value === 'function' ? value(answers, ctx) : value);

// One block as the screen needs it: shown or not already decided, its text and options worked out, its value set.
function shownBlock(block, answers, ctx) {
  const { when, ...rest } = block;
  const out = { ...rest };
  for (const name of ['text', 'options', 'label', 'summary', 'empty']) if (name in out) out[name] = called(out[name], answers, ctx);
  if (block.key) out.value = answers[block.key];
  return out;
}

export function viewStep(def, area, ctx) {
  const step = def.steps[area.step], answers = area.answers;
  const blocks = step.blocks
    .filter((b) => (b.kind !== 'ai' || ctx.guide) && (!b.when || b.when(answers)))
    .map((b) => shownBlock(b, answers, ctx));
  return {
    areaId: def.id, areaTitle: def.title, stepId: step.id, index: area.step, total: def.steps.length,
    title: step.title, time: step.time, say: called(step.say, answers, ctx) || [], why: step.why,
    blocks, canNext: Boolean(step.complete(answers)),
    nextLabel: area.step === def.steps.length - 1 ? 'Finish' : 'Next',
    backLabel: area.step === 0 ? 'Back to map' : 'Back',
  };
}
