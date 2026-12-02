// The Roadmap page (journey/roadmap/hub.mjs, parts.mjs): her heading and line, five tabs, and the small bound inputs
// every tab is made of. A change inside a tab updates what is there: nothing is redrawn under a person's fingers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeDocument, all, byClass, byTag, fire } from './helpers/fake-dom.mjs';
import { drawHub } from '../../journey/roadmap/hub.mjs';
import { field, pick, ticks, stat, copyBox } from '../../journey/roadmap/parts.mjs';
import { el } from '../../journey/dom.mjs';
import { SAM_RM } from './journey-roadmap.test.mjs';

const NOW = new Date(2026, 10, 25, 12).getTime();
const view = (extra = {}) => ({ tab: 'aim', answers: {}, ctx: { name: 'Sam', now: NOW, areas: {} }, lit: true, built: { iv: false, cf: false }, now: NOW, ...extra });
function recorder() {
  const log = [];
  const rec = (name) => (...args) => { log.push([name, ...args]); };
  return { log, put: rec('put'), add: rec('add'), drop: rec('drop'), go: rec('go'), copy: rec('copy'), save: rec('save'), say: rec('say') };
}
const tabs = (node) => all(node, (e) => e.getAttribute('role') === 'tab');
const text = (n) => n.textContent;

test('the page is headed by the screen that is open, with the way back to its home; the home has her eyebrow and line', () => {
  const a = recorder();
  const hub = drawHub(fakeDocument(), view({ tab: 'base', answers: SAM_RM }), a);
  assert.equal(byClass(hub.node, 'jr-eyebrow')[0].hidden, false);
  assert.equal(byTag(hub.node, 'h1')[0].textContent, 'Roadmap');
  assert.match(text(hub.node), /Everything you’ve done so far goes into this\. Your SER examples become your resume, your why and values help you choose jobs, and your voice gets a plan for application day\./);
  assert.equal(tabs(hub.node).length, 0, 'the five tabs have gone (plan 7)');
  const back = (h) => byTag(h.node, 'button').find((b) => b.textContent === 'Back to Roadmap');
  assert.equal(back(hub).hidden, true);
  const heads = ['aim', 'resume', 'linkedin', 'cover', 'month', 'tracker', 'checkin', 'review'].map((tab) => { hub.update(view({ tab })); return byTag(hub.node, 'h1')[0].textContent; });
  assert.deepEqual(heads, ['What you’re aiming for', 'Your resume', 'LinkedIn (optional)', 'Cover letter starter', 'This month', 'Your jobs', 'Check-in', 'Monthly review']);
  assert.deepEqual([back(hub).hidden, byClass(hub.node, 'jr-eyebrow')[0].hidden, byClass(hub.node, 'jr-lede')[0].hidden], [false, true, true]);
  fire(back(hub), 'click');
  assert.deepEqual(a.log.at(-1), ['go', 'base']);
});

test('with foundations missing the page says "Best after your foundations" and is not locked; with all five lit it does not say it', () => {
  const some = drawHub(fakeDocument(), view({ tab: 'base', lit: false }), recorder());
  assert.match(text(some.node), /Best after your foundations\. You can start here, and it gets better as you finish them\./);
  assert.ok(!/Best after your foundations|Trial mode/.test(text(drawHub(fakeDocument(), view(), recorder()).node)));
  some.update(view({ tab: 'tracker', lit: false }));
  assert.equal(byClass(some.node, 'jr-note').filter((n) => !n.hidden && !some.noteHidden()).length, 0, 'said once, on the home: not again on every screen');
  some.update(view({ tab: 'base', lit: true }));
  assert.ok(!/Best after your foundations/.test(text(some.node)));
});

test('the buttons to Interview Ready and Confidence Builder appear only when those areas are built', () => {
  const links = (v) => byTag(drawHub(fakeDocument(), v, recorder()).node, 'a').map((x) => [x.textContent, x.getAttribute('href')]);
  assert.deepEqual(links(view()), []);
  assert.deepEqual(links(view({ built: { iv: true, cf: true } })), [['Interview Ready', '#/iv'], ['Confidence Builder', '#/cf']]);
});

test('a change from inside a tab updates the tab in place: the same nodes; a change of tab draws the new one', () => {
  const doc = fakeDocument(), a = recorder();
  const drawn = [];
  const drawer = (name) => (d, v, acts) => {
    const box = field(d, { label: name, path: ['cover', 'text'], value: (v.answers.cover || {}).text }, acts);
    drawn.push(name);
    return { node: box.node, update(next) { box.set((next.answers.cover || {}).text); } };
  };
  const hub = drawHub(doc, view({ tab: 'month' }), a, { drawers: { kit: drawer('kit'), month: drawer('month') } });
  const input = byTag(hub.node, 'input')[0];
  input.value = 'Dear';
  fire(input, 'input');
  assert.deepEqual(a.log, [['put', ['cover', 'text'], 'Dear']]);
  hub.update(view({ tab: 'month', answers: { cover: { text: 'Dear' } } }));
  assert.equal(byTag(hub.node, 'input')[0], input);
  assert.deepEqual(drawn, ['month']);
  hub.update(view({ tab: 'aim', answers: { cover: { text: 'Dear' } } }));
  assert.deepEqual(drawn, ['month', 'kit']);
  assert.notEqual(byTag(hub.node, 'input')[0], input);
  assert.equal(byTag(hub.node, 'h1')[0].textContent, 'What you’re aiming for');
  hub.update(view({ tab: 'resume' }));
  assert.deepEqual(drawn, ['month', 'kit'], 'another section of the kit is the kit\'s own business');
  hub.update(view({ tab: 'review' }));
  assert.equal(byClass(hub.node, 'jr-rm-panel')[0].childNodes.length, 0, 'a screen not built yet shows nothing');
});

// ---------- the bound inputs ----------
test('field: a labelled box bound to a path; typing puts; a new value from outside is set only when it differs', () => {
  const doc = fakeDocument(), a = recorder();
  const f = field(doc, { label: 'Full name', path: ['resume', 'name'], value: 'Sam', max: 40, placeholder: 'Sam Lee', hint: 'As on your ID' }, a);
  const label = byTag(f.node, 'label')[0];
  assert.deepEqual([label.textContent, label.getAttribute('for'), f.input.getAttribute('maxlength'), f.input.getAttribute('placeholder'), f.input.value], ['Full name', f.input.id, '40', 'Sam Lee', 'Sam']);
  assert.equal(byClass(f.node, 'jr-small')[0].textContent, 'As on your ID');
  f.input.value = 'Sam Lee';
  fire(f.input, 'input');
  assert.deepEqual(a.log, [['put', ['resume', 'name'], 'Sam Lee']]);
  let sets = 0, held = 'Sam Lee';
  Object.defineProperty(f.input, 'value', { get: () => held, set: (v) => { sets += 1; held = v; } });
  f.set('Sam Lee');
  assert.equal(sets, 0);
  f.set('Other');
  f.set(undefined);
  assert.deepEqual([sets, held], [2, '']);
  const two = field(doc, { label: 'Full name', path: ['resume', 'name'] }, a);
  assert.notEqual(two.input.id, f.input.id);
  assert.equal(byTag(field(doc, { label: 'Summary', path: ['resume', 'summary'], multi: true, max: 600 }, a).node, 'textarea')[0].getAttribute('maxlength'), '600');
});

test('field: a number box keeps whole numbers and nothing else', () => {
  const doc = fakeDocument(), a = recorder();
  const f = field(doc, { label: 'Applications a week', path: ['plans', '2026-11', 'apps'], numeric: true, max: 2, value: 3 }, a);
  assert.deepEqual([f.input.getAttribute('inputmode'), f.input.value], ['numeric', '3']);
  for (const typed of ['12', '4x', 'x', '', '007']) { f.input.value = typed; fire(f.input, 'input'); }
  assert.deepEqual(a.log.map((l) => l[2]), [12, 4, null, null, 7]);
});

test('pick: one of several, as a named group; ticks: several up to a limit, with their own and "I’m not sure"', () => {
  const doc = fakeDocument(), a = recorder();
  const p = pick(doc, { label: 'What kind of work suits you right now?', path: ['workType'], options: ['Casual', 'Any'], value: 'Any' }, a);
  const group = all(p.node, (e) => e.getAttribute('role') === 'group')[0];
  assert.equal(group.getAttribute('aria-label'), 'What kind of work suits you right now?');
  assert.deepEqual(byTag(p.node, 'button').map((b) => b.getAttribute('aria-pressed')), ['false', 'true']);
  fire(byTag(p.node, 'button')[0], 'click');
  assert.deepEqual(a.log.pop(), ['put', ['workType'], 'Casual']);
  p.set('Casual');
  assert.deepEqual(byTag(p.node, 'button').map((b) => b.getAttribute('aria-pressed')), ['true', 'false']);
  const t = ticks(doc, { label: 'Industry', path: ['industries'], options: ['Retail', 'Office', 'Trades'], value: ['Retail'], max: 2, notSure: true }, a);
  const chip = (name) => byClass(t.node, 'jr-chip').find((b) => b.textContent === name);
  fire(chip('Office'), 'click');
  assert.deepEqual(a.log.pop(), ['put', ['industries'], ['Retail', 'Office']]);
  t.set(['Retail', 'Office']);
  fire(chip('Trades'), 'click');
  assert.equal(byClass(t.node, 'jr-hint')[0].textContent, 'Up to 2. Unpick one first.');
  fire(chip('I’m not sure'), 'click');
  assert.deepEqual(a.log.pop(), ['put', ['industries'], ['I’m not sure']]);
  assert.equal(byTag(t.node, 'input').length, 0, 'no box of their own unless asked for');
  const own = ticks(doc, { label: 'Roles', path: ['roles'], options: ['Barista'], value: [], max: 3, other: true }, a);
  byTag(own.node, 'input')[0].value = ' Dog walker ';
  fire(byTag(own.node, 'button').find((b) => b.textContent === 'Add'), 'click');
  assert.deepEqual(a.log.pop(), ['put', ['roles'], ['Dog walker']]);
  own.set(['Dog walker'], ['Barista', 'Waiter']);
  assert.deepEqual(byClass(own.node, 'jr-chip').map((b) => [b.textContent, b.getAttribute('aria-pressed')]), [['Barista', 'false'], ['Waiter', 'false'], ['Dog walker', 'true']]);
});

test('stat and copyBox', () => {
  const doc = fakeDocument(), a = recorder();
  const s = stat(doc, 'Searches this week', '1 / 2');
  assert.deepEqual([byClass(s, 'jr-small')[0].textContent, byTag(s, 'b')[0].textContent], ['Searches this week', '1 / 2']);
  const c = copyBox(doc, 'Hi <there>', 'Copy', a);
  assert.equal(byClass(c, 'jr-copytext')[0].textContent, 'Hi <there>');
  fire(byTag(c, 'button')[0], 'click');
  assert.deepEqual(a.log, [['copy', 'Hi <there>']]);
  assert.ok(el);
});
