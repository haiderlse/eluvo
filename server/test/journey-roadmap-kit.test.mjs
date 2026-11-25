// The job-ready kit's sections and its first one, "What you're aiming for" (journey/roadmap/kit.mjs), in the wording
// of the trial (version 1794966428-ef0b, lines 1006 to 1028). The fixture was read against it on 2026-11-25.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeDocument, all, byClass, byTag, fire } from './helpers/fake-dom.mjs';
import { drawKit } from '../../journey/roadmap/kit.mjs';
import { nodeText } from '../../journey/text.mjs';
import { el } from '../../journey/dom.mjs';
import { matches } from './helpers/journey-fixtures.mjs';

const NOW = new Date(2026, 10, 25, 12).getTime();
const THREE = ['Love', 'Honesty', 'Loyalty'];
export const SAM_AREAS = {
  pp: { sentence: 'To help customers in a busy cafe, so that I can pay my own way.' },
  vl: { coll: THREE, short: THREE, pairsFor: THREE.join('\n'), picks: ['Love', 'Love', 'Honesty'], top: THREE },
  st: { cs: ['Calm', 'Curiosity'], skPeople: ['Customer service', 'Teamwork'], skOrganising: ['Turning up reliably'], conf: { 'Customer service': 'On my own', Teamwork: 'With some help', 'Turning up reliably': 'On my own' },
    tickets: ['Driver’s licence (learner, provisional or full)', 'RSA (Responsible Service of Alcohol)'], ser0skill: 'Customer service', ser0ex: 'I kept the queue moving on busy Saturdays.', ser0res: 'My manager put me on our busiest shifts.' },
  sx: { consent: 'I’m okay to look at what holds me back', skipped: false, q0: 'db', q1: 'db', q2: 'leader', q3: 'db', q4: 'leader', q5: 'db', q6: 'leader', voice: 'db', vname: 'Nervous Ned', reply: 'Thanks for keeping me humble. I don’t have to be perfect to have a go.' },
  gl: { count: 2, gi: 0, g0area: 'Getting work', g0text: 'Get a casual job by 25 February 2027', g1area: 'Study and training', g1text: 'Get my RSA by 25 February 2027' },
};
export const view = (answers = {}, extra = {}) => ({ tab: 'aim', answers, ctx: { name: 'Sam', now: NOW, created: 1, guide: false, areas: SAM_AREAS }, lit: true, built: { iv: false, cf: false }, now: NOW, ...extra });
export function recorder() {
  const log = [];
  const rec = (name) => (...args) => { log.push([name, ...args]); };
  return { log, put: rec('put'), add: rec('add'), drop: rec('drop'), go: rec('go'), copy: rec('copy'), save: rec('save'), say: rec('say') };
}
const AIM = { industries: ['Hospitality and food', 'Retail and customer service'], roles: ['Barista'], workType: 'Casual' };
const chip = (node, name) => byClass(node, 'jr-chip').find((b) => b.textContent === name);

test('nodeText writes a drawn screen as lines: pressed and unpressed buttons, boxes with their labels, links, and nothing hidden', () => {
  const doc = fakeDocument();
  const node = el(doc, 'div', null,
    el(doc, 'h2', { text: 'A heading' }), el(doc, 'p', null, el(doc, 'b', { text: 'Your why: ' }), 'to help'),
    el(doc, 'button', { attrs: { type: 'button', 'aria-pressed': 'true' } }, 'On'), el(doc, 'button', { attrs: { type: 'button', 'aria-pressed': 'false' } }, 'Off'),
    el(doc, 'button', { attrs: { type: 'button' } }, 'Save'), el(doc, 'a', { attrs: { href: '#/' } }, 'Home'),
    el(doc, 'label', { attrs: { for: 'x' }, text: 'Name' }), Object.assign(el(doc, 'input', { attrs: { id: 'x' } }), { value: 'Sam' }),
    el(doc, 'p', { attrs: { hidden: true }, text: 'not shown' }), el(doc, 'p', { text: '' }),
    el(doc, 'details', null, el(doc, 'summary', { text: 'More' }), el(doc, 'p', { text: 'inside' })));
  assert.equal(nodeText(node), ['A heading', 'Your why: to help', '[x] On', '[ ] Off', '[Save]', '[Home]', 'Name: Sam', '> More', 'inside', ''].join('\n'));
});

test('the four section chips, in her order, with a tick on each one that is done', () => {
  const a = recorder();
  const kit = drawKit(fakeDocument(), view({ roles: ['Barista'], cover: { ready: true }, linkedin: { status: 'done' } }), a);
  const nav = byClass(kit.node, 'jr-chips')[0];
  assert.deepEqual(byTag(nav, 'button').map((b) => [b.textContent, b.getAttribute('aria-pressed')]), [['✓ What you’re aiming for', 'true'], ['Your resume', 'false'], ['✓ LinkedIn (optional)', 'false'], ['✓ Cover letter starter', 'false']]);
  fire(byTag(nav, 'button')[3], 'click');
  assert.deepEqual(a.log, [['go', 'cover']]);
  kit.update(view({ resume: { ready: true } }));
  assert.deepEqual(byTag(nav, 'button').map((b) => b.textContent), ['What you’re aiming for', '✓ Your resume', 'LinkedIn (optional)', 'Cover letter starter']);
});

test('the aim for Sam matches rm.aim.sam.txt', () => {
  matches('rm.aim.sam.txt', nodeText(drawKit(fakeDocument(), view(AIM), recorder()).node));
});

test('roles appear once an industry is picked, and are the roles of the industries picked', () => {
  const a = recorder();
  const kit = drawKit(fakeDocument(), view(), a);
  assert.ok(!nodeText(kit.node).includes('Which roles interest you?'));
  fire(chip(kit.node, 'Hospitality and food'), 'click');
  assert.deepEqual(a.log.pop(), ['put', ['industries'], ['Hospitality and food']]);
  kit.update(view({ industries: ['Hospitality and food'] }));
  assert.match(nodeText(kit.node), /Which roles interest you\? Up to three\. One is fine\.\n\[ \] Barista\n\[ \] Kitchen hand\n\[ \] Front of house\n\[ \] Bar staff\n/);
  fire(chip(kit.node, 'Barista'), 'click');
  assert.deepEqual(a.log.pop(), ['put', ['roles'], ['Barista']]);
  // the industry is unpicked: the role they chose stays ticked, and is still shown
  kit.update(view({ industries: ['Office and administration'], roles: ['Barista'] }));
  assert.match(nodeText(kit.node), /\[ \] Admin assistant\n\[ \] Receptionist\n\[ \] Data entry\n\[x\] Barista\n/);
  // an industry of their own has no list: they type their roles
  kit.update(view({ industries: ['Fishing'] }));
  assert.match(nodeText(kit.node), /Which roles interest you\?/);
});

test('"I’m not sure" shows her note and no roles', () => {
  const kit = drawKit(fakeDocument(), view({ industries: ['I’m not sure'] }), recorder());
  const t = nodeText(kit.node);
  assert.match(t, /That’s okay\. Lots of people aren’t\. Try a “finding my direction” route this month: talk to three people about their jobs, watch “day in the life” videos, or try a volunteer day\. Your resume can still be built meanwhile\./);
  assert.ok(!t.includes('Which roles interest you?'));
  assert.ok(!t.includes('How it fits you'));
});

test('"How it fits you" appears once a role is picked, and says "not done yet" for each foundation missing', () => {
  const none = drawKit(fakeDocument(), view({ industries: ['Hospitality and food'] }), recorder());
  assert.ok(!nodeText(none.node).includes('How it fits you'));
  const empty = drawKit(fakeDocument(), { ...view(AIM), ctx: { name: 'Sam', now: NOW, areas: {} } }, recorder());
  assert.match(nodeText(empty.node), /How it fits you\nA quick look, not a verdict\. You decide\.\nYour why: not done yet\nYour values: not done yet\nYour strengths: not done yet\n/);
  const a = recorder();
  const kit = drawKit(fakeDocument(), view(AIM), a);
  fire(byClass(kit.node, 'jr-opt').find((b) => b.textContent === 'Up to an hour'), 'click');
  assert.deepEqual(a.log.pop(), ['put', ['travel'], 'Up to an hour']);
});

test('"Next: your resume" opens the resume section', () => {
  const a = recorder();
  const kit = drawKit(fakeDocument(), view(AIM), a);
  fire(byTag(kit.node, 'button').find((b) => b.textContent === 'Next: your resume'), 'click');
  assert.deepEqual(a.log, [['go', 'resume']]);
});

test('an answer updates the section in place: the same chips, and a box being typed in is not replaced', () => {
  const kit = drawKit(fakeDocument(), view({ industries: ['Hospitality and food'] }), recorder());
  const before = chip(kit.node, 'Hospitality and food'), box = all(kit.node, (e) => e.tagName === 'input')[0];
  kit.update(view({ industries: ['Hospitality and food'], roles: ['Barista'] }));
  assert.equal(chip(kit.node, 'Hospitality and food'), before);
  assert.equal(all(kit.node, (e) => e.tagName === 'input')[0], box);
});
