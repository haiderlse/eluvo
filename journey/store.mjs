// Where the journey is kept: in this browser's storage, under one key. Every change is written at once. A storage that
// is blocked, full or holds something broken never stops the person: the journey carries on in memory, and saving()
// says whether the last write worked so the page can tell them.
import { newJourney, reduce, AGES, LIMITS } from './engine.mjs';
import { validAnswer } from './records.mjs';
import { fits } from './schema.mjs';

export const KEY = 'eluvo-journey-v1';
const BAD = KEY + '.bad';

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isStep = (n) => Number.isInteger(n) && n >= 0;

// One area as it is kept: what this version of the app could have made, and nothing else. The server checks a save
// with this same function (server/profile/journey-routes.mjs).
export function validArea(area, def) {
  if (!isObject(area) || !isStep(area.step) || !Array.isArray(area.hist) || !area.hist.every(isStep) || !isObject(area.answers)) return false;
  if (area.doneAt !== undefined && area.doneAt !== null && !(typeof area.doneAt === 'number' && Number.isFinite(area.doneAt) && area.doneAt >= 0)) return false;
  if (typeof area.started !== 'boolean' || typeof area.done !== 'boolean') return false;
  // the screen of a step it is on (journey/engine.mjs): absent, or a small whole number
  if (area.screen !== undefined && !(Number.isInteger(area.screen) && area.screen >= 0 && area.screen <= 99)) return false;
  // a sheet is one document: it has no steps, and all of it must be what its schema allows
  if (def && def.sheet) return area.step === 0 && area.hist.length === 0 && fits(def.schema, area.answers);
  if (!Object.values(area.answers).every(validAnswer)) return false;
  return !def || (area.step < def.steps.length && area.hist.every((h) => h < def.steps.length));
}

// One area as it may be kept in an account: what validArea allows, and no more than the app itself would write. Text
// no longer than its boxes take, no more answers than an area could hold, no key the app does not use, and not so big
// that another device could not hold it. (What is already in a browser is read with validArea alone, so nothing a
// person has is ever refused by their own device.)
const AREA_KEYS = ['step', 'hist', 'started', 'done', 'doneAt', 'answers', 'screen'];
const ANSWER_NAME = /^[a-zA-Z][a-zA-Z0-9]{0,39}$/;
const MOST_ANSWERS = 300, MOST_HIST = 400, MOST_STEP_AREA = 64000, MOST_SHEET = 1400000;   // the Roadmap with a hundred jobs, each with a pasted ad and a tailored result
const short = (v, max) => typeof v !== 'string' || v.length <= max;
const fitsBox = (v) => (Array.isArray(v) ? v.every((x) => short(x, LIMITS.text)) : isObject(v) ? Object.values(v).every((x) => (Array.isArray(x) ? x.every((y) => short(y, LIMITS.text)) : short(x, LIMITS.long))) : short(v, LIMITS.long));
export function savable(area, def) {
  if (!def || !validArea(area, def)) return false;
  if (!Object.keys(area).every((k) => AREA_KEYS.includes(k)) || area.hist.length > MOST_HIST) return false;
  if (typeof area.doneAt === 'number' && area.doneAt > 9e15) return false;
  const size = JSON.stringify(area).length;
  if (def.sheet) return size <= MOST_SHEET;   // its schema has already said what each field may hold
  const names = Object.keys(area.answers);
  return size <= MOST_STEP_AREA && names.length <= MOST_ANSWERS && names.every((k) => ANSWER_NAME.test(k)) && Object.values(area.answers).every(fitsBox);
}

// A saved journey this version can use, or null.
function usable(value, defs) {
  if (!isObject(value) || value.v !== 1 || !isObject(value.profile) || !isObject(value.areas)) return null;
  const { name, age } = value.profile;
  if (typeof name !== 'string' || (age !== '' && !AGES.includes(age))) return null;
  for (const [id, area] of Object.entries(value.areas)) if (!validArea(area, Object.hasOwn(defs, id) ? defs[id] : null)) return null;
  return name.length > LIMITS.name ? { ...value, profile: { ...value.profile, name: name.slice(0, LIMITS.name) } } : value;
}

export function createStore({ storage, defs, now = Date.now }) {
  const subscribers = new Set();
  let saved = false;   // did the last write work
  const attempt = (fn) => { try { return fn(); } catch (e) { return undefined; } };

  function load() {
    const text = storage ? attempt(() => storage.getItem(KEY)) : null;
    if (typeof text !== 'string') { saved = Boolean(storage) && text === null; return newJourney(now()); }
    const found = usable(attempt(() => JSON.parse(text)), defs);
    saved = true;
    if (found) return found;
    // Something is there that this version cannot read: keep the first such text once, in case it can be recovered.
    attempt(() => { if (storage.getItem(BAD) === null) storage.setItem(BAD, text); });
    return newJourney(now());
  }

  let journey = load();

  function write() {
    saved = Boolean(storage) && attempt(() => { storage.setItem(KEY, JSON.stringify(journey)); return true; }) === true;
  }
  function tell() {
    for (const fn of [...subscribers]) attempt(() => fn(journey));
  }

  return {
    get: () => journey,
    saving: () => saved,
    dispatch(action) {
      const next = reduce(journey, action, defs, now());
      if (next === journey) return journey;
      journey = next;
      write();
      tell();
      return journey;
    },
    // One area replaced whole by a copy from their account (journey/sync.mjs): taken only if it is one this version
    // could have made.
    setArea(id, area) {
      if (!defs || !Object.hasOwn(defs, id) || !savable(area, defs[id])) return false;
      journey = { ...journey, areas: { ...journey.areas, [id]: JSON.parse(JSON.stringify(area)) } };
      write();
      tell();
      return true;
    },
    subscribe(fn) {
      subscribers.add(fn);
      return () => { subscribers.delete(fn); };
    },
    // Read the storage again: the answers may have been cleared, or changed, by the More page or another tab.
    reload() {
      const next = load();
      if (JSON.stringify(next) === JSON.stringify(journey)) return;
      journey = next;
      tell();
    },
    clear() {
      journey = newJourney(now());
      if (storage) { attempt(() => storage.removeItem(KEY)); attempt(() => storage.removeItem(BAD)); }
      tell();
    },
  };
}
