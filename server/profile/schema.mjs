// The data dictionary, as generated from the owner's sheet by tools/profile/import-schema.mjs.
// Every label and allowed value shown or stored comes from here.
import fs from 'node:fs';

const FILE = new URL('./schema.json', import.meta.url);

// The sign-up answers Kim may read on every turn. Nothing sensitive, nothing from a later stage.
export const STAGE1_BASICS = ['first_name', 'age_band', 'situation', 'experience_level', 'world', 'pace_preference', 'accessibility_prefs'];

let cached = null;
let byName = null;

function deepFreeze(value) {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}

export function loadSchema() {
  if (!cached) {
    cached = deepFreeze(JSON.parse(fs.readFileSync(FILE, 'utf8')));
    byName = new Map(cached.fields.map((f) => [f.name, f]));
  }
  return cached;
}

export function fieldOf(name) {
  loadSchema();
  return byName.get(name);
}

export function recordOf(type) {
  const { records } = loadSchema();
  return typeof type === 'string' && Object.hasOwn(records, type) ? records[type] : undefined;
}
