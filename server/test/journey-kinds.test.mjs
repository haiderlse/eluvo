// The journey's inputs (journey/dom.mjs, journey/kinds.mjs, journey.css): drawn with DOM methods only, each one a real
// control with a name, and each able to take a new value without being replaced (so focus is never lost).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fakeDocument, all, byClass, byTag, fire, toHtml } from './helpers/fake-dom.mjs';
import { el, svg } from '../../journey/dom.mjs';
import { drawBlock } from '../../journey/kinds.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const modules = (dir = 'journey') => fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })
  .flatMap((e) => (e.isDirectory() ? modules(dir + '/' + e.name) : e.name.endsWith('.mjs') ? [dir + '/' + e.name] : []));

function draw(block, hooks = {}) {
  const doc = fakeDocument(), answers = [];
  const drawn = drawBlock(doc, block, (key, value) => answers.push([key, value]), hooks);
  return { doc, answers, ...drawn };
}
const pressed = (node) => byTag(node, 'button').filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.textContent);

test('el builds an element with a class, text, attributes, listeners and children; strings become text', () => {
  const doc = fakeDocument();
  let clicks = 0;
  const node = el(doc, 'button', { class: 'jr-a jr-b', attrs: { type: 'button', 'aria-pressed': 'false', hidden: false, title: null }, on: { click: () => { clicks += 1; } } }, 'Hi ', el(doc, 'b', { text: '<b>&' }), null, false, ['x', 'y']);
  assert.equal(toHtml(node), '<button class="jr-a jr-b" type="button" aria-pressed="false">Hi <b>&lt;b&gt;&amp;</b>xy</button>');
  fire(node, 'click');
  assert.equal(clicks, 1);
  assert.equal(el(doc, 'p', null, 'plain').textContent, 'plain');
  assert.throws(() => el(doc, 'p', { attrs: { style: 'color:red' } }), /style/);
  assert.throws(() => el(doc, 'p', { attrs: { onclick: 'x' } }), /onclick/);
});

test('svg builds in the SVG namespace', () => {
  const node = svg(fakeDocument(), 'circle', { cx: 1, r: 2 });
  assert.equal(node.namespaceURI, 'http://www.w3.org/2000/svg');
  assert.equal(node.getAttribute('cx'), '1');
});

test('choice: a named group of buttons, one pressed, with the smaller second line', () => {
  const d = draw({ kind: 'choice', key: 'k', options: ['One', ['Two', 'the second']], value: 'Two' });
  assert.equal(d.node.getAttribute('role'), 'group');
  const buttons = byTag(d.node, 'button');
  assert.deepEqual(buttons.map((b) => [b.getAttribute('type'), b.getAttribute('aria-pressed')]), [['button', 'false'], ['button', 'true']]);
  assert.equal(byTag(buttons[1], 'small')[0].textContent, 'the second');
  fire(buttons[0], 'click');
  assert.deepEqual(d.answers, [['k', 'One']]);
  d.update({ kind: 'choice', key: 'k', options: ['One', ['Two', 'the second']], value: 'One' });
  assert.deepEqual(pressed(d.node), ['One']);
  assert.equal(byTag(d.node, 'button')[0], buttons[0], 'the same buttons, not new ones');
});

test('chips: pick several, up to the limit, and a further tap says so and changes nothing', () => {
  const block = { kind: 'chips', key: 'k', options: ['a', 'b', 'c'], max: 2, other: false, value: ['a'] };
  const d = draw(block);
  const tap = (label) => fire(byTag(d.node, 'button').find((b) => b.textContent === label), 'click');
  tap('b');
  assert.deepEqual(d.answers.pop(), ['k', ['a', 'b']]);
  d.update({ ...block, value: ['a', 'b'] });
  tap('c');
  assert.equal(d.answers.length, 0, 'nothing is answered past the limit');
  const hint = byClass(d.node, 'jr-hint')[0];
  assert.equal(hint.textContent, 'Up to 2. Unpick one first.');
  assert.equal(hint.getAttribute('role'), 'status');
  tap('a');
  assert.deepEqual(d.answers.pop(), ['k', ['b']]);
});

test('chips: "I’m not sure" clears the others, and picking something clears it', () => {
  const block = { kind: 'chips', key: 'k', options: ['a', 'b'], notSure: true, other: false, value: ['a', 'b'] };
  const d = draw(block);
  const tap = (label) => fire(byTag(d.node, 'button').find((b) => b.textContent === label), 'click');
  tap('I’m not sure');
  assert.deepEqual(d.answers.pop(), ['k', ['I’m not sure']]);
  d.update({ ...block, value: ['I’m not sure'] });
  assert.deepEqual(pressed(d.node), ['I’m not sure']);
  tap('a');
  assert.deepEqual(d.answers.pop(), ['k', ['a']]);
  d.update({ ...block, value: ['I’m not sure'] });
  tap('I’m not sure');
  assert.deepEqual(d.answers.pop(), ['k', []]);
});

test('chips: single keeps one, and a second tap on it lets it go', () => {
  const block = { kind: 'chips', key: 'k', options: ['a', 'b'], single: true, other: false, value: 'a' };
  const d = draw(block);
  const tap = (label) => fire(byTag(d.node, 'button').find((b) => b.textContent === label), 'click');
  tap('b');
  assert.deepEqual(d.answers.pop(), ['k', 'b']);
  tap('a');
  assert.deepEqual(d.answers.pop(), ['k', null]);
});

test('chips: their own option can be typed and added, with Enter or the button, and is shown as a chip', () => {
  const block = { kind: 'chips', key: 'k', options: ['a'], value: [] };
  const d = draw(block);
  const input = byTag(d.node, 'input')[0];
  assert.equal(input.getAttribute('aria-label'), 'Something else');
  assert.equal(input.getAttribute('placeholder'), 'Something else? Type it and press Add');
  assert.equal(input.getAttribute('maxlength'), '200');
  input.value = '  my own  ';
  fire(byTag(d.node, 'button').find((b) => b.textContent === 'Add'), 'click');
  assert.deepEqual(d.answers.pop(), ['k', ['my own']]);
  assert.equal(input.value, '');
  d.update({ ...block, value: ['my own'] });
  assert.deepEqual(pressed(d.node), ['my own']);
  input.value = 'second';
  const ev = fire(input, 'keydown', { key: 'Enter' });
  assert.equal(ev.defaultPrevented, true);
  assert.deepEqual(d.answers.pop(), ['k', ['my own', 'second']]);
  input.value = '   ';
  fire(input, 'keydown', { key: 'Enter' });
  assert.equal(d.answers.length, 0, 'nothing typed, nothing added');
  assert.equal(byTag(draw({ ...block, other: false }).node, 'input').length, 0);
});

test('text: a real label tied to its box, a length limit, and every keystroke answered', () => {
  const d = draw({ kind: 'text', key: 'doWhat', label: 'Do what?', placeholder: 'like this', value: 'help' });
  const input = byTag(d.node, 'input')[0], label = byTag(d.node, 'label')[0];
  assert.equal(label.textContent, 'Do what?');
  assert.equal(label.getAttribute('for'), input.id);
  assert.equal(input.id, 'jr-doWhat');
  assert.deepEqual([input.getAttribute('type'), input.getAttribute('maxlength'), input.getAttribute('placeholder'), input.value], ['text', '200', 'like this', 'help']);
  input.value = 'help people';
  fire(input, 'input');
  assert.deepEqual(d.answers, [['doWhat', 'help people']]);
  const long = draw({ kind: 'text', key: 'own', label: 'Yours', multi: true });
  assert.equal(byTag(long.node, 'textarea')[0].getAttribute('maxlength'), '600');
});

test('text: a new value from outside is put in the box, and the same value never touches it', () => {
  const block = { kind: 'text', key: 'k', label: 'L', value: 'abc' };
  const d = draw(block);
  const input = byTag(d.node, 'input')[0];
  let sets = 0, held = 'abc';
  Object.defineProperty(input, 'value', { get: () => held, set: (v) => { sets += 1; held = v; } });
  d.update(block);
  assert.equal(sets, 0, 'typing is never interrupted by writing the same text back');
  d.update({ ...block, value: 'help ' });
  assert.deepEqual([sets, held], [1, 'help ']);
});

test('info, label, details and the live sentence', () => {
  assert.equal(toHtml(draw({ kind: 'info', text: 'Note <this>' }).node), '<p class="jr-note">Note &lt;this&gt;</p>');
  assert.equal(draw({ kind: 'label', text: 'Which?' }).node.className, 'jr-q');
  assert.equal(draw({ kind: 'label', small: true, text: 'Tap' }).node.className, 'jr-small');
  const details = draw({ kind: 'details', summary: 'Examples', text: 'One • Two' }).node;
  assert.equal(details.tagName, 'details');
  assert.equal(byTag(details, 'summary')[0].textContent, 'Examples');
  const s = draw({ kind: 'sentence', text: '', empty: 'Your sentence will appear here.' });
  assert.equal(s.node.getAttribute('aria-live'), 'polite');
  assert.equal(s.node.textContent, 'Your sentence will appear here.');
  s.update({ kind: 'sentence', text: 'To help.', empty: 'x' });
  assert.equal(s.node.textContent, 'To help.');
});

test('starters: a tap puts the verb, lower-cased with a space, in the box and asks for focus there', () => {
  const focused = [];
  const d = draw({ kind: 'starters', key: 'doWhat', options: ['Help', 'Care for'] }, { focusKey: (k) => focused.push(k) });
  fire(byTag(d.node, 'button')[1], 'click');
  assert.deepEqual(d.answers, [['doWhat', 'care for ']]);
  assert.deepEqual(focused, ['doWhat']);
});

test('ai: a button that asks for its task', () => {
  const asked = [];
  const d = draw({ kind: 'ai', task: 'purpose_sentences', label: 'Suggest two sentences' }, { ai: (t) => asked.push(t) });
  const b = byTag(d.node, 'button')[0];
  assert.equal(b.textContent, '✦ Suggest two sentences');
  fire(b, 'click');
  assert.deepEqual(asked, ['purpose_sentences']);
});

test('a name or option containing <b> and & is shown as those characters', () => {
  const d = draw({ kind: 'choice', key: 'k', options: ['<b>&'] });
  const b = byTag(d.node, 'button')[0];
  assert.equal(b.textContent, '<b>&');
  assert.equal(all(b).length, 1, 'no element was made from the text');
});

test('an unknown kind draws nothing rather than breaking the step', () => {
  const d = draw({ kind: 'mystery' });
  assert.equal(d.node.hidden, true);
});

test('journey.css and every journey module: no style attribute, no innerHTML, no console.log', () => {
  const files = modules();
  assert.ok(files.includes('journey/kinds.mjs') && files.includes('journey/content/purpose.mjs'));
  for (const f of files) {
    const src = read(f).replace(/\/\/[^\n]*/g, '');
    assert.ok(!/innerHTML|outerHTML|insertAdjacentHTML|document\.write|console\.log|\beval\(|new Function/.test(src), f);
    assert.ok(!/['"]style['"]\s*[:,]|\.style\.|setAttribute\(\s*['"]style/.test(src), f + ': no inline style');
    assert.ok(src.split('\n').length <= 800, f + ': under 800 lines');
  }
});

test('every jr- class a module uses is defined in journey.css', () => {
  const css = read('journey.css');
  // not class names: ids (id, for, aria-labelledby), and the start of a name that is finished in code ('jr-spot-' + state)
  const classes = (f) => read(f).replace(/(\bid|\bfor|'aria-labelledby'): 'jr-[a-zA-Z]+'/g, '').match(/\bjr-[a-z0-9-]*[a-z0-9]\b(?!-)/g) || [];
  const used = new Set(modules().flatMap(classes));
  for (const variant of ['jr-spot-partial', 'jr-spot-done', 'jr-spot-soon', 'jr-dot-partial', 'jr-dot-done']) used.add(variant);
  // ids are made as 'jr-' + key, which this pattern does not pick up: these are class names only
  const missing = [...used].filter((c) => !new RegExp('\\.' + c + '(?![a-z0-9-])').test(css));
  assert.deepEqual(missing, []);
});

test('journey.css gives buttons, chips and inputs a min-height of 44px or more and turns animation off under prefers-reduced-motion', () => {
  const css = read('journey.css');
  for (const sel of ['.jr-opt', '.jr-chip', '.jr-input', '.jr-add']) {
    const rule = new RegExp(sel.replace('.', '\\.') + '\\b[^{]*\\{([^}]*)\\}').exec(css);
    assert.ok(rule, sel + ' has a rule');
    const h = /min-height:\s*(\d+)px/.exec(rule[1]);
    assert.ok(h && Number(h[1]) >= 44, sel + ': at least 44px tall');
  }
  assert.match(css, /@media \(prefers-reduced-motion:\s*reduce\)\s*\{[^}]*\.jr-[^}]*(animation|transition):\s*none/);
  assert.ok(!/#[0-9a-fA-F]{3,6}\b/.test(css.replace(/#fff\b/gi, '')), 'colours come from the app\'s variables (white aside)');
  assert.ok(!/@import|url\(/.test(css), 'nothing is loaded from elsewhere');
});

// Found in the browser walk, 2026-11-25: a tapped chip was thrown away and drawn again, so a keyboard user lost their place.
test('chips: a tap never replaces the chips: the same buttons stay, and one a person adds joins them', () => {
  const block = { kind: 'chips', key: 'k', options: ['a', 'b'], notSure: true, value: [] };
  const d = draw(block);
  const before = byClass(d.node, 'jr-chip');
  d.update({ ...block, value: ['a'] });
  assert.deepEqual(byClass(d.node, 'jr-chip'), before);
  assert.deepEqual(pressed(d.node), ['a']);
  d.update({ ...block, value: ['a', 'mine'] });
  const after = byClass(d.node, 'jr-chip');
  assert.deepEqual(after.map((b) => b.textContent), ['a', 'b', 'mine', 'I’m not sure']);
  assert.equal(after[0], before[0]);
  assert.equal(after[3], before[2], 'the ones already there are kept');
});
