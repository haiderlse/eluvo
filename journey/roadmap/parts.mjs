// The small pieces every tab of the Roadmap is made of: inputs bound to a path in the Roadmap's document. Each one
// tells the page of a change (actions.put) and can be given a newer value without being replaced, so a tap or a
// keystroke never moves focus or the caret.
//   actions.put(path, value) · actions.copy(text)
import { drawOffer } from '../offer.mjs';
import { el, fill } from '../dom.mjs';
import { NOT_SURE, OTHER_HINT } from '../text.mjs';
import { asList, atLimit, button, chipButton, hasIcons, toggled } from '../kinds-base.mjs';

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

// One of several, as big buttons in a named group. quiet: the label names the group for a screen reader but is not
// shown (it sits under a heading that already says it).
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
  const node = el(doc, 'div', { class: 'jr-stack' }, o.label && !o.quiet ? el(doc, 'p', { class: 'jr-q', text: o.label }) : null,
    el(doc, 'div', { class: 'jr-opts', attrs: { role: 'group', 'aria-label': o.label || 'Choose one' } }, buttons));
  return { node, set(next) { value = next; sync(); } };
}

// Several of a list, as chips: up to max, with "I’m not sure" (notSure) and a box for their own (other).
export function ticks(doc, o, actions) {
  let block = { value: o.value, max: o.max, single: o.single }, options = o.options;
  const group = el(doc, 'div', { class: hasIcons(o.icons) ? 'jr-chips jr-tiles' : 'jr-chips', attrs: { role: 'group', 'aria-label': o.label || 'Choose' } });
  const hint = el(doc, 'p', { class: 'jr-hint', attrs: { role: 'status' } });
  const tap = (name) => {
    const value = toggled(block, name);
    hint.textContent = value === undefined ? o.full || atLimit(block) : '';
    if (value !== undefined) actions.put(o.path, value);
  };
  const made = new Map();
  const chip = (name) => { if (!made.has(name)) made.set(name, chipButton(doc, o.icons, name, () => tap(name))); return made.get(name); };
  let listed = null;
  const sync = () => {
    const on = asList(block.value);
    const names = [...options, ...on.filter((v) => !options.includes(v) && v !== NOT_SURE), ...(o.notSure ? [NOT_SURE] : [])];
    for (const name of names) chip(name).setAttribute('aria-pressed', String(on.includes(name)));
    if (names.join('\n') !== listed) { listed = names.join('\n'); fill(doc, group, names.map(chip)); }
  };
  sync();
  const node = el(doc, 'div', { class: 'jr-stack' }, o.label && !o.quiet ? el(doc, 'p', { class: 'jr-q', text: o.label }) : null, group);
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

// A labelled checkbox.
export function toggle(doc, o, actions) {
  const id = newId(o.path);
  const input = el(doc, 'input', { class: 'jr-check', attrs: { id, type: 'checkbox' }, on: { change: () => actions.put(o.path, Boolean(input.checked)) } });
  input.checked = Boolean(o.value);
  return { node: el(doc, 'div', { class: 'jr-switch' }, input, el(doc, 'label', { attrs: { for: id }, text: o.label })), input, set(value) { input.checked = Boolean(value); } };
}

// A native disclosure, as her sections are.
export const section = (doc, title, open, ...kids) => el(doc, 'details', { class: 'jr-acc', attrs: { open: Boolean(open) } }, el(doc, 'summary', { text: title }), el(doc, 'div', { class: 'jr-stack' }, kids));

// A list of rows, each a few boxes, that can grow to `max` and shrink to `min`. A row is rebuilt only when the number
// of rows changes; otherwise each box is given its newer value.
//   o: { path, fields: [{ key, label, placeholder, max }], blank(), add, remove, max, min, extra(row, i) -> { node, set(row) } }
export function rowsPart(doc, o, actions) {
  const listNode = el(doc, 'div', { class: 'jr-stack' });
  const more = button(doc, 'jr-add', o.add, () => actions.add(o.path, o.blank()));
  let drawn = [];
  function build(rows) {
    drawn = rows.map((row, i) => {
      const boxes = o.fields.map((f) => ({ key: f.key, ...field(doc, { ...f, path: [...o.path, i, f.key], value: row[f.key] }, actions) }));
      const extra = o.extra ? o.extra(row, i) : null;
      const out = rows.length > (o.min || 0) && o.remove ? button(doc, 'jr-link', o.remove, () => { actions.drop(o.path, i); if (!more.hidden) more.focus(); }) : null;
      return { boxes, extra, node: el(doc, 'div', { class: 'jr-entry' }, boxes.map((b) => b.node), extra ? extra.node : null, out) };
    });
    fill(doc, listNode, drawn.map((d) => d.node));
  }
  function set(rows) {
    if (rows.length !== drawn.length) build(rows);
    else rows.forEach((row, i) => { for (const b of drawn[i].boxes) b.set(row[b.key]); if (drawn[i].extra) drawn[i].extra.set(row); });
    more.hidden = rows.length >= o.max;
  }
  return { node: el(doc, 'div', { class: 'jr-stack' }, listNode, el(doc, 'div', { class: 'jr-row' }, more)), set };
}

// Her ✦ button on a Roadmap screen (journey/offer.mjs): there only when the server's guide can answer this person.
//   o: { label, mode, task, data() -> the answers the task takes, use(text), ready(view) -> may it be pressed yet }
export function guidePart(doc, o, view, actions) {
  const offer = drawOffer(doc, { label: o.label, mode: o.mode, ask: () => actions.ask(o.task, o.data()), use: o.use });
  const set = (next) => { offer.node.hidden = !(next.guide && typeof actions.ask === 'function' && (!o.ready || o.ready(next))); };
  set(view);
  return { node: offer.node, set };
}
