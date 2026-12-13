// Six more kinds of block, for her areas after Purpose: a list to pick from with what each one means, a native
// pick-from-a-list, ideas to tap into a box, a 1 to 10 scale, a link and a box of text to copy. Each is
// (doc, block, onAnswer, hooks) -> { node, update(block) }, as in journey/kinds.mjs.
//   hooks.focusKey(key, at) · hooks.jump(stepId) · hooks.copy(text)
import { el, fill } from './dom.mjs';
import { NOT_SURE } from './text.mjs';
import { asList, atLimit, button, fieldId, send, toggled } from './kinds-base.mjs';
import { compassChart } from './compass-chart.mjs';

function picks(doc, first, onAnswer) {
  let block = first;
  const list = el(doc, 'div', { class: 'jr-opts', attrs: { role: 'group', 'aria-label': block.summary || block.label || 'Choose' } });
  const hint = el(doc, 'p', { class: 'jr-hint', attrs: { role: 'status' } });
  const summary = block.summary ? el(doc, 'summary') : null;
  const tap = (name) => {
    const value = toggled(block, name);
    hint.textContent = value === undefined ? atLimit(block) : '';
    if (value !== undefined) send(onAnswer, block, value);
  };
  const made = new Map();
  const one = (name) => {
    if (!made.has(name)) {
      const b = button(doc, name === NOT_SURE ? 'jr-opt jr-quiet' : 'jr-opt', name, () => tap(name));
      const means = block.desc && Object.hasOwn(block.desc, name) ? block.desc[name] : '';
      if (means) b.appendChild(el(doc, 'small', { text: means }));
      made.set(name, b);
    }
    return made.get(name);
  };
  let listed = null;
  const sync = () => {
    const on = asList(block.value), names = [...block.options, ...(block.notSure ? [NOT_SURE] : [])];
    for (const name of names) one(name).setAttribute('aria-pressed', String(on.includes(name)));
    if (names.join('\n') !== listed) { listed = names.join('\n'); fill(doc, list, names.map(one)); }
    if (summary) {
      const n = block.options.filter((o) => on.includes(o)).length;
      const text = block.summary + (n ? ' (' + n + ')' : '');
      if (summary.textContent !== text) summary.textContent = text;
    }
  };
  sync();
  const node = summary ? el(doc, 'details', { class: 'jr-acc' }, summary, list, hint) : el(doc, 'div', { class: 'jr-stack' }, list, hint);
  return { node, update(next) { block = next; sync(); } };
}

function select(doc, first, onAnswer) {
  let block = first;
  const id = fieldId(first);
  const box = el(doc, 'select', { class: 'jr-input jr-select', attrs: { id }, on: { change: () => send(onAnswer, block, box.value) } });
  let listed = null;
  const sync = () => {
    const options = [...(block.placeholder ? [['', block.placeholder]] : []), ...block.options.map((o) => [o, o])];
    if (JSON.stringify(options) !== listed) {
      listed = JSON.stringify(options);
      fill(doc, box, options.map(([value, label]) => el(doc, 'option', { attrs: { value }, text: label })));
    }
    const value = block.value || '';
    if (box.value !== value) box.value = value;
  };
  sync();
  return { node: el(doc, 'div', { class: 'jr-field' }, el(doc, 'label', { attrs: { for: id }, text: first.label }), box), update(next) { block = next; sync(); } };
}

function suggest(doc, first, onAnswer, hooks) {
  let block = first;
  const tap = (text) => { send(onAnswer, block, text); if (hooks.focusKey) hooks.focusKey(block.key, block.at); };
  const node = el(doc, 'div', { class: 'jr-chips', attrs: { role: 'group', 'aria-label': 'Ideas to start from' } },
    first.options.map((text) => button(doc, 'jr-chip', text, () => tap(text))));
  return { node, update(next) { block = next; } };
}

function scale(doc, first, onAnswer) {
  let block = first;
  const low = first.low || 'Not at all', high = first.high || 'Very';
  const buttons = Array.from({ length: 10 }, (_, i) => button(doc, 'jr-num', String(i + 1), () => send(onAnswer, block, i + 1)));
  const sync = () => { buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(block.value === i + 1))); };
  sync();
  // a row of several (her confidence check): its name and what it means, over the numbers
  const node = el(doc, 'div', { class: 'jr-stack' }, first.heading ? el(doc, 'p', { class: 'jr-q', text: first.heading }) : null, first.note ? el(doc, 'p', { class: 'jr-small', text: first.note }) : null,
    el(doc, 'div', { class: 'jr-scale', attrs: { role: 'group', 'aria-label': (first.heading || first.name ? (first.heading || first.name) + ': from 1 (' : 'From 1 (') + low + ') to 10 (' + high + ')' } }, buttons),
    el(doc, 'div', { class: 'jr-ends', attrs: { 'aria-hidden': 'true' } }, el(doc, 'span', { text: low }), el(doc, 'span', { text: high })));
  return { node, update(next) { block = next; sync(); } };
}

function link(doc, first, onAnswer, hooks) {
  let block = first;
  const press = () => { if (block.jump) { if (hooks.jump) hooks.jump(block.jump); } else if (block.key) send(onAnswer, block, block.value); };
  // a way to another area is a real link (href); a jump or an answer is a button
  const b = first.href ? el(doc, 'a', { class: 'jr-link', attrs: { href: first.href }, text: first.label }) : button(doc, 'jr-link', first.label, press);
  return { node: el(doc, 'div', { class: 'jr-row' }, b), update(next) { block = next; if (b.textContent !== next.label) b.textContent = next.label; } };
}

function copy(doc, first, onAnswer, hooks) {
  const node = el(doc, 'div', { class: 'jr-stack' }, el(doc, 'p', { class: 'jr-copytext', text: first.text }),
    el(doc, 'div', { class: 'jr-row' }, button(doc, 'jr-add', first.label, () => { if (hooks.copy) hooks.copy(first.text); })));
  return { node, update() {} };
}

// A way to a call with Kim from this step ("Talk it through live"): to the screen that says what she will be told
// (journey/screens/kim.mjs), or to sign-in when that comes first, as Ask for support words it.
function kim(doc, first) {
  const a = first.state === 'ready' ? el(doc, 'a', { class: 'jr-link jr-kim-link', attrs: { href: '#/kim/' + first.to }, text: first.label })
    : first.state === 'signin' ? el(doc, 'a', { class: 'jr-link jr-kim-link', attrs: { href: 'account/index.html' }, text: 'Sign in to talk to Kim' }) : null;
  return { node: el(doc, 'div', { class: 'jr-row' }, a), update() {} };
}

// Her Career Compass as a picture (journey/compass-chart.mjs), with her line under it: { scores, caption }.
function wheel(doc, first) {
  let shown = JSON.stringify(first.scores);
  const holder = el(doc, 'div', null, compassChart(doc, first.scores));
  const node = el(doc, 'div', { class: 'jr-card jr-stack' }, holder, first.caption ? el(doc, 'p', { class: 'jr-small jr-center', text: first.caption }) : null);
  return { node, update(next) { const now = JSON.stringify(next.scores); if (now !== shown) { shown = now; fill(doc, holder, compassChart(doc, next.scores)); } } };
}

export const MORE = { picks, select, suggest, scale, link, copy, kim, wheel };
