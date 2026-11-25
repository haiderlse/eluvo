// Ask for support (journey/screens/support.mjs, person.html): the helplines first, then Kim, then a person. It
// promises nothing that nobody will do: no note is taken, nobody is told, and no follow-up is offered (design
// section 6; the follow-up button waits for a named responder and a response time).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fakeDocument, all, byClass, byTag, fire } from './helpers/fake-dom.mjs';
import { HELPLINES, drawSupport, kimState, soundsStuck } from '../../journey/screens/support.mjs';
import { drawBlock } from '../../journey/kinds.mjs';

const read = (f) => fs.readFileSync(new URL('../../' + f, import.meta.url), 'utf8');
const sheet = (kim, area = 'pp') => drawSupport(fakeDocument(), { area, kim: { state: kim } });
const links = (node) => byTag(node, 'a').map((a) => [a.textContent, a.getAttribute('href')]);

test('the four helplines, exactly', () => {
  assert.deepEqual(HELPLINES, [['Emergency', '000'], ['Lifeline (24/7)', '13 11 14'], ['Kids Helpline (up to age 25)', '1800 55 1800'], ['headspace', '1800 650 890']]);
});

test('the sheet: her heading, then helplines, then Kim, then a person, in that order', () => {
  const node = sheet('ready');
  assert.equal(byTag(node, 'h1')[0].textContent, 'You don’t have to do this alone');
  assert.deepEqual(byTag(node, 'h2').map((h) => h.textContent), ['If you’re not safe or need to talk now', 'Talk to Kim now', 'Talk to a person']);
  const t = node.textContent;
  assert.ok(t.indexOf('13 11 14') < t.indexOf('Kim is an AI') && t.indexOf('Kim is an AI') < t.indexOf('Book a time'));
});

test('each helpline is a tap-to-call link with the spaces taken out of the number', () => {
  const tel = byClass(sheet('off'), 'jr-tel');
  assert.deepEqual(tel.map((a) => a.getAttribute('href')), ['tel:000', 'tel:131114', 'tel:1800551800', 'tel:1800650890']);
  assert.deepEqual(tel.map((a) => a.textContent), ['Emergency000', 'Lifeline (24/7)13 11 14', 'Kids Helpline (up to age 25)1800 55 1800', 'headspace1800 650 890']);
});

// Changed after the branch review, 2026-11-25: the call page does not read ?mode or ?from yet (plan 6), so the link
// promises neither.
test('Kim is said to be an AI, and the call link opens the call page', () => {
  const node = sheet('ready', 'pp');
  assert.match(node.textContent, /Kim is an AI\. She can listen and help you think\. She is not a counsellor or an emergency service\. She is modelled on Kim Ali’s coaching approach, and is not Kim herself\./);
  assert.deepEqual(links(node).find(([t]) => t === 'Call Kim'), ['Call Kim', 'quest.html']);
});

test('with accounts on and nobody signed in, the button says to sign in first', () => {
  const node = sheet('signin');
  assert.deepEqual(links(node).find(([t]) => /Kim/.test(t)), ['Sign in to talk to Kim', 'account/index.html']);
  assert.equal(links(node).some(([t]) => t === 'Call Kim'), false);
});

test('when Kim cannot take a call the sheet says so, and the helplines and the person remain', () => {
  const node = sheet('off');
  assert.match(node.textContent, /Kim is not available right now\./);
  assert.equal(links(node).some(([, href]) => /quest\.html|account/.test(href)), false);
  assert.equal(byClass(node, 'jr-tel').length, 4);
  assert.deepEqual(links(node).find(([t]) => t === 'Book a time with Kim Ali'), ['Book a time with Kim Ali', 'person.html']);
});

test('the sheet takes no note and promises no follow-up', () => {
  for (const state of ['ready', 'signin', 'off']) {
    const node = sheet(state);
    assert.equal(all(node, (e) => e.tagName === 'textarea' || e.tagName === 'input').length, 0);
    assert.ok(!/follow up|support team|we.ll be in touch|someone will/i.test(node.textContent), state);
  }
});

test('kimState: off unless a live call is there; sign in first when accounts are on and nobody is signed in', () => {
  assert.equal(kimState(null, false), 'off');
  assert.equal(kimState({}, true), 'off');
  assert.equal(kimState({ live: false, accounts: true }, true), 'off');
  assert.equal(kimState({ live: true, accounts: true }, false), 'signin');
  assert.equal(kimState({ live: true, accounts: true }, true), 'ready');
  assert.equal(kimState({ live: true, accounts: false }, false), 'ready');
  assert.equal(kimState({ live: 'yes' }, true), 'off', 'only a real true counts');
});

test('soundsStuck hears "I don’t know" and its short forms, and nothing longer', () => {
  for (const yes of ['I don’t know', "i don't know", 'I dont know.', ' IDK. ', 'dunno', 'Not sure', 'no idea', 'I’m not sure', 'idk!']) assert.equal(soundsStuck(yes), true, yes);
  for (const no of ['I don’t know how to drive yet', '', '   ', 'not sure about nights but I can do weekends', 'knowing people', null, undefined, 42]) assert.equal(soundsStuck(no), false, String(no));
});

test('a text box that hears "I don’t know" offers the easier ways and support, quietly, when they leave it', () => {
  const doc = fakeDocument(), opened = [];
  const d = drawBlock(doc, { kind: 'text', key: 'doWhat', label: 'Do what?' }, () => {}, { stuck: soundsStuck, support: () => opened.push(1) });
  const input = byTag(d.node, 'input')[0];
  assert.equal(byClass(d.node, 'jr-stuck').length, 0);
  input.value = 'idk';
  fire(input, 'blur');
  const line = byClass(d.node, 'jr-stuck')[0];
  assert.match(line.textContent, /That’s okay\. You can skip this one, pick “I’m not sure”, or ask for support\./);
  assert.equal(line.getAttribute('role'), 'status');
  fire(byTag(line, 'button')[0], 'click');
  assert.deepEqual(opened, [1]);
  input.value = 'help people';
  fire(input, 'blur');
  assert.equal(byClass(d.node, 'jr-stuck').length, 0, 'it goes once they have written something');
  const plain = drawBlock(doc, { kind: 'text', key: 'k', label: 'L' }, () => {}, {});
  byTag(plain.node, 'input')[0].value = 'idk';
  fire(byTag(plain.node, 'input')[0], 'blur');
  assert.equal(byClass(plain.node, 'jr-stuck').length, 0, 'without the hooks, nothing');
});

test('person.html: a page for young people under the People tab, with the booking link once and the four helplines', () => {
  const h = read('person.html');
  assert.match(h, /<body class="app" data-page="pros" data-title="Talk to a person" data-subpage>/);
  assert.match(h, /<h1[^>]*>Talk to a person<\/h1>/);
  assert.equal(h.split('https://cal.com/coach-kim/let-s-talk').length - 1, 1);
  for (const [, number] of HELPLINES) assert.ok(h.includes('href="tel:' + number.replaceAll(' ', '') + '"'), number);
  assert.match(h, /Kim Ali is a person/);
  assert.match(h, /free/i);
  assert.match(h, /30 minutes/);
  assert.ok(!/<script(?![^>]*src="app\.js")/.test(h), 'no script of its own');
  assert.ok(!/ style="/.test(h), 'no inline style');
  assert.ok(!/train|your method|playbook|waitlist/i.test(h), 'nothing aimed at coaches');
});

test('for someone aged 17 or under the sheet is the helplines and nothing else to tap but the way back', () => {
  const node = drawSupport(fakeDocument(), { area: null, kim: { state: 'ready' }, young: true });
  assert.equal(byClass(node, 'jr-tel').length, 4);
  assert.deepEqual(byTag(node, 'h2').map((h) => h.textContent), ['If you’re not safe or need to talk now']);
  assert.deepEqual(links(node).filter(([, href]) => !href.startsWith('tel:')), [['Back to where I was', '#/']]);
});
