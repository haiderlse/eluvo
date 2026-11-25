// The engine's actions for a sheet (an area that is one document with a schema, journey/schema.mjs):
//   { type: 'start', area }                      mark it started and fill in what its seed() gives
//   { type: 'put', area, path, value }           set one value (null clears a named field)
//   { type: 'add', area, path, row, first }      add a row to rows, or an item to a list
//   { type: 'drop', area, path, index }          take one row or item out
// Every change is checked against the schema first; what does not fit changes nothing.
import { isPlace, safeName } from './records.mjs';
import { fits, getIn, schemaAt, setIn, trimmed } from './schema.mjs';

const DEEPEST = 6;
const goodPath = (path) => Array.isArray(path) && path.length <= DEEPEST && path.every((p) => isPlace(p) || safeName(p));

// Can this path be written in this document? Every row on the way must exist; a list place may be the next one.
function reachable(schema, doc, path) {
  let here = schema, value = doc;
  for (let i = 0; i < path.length; i += 1) {
    const part = path[i], last = i === path.length - 1;
    if (here.t === 'rows' && !(Array.isArray(value) && part < value.length)) return false;
    if (here.t === 'list' && !(last && part <= (Array.isArray(value) ? value.length : 0))) return false;
    here = schemaAt(here, [part]);
    value = getIn(value, [part]);
  }
  return true;
}

// A new entry in a table that is full: the oldest entry (the first by name: months sort by date) goes to make room.
function withRoom(schema, doc, path) {
  for (let i = 0; i < path.length; i += 1) {
    const here = schemaAt(schema, path.slice(0, i));
    if (!here || here.t !== 'table') continue;
    const had = getIn(doc, path.slice(0, i)), names = had && typeof had === 'object' ? Object.keys(had) : [];
    if (names.length < here.max || names.includes(path[i])) return doc;
    const oldest = [...names].sort().slice(0, names.length - here.max + 1);
    return setIn(doc, path.slice(0, i), Object.fromEntries(Object.entries(had).filter(([k]) => !oldest.includes(k))));
  }
  return doc;
}

function put(def, held, action) {
  const { path } = action;
  if (!goodPath(path) || !path.length) return held;
  const answers = action.value === null ? held : withRoom(def.schema, held, path);
  const schema = schemaAt(def.schema, path);
  if (!schema || !reachable(def.schema, answers, path)) return held;
  const named = typeof path[path.length - 1] === 'string';
  if (action.value === null && named && schema.t !== 'choice') return setIn(answers, path, undefined);
  const value = trimmed(schema, action.value);
  if (value === undefined || JSON.stringify(getIn(answers, path)) === JSON.stringify(value)) return held;
  return setIn(answers, path, value);
}

function add(def, answers, action) {
  const { path } = action;
  if (!goodPath(path) || !path.length) return answers;
  const schema = schemaAt(def.schema, path);
  if (!schema || (schema.t !== 'rows' && schema.t !== 'list') || !reachable(def.schema, answers, path)) return answers;
  const row = trimmed(schema.of, action.row);
  if (row === undefined) return answers;
  const had = getIn(answers, path), now = Array.isArray(had) ? had : [];
  if (now.length >= schema.max && !schema.roll) return answers;
  const room = now.length >= schema.max ? now.slice(now.length - schema.max + 1) : now;
  return setIn(answers, path, action.first ? [row, ...room] : [...room, row]);
}

function drop(def, answers, action) {
  const { path, index } = action;
  if (!goodPath(path)) return answers;
  const schema = schemaAt(def.schema, path), had = getIn(answers, path);
  if (!schema || (schema.t !== 'rows' && schema.t !== 'list') || !Array.isArray(had) || !isPlace(index) || index >= had.length) return answers;
  return setIn(answers, path, had.filter((_, i) => i !== index));
}

// The seed: what the sheet fills in when it is first opened. Kept only if the document still fits with it.
function seeded(def, answers, ctx) {
  const next = { ...answers, ...(def.seed ? def.seed(answers, ctx) : {}) };
  return fits(def.schema, next) ? next : answers;
}

const CHANGES = { put, add, drop };

export function sheetReduce(journey, def, area, action, ctx, now) {
  let answers = area.answers;
  if (action.type === 'start') {
    if (area.started) return journey;
    answers = seeded(def, answers, ctx);
  } else if (Object.hasOwn(CHANGES, action.type)) {
    answers = CHANGES[action.type](def, answers, action);
    // nothing is saved that would not load again
    if (answers === area.answers || !fits(def.schema, answers)) return journey;
  } else return journey;
  const done = def.lit(answers) === 'done';
  const next = { ...area, step: 0, hist: [], started: true, done, doneAt: done ? area.doneAt ?? now : area.doneAt, answers };
  return { ...journey, areas: { ...journey.areas, [def.id]: next } };
}
