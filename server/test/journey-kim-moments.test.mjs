// "Talk it through live" in the journey (the sessions design, section 6; the owner's yes to the wireframes, 6 December
// 2026): at two steps a link leads to a short screen that says what Kim will be told, and from there to the call.
// Kim hears their answers only if they tick the box. Nothing comes back from the call.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { newJourney, reduce, viewStep } from '../../journey/engine.mjs';
import { parseRoute, formatRoute, settle } from '../../journey/route.mjs';
import { DEFS } from '../../journey/areas.mjs';
import { purpose } from '../../journey/content/purpose.mjs';
import { stretches } from '../../journey/content/stretches.mjs';
import { drawBlock } from '../../journey/kinds.mjs';
import { drawKimMoment, momentFor, KIM_MOMENTS } from '../../journey/screens/kim.mjs';
import { KIM_IS } from '../../journey/screens/support.mjs';
import { createPage } from '../../journey/page.mjs';
import { KEY } from '../../journey/store.mjs';
import { nodeText, NOT_SURE } from '../../journey/text.mjs';
import { momentLine } from '../live/moment.mjs';
import { fakeDocument, byTag, fire } from './helpers/fake-dom.mjs';

const YES = 'I’m okay to look at what holds me back';
const stepAt = (def, id) => def.steps.findIndex((s) => s.id === id);
const blocksAt = (def, id, answers, kim) => viewStep(def, { step: stepAt(def, id), hist: [], started: true, done: false, doneAt: null, answers }, { name: 'Sam', now: 0, guide: false, areas: {}, ...(kim ? { kim } : {}) }).blocks;
const PP = { reasons: ['To earn my own money', NOT_SURE], top: 'To earn my own money', energy: ['Being active or outdoors'], help: ['Animals'], comefor: ['A laugh'], doWhat: 'help', why: 'I can pay my own way' };
const SX = { consent: YES, voice: 'ab', reply: 'Thanks for the warning. This is new, not dangerous.' };
const tick = () => new Promise((r) => setImmediate(r));

test('the two links are shown only when Kim can take a call or would after signing in; otherwise the step is as it was', () => {
  for (const [def, id, a, label, to] of [[purpose, 'pp.sentence', PP, 'Talk it through with Kim', 'pp'], [stretches, 'sx.reply', SX, 'Try this with Kim', 'sx']]) {
    assert.equal(blocksAt(def, id, a).some((b) => b.kind === 'kim'), false, id + ': no word from the server');
    assert.equal(blocksAt(def, id, a, 'off').some((b) => b.kind === 'kim'), false, id + ': Kim is off');
    for (const state of ['ready', 'signin']) {
      const kim = blocksAt(def, id, a, state).filter((b) => b.kind === 'kim');
      assert.deepEqual(kim.map((b) => [b.label, b.to, b.state]), [[label, to, state]], id);
    }
  }
  assert.equal(blocksAt(stretches, 'sx.reply', { ...SX, consent: 'Not now' }, 'ready').some((b) => b.kind === 'kim'), false, 'Stretches without its yes offers nothing');
});

test('the link: to the screen before the call when Kim is ready; to sign-in, and saying so, when that comes first', () => {
  const doc = fakeDocument();
  const ready = drawBlock(doc, { kind: 'kim', label: 'Talk it through with Kim', to: 'pp', state: 'ready' }, () => {}, {});
  assert.deepEqual(byTag(ready.node, 'a').map((a) => [a.textContent, a.getAttribute('href')]), [['Talk it through with Kim', '#/kim/pp']]);
  const signin = drawBlock(doc, { kind: 'kim', label: 'Talk it through with Kim', to: 'pp', state: 'signin' }, () => {}, {});
  assert.deepEqual(byTag(signin.node, 'a').map((a) => [a.textContent, a.getAttribute('href')]), [['Sign in to talk to Kim', 'account/index.html']]);
  const off = drawBlock(doc, { kind: 'kim', label: 'x', to: 'pp', state: 'off' }, () => {}, {});
  assert.equal(byTag(off.node, 'a').length, 0);
});

test('the address of the screen before the call: #/kim/pp and #/kim/sx, and nothing else', () => {
  assert.deepEqual(parseRoute('#/kim/pp'), { name: 'kim', area: 'pp' });
  assert.deepEqual(parseRoute('#/kim/sx'), { name: 'kim', area: 'sx' });
  for (const bad of ['#/kim', '#/kim/gl', '#/kim/pp/2', '#/kim/constructor']) assert.equal(parseRoute(bad).name, 'home', bad);
  assert.equal(formatRoute({ name: 'kim', area: 'sx' }), '#/kim/sx');
  const sam = reduce(newJourney(0), { type: 'profile', name: 'Sam', age: '18 to 25' }, DEFS, 1);
  assert.deepEqual(settle({ name: 'kim', area: 'pp' }, sam, DEFS, 2), { name: 'kim', area: 'pp' });
  assert.equal(settle({ name: 'kim', area: 'pp' }, newJourney(0), DEFS, 2).name, 'welcome');
});

test('what Kim is told: the step alone, or with the answers of that step’s area when they ticked the box', () => {
  assert.deepEqual(Object.keys(KIM_MOMENTS), ['pp', 'sx']);
  assert.deepEqual(momentFor('pp', PP, false), { id: 'pp.sentence' });
  assert.deepEqual(momentFor('pp', PP, true), { id: 'pp.sentence', answers: { reasons: ['To earn my own money'], energy: ['Being active or outdoors'], help: ['Animals'] } });
  assert.deepEqual(momentFor('sx', SX, false), { id: 'sx.reply' });
  assert.deepEqual(momentFor('sx', SX, true), { id: 'sx.reply', answers: { voice: 'Alarm Bell', reply: 'Thanks for the warning. This is new, not dangerous.' } });
  assert.deepEqual(momentFor('pp', {}, true), { id: 'pp.sentence' }, 'nothing picked yet: nothing to share');
  assert.equal(momentFor('gl', {}, true), null);
  // the server takes exactly what the page makes
  for (const m of [momentFor('pp', PP, true), momentFor('sx', SX, true), momentFor('pp', PP, false)]) assert.ok(momentLine(m).startsWith('MOMENT: '));
});

test('the screen before the call: that Kim is an AI, what she will be told, a box that starts unticked, and nothing saved', () => {
  for (const [area, title, told, box, after] of [
    ['pp', 'Talk it through with Kim', 'Kim will know you are working on your purpose sentence.', 'Also tell Kim what I’ve picked so far: my reasons, what gives me energy and who I’d like to help.', 'Nothing from the call is saved to your map. You write your sentence yourself afterwards.'],
    ['sx', 'Try this with Kim', 'Kim will take you through a short story where a voice speaks up and you practise answering it.', 'Also tell Kim which voice is my loudest and the reply I’ve written.', 'Nothing from the call is saved to your map.']]) {
    const doc = fakeDocument(), calls = [];
    const node = drawKimMoment(doc, { area }, { call: (share) => calls.push(['call', share]), back: () => calls.push(['back']) });
    const text = nodeText(node);
    assert.equal(byTag(node, 'h1')[0].textContent, title);
    for (const line of [KIM_IS, told, box, after]) assert.ok(text.includes(line), area + ': ' + line);
    const input = byTag(node, 'input')[0];
    assert.deepEqual([input.getAttribute('type'), Boolean(input.checked)], ['checkbox', false]);
    assert.equal(byTag(node, 'label').find((l) => l.getAttribute('for') === input.getAttribute('id')).textContent, box);
    const press = (name) => fire(byTag(node, 'button').find((b) => b.textContent === name), 'click');
    press('Call Kim');
    input.checked = true;
    press('Call Kim');
    press('Not now');
    assert.deepEqual(calls, [['call', false], ['call', true], ['back']]);
  }
});

function memory(start = {}) { const data = new Map(Object.entries(start)); return { data, getItem: (k) => (data.has(k) ? data.get(k) : null), setItem: (k, v) => { data.set(k, String(v)); }, removeItem: (k) => { data.delete(k); } }; }
function pageWith({ health, hash, answers }) {
  let j = reduce(newJourney(1), { type: 'profile', name: 'Sam', age: '18 to 25' }, DEFS, 2);
  j = { ...j, areas: { pp: { step: stepAt(purpose, 'pp.sentence'), hist: [0, 1, 2, 3, 4, 5], started: true, done: false, doneAt: null, answers } } };
  const doc = fakeDocument(), main = doc.createElement('main');
  const env = { doc, main, storage: memory({ [KEY]: JSON.stringify(j) }), hash, called: [], t: 0,
    getHash: () => env.hash, go(next) { env.hash = next; env.page.render(); }, replace(next) { env.hash = next; }, setTitle() {}, scrollTop() {}, copy: async () => {},
    fetchJson: async (url) => (url === '/api/health' ? health : null), sendJson: async () => null, later: () => {}, now: () => (env.t += 1000),
    callKim: (moment) => env.called.push(moment) };
  env.page = createPage(env);
  return env;
}

test('the page: with Kim ready, the screen before the call is drawn, and “Call Kim” hands the call page the moment', async () => {
  const env = pageWith({ health: { live: true, accounts: false }, hash: '#/pp', answers: PP });
  await tick(); await tick();
  assert.ok(byTag(env.main, 'a').some((a) => a.textContent === 'Talk it through with Kim' && a.getAttribute('href') === '#/kim/pp'), 'the link is on the step once the server has said Kim is there');
  env.go('#/kim/pp');
  assert.equal(byTag(env.main, 'h1')[0].textContent, 'Talk it through with Kim');
  byTag(env.main, 'input')[0].checked = true;
  fire(byTag(env.main, 'button').find((b) => b.textContent === 'Call Kim'), 'click');
  assert.deepEqual(env.called, [{ id: 'pp.sentence', answers: { reasons: ['To earn my own money'], energy: ['Being active or outdoors'], help: ['Animals'] } }]);
  fire(byTag(env.main, 'button').find((b) => b.textContent === 'Not now'), 'click');
  assert.ok(env.hash.startsWith('#/pp'), env.hash);
});

test('the page: while Kim cannot take a call, that address shows the step itself', async () => {
  const env = pageWith({ health: { live: false, accounts: false }, hash: '#/kim/pp', answers: PP });
  await tick(); await tick();
  assert.notEqual(byTag(env.main, 'h1')[0].textContent, 'Talk it through with Kim');
  assert.ok(env.hash.startsWith('#/pp'), env.hash);
  assert.deepEqual(env.called, []);
});

test('the new lines are in the record of wording changes, the screen is in the offline copy, and its looks are in journey.css', () => {
  const read = (p) => fs.readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
  const changes = JSON.parse(read('journey/wording-changes.json'));
  const kim = changes.find((c) => c.id === 'kim.moments');
  assert.ok(kim && kim.now.includes('Talk it through with Kim') && kim.now.includes('Also tell Kim which voice is my loudest and the reply I’ve written.'));
  assert.ok(read('sw.js').includes("'journey/screens/kim.mjs'"));
  assert.ok(read('journey.css').includes('.jr-kim'));
});
