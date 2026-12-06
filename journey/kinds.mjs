// One drawing function per kind of block a step can hold (the kinds are listed in journey/content/purpose.mjs's
// plan). drawBlock gives back the block's node and an update(block) that takes a newer version of the same block
// without replacing the node, so a tap or a keystroke never moves focus or the caret.
//   onAnswer(key, value)   the person changed this block's answer
//   hooks.focusKey(key)    put focus in the text box for this key
//   hooks.ask(task, data)  -> Promise<string|null>: the server's guide, asked for one of her tasks (journey/offer.mjs)
//   hooks.stuck(text)      does this text sound like "I don't know"?  hooks.support(): open Ask for support
//   hooks.heavy(text)      does this text go past work and study?   hooks.gentle(key, text): the page's answer to that
import { LEARN } from './kinds-learn.mjs';
import { el, fill } from './dom.mjs';
import { LIMITS } from './engine.mjs';
import { NOT_SURE, OTHER_HINT, chipOptions } from './text.mjs';
import { asList, atLimit, button, chipButton, fieldId, hasIcons, send, toggled } from './kinds-base.mjs';
import { MORE } from './kinds-more.mjs';
import { drawOffer } from './offer.mjs';
import { icon } from './icons.mjs';

export const STUCK_LINE = 'That’s okay. You can skip this one, pick “I’m not sure”, or ask for support.';

// An option is a label, or [label, a smaller second line, the value to answer with (the label when there is none)].
const parts = (o) => { const [label, sub, value] = Array.isArray(o) ? o : [o]; return { label, sub, value: value === undefined ? label : value }; };

function choice(doc, first, onAnswer) {
  let block = first, buttons = [], listed = null;
  const node = el(doc, 'div', { class: 'jr-opts', attrs: { role: 'group', 'aria-label': block.label || 'Choose one' } });
  const sync = () => {
    if (JSON.stringify(block.options) !== listed) {
      listed = JSON.stringify(block.options);
      buttons = block.options.map((o) => {
        const { label, sub, value } = parts(o);
        const pic = hasIcons(block.icons) && Object.hasOwn(block.icons, label) ? icon(doc, block.icons[label]) : null;
        const b = button(doc, pic ? 'jr-opt jr-opt-pic' : 'jr-opt', pic ? [pic, el(doc, 'span', { text: label })] : label, () => send(onAnswer, block, value));
        if (sub) b.appendChild(el(doc, 'small', { text: sub }));
        b.answers = value;
        return b;
      });
      fill(doc, node, buttons);
    }
    for (const b of buttons) b.setAttribute('aria-pressed', String(block.value === b.answers));
  };
  sync();
  return { node, update(next) { block = next; sync(); } };
}

function chips(doc, first, onAnswer) {
  let block = first;
  const group = el(doc, 'div', { class: hasIcons(block.icons) ? 'jr-chips jr-tiles' : 'jr-chips', attrs: { role: 'group', 'aria-label': block.heading || block.label || 'Choose' } });
  const hint = el(doc, 'p', { class: 'jr-hint', attrs: { role: 'status' } });
  const tap = (label) => {
    const value = toggled(block, label);
    hint.textContent = value === undefined ? atLimit(block) : '';
    if (value !== undefined) send(onAnswer, block, value);
  };
  // The buttons are kept by label: a tap changes aria-pressed and nothing else, so focus stays on the chip tapped.
  const made = new Map();
  const chip = (o) => {
    if (!made.has(o)) made.set(o, chipButton(doc, block.icons, o, () => tap(o)));
    return made.get(o);
  };
  let listed = '';
  const sync = () => {
    const on = asList(block.value), options = chipOptions(block);
    for (const o of options) chip(o).setAttribute('aria-pressed', String(on.includes(o)));
    if (options.join('\n') !== listed) { listed = options.join('\n'); fill(doc, group, options.map(chip)); }
  };
  sync();
  const node = el(doc, 'div', { class: 'jr-stack' }, block.heading ? el(doc, 'b', { class: 'jr-heading', text: block.heading }) : null, group);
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
  const id = fieldId(first);
  const input = el(doc, first.multi ? 'textarea' : 'input', {
    class: 'jr-input',
    attrs: { id, type: first.multi ? null : 'text', maxlength: first.multi ? LIMITS.long : LIMITS.text, placeholder: first.placeholder || null, rows: first.multi ? 4 : null },
  });
  input.value = first.value || '';
  input.addEventListener('input', () => send(onAnswer, first, input.value));
  const node = el(doc, 'div', { class: 'jr-field' }, el(doc, 'label', { attrs: { for: id }, text: first.label }), input,
    first.hint ? el(doc, 'p', { class: 'jr-small', text: first.hint }) : null);
  // "I don't know" in the box: when they leave it, quietly offer the easier ways and support (hooks.stuck, hooks.support).
  let stuck = null;
  input.addEventListener('blur', () => {
    // a box marked gentle (Stretches): words that go past work and study are for the page to answer, kindly
    if (first.gentle && hooks.heavy && hooks.gentle && hooks.heavy(input.value)) { hooks.gentle(first.key, input.value); return; }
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

// Her ✦ button (journey/offer.mjs). block.data: the answers the task takes; block.offer: how what comes back is offered;
// block.fill(text) -> [[key, value, at]]: the answers a chosen draft becomes; block.failed: [key, value] to answer
// when there was nothing (the practice room falls back to her self-check).
function ai(doc, first, onAnswer, hooks) {
  let block = first;
  const answers = (list) => { for (const [key, value, at] of list || []) { if (at === undefined) onAnswer(key, value); else onAnswer(key, value, at); } };
  const offer = drawOffer(doc, { label: first.label, mode: first.offer || 'show',
    ask: () => (hooks.ask ? hooks.ask(block.task, block.data || {}) : null),
    use: (text) => { const made = block.fill ? block.fill(text) : []; answers(made); return made.length > 0; },
    failed: () => { if (block.failed) answers([block.failed]); } });
  return { node: offer.node, update(next) { block = next; } };
}

// A note. lead: its first words, in bold. tone 'ok': the positive look. live: a status line, read out when it changes.
function info(doc, first) {
  const node = el(doc, 'p', { class: first.tone === 'ok' ? 'jr-note jr-ok' : 'jr-note', attrs: { role: first.live ? 'status' : null } },
    first.lead ? el(doc, 'b', { text: first.lead }) : null, first.text);
  let shown = first.text;
  return { node, update(next) { if (next.text !== shown) { shown = next.text; fill(doc, node, next.lead ? el(doc, 'b', { text: next.lead }) : null, next.text); } } };
}

const KINDS = {
  ...MORE, ...LEARN, choice, chips, text, sentence, details, starters, ai, info,
  label: plain('p', (b) => (b.small ? 'jr-small' : 'jr-q')),
};

export function drawBlock(doc, block, onAnswer, hooks = {}) {
  const draw = Object.hasOwn(KINDS, block.kind) ? KINDS[block.kind] : null;
  if (draw) return draw(doc, block, onAnswer, hooks);
  const node = el(doc, 'div', { attrs: { hidden: true } });
  return { node, update() {} };
}
