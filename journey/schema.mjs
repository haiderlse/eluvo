// What a sheet's document may hold. A sheet is an area that is one document rather than a run of steps (the Roadmap):
// its schema says, field by field, what may be saved, and nothing else gets in, from a tap or from storage.
// Every field of a record is optional. Text has a longest length, a list and a table a most, rows a most.
import { isRecord, isPlace, safeName } from './records.mjs';

const kind = (t, rest) => Object.freeze({ t, ...rest });
export const text = (max = 200) => kind('text', { max });
export const long = (max = 600) => kind('text', { max });
export const number = (min, max) => kind('number', { min, max });                  // whole numbers only
export const flag = () => kind('flag', {});
export const choice = (options) => kind('choice', { options: Object.freeze([...options]) });   // one of these, or null
export const list = (of, max, roll = false) => kind('list', { of, max, roll });   // roll: when full, the oldest goes
export const record = (fields) => kind('record', { fields: Object.freeze({ ...fields }) });
export const rows = (fields, max, roll = false) => kind('rows', { of: record(fields), max, roll });
export const table = (of, max, name) => kind('table', { of, max, name });           // a record keyed by names matching `name`

const named = (schema, name) => safeName(name) && schema.name.test(name);

// Is the whole value allowed?
export function fits(schema, value) {
  switch (schema.t) {
    case 'text': return typeof value === 'string' && value.length <= schema.max;
    case 'number': return Number.isInteger(value) && value >= schema.min && value <= schema.max;
    case 'flag': return typeof value === 'boolean';
    case 'choice': return value === null || schema.options.includes(value);
    case 'list': case 'rows': return Array.isArray(value) && value.length <= schema.max && value.every((v) => fits(schema.of, v));
    case 'record': return isRecord(value) && Object.entries(value).every(([k, v]) => Object.hasOwn(schema.fields, k) && fits(schema.fields[k], v));
    case 'table': return isRecord(value) && Object.keys(value).length <= schema.max && Object.entries(value).every(([k, v]) => named(schema, k) && fits(schema.of, v));
    default: return false;
  }
}

// The schema at a path of names and whole numbers; null off the edge.
export function schemaAt(schema, path) {
  let here = schema;
  for (const part of path) {
    if (!here) return null;
    if (here.t === 'record') here = typeof part === 'string' && Object.hasOwn(here.fields, part) ? here.fields[part] : null;
    else if (here.t === 'rows' || here.t === 'list') here = isPlace(part) && part < here.max ? here.of : null;
    else if (here.t === 'table') here = typeof part === 'string' && named(here, part) ? here.of : null;
    else here = null;
  }
  return here;
}

// The value as it may be kept: text cut to its max, a list to its most. undefined when it cannot be made to fit.
export function trimmed(schema, value) {
  if (schema.t === 'text') return typeof value === 'string' ? value.slice(0, schema.max) : undefined;
  if (schema.t === 'list' || schema.t === 'rows') {
    if (!Array.isArray(value)) return undefined;
    const kept = value.slice(0, schema.max).map((v) => trimmed(schema.of, v));
    return kept.includes(undefined) ? undefined : kept;
  }
  if (schema.t === 'record') {
    if (!isRecord(value) || !Object.keys(value).every((k) => Object.hasOwn(schema.fields, k))) return undefined;
    const kept = Object.entries(value).map(([k, v]) => [k, trimmed(schema.fields[k], v)]);
    return kept.some(([, v]) => v === undefined) ? undefined : Object.fromEntries(kept);
  }
  return fits(schema, value) ? value : undefined;
}

// A new document with the value at the path: the holders on the way are copied (or made), nothing is changed in place.
// undefined takes a named field out.
export function setIn(doc, path, value) {
  if (!path.length) return value;
  const [part, ...rest] = path;
  if (typeof part === 'number') {
    const out = Array.isArray(doc) ? [...doc] : [];
    out[part] = setIn(out[part], rest, value);
    return out;
  }
  const out = Object.fromEntries(Object.entries(isRecord(doc) ? doc : {}).filter(([k]) => k !== part));
  const inner = setIn(isRecord(doc) && Object.hasOwn(doc, part) ? doc[part] : undefined, rest, value);
  return inner === undefined ? out : { ...out, [part]: inner };
}

// The value at a path in a document, or undefined.
export function getIn(doc, path) {
  let here = doc;
  for (const part of path) {
    if (Array.isArray(here)) here = isPlace(part) ? here[part] : undefined;
    else here = isRecord(here) && typeof part === 'string' && Object.hasOwn(here, part) ? here[part] : undefined;
  }
  return here;
}
