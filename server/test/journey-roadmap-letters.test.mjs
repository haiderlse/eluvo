// The kit's LinkedIn wording and cover letter starter (journey/roadmap/letters.mjs), and this month's plan
// (journey/roadmap/month.mjs), in the wording of the trial (version 1794966428-ef0b, lines 1121 to 1174). The fixtures
// were read against it on 2026-11-25.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { byClass } from './helpers/fake-dom.mjs';
import { draftHeadline, draftAbout, draftCover, kitStatus } from '../../journey/content/roadmap.mjs';
import { screen, NOW } from './helpers/roadmap-screen.mjs';
import { matches } from './helpers/journey-fixtures.mjs';
import { SAM_AREAS } from './journey-roadmap-kit.test.mjs';

const AIM = { industries: ['Hospitality and food'], roles: ['Barista'], workType: 'Casual', resume: { suburb: 'Parramatta', name: 'Sam Lee' } };
const SAM = { name: 'Sam', now: NOW, created: 1, areas: SAM_AREAS };
const NEW = { name: 'Sam', now: NOW, created: 1, areas: {} };

test('the headline and the About are hers for Sam, and her fallbacks with no foundations done', () => {
  assert.equal(draftHeadline(AIM, SAM), 'Barista | Driver Licence | RSA | Looking for casual hospitality and food work in Parramatta');
  assert.equal(draftAbout(AIM, SAM), 'What drives me: I want to help customers in a busy cafe, so that I can pay my own way. People know me as someone who stays calm in busy situations and eager to learn. My skills include customer service and turning up reliably. I care about love, honesty and loyalty. I’m looking for barista roles where I can learn and grow.');
  assert.equal(draftHeadline({}, NEW), 'Customer service | Looking for casual work');
  assert.equal(draftHeadline({ industries: ['I’m not sure'], workType: 'Any' }, NEW), 'Customer service | Looking for casual work', 'no industry to name');
  assert.equal(draftHeadline({ industries: ['Health, aged care and disability support'], workType: 'Part-time' }, NEW), 'Customer service | Looking for part-time health work', 'as she cuts it: up to the first comma');
  assert.equal(draftAbout({}, NEW), 'I’m looking for entry-level roles where I can learn and grow.');
});

test('LinkedIn for Sam matches rm.linkedin.sam.txt; "Not now" shows her note and nothing else; "Yes" adds her check line', () => {
  const s = screen('linkedin', AIM, SAM);
  assert.match(s.text(), /LinkedIn is like an online resume where employers can find you\. It helps most for office, admin, tech, health and community jobs\. For hospitality, retail and trades it matters less, but it doesn’t hurt\. Do you have a profile\?\n\[ \] Yes\n\[ \] No, let’s set one up\n\[ \] Not now\n$/);
  s.press('No, let’s set one up');
  matches('rm.linkedin.sam.txt', s.text());
  assert.ok(!s.text().includes('Quick check:'));
  s.press('Yes');
  assert.match(s.text(), /Quick check: photo • headline • About • experience • skills\. Here’s wording for anything missing\./);
  s.press('Not now');
  assert.match(s.text(), /\[x\] Not now\nNo problem\. I’ll offer it again at your monthly review\.\n$/);
});

test('the headline and About follow their answers until typed in; each can be copied; the skills are theirs to copy', () => {
  const s = screen('linkedin', { ...AIM, linkedin: { has: 'Yes' } }, SAM);
  assert.equal(s.box('Headline').value, 'Barista | Driver Licence | RSA | Looking for casual hospitality and food work in Parramatta');
  assert.deepEqual(s.answers().linkedin, { has: 'Yes' }, 'nothing saved by looking');
  s.press('Copy headline'); s.press('Copy About'); s.press('Copy', 0);
  assert.deepEqual(s.copied, [s.box('Headline').value, s.box('About').value, 'Customer service, Turning up reliably']);
  s.type('Headline', 'Barista in Parramatta');
  assert.equal(s.answers().linkedin.headline, 'Barista in Parramatta');
  assert.match(s.text(), /You copy the wording into LinkedIn yourself\. Eluvo never logs in to your account\./);
});

test('"I’ve updated my LinkedIn" ticks the section and does not count toward the three kit pieces', () => {
  const s = screen('linkedin', { ...AIM, linkedin: { has: 'Yes' } }, SAM);
  s.press('I’ve updated my LinkedIn');
  assert.deepEqual([s.answers().linkedin.status, s.said, kitStatus(s.answers()).done, kitStatus(s.answers()).linkedin], ['done', ['LinkedIn ticked off.'], 1, true]);
  assert.equal(s.answers().linkedin.headline, draftHeadline(AIM, SAM), 'the wording they ticked off is kept as it was');
  assert.match(s.text(), /✓ LinkedIn \(optional\)/);
});

test('the cover letter for Sam matches rm.cover.sam.txt, keeps [role], [employer] and [when], and uses her fallback lines with no purpose and no SER examples', () => {
  matches('rm.cover.sam.txt', screen('cover', AIM, SAM).text());
  assert.equal(draftCover(AIM, SAM), ['Dear Hiring Manager,', '', 'I’m writing to apply for the [role] position at [employer]. I’m looking for work where I can help customers in a busy cafe, so that I can pay my own way.', '',
    'I have experience in customer service. I kept the queue moving on busy Saturdays. My manager put me on our busiest shifts.', '', 'I’m available to start [when] and would welcome the chance to talk with you. Thank you for considering my application.', '', 'Kind regards,', 'Sam Lee'].join('\n'));
  assert.equal(draftCover({}, NEW), ['Dear Hiring Manager,', '', 'I’m writing to apply for the [role] position at [employer]. I’m keen to start my working life with a team like yours.', '', 'I bring [two examples of your skills].', '',
    'I’m available to start [when] and would welcome the chance to talk with you. Thank you for considering my application.', '', 'Kind regards,', 'Sam'].join('\n'));
});

test('"Save my starter" marks it ready, says so, and the button then reads "Saved ✓"; Copy copies the letter', () => {
  const s = screen('cover', AIM, SAM);
  s.press('Copy');
  assert.equal(s.copied[0], draftCover(AIM, SAM));
  s.press('Save my starter');
  // Changed on purpose 2026-11-25 (the review of plan 3): Save keeps the letter as shown, so "Saved ✓" is true of it.
  assert.deepEqual([s.answers().cover, s.said], [{ text: draftCover(AIM, SAM), ready: true }, ['Cover letter starter saved.']]);
  assert.ok(s.button('Saved ✓') && !s.button('Save my starter'));
  s.type('Your cover letter starter', 'Dear Jo,');
  assert.equal(s.answers().cover.text, 'Dear Jo,');
  assert.equal(byClass(s.panel(), 'jr-input')[0].getAttribute('maxlength'), '3000');
});
