// Where the journey is kept: in this browser's storage, under one key. Every change is written at once. A storage that
// is blocked, full or holds something broken never stops the person: the journey carries on in memory, and saving()
// says whether the last write worked so the page can tell them.
import { newJourney, reduce, AGES, LIMITS } from './engine.mjs';

export const KEY = 'eluvo-journey-v1';
const BAD = KEY + '.bad';

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isStep = (n) => Number.isInteger(n) && n >= 0;

// What an answer may be: text, yes/no, nothing, a number, or a list of text. Anything else was not written by this page.
const validAnswer = (v) => v === null || typeof v === 'string' || typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v))
  || (Array.isArray(v) && v.every((x) => typeof x === 'string'));

function validArea(area, def) {
  if (!isObject(area) || !isStep(area.step) || !Array.isArray(area.hist) || !area.hist.every(isStep) || !isObject(area.answers)) return false;
  if (typeof area.started !== 'boolean' || typeof area.done !== 'boolean') return false;
  if (!Object.values(area.answers).every(validAnswer)) return false;
  return !def || (area.step < def.steps.length && area.hist.every((h) => h < def.steps.length));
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
