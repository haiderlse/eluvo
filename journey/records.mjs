// A record: an answer that is a small table, such as each skill's confidence or what was done in each part of life.
// It is a plain object read only through has() and at(), so a name a person typed (a skill of their own) can never
// reach anything but its own entry. Three names are refused outright wherever a record is written or loaded.
export const MOST = 150;       // the most entries a record, or items a list, may hold
export const NAME_MAX = 200;   // the longest name an entry may have
const REFUSED = new Set(['__proto__', 'constructor', 'prototype']);

export const isRecord = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
export const safeName = (name) => typeof name === 'string' && name.length > 0 && name.length <= NAME_MAX && !REFUSED.has(name);
export const isPlace = (n) => Number.isInteger(n) && n >= 0 && n < MOST;

export const has = (record, name) => isRecord(record) && typeof name === 'string' && Object.hasOwn(record, name);
// One entry of a record, or one place of a list; undefined when it is not there.
export function at(holder, where) {
  if (Array.isArray(holder)) return isPlace(where) && where < holder.length ? holder[where] : undefined;
  return has(holder, where) ? holder[where] : undefined;
}

// A new record with this entry set, or taken out when the value is null. undefined: it would hold too many.
export function withEntry(record, name, value) {
  const rest = Object.fromEntries(Object.entries(isRecord(record) ? record : {}).filter(([k]) => k !== name && safeName(k)));
  if (value === null) return rest;
  return Object.keys(rest).length >= MOST ? undefined : { ...rest, [name]: value };
}

// A new list of text with this place set, earlier gaps filled with ''.
export function withPlace(list, place, text) {
  const old = Array.isArray(list) ? list.filter((x) => typeof x === 'string') : [];
  const out = Array.from({ length: Math.max(old.length, place + 1) }, (_, i) => old[i] ?? '');
  out[place] = text;
  return out;
}

const textList = (v) => Array.isArray(v) && v.length <= MOST && v.every((x) => typeof x === 'string');
const entry = (v) => typeof v === 'string' || (typeof v === 'number' && Number.isFinite(v)) || textList(v);
// What a saved answer may be: text, yes/no, nothing, a number, a list of text, or a record of those (but never yes/no or a record inside one).
export const validAnswer = (v) => v === null || typeof v === 'boolean' || entry(v)
  || (isRecord(v) && Object.keys(v).length <= MOST && Object.entries(v).every(([k, x]) => safeName(k) && entry(x)));
