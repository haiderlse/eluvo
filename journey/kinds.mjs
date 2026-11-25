// One drawing function per kind of block a step can hold (the kinds are listed in journey/content/purpose.mjs's
// plan). drawBlock gives back the block's node and an update(block) that takes a newer version of the same block
// without replacing the node, so a tap or a keystroke never moves focus or the caret.
//   onAnswer(key, value)   the person changed this block's answer
//   hooks.focusKey(key)    put focus in the text box for this key
//   hooks.ai(task)         the AI button was pressed
//   hooks.stuck(text)      does this text sound like "I don't know"?  hooks.support(): open Ask for support
import { el, fill } from './dom.mjs';
import { LIMITS } from './engine.mjs';
import { NOT_SURE, OTHER_HINT, chipOptions } from './text.mjs';

export const STUCK_LINE = 'That’s okay. You can skip this one, pick “I’m not sure”, or ask for support.';
const asList = (value) => (Array.isArray(value) ? value : value == null || value === '' ? [] : [value]);
const button = (doc, cls, label, onClick, attrs = {}) => el(doc, 'button', { class: cls, attrs: { type: 'button', ...attrs }, on: { click: onClick } }, label);

function choice(doc, first, onAnswer) {
  let block = first;
  const node = el(doc, 'div', { class: 'jr-opts', attrs: { role: 'group', 'aria-label': block.label || 'Choose one' } });
  const buttons = block.options.map((o) => {
    const [label, sub] = Array.isArray(o) ? o : [o];
    const b = button(doc, 'jr-opt', label, () => onAnswer(block.key, label));
    if (sub) b.appendChild(el(doc, 'small', { text: sub }));
    b.label = label;
    node.appendChild(b);
    return b;
  });
  const sync = () => { for (const b of buttons) b.setAttribute('aria-pressed', String(block.value === b.label)); };
  sync();
  return { node, update(next) { block = next; sync(); } };
}

// What a tap on a chip makes of the answer.
function toggled(block, label) {
  if (block.single) return block.value === label ? null : label;
  const now = asList(block.value);
  if (label === NOT_SURE) return now.includes(NOT_SURE) ? [] : [NOT_SURE];
  const rest = now.filter((v) => v !== NOT_SURE);
  if (rest.includes(label)) return rest.filter((v) => v !== label);
  return block.max && rest.length >= block.max ? undefined : [...rest, label];   // undefined: at the limit
}

function chips(doc, first, onAnswer) {
  let block = first;
  const group = el(doc, 'div', { class: 'jr-chips', attrs: { role: 'group', 'aria-label': block.label || 'Choose' } });
  const hint = el(doc, 'p', { class: 'jr-hint', attrs: { role: 'status' } });
  const tap = (label) => {
    const value = toggled(block, label);
    hint.textContent = value === undefined ? 'Up to ' + block.max + '. Unpick one first.' : '';
    if (value !== undefined) onAnswer(block.key, value);
  };
  // The buttons are kept by label: a tap changes aria-pressed and nothing else, so focus stays on the chip tapped.
  const made = new Map();
  const chip = (o) => {
    if (!made.has(o)) made.set(o, button(doc, o === NOT_SURE ? 'jr-chip jr-quiet' : 'jr-chip', o, () => tap(o)));
    return made.get(o);
  };
  let listed = '';
  const sync = () => {
    const on = asList(block.value), options = chipOptions(block);
    for (const o of options) chip(o).setAttribute('aria-pressed', String(on.includes(o)));
    if (options.join('\n') !== listed) { listed = options.join('\n'); fill(doc, group, options.map(chip)); }
  };
  sync();
  const node = el(doc, 'div', { class: 'jr-stack' }, group);
  if (block.other !== false) {
    const input = el(doc, 'input', { class: 'jr-input', attrs: { type: 'text', maxlength: LIMITS.text, placeholder: OTHER_HINT, 'aria-label': 'Something else' } });
    const addOwn = () => {
      const own = String(input.value || '').trim().slice(0, LIMITS.text);
      if (!own) return;
      input.value = '';
      if (!asList(block.value).includes(own)) tap(own);
    };
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addOwn(); } });
    node.appendChild(el(doc, 'div', { class: 'jr-row' }, input, button(doc, 'jr-add', 'Add', addOwn)));
  }
  node.appendChild(hint);
  return { node, update(next) { block = next; sync(); } };
}

function text(doc, first, onAnswer, hooks) {
  const id = 'jr-' + first.key;
  const input = el(doc, first.multi ? 'textarea' : 'input', {
    class: 'jr-input',
    attrs: { id, type: first.multi ? null : 'text', maxlength: first.multi ? LIMITS.long : LIMITS.text, placeholder: first.placeholder || null, rows: first.multi ? 4 : null },
  });
  input.value = first.value || '';
  input.addEventListener('input', () => onAnswer(first.key, input.value));
  const node = el(doc, 'div', { class: 'jr-field' }, el(doc, 'label', { attrs: { for: id }, text: first.label }), input);
  // "I don't know" in the box: when they leave it, quietly offer the easier ways and support (hooks.stuck, hooks.support).
  let stuck = null;
  input.addEventListener('blur', () => {
    const is = Boolean(hooks.stuck && hooks.support && hooks.stuck(input.value));
    if (is && !stuck) {
      stuck = el(doc, 'p', { class: 'jr-stuck', attrs: { role: 'status' } }, STUCK_LINE + ' ',
        button(doc, 'jr-link', 'Ask for support', () => hooks.support()));
      node.appendChild(stuck);
    } else if (!is && stuck) {
      node.removeChild(stuck);
      stuck = null;
    }
  });
  return { node, input, update(next) { const value = next.value || ''; if (input.value !== value) input.value = value; } };
}

const plain = (tag, cls) => (doc, first) => {
  const node = el(doc, tag, { class: typeof cls === 'function' ? cls(first) : cls, text: first.text });
  return { node, update(next) { if (node.textContent !== next.text) node.textContent = next.text; } };
};

function sentence(doc, first) {
  const node = el(doc, 'p', { class: 'jr-sentence', attrs: { 'aria-live': 'polite' } });
  const update = (next) => { const t = next.text || next.empty || ''; if (node.textContent !== t) node.textContent = t; };
  update(first);
  return { node, update };
}

function details(doc, first) {
  const node = el(doc, 'details', { class: 'jr-why' }, el(doc, 'summary', { text: first.summary }), el(doc, 'p', { text: first.text }));
  return { node, update() {} };
}

function starters(doc, first, onAnswer, hooks) {
  const node = el(doc, 'div', { class: 'jr-chips', attrs: { role: 'group', 'aria-label': 'Start with a verb' } },
    first.options.map((v) => button(doc, 'jr-chip', v, () => { onAnswer(first.key, v.toLowerCase() + ' '); if (hooks.focusKey) hooks.focusKey(first.key); })));
  return { node, update() {} };
}

function ai(doc, first, onAnswer, hooks) {
  const node = el(doc, 'div', { class: 'jr-row' }, button(doc, 'jr-ai', '✦ ' + first.label, () => { if (hooks.ai) hooks.ai(first.task); }));
  return { node, update() {} };
}

const KINDS = {
  choice, chips, text, sentence, details, starters, ai,
  info: plain('p', 'jr-note'),
  label: plain('p', (b) => (b.small ? 'jr-small' : 'jr-q')),
};

export function drawBlock(doc, block, onAnswer, hooks = {}) {
  const draw = Object.hasOwn(KINDS, block.kind) ? KINDS[block.kind] : null;
  if (draw) return draw(doc, block, onAnswer, hooks);
  const node = el(doc, 'div', { attrs: { hidden: true } });
  return { node, update() {} };
}
