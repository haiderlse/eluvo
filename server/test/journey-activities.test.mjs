// The session's activities (journey/activities/*.mjs): one screen pattern each, drawn from a screen's view.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeDocument, all, byClass, byTag, fire, tapIn } from './helpers/fake-dom.mjs';
import { SAM, NOT_SURE, begun, view, answer, onward, sessionWalk } from './helpers/session-walk.mjs';
import { ACTIVITIES } from '../../journey/activities/index.mjs';
import { ACTIVITY_NAMES } from '../../journey/session.mjs';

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

test('podium: each of her reasons keeps its icon on its card; a reason of their own has none', () => {
  const j = onward(answer(atReasons(), 'reasons', ['My own money, paying my own way', 'Helping my family', 'To buy a guitar']));
  const cards = byClass(draw(view(j)).node, 'jr-podium-card');
  assert.deepEqual(cards.map((c) => byClass(c, 'jr-icon').length), [1, 1, 0]);
  assert.deepEqual(cards.map(text), ['My own money, paying my own way', 'Helping my family', 'To buy a guitar'], 'her words are all that is read');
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
  assert.deepEqual(byClass(now[0], 'jr-badge').map((b) => b.textContent.trim()), ['Matters most']);
  assert.equal(now[0].textContent, 'Helping my family Matters most', 'read as one line, it is two phrases');
  assert.equal(d.doc.activeElement, cards[1], 'focus stays on the card tapped');
  fire(now[0], 'click');
  assert.equal(d.calls.length, 1, 'tapping the one on top again changes nothing');
  fire(now[1], 'click');
  assert.deepEqual(d.calls.at(-1), ['top', 'My own money, paying my own way']);
});

// ---------- the reveal, and the commit ----------
test('reveal: her greeting, what she noticed in a highlighted card, her question, and her three answers', () => {
  const v = view(sessionWalk(SAM, 'pp.noticing').j);
  assert.equal(v.activity, 'reveal');
  const d = draw(v);
  assert.equal(ACTIVITIES.reveal.ownHead, true);
  assert.deepEqual(byTag(d.node, 'h1').map(text), ['What I’m noticing']);
  assert.deepEqual(byClass(d.node, 'jr-lede').map(text), ['Here’s what I’m noticing, Sam.']);
  const noticed = 'Right now, you want work for my own money, paying my own way. You light up when you’re helping someone with a problem. You’d like to help customers and the public. People come to you for cheering them up and staying calm in a crisis.';
  assert.deepEqual(byClass(d.node, 'jr-reveal').map(text), [noticed]);
  assert.deepEqual(byClass(byClass(d.node, 'jr-reveal')[0], 'jr-mark').map(text), [noticed]);
  assert.deepEqual(byClass(d.node, 'jr-q').map(text), ['Does that sound like you?']);
  assert.deepEqual(byTag(d.node, 'button').map(text), ['Yes, that’s me', 'Mostly, let me change one thing', 'Not really']);
  fire(button(d.node, 'Not really'), 'click');
  assert.deepEqual(d.calls, [['noticing', 'Not really']]);
});

test('reveal: with nothing noticed there is no card, only her greeting and her question', () => {
  // the route passes this step over when nothing was noticed (journey-branching.test.mjs); drawn here by its address
  const start = sessionWalk(NOT_SURE, 'pp.sentence').j, pp = start.areas.pp;
  const d = draw(view({ ...start, areas: { ...start.areas, pp: { ...pp, step: 5, screen: 0 } } }));
  assert.equal(byClass(d.node, 'jr-reveal').length, 0);
  assert.deepEqual(byClass(d.node, 'jr-lede').map(text), ['Here’s what I’m noticing, Sam.']);
  assert.deepEqual(byClass(d.node, 'jr-q').map(text), ['Does that sound like you?']);
});

test('commit: her five small tests and Not right now (quieter), one at a time, with her box for one of their own', () => {
  let j = sessionWalk(SAM, 'pp.test').j;
  const d = draw(view(j));
  assert.equal(d.node.className, 'jr-act-commit');
  const chips = byClass(d.node, 'jr-chip');
  assert.deepEqual(chips.map(text), ['Talk to someone who does work connected to it', 'Volunteer for a morning or a shift', 'Watch a “day in the life” video for a related job',
    'Do one small thing for the people you’d like to help', 'Tell someone you trust your sentence and ask what they think', 'Not right now']);
  assert.deepEqual(chips.map((c) => c.className.includes('jr-quiet')), [false, false, false, false, false, true]);
  assert.equal(byTag(d.node, 'input')[0].getAttribute('aria-label'), 'Something else');
  fire(chips[1], 'click');
  assert.deepEqual(d.calls, [['test', 'Volunteer for a morning or a shift']]);
  j = answer(j, 'test', 'Volunteer for a morning or a shift');
  d.act.update(view(j));
  fire(chips[4], 'click');
  assert.deepEqual(d.calls.at(-1), ['test', 'Tell someone you trust your sentence and ask what they think'], 'another replaces it: one at a time');
  assert.deepEqual(byClass(d.node, 'jr-chip').map((c) => c.getAttribute('aria-pressed')), ['false', 'true', 'false', 'false', 'false', 'false']);
});

// ---------- build it, with Help me word it ----------
const BOXES = ['Do what? Start with a verb, like “help customers in a busy shop”', 'For whom? (optional)', 'So that… (your why, from your top reason)'];
const VERBS = ['Help', 'Support', 'Create', 'Teach', 'Protect', 'Fix', 'Connect', 'Build', 'Care for', 'Lead', 'Make'];
const atSentence = () => sessionWalk(SAM, 'pp.sentence').j;

test('build: the sentence comes first with her empty line, then fills in as they type, highlighted; then her verbs and her three boxes', () => {
  let j = atSentence();
  const d = draw(view(j));
  assert.equal(d.node.className, 'jr-act-build');
  const preview = d.node.childNodes[0];
  assert.equal(preview.className, 'jr-build-preview');
  assert.deepEqual(byTag(preview, 'p').map(text), ['Your sentence', 'Your sentence will appear here.']);
  assert.equal(byClass(preview, 'jr-mark').length, 0, 'nothing of theirs to highlight yet');
  assert.equal(byClass(preview, 'jr-sentence')[0].getAttribute('aria-live'), 'polite');
  assert.deepEqual(byClass(d.node, 'jr-small').map(text), ['Your sentence', 'Tap a verb to start']);
  assert.deepEqual(byClass(d.node, 'jr-chip').map(text), VERBS);
  assert.deepEqual(byTag(d.node, 'label').map(text), BOXES);
  assert.ok(button(d.node, 'Help me word it'));
  assert.equal(byTag(d.node, 'summary').length, 0, 'her examples are not drawn in the screen');
  j = answer(j, 'doWhat', 'help customers in a busy cafe');
  d.act.update(view(j));
  assert.deepEqual(byClass(preview, 'jr-mark').map(text), ['To help customers in a busy cafe for customers and the public, so that I can pay my own way.']);
});

test('build: a verb fills the box and puts focus in it, as on the step screen', () => {
  const d = draw(view(atSentence()));
  fire(button(d.node, 'Help'), 'click');
  assert.deepEqual(d.calls, [['doWhat', 'help ']]);
  assert.equal(d.doc.activeElement, byTag(d.node, 'input').find((i) => i.getAttribute('id') === 'jr-doWhat'));
});

test('build: Help me word it opens her three examples in a sheet; Close, the background and Escape close it, and focus goes back', () => {
  const d = draw(view(atSentence()));
  const help = button(d.node, 'Help me word it');
  for (const how of ['Close', 'background', 'Escape']) {
    d.doc.activeElement = help;
    fire(help, 'click');
    const sheet = byClass(d.node, 'jr-drawer-sheet')[0];
    assert.deepEqual([sheet.getAttribute('role'), sheet.getAttribute('aria-modal')], ['dialog', 'true'], how);
    const title = byTag(sheet, 'h2')[0];
    assert.equal(title.textContent, 'Help me word it');
    assert.equal(sheet.getAttribute('aria-labelledby'), title.getAttribute('id'));
    assert.deepEqual(byTag(sheet, 'h3').map(text), ['Examples']);
    assert.deepEqual(byTag(sheet, 'li').map(text), ['“To help customers in a busy shop, so that I can pay my own way.”',
      '“To fix and build things for people in my area, so that I can save for my first car.”', '“To look after older people, so that I can help my family.”']);
    assert.equal(d.doc.activeElement, button(sheet, 'Close'), 'focus goes into the sheet');
    if (how === 'Close') fire(button(sheet, 'Close'), 'click');
    if (how === 'background') fire(byClass(d.node, 'jr-drawer-scrim')[0], 'click');
    if (how === 'Escape') fire(byClass(d.node, 'jr-drawer')[0], 'keydown', { key: 'Escape' });
    assert.equal(byClass(d.node, 'jr-drawer').length, 0, how + ' closes it');
    assert.equal(d.doc.activeElement, help, how + ': focus goes back');
  }
});

test('every activity the sessions name is drawn by a file', () => {
  assert.deepEqual(Object.keys(ACTIVITIES).sort(), [...ACTIVITY_NAMES].sort());
});

// Plan 4's final review: the guide's card was named "Eluvo guide" and said "Eluvo guide" inside it: heard twice.
test('watch: a screen reader hears each name once: nothing is labelled with words it already shows', () => {
  const d = draw(view(begun()));
  const twice = all(d.node, (e) => Boolean(e.getAttribute('aria-label')) && e.textContent.includes(e.getAttribute('aria-label')));
  assert.deepEqual(twice.map((e) => e.getAttribute('aria-label')), []);
});

// Plan 4's final review: a click on the sheet's text took focus off it, to the page behind; then Tab left the sheet and
// Escape did nothing. The sheet itself takes focus (a click on its text lands it there), and keys pressed there reach it.
test('build: the sheet itself can hold focus, so after a click on its text Escape still closes it and Tab stays in it', () => {
  const d = draw(view(atSentence()));
  const help = button(d.node, 'Help me word it');
  d.doc.activeElement = help;
  fire(help, 'click');
  const sheet = byClass(d.node, 'jr-drawer-sheet')[0];
  assert.equal(sheet.getAttribute('tabindex'), '-1', 'a click on its text puts focus on the sheet, not the page behind');
  d.doc.activeElement = sheet;
  const tab = tapIn(d.node, sheet, 'keydown', { key: 'Tab' });
  assert.equal(tab.defaultPrevented, true);
  assert.equal(d.doc.activeElement, button(sheet, 'Close'), 'Tab stays in the sheet');
  d.doc.activeElement = sheet;
  tapIn(d.node, sheet, 'keydown', { key: 'Escape' });
  assert.equal(byClass(d.node, 'jr-drawer').length, 0, 'Escape closes it');
  assert.equal(d.doc.activeElement, help);
});

// The screen after the sentence: their sentence first, highlighted, as on the build screen; the question after it.
test('one: when the screen holds their sentence, it comes first in its card, highlighted; other screens have no card', () => {
  let j = atSentence();
  for (const [key, value] of [['doWhat', 'help customers in a busy cafe'], ['whom', ''], ['why', 'I can pay my own way']]) j = answer(j, key, value);
  const d = draw(view(onward(j)));
  const card = byClass(d.node, 'jr-build-preview');
  assert.equal(card.length, 1);
  assert.equal(d.node.childNodes[0], card[0], 'first');
  assert.deepEqual(byClass(card[0], 'jr-small').map(text), ['Your sentence']);
  assert.deepEqual(byClass(card[0], 'jr-mark').map(text), ['To help customers in a busy cafe, so that I can pay my own way.']);
  assert.ok(byTag(d.node, 'button').some((b) => b.textContent === 'Yes'), 'the question follows');
  assert.equal(byClass(draw(view(onward(begun()))).node, 'jr-build-preview').length, 0, 'a screen without their sentence');
});
