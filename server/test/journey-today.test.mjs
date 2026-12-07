// The front door (the owner's go-ahead of 6 December 2026, after the independent review and a second opinion from
// Codex): after the welcome, one question, "What would help most today?". The answer is kept on the phone as
// journey.today and only decides what is offered first: every area stays open, and it can be changed from the map.
// Someone stuck is asked what makes it hard, in plain words (not her voices: Stretches asks before those are named).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { newJourney, reduce } from '../../journey/engine.mjs';
import { NEEDS, HARD, PRACTICAL, todayOf, recommend } from '../../journey/today.mjs';
import { drawToday } from '../../journey/screens/today.mjs';
import { drawMap } from '../../journey/screens/map.mjs';
import { parseRoute, formatRoute, settle } from '../../journey/route.mjs';
import { DEFS } from '../../journey/areas.mjs';
import { fakeDocument, byTag, byClass, fire } from './helpers/fake-dom.mjs';

const text = (n) => n.textContent;
const sam = () => reduce(newJourney(0), { type: 'profile', name: 'Sam', age: '18 to 25' }, DEFS, 1);
const today = (j, t) => reduce(j, { type: 'today', ...t }, DEFS, 2);
const done = (j, id, answers = {}) => ({ ...j, areas: { ...j.areas, [id]: { step: 0, hist: [], started: true, done: true, doneAt: 1, answers } } });
const begun = (j, id) => ({ ...j, areas: { ...j.areas, [id]: { step: 0, hist: [], started: true, done: false, doneAt: null, answers: {} } } });
const to = (j) => { const r = recommend(j); return r.href; };

test('what they need today is kept only when it is one of the choices', () => {
  assert.deepEqual(todayOf(sam()), { need: null, hard: null, practical: [] });
  assert.deepEqual(todayOf(today(sam(), { need: 'interview' })), { need: 'interview', hard: null, practical: [] });
  assert.deepEqual(todayOf(today(sam(), { need: 'stuck', hard: 'practical', practical: ['travel', 'money', 'nonsense', 'travel'] })), { need: 'stuck', hard: 'practical', practical: ['travel', 'money'] });
  assert.deepEqual(todayOf(today(sam(), { need: 'resume', hard: 'much' })), { need: 'resume', hard: null, practical: [] }, 'what makes it hard belongs to "stuck" only');
  const j = today(sam(), { need: 'interview' });
  assert.equal(today(j, { need: 'everything-else' }), j, 'an unknown need changes nothing');
  assert.deepEqual(todayOf(today(j, { need: null })), { need: null, hard: null, practical: [] }, 'it can be taken away');
  assert.deepEqual(todayOf({ ...sam(), today: { need: '<b>', hard: 7, practical: 'x' } }), { need: null, hard: null, practical: [] }, 'a saved value is never trusted');
  assert.deepEqual([NEEDS.map((n) => n[0]), HARD.map((h) => h[0]), PRACTICAL.map((p) => p[0])],
    [['interview', 'resume', 'apply', 'stuck', 'direction'], ['start', 'offer', 'rejection', 'much', 'nervous', 'practical'], ['hours', 'travel', 'money', 'papers', 'caring', 'health']]);
});

test('with nothing chosen the map suggests what it always did', () => {
  assert.equal(to(sam()), '#/pp');
  assert.equal(to(done(sam(), 'pp')), '#/vl');
  assert.equal(to(['pp', 'vl', 'gl', 'st', 'sx'].reduce((j, id) => done(j, id), sam())), '#/rm');
});

test('the first step follows what they need today', () => {
  const first = (t) => to(today(sam(), t));
  assert.equal(first({ need: 'interview' }), '#/iv');
  assert.equal(first({ need: 'resume' }), '#/rm/resume');
  assert.equal(first({ need: 'apply' }), '#/rm');
  assert.equal(first({ need: 'direction' }), '#/pp');
  assert.equal(first({ need: 'stuck' }), '#/pp', 'not yet said what makes it hard: nothing is kept, so the usual order');
  assert.equal(first({ need: 'stuck', hard: 'start' }), '#/pp');
  assert.equal(first({ need: 'stuck', hard: 'offer' }), '#/st', 'cannot see what they offer: Strengths and skills');
  assert.equal(first({ need: 'stuck', hard: 'rejection' }), '#/cf');
  assert.equal(first({ need: 'stuck', hard: 'much' }), '#/gl');
  assert.equal(first({ need: 'stuck', hard: 'nervous' }), '#/cf');
  assert.equal(first({ need: 'stuck', hard: 'practical', practical: ['travel'] }), '#/gl');
  assert.equal(settle(parseRoute('#/rm/resume'), sam(), DEFS).name, 'sheet', 'the resume opens for someone who has done nothing else');
});

test('once the suggested area is finished, or the Roadmap has been opened, the usual order takes over', () => {
  assert.equal(to(done(today(sam(), { need: 'interview' }), 'iv')), '#/pp');
  assert.equal(to(done(today(sam(), { need: 'stuck', hard: 'nervous' }), 'cf')), '#/pp');
  // found on the live site, 7 December 2026: opening the resume once made the map forget it. It is offered until it is ready
  assert.equal(to(begun(today(sam(), { need: 'resume' }), 'rm')), '#/rm/resume');
  const ready = begun(today(sam(), { need: 'resume' }), 'rm');
  assert.equal(to({ ...ready, areas: { ...ready.areas, rm: { ...ready.areas.rm, answers: { resume: { ready: true } } } } }), '#/pp');
  assert.equal(to(begun(today(sam(), { need: 'apply' }), 'rm')), '#/pp', 'the Roadmap itself is offered until it is opened');
  const card = byClass(drawMap(fakeDocument(), begun(today(sam(), { need: 'resume' }), 'rm'), {}), 'jr-card').find((c) => byTag(c, 'a').some((a) => a.getAttribute('href') === '#/rm/resume'));
  assert.deepEqual([byTag(card, 'h2').map(text), byTag(card, 'a').map(text)], [['Your resume'], ['Carry on']]);
  assert.equal(to(begun(today(sam(), { need: 'interview' }), 'iv')), '#/iv', 'begun, not finished: still theirs to carry on');
});

test('later answers choose the next area: a goal about interviews, a voice that is loud', () => {
  const goal = (pic) => done(done(done(sam(), 'pp'), 'vl'), 'gl', { count: 1, g0pic: pic, g0text: 'x' });
  assert.equal(to(goal('I’ve had some interviews')), '#/iv');
  assert.equal(to(goal('I’ve practised interviews')), '#/iv');
  assert.equal(to(goal('I got a job')), '#/st');
  assert.equal(to(done(goal('I’ve had some interviews'), 'iv')), '#/st');
  const all = (sx) => ['pp', 'vl', 'gl', 'st'].reduce((j, id) => done(j, id), done(sam(), 'sx', sx));
  assert.equal(to(all({ loud: 'Loud' })), '#/cf');
  assert.equal(to(all({ loud: 'Quiet', when: ['Interviews'] })), '#/cf');
  assert.equal(to(all({ loud: 'Quiet', when: ['When I’m tired'] })), '#/rm');
  assert.equal(to(done(all({ loud: 'Loud' }), 'cf')), '#/rm');
  assert.equal(to(today(goal('I’ve had some interviews'), { need: 'resume' })), '#/rm/resume', 'what they need today comes first');
});

test('the address #/today is theirs once they have a name and an age', () => {
  assert.deepEqual(parseRoute('#/today'), { name: 'today' });
  assert.equal(formatRoute({ name: 'today' }), '#/today');
  assert.deepEqual(settle(parseRoute('#/today'), sam(), DEFS), { name: 'today' });
  assert.deepEqual(settle(parseRoute('#/today'), newJourney(0), DEFS), { name: 'welcome' });
  assert.deepEqual(parseRoute('#/today/x'), { name: 'home' });
});

function screen(journey) {
  const doc = fakeDocument(), calls = [];
  const node = drawToday(doc, journey, { choose: (t) => calls.push(t) });
  const stage = () => byClass(node, 'jr-stack').find((x) => !x.hidden);
  const buttons = () => byTag(stage(), 'button');
  const tap = (label) => fire(buttons().find((x) => text(x) === label), 'click');
  return { node, calls, buttons, tap, h: () => byTag(stage(), 'h1').concat(byTag(stage(), 'h2')).map(text) };
}

test('the screen asks one question; three answers go straight on, and the map with no suggestion is one tap away', () => {
  const s = screen(sam());
  assert.deepEqual(s.h(), ['What would help most today?']);
  assert.deepEqual(s.buttons().map(text), [...NEEDS.map((n) => n[1]), 'Show me everything instead']);
  s.tap('I need a resume');
  assert.deepEqual(s.calls, [{ need: 'resume' }]);
  const t = screen(today(sam(), { need: 'resume' }));
  assert.equal(t.buttons().find((b) => text(b) === 'I need a resume').getAttribute('aria-pressed'), 'true', 'what they chose before is marked');
  t.tap('Show me everything instead');
  assert.deepEqual(t.calls, [{ need: null }]);
});

test('"I’m stuck getting started" asks what makes it hard, and "Something practical" asks what', () => {
  const s = screen(sam());
  s.tap('I’m stuck getting started');
  assert.deepEqual(s.calls, [], 'nothing is saved until they have said what makes it hard');
  assert.deepEqual(s.h(), ['What makes it hard to get started?']);
  assert.deepEqual(s.buttons().map(text), [...HARD.map((h) => h[1]), 'Back']);
  s.tap('It all feels like too much');
  assert.deepEqual(s.calls, [{ need: 'stuck', hard: 'much' }]);
  const p = screen(sam());
  p.tap('I’m stuck getting started');
  p.tap('Something practical is in the way');
  assert.deepEqual(p.h(), ['What’s in the way?']);
  assert.deepEqual(p.buttons().map(text), [...PRACTICAL.map((x) => x[1]), 'See my map', 'Back']);
  p.tap('Getting there');
  p.tap('Money to get started');
  p.tap('Getting there');
  p.tap('Getting there');
  p.tap('See my map');
  assert.deepEqual(p.calls, [{ need: 'stuck', hard: 'practical', practical: ['money', 'travel'] }]);
  p.tap('Back');
  assert.deepEqual(p.h(), ['What makes it hard to get started?']);
});

test('the map offers the suggested area first, says it is only a suggestion, and has the way to change it', () => {
  const doc = fakeDocument();
  const map = drawMap(doc, today(sam(), { need: 'interview' }), {});
  const card = byClass(map, 'jr-next')[0];
  assert.deepEqual([text(byClass(card, 'jr-next-k')[0]), byTag(card, 'a')[0].getAttribute('href')], ['Interview Ready', '#/iv']);
  assert.ok(byClass(map, 'jr-small').map(text).includes('This is a suggestion. You can start anywhere.'));
  const change = byTag(map, 'a').find((a) => text(a) === 'Change what I need today');
  assert.equal(change.getAttribute('href'), '#/today');
  const resume = drawMap(doc, today(sam(), { need: 'resume' }), {});
  assert.ok(byTag(resume, 'a').some((a) => a.getAttribute('href') === '#/rm/resume' && text(a) === 'Start'));
  const stuck = drawMap(doc, today(sam(), { need: 'stuck', hard: 'practical', practical: ['travel', 'caring'] }), {});
  assert.ok(byClass(stuck, 'jr-fit').map(text).includes('You said something practical is in the way: getting there and looking after someone. That’s real. A person who can help is one tap away, under Ask for support.'));
  const plain = drawMap(doc, sam(), {});
  assert.equal(text(byClass(byClass(plain, 'jr-next')[0], 'jr-next-k')[0]), 'Purpose', 'nothing chosen: as it was');
});

test('the new lines are in the register of wording that is not hers, waiting for her', () => {
  const changes = JSON.parse(fs.readFileSync(new URL('../../journey/wording-changes.json', import.meta.url), 'utf8'));
  const entry = changes.find((c) => c.id === 'today.door');
  assert.ok(entry);
  for (const [, label] of [...NEEDS, ...HARD, ...PRACTICAL]) assert.ok(entry.now.includes(label), label);
  for (const line of ['What would help most today?', 'Show me everything instead', 'What makes it hard to get started?', 'What’s in the way?', 'This is a suggestion. You can start anywhere.', 'Change what I need today']) assert.ok(entry.now.includes(line), line);
});
