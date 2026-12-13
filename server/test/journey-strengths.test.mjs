// The Strengths and skills area (journey/content/strengths.mjs): her ten steps as data, in the wording of the trial
// (version 1794966428-ef0b, lines 844 to 914). The two fixture files were read line by line against the trial on
// 2026-11-25; a change to them is a change to her wording.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { strengths, C_DESC, allSkills, ownSkills, leanOn } from '../../journey/content/strengths.mjs';
import { newJourney, areaOf, reduce, viewStep, contextOf, statusOf } from '../../journey/engine.mjs';
import { areaText, screenText } from '../../journey/text.mjs';
import { DEFS } from '../../journey/areas.mjs';
import { fakeDocument, all, byTag } from './helpers/fake-dom.mjs';
import { drawStep } from '../../journey/screens/step.mjs';
import { matches } from './helpers/journey-fixtures.mjs';

const TRIAL = new URL('../../docs/journey/source/trial-1794966428-ef0b.html', import.meta.url);
const R = (j, action) => reduce(j, { area: 'st', ...action }, DEFS, 5);
const A = (j, key, value, where) => R(j, { type: 'answer', key, value, ...(where === undefined ? {} : { at: where }) });
const N = (j) => R(j, { type: 'next' });
const B = (j) => R(j, { type: 'back' });
const sa = (j) => areaOf(j, 'st');
const see = (j) => viewStep(strengths, sa(j), contextOf(j, 5));
const begin = () => reduce(newJourney(0), { type: 'profile', name: 'Sam', age: '18 to 25' }, DEFS, 1);
const MOMENTS = ['Stay steady', 'Keep my head', 'Ask lots of questions', 'Check in on them', 'Calming things down', 'Do it anyway'];   // Calm ×3, then Curiosity, Compassion, Courage

// Up to "How confident are you?": what they have done, and the skills ticked.
function toConfidence(j, skills = { skPeople: ['Customer service', 'Teamwork'], skOrganising: ['Turning up reliably'] }) {
  let out = N(A(j, 'know', 'I have a rough idea'));
  out = A(A(out, 'areas', ['Paid work, any kind', 'Caring for family']), 'exp', ['Served customers', 'Handled cash'], 'Paid work, any kind');
  out = N(A(out, 'exp', ['Cooked for the household'], 'Caring for family'));
  for (const [key, value] of Object.entries(skills)) out = A(out, key, value);
  return N(out);
}
// From "How confident are you?" to the end. conf: each skill's word.
function fromConfidence(j, conf, { ser = [['Customer service', 'At the cafe on busy Saturdays, I kept the queue moving.', 'My manager put me on our busiest shifts.']], others = '' } = {}) {
  let out = j;
  for (const [skill, word] of Object.entries(conf)) out = A(out, 'conf', word, skill);
  out = N(out);
  if (see(out).stepId === 'st.energy') { for (const b of see(out).blocks) out = A(out, 'en', 'Gives me energy', b.at); out = N(out); }
  out = N(A(out, 'tickets', ['White Card']));
  MOMENTS.forEach((m, i) => { out = A(out, 'cm' + i, m); });
  out = N(N(out));                                   // the moments, then "Your strengths" as suggested
  if (others) out = A(out, 'others', others);
  out = N(out);
  ser.forEach(([skill, ex, res], i) => { out = A(A(A(out, 'ser' + i + 'skill', skill), 'ser' + i + 'ex', ex), 'ser' + i + 'res', res); });
  return N(out);
}
const samWalk = () => fromConfidence(toConfidence(begin()), { 'Customer service': 'On my own', Teamwork: 'With some help', 'Turning up reliably': 'On my own' });
const OWN = 'Looking after my nan’s medicines';
const newWalk = () => fromConfidence(toConfidence(begin(), { skPeople: ['Listening'], skPractical: [OWN] }), { Listening: 'Still learning', [OWN]: 'With some help' },
  { ser: [[OWN, 'Every morning I sort the week’s tablets.', 'She has not missed one this year.']], others: 'Aunty May: you never panic.' });

test('Strengths and skills has her ten steps, in her order, with her titles and times', () => {
  assert.equal(strengths.id, 'st');
  assert.equal(strengths.title, 'Strengths and skills');
  assert.deepEqual(strengths.steps.map((s) => [s.id, s.title, s.time]), [
    ['st.both', 'The doing and the being', 'about 2 minutes'],
    ['st.done', 'What you’ve done', 'about 4 minutes'],
    ['st.skills', 'Skills you used', 'about 3 minutes'],
    ['st.conf', 'How confident are you?', 'about 2 minutes'],
    ['st.energy', 'Energy check', 'about 2 minutes'],
    ['st.tickets', 'Tickets and licences', 'about 1 minute'],
    ['st.moments', 'Six quick moments', 'about 3 minutes'],
    ['st.cs', 'Your strengths', 'about 2 minutes'],
    ['st.others', 'What others see', 'optional'],
    ['st.ser', 'Your SER examples', 'about 6 minutes'],
  ]);
  assert.equal(DEFS.st, strengths);
});

test('her eight C\'s, and every list she offers, are the trial\'s', () => {
  assert.deepEqual(Object.keys(C_DESC), ['Calm', 'Curiosity', 'Clarity', 'Compassion', 'Confidence', 'Courage', 'Creativity', 'Connectedness']);
  if (!fs.existsSync(TRIAL)) return;   // her copy is not in the repository until she agrees
  const lines = fs.readFileSync(TRIAL, 'utf8').split('\n');
  const quoted = (text) => [...text.matchAll(/'([^']*)'/g)].map((m) => m[1]);
  assert.deepEqual(Object.entries(C_DESC).flat(), quoted(lines[620]).slice(0, 8).flatMap((d, i) => [Object.keys(C_DESC)[i], d]));
  // every option on every screen of the first seven steps is a quoted phrase in her lists (lines 845 to 855)
  const hers = new Set(quoted(lines.slice(844, 855).join('\n')));
  const j = samWalk();
  for (let i = 1; i <= 6; i += 1) {
    for (const b of viewStep(strengths, { ...sa(j), step: i }, contextOf(j, 5)).blocks) {
      for (const o of b.options || []) if (!['On my own', 'With some help', 'Still learning', 'Gives me energy', 'Neutral', 'Drains me'].includes(o)) assert.ok(hers.has(o), o);
    }
  }
  assert.equal(viewStep(strengths, { ...sa(j), step: 1 }, contextOf(j, 5)).blocks[0].options.length, 8);
  assert.equal(viewStep(strengths, { ...sa(j), step: 5 }, contextOf(j, 5)).blocks[0].options.length, 9);
  assert.deepEqual(viewStep(strengths, { ...sa(j), step: 2 }, contextOf(j, 5)).blocks.map((b) => [b.heading, b.options.length]), [['People', 7], ['Practical', 6], ['Digital', 6], ['Organising', 6]]);
});

test('every screen for Sam matches st.sam.txt', () => {
  const j = samWalk();
  assert.equal(statusOf(j, 'st'), 'done');
  matches('st.sam.txt', areaText(strengths, { name: 'Sam', answers: sa(j).answers }));
});

test('every screen for a person with no skill "On my own" and their own typed skill matches st.new.txt', () => {
  const j = newWalk();
  assert.equal(statusOf(j, 'st'), 'done');
  matches('st.new.txt', areaText(strengths, { name: 'Sam', answers: sa(j).answers }));
});

test('what they did is kept per area, and unpicking an area hides its list without losing it', () => {
  let j = N(A(begin(), 'know', 'Not yet'));
  assert.deepEqual(see(j).blocks.map((b) => b.kind), ['chips']);
  assert.deepEqual([see(j).blocks[0].other, see(j).blocks[0].most], [false, 8]);
  j = A(j, 'areas', ['Sport or teams', 'Caring for family']);
  assert.deepEqual(see(j).blocks.map((b) => [b.kind, b.heading || '', b.at]), [['chips', '', undefined], ['chips', 'Sport or teams', 'Sport or teams'], ['chips', 'Caring for family', 'Caring for family'], ['info', '', undefined]]);
  assert.equal(see(j).blocks[3].text, 'Caring for family can be a lot to carry, and it builds real skills. If you’re a young carer, support exists for you too. Ask for support is always at the top.');
  j = A(A(j, 'exp', ['Captained', 'my own thing'], 'Sport or teams'), 'exp', ['Looked after siblings'], 'Caring for family');
  assert.deepEqual(sa(j).answers.exp, { 'Sport or teams': ['Captained', 'my own thing'], 'Caring for family': ['Looked after siblings'] });
  assert.deepEqual(see(j).blocks[1].value, ['Captained', 'my own thing']);
  j = A(j, 'areas', ['Caring for family']);
  assert.deepEqual(see(j).blocks.map((b) => b.heading || b.kind), ['chips', 'Caring for family', 'info']);
  assert.deepEqual(sa(j).answers.exp['Sport or teams'], ['Captained', 'my own thing'], 'still there if they pick it again');
  assert.equal(see(A(j, 'areas', [])).canNext, false);
  const all8 = A(j, 'areas', see(j).blocks[0].options);
  assert.equal(sa(all8).answers.areas.length, 8, 'all eight parts of life can be picked');
});

test('allSkills is each ticked skill once, typed ones included', () => {
  const a = { skPeople: ['Teamwork', 'my own'], skPractical: ['Handling cash', 'Teamwork'], skOrganising: ['Budgeting', '  ', 'constructor', '__proto__'], skDigital: 'nope' };
  assert.deepEqual(allSkills(a), ['Teamwork', 'my own', 'Handling cash', 'Budgeting']);
  assert.deepEqual(allSkills({}), []);
  assert.deepEqual(ownSkills({ ...a, conf: { Teamwork: 'On my own', Budgeting: 'With some help', Gone: 'On my own' } }), ['Teamwork']);
});

test('the energy step is passed over when nothing is "On my own", and Back from tickets returns to confidence', () => {
  let j = toConfidence(begin());
  assert.equal(see(j).stepId, 'st.conf');
  assert.deepEqual(see(j).blocks.map((b) => [b.kind, b.heading, b.at, b.single, b.other]), ['Customer service', 'Teamwork', 'Turning up reliably'].map((s) => ['chips', s, s, true, false]));
  assert.equal(see(j).canNext, false);
  j = A(A(A(j, 'conf', 'With some help', 'Customer service'), 'conf', 'Still learning', 'Teamwork'), 'conf', 'Still learning', 'Turning up reliably');
  const tickets = N(j);
  assert.equal(see(tickets).stepId, 'st.tickets');
  assert.equal(see(B(tickets)).stepId, 'st.conf');
  const energy = N(A(j, 'conf', 'On my own', 'Teamwork'));
  assert.equal(see(energy).stepId, 'st.energy');
  assert.deepEqual(see(energy).blocks.map((b) => [b.heading, b.options]), [['Teamwork', ['Gives me energy', 'Neutral', 'Drains me']]]);
  assert.equal(see(energy).canNext, false);
  assert.equal(see(A(energy, 'en', 'Drains me', 'Teamwork')).canNext, true);
});

// Review focus 1.
test('a skill unticked after it was rated is in neither the confidence rows, the keep card nor the SER list, and nothing throws', () => {
  const done = samWalk();
  let j = A(R(done, { type: 'goto', step: 2 }), 'skPeople', ['Teamwork']);   // Customer service unticked: it had a confidence, an energy and an SER example
  for (let i = 0; i < 10; i += 1) assert.doesNotThrow(() => screenText(viewStep(strengths, { ...sa(j), step: i }, contextOf(j, 5))));
  j = N(j);
  assert.deepEqual(see(j).blocks.map((b) => b.heading), ['Teamwork', 'Turning up reliably']);
  assert.equal(see(j).canNext, true);
  assert.equal(sa(j).answers.conf['Customer service'], 'On my own', 'the old entry is ignored, not thrown away');
  assert.deepEqual(ownSkills(sa(j).answers), ['Turning up reliably']);
  const keep = strengths.keep(sa(j).answers).map((k) => k.text);
  assert.equal(keep[1], 'Skills you can do on your own: Turning up reliably');
  const ser = viewStep(strengths, { ...sa(j), step: 9 }, contextOf(j, 5)).blocks.filter((b) => b.kind === 'select');
  assert.deepEqual(ser[0].options, ['Turning up reliably', 'Customer service'], 'the example already written keeps its skill, so nothing they wrote is shown under another name');
  assert.deepEqual(ser[1].options, ['Turning up reliably']);
  assert.deepEqual(ser[2].options, ['Turning up reliably']);
});

test('leanOn counts the six answers and names up to three, most picked first, her order between equals', () => {
  const cm = (list) => Object.fromEntries(list.map((v, i) => ['cm' + i, v]));
  assert.deepEqual(leanOn(cm(MOMENTS)), ['Calm', 'Curiosity', 'Compassion']);
  assert.deepEqual(leanOn(cm(['Ask questions', 'Find a workaround', 'Try my own way', 'Say something', 'Ideas', 'Get curious about it'])), ['Creativity', 'Curiosity', 'Courage']);
  assert.deepEqual(leanOn(cm(['Stay steady'])), ['Calm']);
  assert.deepEqual(leanOn({}), []);
  assert.deepEqual(leanOn(cm(['not an answer', 'Keep my head'])), ['Calm']);
});

test('"Your strengths" starts from what the six moments showed, takes three at most, and shows what each C means', () => {
  let j = toConfidence(begin());
  j = N(A(N(A(A(A(j, 'conf', 'With some help', 'Customer service'), 'conf', 'Still learning', 'Teamwork'), 'conf', 'Still learning', 'Turning up reliably')), 'tickets', ['None yet']));
  MOMENTS.forEach((m, i) => { j = A(j, 'cm' + i, m); });
  assert.deepEqual(see(j).blocks.map((b) => [b.kind, b.single, b.other]), Array(6).fill(['chips', true, false]));
  assert.equal(see(j).blocks[1].heading, 'Something breaks at work in the middle of a rush.');
  j = N(j);
  assert.deepEqual(see(j).say, ['From your answers, you seem to lean on Calm, Curiosity and Compassion.', 'Which feel most like you? Pick up to three. One is fine.']);
  const picks = see(j).blocks[0];
  assert.deepEqual([picks.kind, picks.max, picks.notSure, picks.value, picks.options.length, picks.desc.Calm], ['picks', 3, true, ['Calm', 'Curiosity', 'Compassion'], 8, 'Staying steady when things get busy']);
  assert.equal(see(j).blocks.length, 1, 'no hint about hovering: each meaning is under its name');
  const changed = N(B(N(A(j, 'cs', ['Courage']))));
  assert.deepEqual(sa(changed).answers.cs, ['Courage'], 'what they chose is not written over when they come back');
});

test('"What others see" can be passed with nothing typed', () => {
  const j = N(A(R(samWalk(), { type: 'goto', step: 7 }), 'cs', ['Calm']));
  assert.equal(see(j).stepId, 'st.others');
  assert.deepEqual(see(j).blocks.map((b) => b.kind), ['copy', 'text', 'label']);
  assert.deepEqual([see(j).blocks[0].text, see(j).blocks[0].label], ['Hi! I’m doing an exercise about my strengths. Could you tell me about a time you saw me at my best? A sentence or two is plenty. Thanks!', 'Copy message']);
  assert.equal(see(A(j, 'others', '')).canNext, true);
});

test('one whole SER example is enough; a skill and an example without a result is not', () => {
  let j = R(samWalk(), { type: 'goto', step: 9 });
  j = A(j, 'ser0res', '  ');
  assert.equal(see(j).canNext, false);
  j = A(A(A(j, 'ser1skill', 'Turning up reliably'), 'ser1ex', 'I opened the shop every Sunday.'), 'ser1res', 'I was given a key.');
  assert.equal(see(j).canNext, true);
  assert.deepEqual(see(j).blocks.filter((b) => b.kind === 'select').map((b) => [b.label, b.placeholder, b.value]), [['Skill', 'Choose a skill', 'Customer service'], ['Skill', 'Choose a skill', 'Turning up reliably'], ['Skill', 'Choose a skill', undefined]]);
  assert.deepEqual(see(j).blocks.filter((b) => b.kind === 'select')[0].options, ['Customer service', 'Turning up reliably'], 'the skills they can do on their own');
});

// Review focus 4.
test('a typed skill of 200 characters with markup in it is shown as text in every later step', () => {
  const long = ('<img src=x onerror=alert(1)> ' + 'w'.repeat(300)).slice(0, 200);
  let j = toConfidence(begin(), { skPeople: [long] });
  assert.deepEqual(see(j).blocks.map((b) => b.at), [long]);
  const doc = fakeDocument();
  const step = drawStep(doc, see(j), { answer() {}, next() {}, back() {}, leave() {} });
  assert.equal(all(step.node, (e) => e.tagName === 'img' && e.getAttribute('src') !== 'journey/img/guide-face.webp').length, 0, 'no element was made from their words');
  assert.equal(all(step.node, (e) => e.className === 'jr-heading')[0].textContent, long);
  j = fromConfidence(j, { [long]: 'On my own' }, { ser: [[long, 'Once.', 'It worked.']] });
  assert.equal(sa(j).done, true);
  assert.deepEqual(sa(j).answers.conf, { [long]: 'On my own' });
  assert.deepEqual(sa(j).answers.en, { [long]: 'Gives me energy' });
  const last = drawStep(fakeDocument(), viewStep(strengths, { ...sa(j), step: 9 }, contextOf(j, 5)), { answer() {}, next() {}, back() {}, leave() {} });
  assert.equal(byTag(last.node, 'option')[1].textContent, long);
  assert.equal(all(last.node, (e) => e.tagName === 'img' && e.getAttribute('src') !== 'journey/img/guide-face.webp').length, 0);
  assert.ok(strengths.keep(sa(j).answers).some((k) => k.text.startsWith(long + '. Once.')));
});

test('the area walks from start to done, and the map row reads her summary', () => {
  const j = samWalk();
  const a = sa(j).answers;
  assert.equal(strengths.summary(a, true), 'Calm, Curiosity, Compassion • 1 SER examples');
  assert.equal(strengths.summary(a, false), '');
  assert.deepEqual(strengths.keep(a).map((k) => k.text), ['Strengths: Calm, Curiosity, Compassion', 'Skills you can do on your own: Customer service, Turning up reliably',
    'Customer service. At the cafe on busy Saturdays, I kept the queue moving. My manager put me on our busiest shifts.']);
  assert.equal(strengths.doneTitle(a), 'Your skills and strengths.');
  assert.equal(strengths.doneLine(a), 'Your SER examples go into your resume and interview answers later.');
  assert.equal(strengths.keep(sa(newWalk()).answers)[1].text, 'Skills you can do on your own: Listening, ' + OWN, 'with none on their own, all their skills');
});
