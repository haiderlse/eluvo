// The wording fixtures (server/test/fixtures/journey/*.txt): every screen of an area as text, for one fixed person.
// matches() compares. Run once with JOURNEY_WRITE_FIXTURES=1 to write a new file, then READ IT against the trial line
// by line before committing it: the file is the record of her wording, not a copy of whatever the code prints.
import fs from 'node:fs';
import assert from 'node:assert/strict';

const file = (name) => new URL(`../fixtures/journey/${name}`, import.meta.url);
export const fixture = (name) => fs.readFileSync(file(name), 'utf8');
export function matches(name, text) {
  if (process.env.JOURNEY_WRITE_FIXTURES === '1' && !fs.existsSync(file(name))) fs.writeFileSync(file(name), text);
  assert.equal(text, fixture(name));
}
