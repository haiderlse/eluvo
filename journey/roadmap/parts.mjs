// The small pieces every tab of the Roadmap is made of: inputs bound to a path in the Roadmap's document. Each one
// tells the page of a change (actions.put) and can be given a newer value without being replaced, so a tap or a
// keystroke never moves focus or the caret.
//   actions.put(path, value) · actions.copy(text)
import { el, fill } from '../dom.mjs';
import { NOT_SURE, OTHER_HINT } from '../text.mjs';
import { asList, atLimit, button, toggled } from '../kinds-base.mjs';

let made = 0;
const newId = (path) => 'jr-' + path.filter((p) => typeof p === 'string').join('-').replace(/[^a-zA-Z0-9-]/g, '') + '-' + (made += 1);

// A labelled box. multi: several lines. numeric: whole numbers only (what is typed becomes a number, or null).
export function field(doc, o, actions) {
  const id = newId(o.path);
  const input = el(doc, o.multi ? 'textarea' : 'input', { class: 'jr-input',
    attrs: { id, type: o.multi ? null : 'text', inputmode: o.numeric ? 'numeric' : null, maxlength: o.max || (o.multi ? 600 : 200), placeholder: o.placeholder || null, rows: o.multi ? o.rows || 4 : null, autocomplete: o.autocomplete || null } });
  const shown = (value) => (value == null ? '' : String(value));
  input.value = shown(o.value);
  input.addEventListener('input', () => {
    if (!o.numeric) { actions.put(o.path, input.value); return; }
    const digits = input.value.replace(/\D/g, '');
    actions.put(o.path, digits === '' ? null : Number(digits));
  });
  const node = el(doc, 'div', { class: 'jr-field' }, el(doc, 'label', { attrs: { for: id }, text: o.label }), input, o.hint ? el(doc, 'p', { class: 'jr-small', text: o.hint }) : null);
  return { node, input, set(value) { if (input.value !== shown(value)) input.value = shown(value); } };
}

// One of several, as big buttons in a named group.
export function pick(doc, o, actions) {
  let value = o.value;
  const buttons = o.options.map((option) => {
    const [label, answers] = Array.isArray(option) ? option : [option, option];
    const b = button(doc, 'jr-opt', label, () => actions.put(o.path, answers));
    b.answers = answers;
    return b;
  });
  const sync = () => { for (const b of buttons) b.setAttribute('aria-pressed', String(value === b.answers)); };
  sync();
  const node = el(doc, 'div', { class: 'jr-stack' }, o.label ? el(doc, 'p', { class: 'jr-q', text: o.label }) : null,
    el(doc, 'div', { class: 'jr-opts', attrs: { role: 'group', 'aria-label': o.label || 'Choose one' } }, buttons));
  return { node, set(next) { value = next; sync(); } };
}

// Several of a list, as chips: up to max, with "I’m not sure" (notSure) and a box for their own (other).
export function ticks(doc, o, actions) {
  let block = { value: o.value, max: o.max, single: o.single }, options = o.options;
  const group = el(doc, 'div', { class: 'jr-chips', attrs: { role: 'group', 'aria-label': o.label || 'Choose' } });
  const hint = el(doc, 'p', { class: 'jr-hint', attrs: { role: 'status' } });
  const tap = (name) => {
    const value = toggled(block, name);
    hint.textContent = value === undefined ? o.full || atLimit(block) : '';
    if (value !== undefined) actions.put(o.path, value);
  };
  const made = new Map();
  const chip = (name) => { if (!made.has(name)) made.set(name, button(doc, name === NOT_SURE ? 'jr-chip jr-quiet' : 'jr-chip', name, () => tap(name))); return made.get(name); };
  let listed = null;
  const sync = () => {
    const on = asList(block.value);
    const names = [...options, ...on.filter((v) => !options.includes(v) && v !== NOT_SURE), ...(o.notSure ? [NOT_SURE] : [])];
    for (const name of names) chip(name).setAttribute('aria-pressed', String(on.includes(name)));
    if (names.join('\n') !== listed) { listed = names.join('\n'); fill(doc, group, names.map(chip)); }
  };
  sync();
  const node = el(doc, 'div', { class: 'jr-stack' }, o.label ? el(doc, 'p', { class: 'jr-q', text: o.label }) : null, group);
  if (o.other) {
    const input = el(doc, 'input', { class: 'jr-input', attrs: { type: 'text', maxlength: 200, placeholder: OTHER_HINT, 'aria-label': 'Something else' } });
    const addOwn = () => { const own = String(input.value || '').trim(); if (!own) return; input.value = ''; if (!asList(block.value).includes(own)) tap(own); };
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addOwn(); } });
    node.appendChild(el(doc, 'div', { class: 'jr-row' }, input, button(doc, 'jr-add', 'Add', addOwn)));
  }
  node.appendChild(hint);
  return { node, set(value, nextOptions) { block = { ...block, value }; if (nextOptions) options = nextOptions; sync(); } };
}

export const stat = (doc, label, value) => el(doc, 'div', { class: 'jr-stat' }, el(doc, 'span', { class: 'jr-small', text: label }), el(doc, 'b', { text: String(value) }));

export function copyBox(doc, text, label, actions) {
  return el(doc, 'div', { class: 'jr-stack' }, el(doc, 'p', { class: 'jr-copytext', text }),
    el(doc, 'div', { class: 'jr-row' }, button(doc, 'jr-add', label, () => actions.copy(text))));
}

// Her guide's line, as on a step.
export const guide = (doc, line) => el(doc, 'div', { class: 'jr-guide' }, el(doc, 'div', { class: 'jr-avatar', attrs: { 'aria-hidden': 'true' } }, 'E'),
  el(doc, 'div', { class: 'jr-bubbles' }, el(doc, 'p', { class: 'jr-bubble', text: line })));
