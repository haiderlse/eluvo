// The journey's engine: what a person has answered, which step they are on, and what a step shows. Pure functions,
// with no browser in them, so the same file runs in the page and in the tests. Nothing is ever changed in place:
// every function gives back a new object, and the same object when nothing changed.
//
// A journey:  { v: 1, created, profile: { name, age }, areas: { [areaId]: Area } }
// An area:    { step, hist, started, done, doneAt, answers }, and `screen` while it is on a step's second screen or later
// An area's definition (journey/content/*.mjs): { id, title, steps, doneTitle, doneLine, keep, summary }.
// (An area may instead be a sheet, { id, title, sheet: true, schema, lit, seed, summary }: one document, journey/sheet.mjs.)
// A step:     { id, title, time, say, why (her words, or a function of the answers), blocks, complete, and optionally enter, leave, next, skip, after, returned,
//               nextLabel }. Every function in a step or a block is given (answers, ctx): ctx is contextOf() below.
//   blocks     a list, or a function giving one          skip       true: Next passes over this step
//   enter      a patch when the step opens               leave      a patch when Next leaves it
//   after(answers, key, ctx)   a patch straight after an answer to key on this step
//   returned   a patch when Back lands on this step      next(answers, index, ctx)   a step number, a step id, or DONE
// A block:    { kind, key, at, when, ... }: at names one entry of a record (text) or one place of a list (a number).
// Screens (the session player): a step may show its blocks over several screens. `screens` lists them, one activity
// each ({ activity, say, done, nextLabel }), and a block marked `screen: n` is on screen n (0 when unmarked). `next` and
// `back` move by screen only when the action says `screens: true`; without it they move a step at a time, as the step
// screen (which shows every screen of a step at once) needs.
import { cleanToday, todayAllowed, FITS, barrierOfToday } from './today-data.mjs';
import { MOST, at, has, isPlace, safeName, withEntry, withPlace } from './records.mjs';
import { sheetReduce } from './sheet.mjs';

export { at, has };
export const AGES = Object.freeze(['17 and under', '18 to 25', '26 to 40', '41 and over']);
export const LIMITS = Object.freeze({ name: 40, text: 200, long: 600, items: 12, most: MOST });
export const DONE = 'done';   // what a step's next() gives to finish the area early

const UNDER_18 = AGES[0];
const KEY = /^[a-zA-Z][a-zA-Z0-9]{0,39}$/;   // an answer's name: never __proto__ or the like
const EMPTY_AREA = Object.freeze({ step: 0, hist: [], started: false, done: false, doneAt: null, answers: {} });

export function newJourney(now) {
  return { v: 1, created: now, profile: { name: '', age: '' }, areas: {} };
}

export function areaOf(journey, id) {
  const saved = journey && journey.areas && Object.hasOwn(journey.areas, id) ? journey.areas[id] : null;
  const a = saved || EMPTY_AREA;
  const out = { step: a.step, hist: [...a.hist], started: a.started, done: a.done, doneAt: a.doneAt, answers: { ...a.answers } };
  return Number.isInteger(a.screen) && a.screen > 0 ? { ...out, screen: a.screen } : out;
}

export function statusOf(journey, id) {
  const a = areaOf(journey, id);
  return a.done ? 'done' : a.started ? 'partial' : 'none';
}

// 17 and under, with no parent or guardian's agreement on record. The agreement is given at sign-up (the account
// system's rule, the owner's decision of 4 December 2026): the page notes it here when the account says so.
export const tooYoung = (journey) => journey.profile.age === UNDER_18 && journey.profile.guardian !== true;
export const ready = (journey) => Boolean(journey.profile.name) && AGES.includes(journey.profile.age) && !tooYoung(journey);

// The highest step a person may open: where they are or have been, and anywhere once the area is done.
export function furthest(def, area) {
  if (area.done) return def.steps.length - 1;
  return Math.min(def.steps.length - 1, Math.max(area.step, ...area.hist));
}

const withArea = (journey, id, area) => ({ ...journey, areas: { ...journey.areas, [id]: area } });
const patched = (answers, patch) => (patch && typeof patch === 'object' ? { ...answers, ...patch } : answers);
const called = (value, answers, ctx) => (typeof value === 'function' ? value(answers, ctx) : value);
const hook = (step, name, answers, ctx, extra) => (step[name] ? patched(answers, extra === undefined ? step[name](answers, ctx) : step[name](answers, extra, ctx)) : answers);

// Who the person is and what every area holds: handed, last, to every function in a step or a block.
export function contextOf(journey, now) {
  const areas = Object.fromEntries(Object.entries(journey.areas || {}).map(([id, area]) => [id, area.answers]));
  // what they said would help today (journey/today-data.mjs), and the areas they have finished
  const done = Object.entries(journey.areas || {}).filter(([, area]) => area && area.done).map(([id]) => id);
  return { name: journey.profile.name, now, created: journey.created, guide: false, areas, today: cleanToday(journey.today), done };
}
// Another area's answers, from a context; an empty table when there are none.
export const answersOf = (ctx, id) => (ctx && has(ctx.areas, id) && ctx.areas[id] ? ctx.areas[id] : {});

// The blocks a step shows for these answers, with key and at worked out.
function shownBlocks(step, answers, ctx) {
  return (called(step.blocks, answers, ctx) || [])
    // her ✦ buttons need the server's guide; a way to a call with Kim needs Kim (ctx.kim: 'ready', or 'signin' when signing in comes first)
    .filter((b) => b && (b.kind !== 'ai' || ctx.guide) && (b.kind !== 'kim' || ctx.kim === 'ready' || ctx.kim === 'signin') && (!b.when || b.when(answers, ctx)))
    .map((b) => (b.kind === 'kim' ? { ...b, state: ctx.kim } : b))
    .map((b) => (typeof b.key === 'function' || typeof b.at === 'function' ? { ...b, key: called(b.key, answers, ctx), at: called(b.at, answers, ctx) } : b))
    .map((b) => (b.kind === 'ai' && typeof b.data === 'function' ? { ...b, data: b.data(answers, ctx) } : b));
}

// The screens a block is on: block.screen is a number, or a list for a block shown on more than one (0 when unmarked).
export const blockScreens = (b) => (Array.isArray(b.screen) ? b.screen : [Number.isInteger(b.screen) ? b.screen : 0]);

// The screens of a step that show for these answers, in order: those with a block that shows, with her lines of their
// own, or marked `open` (a session's opening, which may hold neither). A step without `screens` has one, 0.
export function screensOf(step, answers, ctx) {
  if (!Array.isArray(step.screens) || !step.screens.length) return [0];
  const used = new Set(shownBlocks(step, answers, ctx).flatMap(blockScreens));
  const shown = step.screens.map((s, n) => n).filter((n) => used.has(n) || step.screens[n].open === true || (Array.isArray(step.screens[n].say) && step.screens[n].say.length > 0));
  return shown.length ? shown : [0];
}

// May they move on from screen n: on the last screen shown, when the step is complete; before it, when the screen's
// own done() says so (a screen without one is done).
export function screenDone(step, n, answers, ctx) {
  const shown = screensOf(step, answers, ctx);
  if (n === shown[shown.length - 1]) return Boolean(step.complete(answers, ctx));
  const own = Array.isArray(step.screens) ? step.screens[n] : null;
  return own && typeof own.done === 'function' ? Boolean(own.done(answers, ctx)) : true;
}

// The screen they are on: the saved one when it shows, else the nearest shown one before it, else the first.
export function screenAt(step, area, ctx) {
  const shown = screensOf(step, area.answers, ctx);
  const saved = Number.isInteger(area.screen) ? area.screen : 0;
  if (shown.includes(saved)) return saved;
  const before = shown.filter((n) => n < saved);
  return before.length ? before[before.length - 1] : shown[0];
}

// The area on screen n: `screen` is kept only while it is above 0.
function atScreen(area, n) {
  const { screen, ...rest } = area;
  return n > 0 ? { ...rest, screen: n } : rest;
}

// The block that owns a key: on this step first, a text box before any other kind, then on any other step.
function blockFor(def, area, key, ctx) {
  const pick = (blocks) => blocks.find((b) => b.key === key && b.kind === 'text') || blocks.find((b) => b.key === key);
  const here = pick(shownBlocks(def.steps[area.step], area.answers, ctx));
  if (here) return here;
  for (const step of def.steps) {
    const found = pick(shownBlocks(step, area.answers, ctx));
    if (found) return found;
  }
  return null;
}

const textLimit = (block) => (block && block.kind === 'text' && !block.multi ? LIMITS.text : LIMITS.long);
const listLimit = (block) => (block && Number.isInteger(block.most) && block.most > 0 ? Math.min(block.most, LIMITS.most) : LIMITS.items);
const number = (v) => typeof v === 'number' && Number.isFinite(v);
// What is kept of an answer: text cut to its limit, a list cut to its length, and nothing that is not plain data.
function kept(value, block) {
  if (typeof value === 'string') return value.slice(0, textLimit(block));
  if (Array.isArray(value)) return value.filter((v) => typeof v === 'string').slice(0, listLimit(block)).map((v) => v.slice(0, LIMITS.text));
  if (value === null || typeof value === 'boolean' || number(value)) return value;
  return undefined;
}

function setProfile(journey, action) {
  const name = typeof action.name === 'string' ? action.name.trim().slice(0, LIMITS.name) : '';
  const age = action.age;
  if (age !== '' && !AGES.includes(age)) return journey;
  const guardian = action.guardian === true && age === UNDER_18;
  if (name === journey.profile.name && age === journey.profile.age && guardian === (journey.profile.guardian === true)) return journey;
  return { ...journey, profile: guardian ? { name, age, guardian } : { name, age } };
}

// The new value of answers[key] for an answer that names one entry or place; undefined when it is refused.
function placed(old, action, block) {
  const value = kept(action.value, block);
  if (isPlace(action.at)) return typeof value === 'string' ? withPlace(old, action.at, value) : undefined;
  if (!safeName(action.at) || value === undefined || typeof value === 'boolean') return undefined;
  return withEntry(old, action.at, value);
}

function answer(journey, def, area, action, ctx) {
  if (typeof action.key !== 'string' || !KEY.test(action.key)) return journey;
  const step = def.steps[area.step];
  let value;
  if (action.at === undefined) value = kept(action.value, blockFor(def, area, action.key, ctx));
  else {
    // one entry of a record, or one place of a list: only where a block of this step asks for exactly that
    const block = shownBlocks(step, area.answers, ctx).find((b) => b.key === action.key && b.at === action.at);
    value = block ? placed(area.answers[action.key], action, block) : undefined;
  }
  if (value === undefined) return journey;
  const answers = hook(step, 'after', { ...area.answers, [action.key]: value }, ctx, action.key);
  return withArea(journey, def.id, { ...area, answers });
}

// Where a step's next() points: a step number, or the length of the list for "finished"; -1 when it points nowhere.
function target(def, to) {
  if (to === DONE) return def.steps.length;
  if (typeof to === 'string') return def.steps.findIndex((s) => s.id === to);
  return Number.isInteger(to) ? to : -1;
}

// Open step `to`, from where they are: history kept, the step's defaults filled in, on its first screen.
function opened(journey, def, area, to, answers, ctx) {
  const entered = hook(def.steps[to], 'enter', answers, ctx);
  return withArea(journey, def.id, atScreen({ ...area, started: true, hist: [...area.hist, area.step], step: to, answers: entered },
    screensOf(def.steps[to], entered, ctx)[0]));
}

function next(journey, def, area, now, ctx, byScreen) {
  const step = def.steps[area.step];
  if (byScreen) {
    // a later screen of this step first, once this one is done
    const here = screenAt(step, area, ctx), later = screensOf(step, area.answers, ctx).filter((n) => n > here);
    if (later.length) return screenDone(step, here, area.answers, ctx) ? withArea(journey, def.id, atScreen(area, later[0])) : journey;
  }
  if (!step.complete(area.answers, ctx)) return journey;
  // an answer that asks to do this step again ("No, let me change it"): back to the screen it names, not onward.
  // Only where the step is shown screen by screen: as one page there is no earlier screen to go back to.
  const again = byScreen && step.redo ? step.redo(area.answers, ctx) : null;
  if (again && Number.isInteger(again.screen)) {
    const kept = patched(area.answers, again.answers);
    if (screensOf(step, kept, ctx).includes(again.screen)) return withArea(journey, def.id, atScreen({ ...area, answers: kept }, again.screen));
  }
  const answers = hook(step, 'leave', area.answers, ctx);
  let to = target(def, step.next ? step.next(answers, area.step, ctx) : area.step + 1);
  if (to < 0) return journey;
  while (to < def.steps.length && called(def.steps[to].skip, answers, ctx)) to += 1;   // steps that do not apply
  if (to >= def.steps.length) return withArea(journey, def.id, atScreen({ ...area, answers, started: true, done: true, doneAt: area.doneAt ?? now }, 0));
  return opened(journey, def, area, to, answers, ctx);
}

function back(journey, def, area, ctx, byScreen) {
  if (byScreen) {
    // an earlier screen of this step first
    const step = def.steps[area.step], here = screenAt(step, area, ctx), before = screensOf(step, area.answers, ctx).filter((n) => n < here);
    if (before.length) return withArea(journey, def.id, atScreen(area, before[before.length - 1]));
  }
  if (!area.hist.length) return journey;
  const to = area.hist[area.hist.length - 1];
  const answers = hook(def.steps[to], 'returned', area.answers, ctx);
  const shown = screensOf(def.steps[to], answers, ctx);   // by screen: its last screen; by step: its first
  return withArea(journey, def.id, atScreen({ ...area, hist: area.hist.slice(0, -1), step: to, answers }, byScreen ? shown[shown.length - 1] : shown[0]));
}

// Back to an earlier screen of the step they are on (the phone's own Back button inside a step).
function toScreen(journey, def, area, to, ctx) {
  const step = def.steps[area.step];
  if (!Number.isInteger(to) || to < 0 || to >= screenAt(step, area, ctx) || !screensOf(step, area.answers, ctx).includes(to)) return journey;
  return withArea(journey, def.id, atScreen(area, to));
}

// Open a step by its address (the phone's own Back button moves this way). A step they came through is gone back to,
// as Back does: the history is cut there, however the steps are numbered (a loop comes back to a lower number), and
// the step is told it was returned to.
// It opens on `screen` when that screen shows there, else on its first.
function goto(journey, def, area, step, ctx, screen) {
  if (!Number.isInteger(step) || step < 0 || step > furthest(def, area) || step === area.step) return journey;
  const came = area.hist.lastIndexOf(step);
  const hist = came >= 0 ? area.hist.slice(0, came) : area.hist.filter((h) => h < step);
  const entered = hook(def.steps[step], 'enter', area.answers, ctx);
  const answers = came >= 0 ? hook(def.steps[step], 'returned', entered, ctx) : entered;
  const shown = screensOf(def.steps[step], answers, ctx);
  return withArea(journey, def.id, atScreen({ ...area, step, hist, answers }, shown.includes(screen) ? screen : shown[0]));
}

// A link inside a step ("Make it smaller"): only to where a block now shown says, and without asking complete.
function jump(journey, def, area, to, ctx) {
  const index = typeof to === 'string' ? def.steps.findIndex((s) => s.id === to) : -1;
  if (index < 0 || index === area.step || !shownBlocks(def.steps[area.step], area.answers, ctx).some((b) => b.jump === to)) return journey;
  return opened(journey, def, area, index, area.answers, ctx);
}

export function reduce(journey, action, defs, now) {
  if (!action || typeof action.type !== 'string') return journey;
  if (action.type === 'clear') return newJourney(now);
  if (action.type === 'profile') return setProfile(journey, action);
  // what would help today (journey/today-data.mjs): kept beside the areas; no need at all takes it away
  if (action.type === 'today') {
    if (!todayAllowed(action)) return journey;
    const { today, ...rest } = journey;
    const kept = cleanToday(action);
    // `at`, when they said when their interview is: the short way through Interview Ready does not last for ever
    return kept.need ? { ...rest, today: { need: kept.need, hard: kept.hard, practical: [...kept.practical], ...(kept.when ? { when: kept.when, at: now } : {}) } } : (today === undefined ? journey : rest);
  }
  // "Does that fit?" (the two-minute check): kept beside what they need today, only when that names something in the way
  if (action.type === 'fit') {
    if (!FITS.includes(action.fit) || !barrierOfToday(cleanToday(journey.today))) return journey;
    return { ...journey, today: { ...journey.today, fit: action.fit } };
  }
  const def = typeof action.area === 'string' && Object.hasOwn(defs, action.area) ? defs[action.area] : null;
  if (!def) return journey;
  const area = areaOf(journey, def.id), ctx = contextOf(journey, now);
  if (def.sheet) return sheetReduce(journey, def, area, action, ctx, now);   // one document, not a run of steps
  if (action.type === 'put' || action.type === 'add' || action.type === 'drop') return journey;
  const first = () => hook(def.steps[0], 'enter', area.answers, ctx);
  if (action.type === 'start') return area.started ? journey : withArea(journey, def.id, { ...area, started: true, answers: hook(def.steps[area.step], 'enter', area.answers, ctx) });
  if (action.type === 'answer') return answer(journey, def, area, action, ctx);
  if (action.type === 'next') return next(journey, def, area, now, ctx, action.screens === true);
  if (action.type === 'back') return back(journey, def, area, ctx, action.screens === true);
  if (action.type === 'screen') return toScreen(journey, def, area, action.to, ctx);
  if (action.type === 'goto') return goto(journey, def, area, action.step, ctx, action.screen);
  if (action.type === 'jump') return jump(journey, def, area, action.to, ctx);
  if (action.type === 'restart') {
    const answers = first();
    return withArea(journey, def.id, atScreen({ ...area, step: 0, hist: [], answers }, screensOf(def.steps[0], answers, ctx)[0]));
  }
  return journey;
}

const RESOLVED = ['text', 'options', 'label', 'summary', 'empty', 'heading', 'hint', 'desc'];
// One block as the screen needs it: its text and options worked out, its value set.
function viewBlock(block, answers, ctx) {
  const { when, ...rest } = block;
  const out = { ...rest };
  for (const name of RESOLVED) if (name in out) out[name] = called(out[name], answers, ctx);
  // a link's value is what it answers with, not what is answered
  if (block.key && block.kind !== 'link') out.value = block.at === undefined ? answers[block.key] : at(answers[block.key], block.at);
  return out;
}

export function viewStep(def, area, ctx) {
  const step = def.steps[area.step], answers = area.answers;
  const last = area.step === def.steps.length - 1;
  return {
    areaId: def.id, areaTitle: def.title, stepId: step.id, index: area.step, total: def.steps.length,
    title: step.title, time: step.time, say: called(step.say, answers, ctx) || [], why: called(step.why, answers, ctx) || null,
    blocks: shownBlocks(step, answers, ctx).map((b) => viewBlock(b, answers, ctx)),
    canNext: Boolean(step.complete(answers, ctx)),
    nextLabel: called(step.nextLabel, answers, ctx) || (last ? 'Finish' : 'Next'),
    backLabel: area.step === 0 ? 'Back to map' : 'Back',
  };
}
