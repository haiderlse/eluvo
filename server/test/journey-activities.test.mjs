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
