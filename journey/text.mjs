// Small text helpers the content uses, and a way to write a screen as plain text. The plain-text form is what the
// wording tests compare (server/test/fixtures/journey/*.txt): one line per thing a person can read, in reading order.
import { viewStep } from './engine.mjs';

// Her line for when the AI guide gave no answer (the trial, line 263).
export const AI_FAILED = 'The AI guide could not help just now. You can carry on without it.';
export const NOT_SURE = 'I’m not sure';
export const OTHER_HINT = 'Something else? Type it and press Add';

// First letter lower-cased, as the trial does when it puts an option into a sentence.
export const lc = (s) => (s ? s.charAt(0).toLowerCase() + s.slice(1) : s);
// 'a', 'a and b', 'a, b and c'
export const listJoin = (a) => (!a || !a.length ? '' : a.length === 1 ? a[0] : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]);

const picked = (value) => (Array.isArray(value) ? value : value == null || value === '' ? [] : [value]);
// The options a chips block shows: its own, then any the person added themselves (none when it takes no others: the
// list may be shared with other blocks, and their answers are not this block's to show).
export function chipOptions(block) {
  const extra = block.other === false ? [] : picked(block.value).filter((v) => !block.options.includes(v) && v !== NOT_SURE);
  return [...block.options, ...extra, ...(block.notSure ? [NOT_SURE] : [])];
}

const upTo = (b) => (b.max && b.max > 1 ? ['(up to ' + b.max + ')'] : []);
const WRITERS = {
  choice: (b) => b.options.map((o) => {
    const [label, sub, value] = Array.isArray(o) ? o : [o];
    return (b.value === (value === undefined ? label : value) ? '(•) ' : '( ) ') + label + (sub ? ' — ' + sub : '');
  }),
  chips: (b) => [
    ...(b.heading ? [b.heading] : []),
    ...chipOptions(b).map((o) => (picked(b.value).includes(o) ? '[x] ' : '[ ] ') + o),
    ...(b.other === false ? [] : ['+ ' + OTHER_HINT]),
    ...upTo(b),
  ],
  text: (b) => [b.label + ': ' + (b.value || ''), ...(b.hint ? ['(' + b.hint + ')'] : [])],
  info: (b) => ['i: ' + (b.lead || '') + b.text],
  label: (b) => [b.text],
  details: (b) => ['> ' + b.summary + ': ' + b.text],
  sentence: (b) => ['“' + (b.text || b.empty) + '”'],
  starters: (b) => ['verbs: ' + b.options.join(' | ')],
  ai: (b) => ['* ' + b.label],
  picks: (b) => {
    const on = picked(b.value), n = b.options.filter((o) => on.includes(o)).length;
    return [
      ...(b.summary ? ['> ' + b.summary + (n ? ' (' + n + ')' : '')] : []),
      ...[...b.options, ...(b.notSure ? [NOT_SURE] : [])].map((o) => (on.includes(o) ? '[x] ' : '[ ] ') + o + (b.desc && Object.hasOwn(b.desc, o) ? ' — ' + b.desc[o] : '')),
      ...upTo(b),
    ];
  },
  select: (b) => [b.label + ': [' + (b.value || b.placeholder || '') + ']'],
  suggest: (b) => ['ideas: ' + b.options.join(' | ')],
  scale: (b) => ['1 to 10: ' + (b.value || '') + ' (' + (b.low || 'Not at all') + ' … ' + (b.high || 'Very') + ')'],
  link: (b) => ['[' + b.label + ']'],
  copy: (b) => ['copy: ' + b.text],
};

export function screenText(view) {
  return [
    '# ' + view.title + (view.time ? ' (' + view.time + ')' : ''),
    ...view.say,
    ...(view.why ? ['Why I’m asking: ' + view.why] : []),
    ...view.blocks.flatMap((b) => (WRITERS[b.kind] ? WRITERS[b.kind](b) : ['?? ' + b.kind])),
    '[' + view.backLabel + '] [' + view.nextLabel + (view.canNext ? '' : ', not yet') + ']',
  ].join('\n') + '\n';
}

// Every screen of an area for one fixed person: each step with their final answers, then the finished screen.
// person: { name, answers, and optionally areas (the other areas' answers), now, created, only (the steps to write) }.
export function areaText(def, person) {
  const ctx = { name: person.name, guide: false, now: person.now, created: person.created, areas: { ...(person.areas || {}), [def.id]: person.answers } };
  const steps = def.steps.map((_, index) => index).filter((index) => !person.only || person.only.includes(index)).map((index) => screenText(viewStep(def, { step: index, hist: [], started: true, done: false, doneAt: null, answers: person.answers }, ctx)));
  const done = [
    '# ' + def.title + ' is lit up',
    def.doneTitle(person.answers, ctx),
    def.doneLine(person.answers, ctx),
    ...def.keep(person.answers, ctx).filter((k) => k.text).map((k) => (k.kind === 'sentence' ? '“' + k.text + '”' : k.kind === 'strong' ? '**' + k.text + '**' : k.text)),
  ].join('\n') + '\n';
  return [...steps, done].join('---\n');
}

// ---------- a drawn screen as plain text (the Roadmap's tabs, which are not made of blocks) ----------
// One line per thing a person can read, in reading order: "[x] " and "[ ] " for buttons that are pressed or not,
// "[label]" for other buttons and links (a button with only an icon by its aria-label, as a screen reader names it), "label: value" for a box, "> summary" for a disclosure. Hidden parts are left out.
const BREAKS = new Set(['div', 'p', 'h1', 'h2', 'h3', 'ul', 'ol', 'li', 'section', 'details', 'summary', 'button', 'a', 'label', 'input', 'textarea', 'select']);
const isElement = (n) => n && typeof n.tagName === 'string';
const tagOf = (n) => n.tagName.toLowerCase();
const holdsBreak = (n) => Array.from(n.childNodes || []).some((k) => isElement(k) && (BREAKS.has(tagOf(k)) || holdsBreak(k)));
function findById(root, id) {
  if (!isElement(root)) return null;
  if (root.getAttribute('id') === id) return root;
  for (const kid of Array.from(root.childNodes || [])) { const found = findById(kid, id); if (found) return found; }
  return null;
}
function linesOf(node, root, out) {
  if (!isElement(node)) { const t = String(node.textContent || '').trim(); if (t) out.push(t); return; }
  if (node.hasAttribute('hidden') || node.getAttribute('aria-hidden') === 'true') return;   // not shown, or decoration
  const tag = tagOf(node), words = String(node.textContent || '').trim();
  if (tag === 'button' || tag === 'a') {
    const pressed = node.getAttribute('aria-pressed') ?? node.getAttribute('aria-selected');
    const name = words || node.getAttribute('aria-label') || '';
    out.push(pressed === null ? '[' + name + ']' : (pressed === 'true' ? '[x] ' : '[ ] ') + name);
  } else if (tag === 'label') {
    const box = findById(root, node.getAttribute('for'));
    out.push(words + ': ' + (box ? String(box.value ?? '') : ''));
  } else if (tag === 'input' || tag === 'textarea' || tag === 'select') {
    if (node.getAttribute('aria-label')) out.push(node.getAttribute('aria-label') + ': ' + String(node.value ?? ''));
  } else if (tag === 'summary') out.push('> ' + words);
  else if (holdsBreak(node)) for (const kid of Array.from(node.childNodes || [])) linesOf(kid, root, out);
  else if (words) out.push(words);
}
export function nodeText(node) {
  const out = [];
  linesOf(node, node, out);
  return out.join('\n') + '\n';
}
