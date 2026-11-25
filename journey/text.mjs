// Small text helpers the content uses, and a way to write a screen as plain text. The plain-text form is what the
// wording tests compare (server/test/fixtures/journey/*.txt): one line per thing a person can read, in reading order.
import { viewStep } from './engine.mjs';

export const NOT_SURE = 'I’m not sure';
export const OTHER_HINT = 'Something else? Type it and press Add';

// First letter lower-cased, as the trial does when it puts an option into a sentence.
export const lc = (s) => (s ? s.charAt(0).toLowerCase() + s.slice(1) : s);
// 'a', 'a and b', 'a, b and c'
export const listJoin = (a) => (!a || !a.length ? '' : a.length === 1 ? a[0] : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]);

const picked = (value) => (Array.isArray(value) ? value : value == null || value === '' ? [] : [value]);
// The options a chips block shows: its own, then any the person added themselves.
export function chipOptions(block) {
  const extra = picked(block.value).filter((v) => !block.options.includes(v) && v !== NOT_SURE);
  return [...block.options, ...extra, ...(block.notSure ? [NOT_SURE] : [])];
}

const WRITERS = {
  choice: (b) => b.options.map((o) => {
    const [label, sub] = Array.isArray(o) ? o : [o];
    return (b.value === label ? '(•) ' : '( ) ') + label + (sub ? ' — ' + sub : '');
  }),
  chips: (b) => [
    ...chipOptions(b).map((o) => (picked(b.value).includes(o) ? '[x] ' : '[ ] ') + o),
    ...(b.other === false ? [] : ['+ ' + OTHER_HINT]),
    ...(b.max && b.max > 1 ? ['(up to ' + b.max + ')'] : []),
  ],
  text: (b) => [b.label + ': ' + (b.value || '')],
  info: (b) => ['i: ' + b.text],
  label: (b) => [b.text],
  details: (b) => ['> ' + b.summary + ': ' + b.text],
  sentence: (b) => ['“' + (b.text || b.empty) + '”'],
  starters: (b) => ['verbs: ' + b.options.join(' | ')],
  ai: (b) => ['* ' + b.label],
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
export function areaText(def, person) {
  const ctx = { name: person.name, guide: false };
  const steps = def.steps.map((_, index) => screenText(viewStep(def, { step: index, hist: [], started: true, done: false, doneAt: null, answers: person.answers }, ctx)));
  const done = [
    '# ' + def.title + ' is lit up',
    def.doneTitle(person.answers, ctx),
    def.doneLine(person.answers),
    ...def.keep(person.answers).map((k) => (k.kind === 'sentence' ? '“' + k.text + '”' : k.text)),
  ].join('\n') + '\n';
  return [...steps, done].join('---\n');
}
