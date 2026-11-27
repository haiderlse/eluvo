// The session's activities (journey/activities/*.mjs): one screen pattern each, drawn from a screen's view.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeDocument, byClass, byTag, fire } from './helpers/fake-dom.mjs';
import { SAM, begun, view, answer, onward, sessionWalk } from './helpers/session-walk.mjs';
import { ACTIVITIES } from '../../journey/activities/index.mjs';

const text = (n) => n.textContent;
const button = (node, label) => byTag(node, 'button').find((b) => b.textContent === label);
// An activity drawn with a fake page: answers and leaving are kept in calls.
function draw(v) {
  const doc = fakeDocument(), calls = [];
  const io = { answer: (key, value, at) => calls.push(at === undefined ? [key, value] : [key, value, at]), leave: () => calls.push(['leave']), hooks: {}, now: () => 99999 };
  const act = ACTIVITIES[v.activity].draw(doc, v, io);
  return { doc, act, node: act.node, calls };
}

test('watch: the area, the session, its minutes, what they leave with, her opening lines as text, and what it holds', () => {
  const d = draw(view(begun()));
  assert.equal(ACTIVITIES.watch.ownHead, true, 'it draws its own heading');
  assert.equal(byClass(d.node, 'jr-eyebrow').map(text)[0], 'Purpose');
  assert.deepEqual(byTag(d.node, 'h1').map(text), ['Your why']);
  assert.ok(byTag(d.node, 'p').some((p) => p.textContent === 'About 12 minutes'));
  assert.ok(byTag(d.node, 'p').some((p) => p.textContent === 'You’ll leave with your purpose in one sentence.'));
  const guide = byClass(d.node, 'jr-guidecard')[0];
  assert.deepEqual(byTag(guide, 'p').map(text), ['Eluvo guide',
    'Today we’re working on your purpose: why you want to work right now. It comes first, because your why is what keeps you going when things get hard.',
    'Lots of people your age don’t know theirs yet, and that’s completely normal. Four short questions, then we’ll put it into one sentence.']);
  assert.deepEqual(byTag(d.node, 'h2').map(text), ['In this session']);
  assert.deepEqual(byTag(d.node, 'li').map(text), ['Your why', 'Your why right now', 'What gives you energy', 'Who you’d like to help',
    'What people come to you for', 'What I’m noticing', 'Your purpose in a sentence', 'What spoke up', 'Test it in real life']);
});

test('one: a tap answers; "Yes, I know it" opens her box in place, and the option buttons are the same nodes', () => {
  let j = onward(begun());
  const d = draw(view(j));
  const options = byTag(d.node, 'button');
  assert.deepEqual(options.map(text), ['Yes, I know it', 'I have a rough idea', 'Not yet', 'What does that mean?']);
  fire(options[0], 'click');
  assert.deepEqual(d.calls, [['know', 'Yes, I know it']]);
  j = answer(j, 'know', 'Yes, I know it');
  d.act.update(view(j));
  assert.deepEqual(byTag(d.node, 'button'), options, 'the same buttons');
  assert.equal(options[0].getAttribute('aria-pressed'), 'true');
  assert.deepEqual(byTag(d.node, 'label').map(text), ['Write it in your own words. We’ll still go through the questions as a check.']);
});

// ---------- pick a few, and the podium ----------
const REASONS = ['My own money, paying my own way', 'Helping my family', 'Saving for something, like a car or moving out', 'Proving to myself I can do it',
  'Being around people, somewhere to be each day', 'Learning skills for my future', 'Doing something useful', 'Routine and structure', 'Getting out of a rut'];
const atReasons = () => sessionWalk(SAM, 'pp.reasons').j;

test('few: her reasons as tiles with I’m not sure and a box for something else; a tap answers the list', () => {
  const d = draw(view(atReasons()));
  assert.equal(d.node.className, 'jr-act-few');
  assert.deepEqual(byClass(d.node, 'jr-chip').map(text), [...REASONS, 'I’m not sure']);
  assert.equal(byTag(d.node, 'input')[0].getAttribute('aria-label'), 'Something else');
  fire(button(d.node, 'Helping my family'), 'click');
  assert.deepEqual(d.calls, [['reasons', ['Helping my family']]]);
});

test('few: a fourth pick of what gives them energy says Up to 3 and changes nothing', () => {
  let j = sessionWalk(SAM, 'pp.energy').j;
  j = answer(j, 'energy', ['Making or building things', 'Helping someone with a problem', 'Being active or outdoors']);
  const d = draw(view(j));
  fire(button(d.node, 'Fixing things that are broken'), 'click');
  assert.deepEqual(d.calls, []);
  assert.deepEqual(byClass(d.node, 'jr-hint').map(text), ['Up to 3. Unpick one first.']);
});

test('few: the drains screen asks her question and answers drains only', () => {
  const j = onward(answer(sessionWalk(SAM, 'pp.energy').j, 'energy', ['Making or building things']));
  const v = view(j);
  assert.deepEqual([v.activity, v.screen], ['few', 1]);
  const d = draw(v);
  assert.deepEqual(byClass(d.node, 'jr-q').map(text), ['Anything that drains you every time? (optional)']);
  assert.equal(byTag(d.node, 'input').length, 0, 'her drains list takes no other');
  fire(button(d.node, 'Organising, planning, sorting things out'), 'click');
  assert.deepEqual(d.calls, [['drains', ['Organising, planning, sorting things out']]]);
});

test('podium: the picked reason goes first with Matters most; another tap swaps; the cards are the same nodes', () => {
  let j = onward(answer(atReasons(), 'reasons', ['My own money, paying my own way', 'Helping my family']));
  const d = draw(view(j));
  assert.equal(d.node.className, 'jr-act-podium');
  assert.deepEqual(byClass(d.node, 'jr-q').map(text), ['Which matters most right now?']);
  const cards = byClass(d.node, 'jr-podium-card');
  assert.deepEqual(cards.map(text), ['My own money, paying my own way', 'Helping my family']);
  assert.equal(byClass(d.node, 'jr-badge').length, 0, 'nothing picked yet');
  // as a browser does: a focused card taken out and put back loses focus
  const list = byClass(d.node, 'jr-podium')[0], put = list.replaceChildren.bind(list);
  list.replaceChildren = (...nodes) => { if (list.childNodes.includes(d.doc.activeElement)) d.doc.activeElement = null; put(...nodes); };
  d.doc.activeElement = cards[1];
  fire(cards[1], 'click');
  assert.deepEqual(d.calls, [['top', 'Helping my family']]);
  j = answer(j, 'top', 'Helping my family');
  d.act.update(view(j));
  const now = byClass(d.node, 'jr-podium-card');
  assert.deepEqual(now.map((c) => byClass(c, 'jr-podium-text')[0].textContent), ['Helping my family', 'My own money, paying my own way']);
  assert.deepEqual(new Set(now), new Set(cards), 'the same two nodes, moved');
  assert.deepEqual(now.map((c) => c.getAttribute('aria-pressed')), ['true', 'false']);
  assert.deepEqual(byClass(now[0], 'jr-badge').map(text), ['Matters most']);
  assert.equal(d.doc.activeElement, cards[1], 'focus stays on the card tapped');
  fire(now[0], 'click');
  assert.equal(d.calls.length, 1, 'tapping the one on top again changes nothing');
  fire(now[1], 'click');
  assert.deepEqual(d.calls.at(-1), ['top', 'My own money, paying my own way']);
});
