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
import { screenText } from '../../journey/text.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const modules = (dir = 'journey') => fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })
  .flatMap((e) => (e.isDirectory() ? modules(dir + '/' + e.name) : e.name.endsWith('.mjs') ? [dir + '/' + e.name] : []));

function draw(block, hooks = {}) {
  const doc = fakeDocument(), answers = [];
  const drawn = drawBlock(doc, block, (key, value, at) => answers.push(at === undefined ? [key, value] : [key, value, at]), hooks);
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

// ---------- plan 2: six more kinds, and what the first ones gained ----------
const tapOn = (d, label) => fire(byTag(d.node, 'button').find((b) => b.textContent.startsWith(label)), 'click');

test('picks: big buttons, each a name with what it means under it, any number pressed', () => {
  const block = { kind: 'picks', key: 'coll', options: ['Love', 'Loyalty'], desc: { Love: 'Deep care', Loyalty: 'Sticking by people' }, value: ['Loyalty', 'Honesty'] };
  const d = draw(block);
  const buttons = byTag(d.node, 'button');
  assert.deepEqual(buttons.map((b) => [b.className, b.getAttribute('aria-pressed'), byTag(b, 'small')[0].textContent]), [['jr-opt', 'false', 'Deep care'], ['jr-opt', 'true', 'Sticking by people']]);
  tapOn(d, 'Love');
  assert.deepEqual(d.answers.pop(), ['coll', ['Loyalty', 'Honesty', 'Love']], 'the rest of the list, picked elsewhere, is kept');
  tapOn(d, 'Loyalty');
  assert.deepEqual(d.answers.pop(), ['coll', ['Honesty']]);
  d.update({ ...block, value: ['Love'] });
  assert.deepEqual(byTag(d.node, 'button'), buttons, 'the same buttons');
  assert.deepEqual(pressed(d.node).map((t) => t.slice(0, 4)), ['Love']);
});

test('picks at its max says so and sends nothing', () => {
  const block = { kind: 'picks', key: 'short', options: ['a', 'b', 'c'], max: 2, value: ['a', 'b'] };
  const d = draw(block);
  tapOn(d, 'c');
  assert.equal(d.answers.length, 0);
  const hint = byClass(d.node, 'jr-hint')[0];
  assert.deepEqual([hint.textContent, hint.getAttribute('role')], ['Up to 2. Unpick one first.', 'status']);
  tapOn(d, 'a');
  assert.deepEqual(d.answers.pop(), ['short', ['b']]);
  assert.equal(hint.textContent, '');
});

test('picks: "I’m not sure" clears the others, and options that change keep the buttons already there', () => {
  const block = { kind: 'picks', key: 'cs', options: ['Calm', 'Courage'], notSure: true, value: ['Calm'] };
  const d = draw(block);
  const calm = byTag(d.node, 'button')[0];
  tapOn(d, 'I’m not sure');
  assert.deepEqual(d.answers.pop(), ['cs', ['I’m not sure']]);
  d.update({ ...block, options: ['Calm', 'Clarity'], value: ['Calm'] });
  assert.deepEqual(byTag(d.node, 'button').map((b) => b.textContent), ['Calm', 'Clarity', 'I’m not sure']);
  assert.equal(byTag(d.node, 'button')[0], calm);
});

test('picks under a summary counts what is picked in it', () => {
  const block = { kind: 'picks', key: 'coll', summary: 'People and belonging', options: ['Love', 'Loyalty'], value: ['Loyalty', 'Honesty'] };
  const d = draw(block);
  assert.equal(d.node.tagName, 'details');
  assert.equal(d.node.hasAttribute('open'), false);
  const summary = byTag(d.node, 'summary')[0];
  assert.equal(summary.textContent, 'People and belonging (1)');
  d.update({ ...block, value: ['Loyalty', 'Love'] });
  assert.equal(byTag(d.node, 'summary')[0], summary);
  assert.equal(summary.textContent, 'People and belonging (2)');
  d.update({ ...block, value: [] });
  assert.equal(summary.textContent, 'People and belonging');
});

test('a chips block with other: false shows no chip for another block\'s answer; with a heading it is named by it; with at it says where', () => {
  const block = { kind: 'chips', key: 'coll', at: 'Paid work', heading: 'Paid work, any kind', options: ['a', 'b'], other: false, value: ['b', 'zzz'] };
  const d = draw(block);
  assert.deepEqual(byClass(d.node, 'jr-chip').map((b) => b.textContent), ['a', 'b']);
  assert.equal(byClass(d.node, 'jr-heading')[0].textContent, 'Paid work, any kind');
  assert.equal(all(d.node, (e) => e.getAttribute('role') === 'group')[0].getAttribute('aria-label'), 'Paid work, any kind');
  tapOn(d, 'a');
  assert.deepEqual(d.answers.pop(), ['coll', ['b', 'zzz', 'a'], 'Paid work']);
});

test('choice: an option may carry its own value, and new options replace the buttons', () => {
  const block = { kind: 'choice', key: 'q0', options: [['A thought', '', 'ot'], ['None of these', '', 'none']], value: 'none' };
  const d = draw(block);
  assert.deepEqual(pressed(d.node), ['None of these']);
  tapOn(d, 'A thought');
  assert.deepEqual(d.answers.pop(), ['q0', 'ot']);
  d.update({ ...block, options: [['Other', '', 'x']], value: null });
  assert.deepEqual(byTag(d.node, 'button').map((b) => b.textContent), ['Other']);
});

test('select: a labelled native select, with a first empty choice when it has a placeholder', () => {
  const block = { kind: 'select', key: 'top', at: 1, label: '2.', options: ['Love', '<b>'], value: '<b>' };
  const d = draw(block);
  const select = byTag(d.node, 'select')[0], label = byTag(d.node, 'label')[0];
  assert.equal(label.textContent, '2.');
  assert.equal(label.getAttribute('for'), select.id);
  assert.ok(select.id);
  assert.deepEqual(byTag(select, 'option').map((o) => [o.getAttribute('value'), o.textContent]), [['Love', 'Love'], ['<b>', '<b>']]);
  assert.equal(select.value, '<b>');
  select.value = 'Love';
  fire(select, 'change');
  assert.deepEqual(d.answers.pop(), ['top', 'Love', 1]);
  const other = draw({ kind: 'select', key: 'ser0skill', label: 'Skill', placeholder: 'Choose a skill', options: ['Driving'], value: '' });
  assert.deepEqual(byTag(other.node, 'option').map((o) => [o.getAttribute('value'), o.textContent]), [['', 'Choose a skill'], ['Driving', 'Driving']]);
  assert.notEqual(byTag(other.node, 'select')[0].id, select.id, 'two selects never share an id');
  other.update({ kind: 'select', key: 'ser0skill', label: 'Skill', placeholder: 'Choose a skill', options: ['Driving', 'Planning'], value: 'Planning' });
  assert.equal(byTag(other.node, 'option').length, 3);
  assert.equal(byTag(other.node, 'select')[0].value, 'Planning');
});

test('suggest replaces the text and focuses the box', () => {
  const focused = [];
  const d = draw({ kind: 'suggest', key: 'phr', at: 'Love', options: ['to show up.', 'to belong.'] }, { focusKey: (k, where) => focused.push([k, where]) });
  assert.deepEqual(byClass(d.node, 'jr-chip').map((b) => b.textContent), ['to show up.', 'to belong.']);
  tapOn(d, 'to belong.');
  assert.deepEqual(d.answers, [['phr', 'to belong.', 'Love']]);
  assert.deepEqual(focused, [['phr', 'Love']]);
});

test('scale is ten buttons named 1 to 10 in a labelled group', () => {
  const block = { kind: 'scale', key: 'g0sure', value: 6 };
  const d = draw(block);
  const group = all(d.node, (e) => e.getAttribute('role') === 'group')[0];
  assert.equal(group.getAttribute('aria-label'), 'From 1 (Not at all) to 10 (Very)');
  const buttons = byTag(group, 'button');
  assert.deepEqual(buttons.map((b) => b.textContent), ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10']);
  assert.deepEqual(pressed(d.node), ['6']);
  assert.deepEqual(byClass(d.node, 'jr-ends')[0].children.map((c) => c.textContent), ['Not at all', 'Very']);
  fire(buttons[8], 'click');
  assert.deepEqual(d.answers, [['g0sure', 9]]);
  d.update({ ...block, value: 9 });
  assert.deepEqual(pressed(d.node), ['9']);
  assert.equal(byTag(d.node, 'button')[0], buttons[0]);
  assert.equal(all(draw({ kind: 'scale', key: 'k', low: 'Low', high: 'High' }).node, (e) => e.getAttribute('role') === 'group')[0].getAttribute('aria-label'), 'From 1 (Low) to 10 (High)');
});

test('link: a text button that answers, or jumps', () => {
  const jumps = [];
  const a = draw({ kind: 'link', label: 'Too hard to choose, skip this one', key: 'pick', value: '' });
  assert.equal(byTag(a.node, 'button')[0].className, 'jr-link');
  tapOn(a, 'Too hard');
  assert.deepEqual(a.answers, [['pick', '']]);
  const b = draw({ kind: 'link', label: 'Make it smaller', jump: 'gl.goal' }, { jump: (to) => jumps.push(to) });
  tapOn(b, 'Make it smaller');
  assert.deepEqual([b.answers, jumps], [[], ['gl.goal']]);
});

test('copy: the text in a box and a button that hands it to the page', () => {
  const copied = [];
  const d = draw({ kind: 'copy', text: 'Hi! <b>', label: 'Copy message' }, { copy: (t) => copied.push(t) });
  assert.equal(byClass(d.node, 'jr-copytext')[0].textContent, 'Hi! <b>');
  tapOn(d, 'Copy message');
  assert.deepEqual(copied, ['Hi! <b>']);
});

test('info with a lead shows it in bold first, with tone ok uses the positive look, and with live is a status line', () => {
  const d = draw({ kind: 'info', lead: 'It says: ', text: '“Later.”' });
  assert.equal(toHtml(d.node), '<p class="jr-note"><b>It says: </b>“Later.”</p>');
  d.update({ kind: 'info', lead: 'It says: ', text: '“Now.”' });
  assert.equal(d.node.textContent, 'It says: “Now.”');
  assert.equal(draw({ kind: 'info', tone: 'ok', text: 'Yes' }).node.className, 'jr-note jr-ok');
  const live = draw({ kind: 'info', live: true, text: 'Pair 1 of 3' });
  assert.equal(live.node.getAttribute('role'), 'status');
  live.update({ kind: 'info', live: true, text: 'Pair 2 of 3' });
  assert.equal(live.node.textContent, 'Pair 2 of 3');
});

test('text: with at it says where, two boxes of one key never share an id, and a hint sits small under the box', () => {
  const a = draw({ kind: 'text', key: 'phr', at: 'Love', label: 'Love: Deep care', hint: 'In your words', value: 'x' });
  const b = draw({ kind: 'text', key: 'phr', at: 'Loyalty', label: 'Loyalty' });
  const input = byTag(a.node, 'input')[0];
  assert.notEqual(input.id, byTag(b.node, 'input')[0].id);
  assert.equal(byTag(a.node, 'label')[0].getAttribute('for'), input.id);
  assert.equal(byClass(a.node, 'jr-small')[0].textContent, 'In your words');
  input.value = 'to show up';
  fire(input, 'input');
  assert.deepEqual(a.answers, [['phr', 'to show up', 'Love']]);
});

test('screenText writes each new kind as the table says', () => {
  const view = { title: 'T', time: '', say: [], blocks: [
    { kind: 'picks', key: 'coll', summary: 'People', options: ['Love', 'Loyalty'], desc: { Love: 'Deep care' }, value: ['Love', 'Other'] },
    { kind: 'picks', key: 'short', options: ['a', 'b'], max: 6, notSure: true, value: ['a'] },
    { kind: 'select', key: 'top', at: 0, label: '1.', options: ['Love'], value: 'Love' },
    { kind: 'select', key: 's', label: 'Skill', placeholder: 'Choose a skill', options: ['x'], value: '' },
    { kind: 'suggest', key: 'phr', options: ['a', 'b'] },
    { kind: 'scale', key: 'sure', value: 4 }, { kind: 'scale', key: 'sure', low: 'Low', high: 'High' },
    { kind: 'link', label: 'Previous moment' },
    { kind: 'copy', text: 'Hi!', label: 'Copy message' },
    { kind: 'info', lead: 'It says: ', text: 'x' },
    { kind: 'chips', key: 'exp', heading: 'Sport', options: ['a'], other: false, value: ['a', 'elsewhere'] },
    { kind: 'choice', key: 'q', options: [['Thought', '', 'ot'], ['Leader', 'sub', 'leader']], value: 'leader' },
    { kind: 'text', key: 'k', label: 'L', hint: 'H', value: 'v' },
  ], backLabel: 'Back', nextLabel: 'Next', canNext: true };
  assert.equal(screenText(view), ['# T', '> People (1)', '[x] Love — Deep care', '[ ] Loyalty', '[x] a', '[ ] b', '[ ] I’m not sure', '(up to 6)', '1.: [Love]', 'Skill: [Choose a skill]', 'ideas: a | b',
    '1 to 10: 4 (Not at all … Very)', '1 to 10:  (Low … High)', '[Previous moment]', 'copy: Hi!', 'i: It says: x', 'Sport', '[x] a', '( ) Thought', '(•) Leader — sub', 'L: v', '(H)', '[Back] [Next]', ''].join('\n'));
});

test('every class journey.css uses for the new kinds exists, and no rule sets a size under 44px for a button', () => {
  const css = read('journey.css');
  for (const sel of ['.jr-num', '.jr-select', '.jr-link', '.jr-acc summary']) {
    const rule = new RegExp(sel.replace('.', '\\.') + '\\s*\\{([^}]*)\\}').exec(css);
    assert.ok(rule, sel + ' has a rule');
    const h = /min-height:\s*(\d+)px/.exec(rule[1]);
    assert.ok(h && Number(h[1]) >= 44, sel + ': at least 44px tall');
  }
  for (const c of ['jr-acc', 'jr-scale', 'jr-ends', 'jr-heading', 'jr-ok', 'jr-copytext']) assert.match(css, new RegExp('\\.' + c + '\\b'), c);
  for (const [, h] of css.matchAll(/min-height:\s*(\d+)px/g)) assert.ok(Number(h) === 0 || Number(h) >= 44, 'min-height ' + h);
});
