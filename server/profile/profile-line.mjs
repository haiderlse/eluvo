// The PROFILE: line: what the person chose at sign-up, put before each message the guide is sent,
// the way STATE SO FAR is. Only the stage-1 basics, never anything sensitive or from a later stage.
// The line holds a person's own details: it is never logged.
import { STAGE1_BASICS } from './schema.mjs';

const WORDS = Object.freeze({
  first_name: 'first name', age_band: 'age band', situation: 'situation', experience_level: 'experience', world: 'story world',
  pace_preference: 'pace', accessibility_prefs: 'accessibility',
});
const MAX_VALUE = 80;

// One value as plain words on one line: no line breaks, no marker characters, and no ";" (which
// separates the parts of the line).
function plain(value) {
  const list = Array.isArray(value) ? value : [value];
  const parts = list
    .filter((v) => typeof v === 'string')
    .map((v) => v.replace(/[\u0000-\u001f\u007f@]+/g, ' ').replace(/;/g, ',').replace(/\s+/g, ' ').trim().slice(0, MAX_VALUE).trim())
    .filter(Boolean);
  return parts.join(', ');
}

// fields: the store's getFields() shape ({ name: { value } }), or plain { name: value }.
// '' when none of the basics is set.
export function profileLine(fields) {
  if (fields === null || typeof fields !== 'object') return '';
  const parts = [];
  for (const name of STAGE1_BASICS) {
    if (!Object.hasOwn(fields, name)) continue;
    const held = fields[name];
    const value = held !== null && typeof held === 'object' && !Array.isArray(held) ? held.value : held;
    const text = plain(value);
    if (text) parts.push(`${WORDS[name]} ${text}`);
  }
  return parts.length ? `PROFILE: ${parts.join('; ')}` : '';
}
