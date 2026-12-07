// The sheet she reads to agree the wording: every line of Eluvo that is not hers word for word, from
// journey/wording-changes.json, grouped by where it appears, with what it was, what it is now and why, and a place to
// answer. Run it again whenever the record changes:  node tools/wording-sheet.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const changes = JSON.parse(fs.readFileSync(path.join(root, 'journey', 'wording-changes.json'), 'utf8'));
const PLACES = [
  ['welcome', 'The welcome'], ['today', 'The front door'], ['map', 'The map'], ['me', 'My profile'], ['pp', 'Purpose'], ['vl', 'Values'], ['gl', 'Goals'],
  ['st', 'Strengths and skills'], ['sx', 'Stretches'], ['rm', 'Roadmap'], ['iv', 'Interview Ready'], ['cf', 'Confidence Builder'], ['done', 'The end of an area'],
  ['certificate', 'The certificate'], ['kim', 'Calls with Kim'], ['clip', 'The opening clips'], ['ai', 'The AI professional'], ['more', 'More'],
  ['trial', 'Across the app'],
];
const placeOf = (id) => id.split('.')[0];
const known = new Set(PLACES.map(([key]) => key));
const unknown = [...new Set(changes.map((c) => placeOf(c.id)).filter((p) => !known.has(p)))];
if (unknown.length) throw new Error('add these to PLACES in tools/wording-sheet.mjs: ' + unknown.join(', '));
const quote = (text) => '“' + text + '”';

const out = [
  '# Wording for her to agree',
  '',
  `Every line of Eluvo that is not in her trial word for word, or that changed from it: ${changes.length} in all, from`,
  '`journey/wording-changes.json`. Each one shows what it was (nothing when the line is new), what it is now, and why.',
  'Please tick one answer for each. Written by `node tools/wording-sheet.mjs`; run it again when the record changes.',
  '',
];
for (const [key, title] of PLACES) {
  const here = changes.filter((c) => placeOf(c.id) === key);
  if (!here.length) continue;
  out.push(`## ${title}`, '');
  for (const c of here) {
    out.push(`### ${c.id}`, '');
    out.push(`- **Was:** ${c.was ? quote(c.was) : '(a new line)'}`);
    out.push(`- **Now:** ${c.now ? quote(c.now) : '(taken out)'}`);
    out.push(`- **Why:** ${c.reason}`);
    out.push(`- **Agreed so far:** ${c.agreedBy}, ${c.date}`);
    out.push('', '- [ ] Agree', '- [ ] Change it to: ____________________', '- [ ] Take it out', '');
  }
}
const file = path.join(root, 'docs', 'journey', 'wording-to-agree.md');
fs.writeFileSync(file, out.join('\n'));
process.stdout.write(`${path.relative(root, file)}: ${changes.length} lines\n`);
