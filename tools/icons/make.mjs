// Writes journey/icons.mjs: the drawings for the icons her lists name (journey/content/pictures.mjs), taken from the
// Lucide set (ISC licence, kept in journey/icons.LICENSE.txt). From the repository's top folder:
//   npm pack lucide-static@0.460.0, unpack it somewhere, then: node tools/icons/make.mjs <the unpacked package folder>
// Only the icons named are saved, so the file stays small enough for the offline copy.
import fs from 'node:fs';
import path from 'node:path';
import { PICS } from '../../journey/content/pictures.mjs';

const from = process.argv[2];
if (!from) throw new Error('usage: node tools/icons/make.mjs <lucide-static package folder>');
const all = JSON.parse(fs.readFileSync(path.join(from, 'icon-nodes.json'), 'utf8'));
const names = [...new Set(Object.values(PICS).flatMap((map) => Object.values(map)))].sort();
const missing = names.filter((n) => !Object.hasOwn(all, n));
if (missing.length) throw new Error('not in the set: ' + missing.join(', '));
const TAGS = ['path', 'circle', 'rect', 'line', 'polyline', 'polygon', 'ellipse'];
for (const n of names) for (const [tag] of all[n]) if (!TAGS.includes(tag)) throw new Error(n + ': ' + tag);
fs.writeFileSync('journey/icons.LICENSE.txt', fs.readFileSync(path.join(from, 'LICENSE'), 'utf8'));
fs.writeFileSync('journey/icons.mjs', '// The icons on the pick screens: line drawings from the Lucide set (journey/icons.LICENSE.txt).\n'
  + '// Written by tools/icons/make.mjs from the names in journey/content/pictures.mjs: do not change by hand.\n'
  + 'import { svg } from \'./dom.mjs\';\n\n'
  + 'const frozen = (o) => { if (o && typeof o === \'object\') { Object.values(o).forEach(frozen); Object.freeze(o); } return o; };\n\n'
  + 'export const ICONS = frozen({\n' + names.map((n) => '  ' + JSON.stringify(n) + ': ' + JSON.stringify(all[n]) + ',').join('\n') + '\n});\n\n'
  + '// A drawing beside words that say the same thing, so a screen reader passes over it. null when there is no such icon.\n'
  + 'export function icon(doc, name) {\n'
  + '  if (typeof name !== \'string\' || !Object.hasOwn(ICONS, name)) return null;\n'
  + '  return svg(doc, \'svg\', { class: \'jr-icon\', viewBox: \'0 0 24 24\', \'aria-hidden\': \'true\', focusable: \'false\' }, ICONS[name].map(([tag, attrs]) => svg(doc, tag, attrs)));\n'
  + '}\n');
