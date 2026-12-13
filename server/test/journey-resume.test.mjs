// The resume (journey/content/resume.mjs, journey/roadmap/resume.mjs): written from what the person already answered,
// theirs to edit, and saved as a Word file. Her wording and layout are the trial's (version 1794966428-ef0b, lines 1030
// to 1120). The fixtures were read against it on 2026-11-25.
import { test } from 'node:test';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { fakeDocument, all, byClass, byTag, fire } from './helpers/fake-dom.mjs';
import { RESUME, draftResume, resumeOf, resumeLines, linesText, serBullets, strengthChoices, fileName } from '../../journey/content/resume.mjs';
import { roadmap } from '../../journey/content/roadmap.mjs';
import { drawKit } from '../../journey/roadmap/kit.mjs';
import '../../journey/roadmap/resume.mjs';
import { docx, DOCX_TYPE } from '../../journey/docx.mjs';
import { fits } from '../../journey/schema.mjs';
import { reduce, newJourney, areaOf } from '../../journey/engine.mjs';
import { nodeText } from '../../journey/text.mjs';
import { matches } from './helpers/journey-fixtures.mjs';
import { SAM_AREAS, view, recorder } from './journey-roadmap-kit.test.mjs';
import { unzip } from './journey-docx.test.mjs';

const NOW = new Date(2026, 10, 25, 12).getTime();
const AIM = { industries: ['Hospitality and food'], roles: ['Barista'], workType: 'Casual' };
const ctxOf = (areas = SAM_AREAS, name = 'Sam') => ({ name, now: NOW, created: 1, guide: false, areas });
const lines = (r) => resumeLines(r).map(([kind, text]) => kind + ': ' + text).join('\n') + '\n';
const FULL = { name: 'Sam Lee', suburb: 'Parramatta', state: 'NSW', postcode: '2150', phone: '0491 570 006', email: 'sam@example.com',
  exp: [{ title: 'Barista', employer: 'Bean There', suburb: 'Parramatta', from: 'Mar 2025', to: 'Present', bullets: ['Kept the queue moving on busy Saturdays', '', 'Trained two new staff'] }, { title: '', employer: '', suburb: '', from: '', to: '', bullets: ['', '', ''] }],
  edu: [{ qual: 'Year 12 Certificate', provider: 'Parramatta High', year: '2025' }], extra: 'Learner licence\n\n Prefer a text first ',
  refMode: 'list', refs: [{ name: 'Jo Tan', role: 'Manager, Bean There', contact: 'jo@example.com' }, { name: '', role: '', contact: '' }] };

test('draftResume for Sam is her starting resume: the summary sentence, up to eight skills, the licences shortened, the strengths in plain words', () => {
  const d = draftResume(ctxOf(), AIM);
  assert.equal(d.name, 'Sam');
  assert.equal(d.summary, 'Calm and curious young person with experience in customer service and turning up reliably, looking for casual work as a barista.');
  assert.deepEqual(d.skills, ['Customer service', 'Turning up reliably'], 'the skills they do on their own');
  assert.equal(d.keyline, 'Driver Licence  |  RSA');
  assert.deepEqual(d.lic, [{ item: 'Driver Licence', year: '' }, { item: 'RSA', year: '' }]);
  assert.deepEqual(d.strengths, ['Stays calm in busy situations', 'Eager to learn', 'Honest and trustworthy'], 'the first plain words for each C, then for each value that has them');
  assert.deepEqual(d.exp, [{ title: '', employer: '', suburb: '', from: '', to: '', bullets: ['', '', ''] }]);
  assert.deepEqual([d.edu, d.refs, d.refMode, d.eduFirst, d.extra], [[{ qual: '', provider: '', year: '' }], [{ name: '', role: '', contact: '' }], 'request', false, '']);
  assert.equal(fits(RESUME, d), true);
  assert.equal(fits(roadmap.schema, { resume: { ...d, ready: true } }), true, 'the Roadmap\'s document takes a whole resume');
  assert.equal(draftResume(ctxOf(), { roles: ['Barista'], workType: 'Any' }).summary.endsWith('looking for casual or part-time work as a barista.'), true);
});

test('with no foundations done the draft is her fallbacks: "Motivated and reliable young person…", "team member", no skills', () => {
  const d = draftResume(ctxOf({}, ''), {});
  assert.equal(d.summary, 'Motivated and reliable young person, looking for casual or part-time work as a team member.');
  assert.deepEqual([d.name, d.skills, d.lic, d.strengths, d.keyline], ['', [], [], [], '']);
  const nine = { st: { skPeople: ['a', 'b', 'c', 'd', 'e'], skDigital: ['f', 'g', 'h', 'i'], tickets: ['None yet'] } };
  assert.equal(draftResume(ctxOf(nine), {}).skills.length, 8);
  assert.equal(draftResume(ctxOf(nine), {}).summary, 'Motivated and reliable young person with experience in a, b and c, looking for casual or part-time work as a team member.');
  assert.deepEqual(draftResume(ctxOf(nine), {}).lic, []);
});

test('resumeLines for Sam matches rm.resume.sam.txt, and for an empty resume rm.resume.empty.txt with her placeholders', () => {
  matches('rm.resume.sam.txt', lines(resumeOf({ ...AIM, resume: FULL }, ctxOf())));
  matches('rm.resume.empty.txt', lines(resumeOf({}, ctxOf({}, ''))));
});

test('education first when the switch is on; referees "Available upon request" or listed', () => {
  const heads = (r) => resumeLines(r).filter((l) => l[0] === 'head').map((l) => l[1]);
  const base = resumeOf({ ...AIM, resume: FULL }, ctxOf());
  assert.deepEqual(heads(base), ['PROFESSIONAL SUMMARY', 'CORE SKILLS', 'PROFESSIONAL EXPERIENCE', 'EDUCATION', 'LICENCES, CHECKS & CERTIFICATIONS', 'PROFESSIONAL STRENGTHS', 'ADDITIONAL INFORMATION', 'REFEREES']);
  assert.deepEqual(heads({ ...base, eduFirst: true }).slice(0, 4), ['PROFESSIONAL SUMMARY', 'EDUCATION', 'CORE SKILLS', 'PROFESSIONAL EXPERIENCE']);
  assert.deepEqual(resumeLines(base).slice(-1), [['bul', 'Jo Tan  |  Manager, Bean There  |  jo@example.com']]);
  assert.deepEqual(resumeLines({ ...base, refMode: 'request' }).slice(-2), [['head', 'REFEREES'], ['p', 'Available upon request']]);
  assert.match(linesText(resumeLines(base)), /^SAM LEE\nParramatta, NSW 2150 {2}\| {2}0491 570 006 {2}\| {2}sam@example\.com\nDriver Licence {2}\| {2}RSA\n\nPROFESSIONAL SUMMARY\n/);
  assert.match(linesText(resumeLines(base)), /\n• Kept the queue moving on busy Saturdays\n• Trained two new staff\n/);
});

// Review focus 4.
test('a field they have not touched follows their answers, and one they have typed does not', () => {
  const before = resumeOf(AIM, ctxOf());
  assert.equal(before.name, 'Sam');
  const renamed = resumeOf(AIM, ctxOf(SAM_AREAS, 'Samira'));
  assert.equal(renamed.name, 'Samira');
  const more = { ...SAM_AREAS, st: { ...SAM_AREAS.st, conf: { ...SAM_AREAS.st.conf, Teamwork: 'On my own' } } };
  assert.deepEqual(resumeOf(AIM, ctxOf(more)).skills, ['Customer service', 'Teamwork', 'Turning up reliably']);
  assert.match(resumeOf({ ...AIM, roles: ['Kitchen hand'] }, ctxOf()).summary, /as a kitchen hand\.$/);
  const typed = { ...AIM, resume: { name: 'Sam Lee', summary: 'Mine.', skills: ['Customer service'] } };
  const after = resumeOf(typed, ctxOf(more, 'Samira'));
  assert.deepEqual([after.name, after.summary, after.skills], ['Sam Lee', 'Mine.', ['Customer service']]);
  assert.equal(after.keyline, 'Driver Licence  |  RSA', 'what they did not touch still follows');
  assert.equal(resumeOf({ resume: { name: '' } }, ctxOf()).name, '', 'a field they cleared stays cleared');
});

test('a skill since unticked stays on the resume until they take it off, and is not put back', () => {
  const kept = { ...AIM, resume: { skills: ['Customer service', 'Teamwork'] } };
  const gone = { ...SAM_AREAS, st: { ...SAM_AREAS.st, skPeople: ['Customer service'] } };
  assert.deepEqual(resumeOf(kept, ctxOf(gone)).skills, ['Customer service', 'Teamwork']);
  assert.deepEqual(resumeOf({ ...AIM, resume: { skills: ['Customer service'] } }, ctxOf()).skills, ['Customer service'], 'taken off: the answers do not put it back');
});

test('serBullets: an example and its result become one bullet starting with a capital and no "I "', () => {
  assert.deepEqual(serBullets(SAM_AREAS.st), ['Kept the queue moving on busy Saturdays, and my manager put me on our busiest shifts.']);
  assert.deepEqual(serBullets({ ser0ex: 'at the cafe I served.', ser1ex: '  ', ser2ex: 'I opened up', ser2res: '' }), ['At the cafe I served', 'Opened up']);
  assert.deepEqual(serBullets({}), []);
});

test('strengthChoices: the plain words for their C\'s and values, and "Reliable and punctual", each once', () => {
  assert.deepEqual(strengthChoices(ctxOf()), ['Stays calm in busy situations', 'Patient and steady', 'Eager to learn', 'Asks good questions', 'Honest and trustworthy', 'Reliable and punctual']);
  assert.equal(strengthChoices(ctxOf({})).length, 17, 'with no strengths chosen: every C\'s two, and hers');
  assert.equal(strengthChoices(ctxOf({ st: { cs: ['Calm'] }, vl: { coll: ['Reliability', 'Love', 'Honesty'], short: ['Reliability', 'Love', 'Honesty'], top: ['Reliability', 'Love', 'Honesty'] } })).filter((s) => s === 'Reliable and punctual').length, 1);
});

test('fileName uses the name\'s letters only', () => {
  assert.equal(fileName({ name: 'Sam Lee' }), 'Sam_Lee_Resume.docx');
  assert.equal(fileName({ name: '../../x<y>' }), 'x_y_Resume.docx');
  assert.equal(fileName({ name: '  ' }), 'My_Resume.docx');
  assert.equal(fileName({}), 'My_Resume.docx');
  assert.equal(fileName({ name: 'Zoë O’Brien-Ng' }), 'Zoë_O_Brien-Ng_Resume.docx');
  assert.ok(fileName({ name: 'x'.repeat(40) + ' ' + 'y'.repeat(200) }).length <= 80);
});

// Review focus 1.
test('a name, a bullet and a referee holding <, & and a control character give a Word file whose XML is well formed', () => {
  const nasty = resumeOf({ resume: { ...FULL, name: 'Sam <b>&</b> "Lee"', exp: [{ title: 'A&B', employer: '<x>', suburb: '', from: '', to: '', bullets: ['ctrl\u0001 ]]>', '', ''] }], refs: [{ name: 'Jo\u0000 & Co', role: '', contact: '' }] } }, ctxOf());
  const xml = unzip(docx(resumeLines(nasty)))[2].text;
  const runs = [...xml.matchAll(/<w:t xml:space="preserve">(.*?)<\/w:t>/gs)].map((m) => m[1]);
  assert.equal(runs[0], 'SAM &lt;B&gt;&amp;&lt;/B&gt; "LEE"');
  for (const r of runs) assert.ok(!/[<>]|&(?!amp;|lt;|gt;)|[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(r), r);
  assert.equal(xml.match(/<w:p>/g).length, resumeLines(nasty).length);
  assert.equal(unzip(docx(resumeLines(resumeOf({}, ctxOf({}, '')))))[2].text.includes('[Your name]'.toUpperCase()), true, 'an empty resume gives her placeholders, not a broken file');
});

// ---------- the screen ----------
// A resume screen with a working document behind it: every action goes through the real reducer, and the screen is
// updated with the result, as the page does.
function screen(start = AIM, ctx = ctxOf(), saves = true) {
  const doc = fakeDocument(), defs = { rm: roadmap };
  let j = reduce(newJourney(1), { type: 'profile', name: 'Sam', age: '18 to 25' }, defs, 2);
  for (const [k, v] of Object.entries(start)) j = reduce(j, { type: 'put', area: 'rm', path: [k], value: v }, defs, 3);
  const out = { doc, said: [], copied: [], files: [], went: [] };
  const answers = () => areaOf(j, 'rm').answers;
  const show = () => ({ ...view(answers()), tab: 'resume', ctx });
  const act = (action) => { j = reduce(j, { area: 'rm', ...action }, defs, 4); out.kit.update(show()); };
  const actions = {
    put: (path, value) => act({ type: 'put', path, value }), add: (path, row, first) => act({ type: 'add', path, row, first }), drop: (path, index) => act({ type: 'drop', path, index }),
    go: (tab) => out.went.push(tab), copy: (text) => out.copied.push(text), say: (text) => out.said.push(text),
    save: async (name, data, type, cannot) => { out.files.push([name, data, type]); if (!saves) out.said.push(cannot); return saves; },
  };
  out.kit = drawKit(doc, show(), actions);
  return Object.assign(out, { answers, node: out.kit.node, text: () => nodeText(out.kit.node), resume: () => answers().resume || {},
    box: (label) => { const l = byTag(out.kit.node, 'label').find((x) => x.textContent.startsWith(label)); return all(out.kit.node, (e) => e.getAttribute('id') === l.getAttribute('for'))[0]; },
    type(label, value, nth = 0) { const ls = byTag(out.kit.node, 'label').filter((x) => x.textContent.startsWith(label)); const b = all(out.kit.node, (e) => e.getAttribute('id') === ls[nth].getAttribute('for'))[0]; b.value = value; fire(b, 'input'); return b; },
    press: (label, nth = 0) => fire(byTag(out.kit.node, 'button').filter((b) => b.textContent === label)[nth], 'click'),
    // her sections come one to a screen (plan 7): on to the nth (0 is the contact details, 9 the whole page)
    to(n) { for (let i = 0; i < n; i += 1) fire(byTag(out.kit.node, 'button').find((b) => b.textContent === 'Next'), 'click'); return out; } });
}
const tick = () => new Promise((r) => setImmediate(r));

test('the resume screen for Sam matches rm.resume.screen.txt: her guide line, her nine sections, her closing card and the preview', () => {
  matches('rm.resume.screen.txt', screen().text());
});

test('opening the resume saves nothing; typing saves only that field, and the preview follows without replacing the box', () => {
  const s = screen();
  assert.deepEqual(s.resume(), {});
  assert.equal(s.box('Full name').value, 'Sam', 'the draft is shown');
  const box = s.type('Full name', 'Sam Lee');
  assert.deepEqual(s.resume(), { name: 'Sam Lee' });
  assert.equal(s.box('Full name'), box);
  assert.equal(byClass(s.node, 'jr-resume')[0].getAttribute('aria-label'), 'Resume preview');
  assert.equal(byClass(s.node, 'jr-rs-name')[0].textContent, 'SAM LEE');
  assert.ok(byClass(s.node, 'jr-rs-ph').some((e) => e.textContent.includes('[Phone]')), 'a placeholder is drawn muted');
  s.type('Phone', '0491 570 006'); s.type('Email', 'sam@example.com'); s.type('Suburb', 'Parramatta');
  assert.ok(!byClass(s.node, 'jr-rs-ph').some((e) => e.textContent.includes('[Phone]')));
});

test('the contact fields say they stay on this phone', () => {
  assert.match(screen().text(), /Contact details\nThese details stay on this phone\.\nFull name: Sam\n/);
});

test('roles, education, licences and referees can be added up to their limits and removed, and the last role cannot be removed', () => {
  const s = screen();
  assert.equal(byTag(s.node, 'button').some((b) => b.textContent === 'Remove this role'), false);
  s.type('Job title', 'Barista');
  assert.deepEqual(s.resume().exp, [{ title: 'Barista', employer: '', suburb: '', from: '', to: '', bullets: ['', '', ''] }]);
  const shown = (label) => byTag(s.node, 'button').some((b) => b.textContent === label && !b.hidden);
  for (let i = 0; i < 7; i += 1) if (shown('Add another role')) s.press('Add another role');
  assert.equal(s.resume().exp.length, 6);
  assert.equal(shown('Add another role'), false, 'not shown at the limit');
  assert.ok(!s.text().includes('[Add another role]'));
  s.type('Job title', 'Second', 1);
  s.press('Remove this role', 0);
  assert.deepEqual(s.resume().exp.map((e) => e.title), ['Second', '', '', '', '']);
  s.press('Add education'); s.type('Qualification', 'Cert II', 1);
  assert.deepEqual(s.resume().edu.map((e) => e.qual), ['', 'Cert II']);
  s.press('Add one');
  assert.deepEqual(s.resume().lic.map((l) => l.item), ['Driver Licence', 'RSA', ''], 'the licences from their tickets are kept when one is added');
  s.press('List my referees'); s.press('Add a referee'); s.type('Name', 'Jo Tan', 0);
  assert.deepEqual([s.resume().refMode, s.resume().refs.length, s.resume().refs[0].name], ['list', 2, 'Jo Tan']);
  s.to(8);
  assert.match(s.text(), /Referees\n/);
  assert.match(s.text(), /Always ask your referees first\./);
});

test('a tap on an SER example fills the first empty bullet, the third when none is empty', () => {
  const s = screen().to(3);
  const bullet = 'Kept the queue moving on busy Saturdays, and my manager put me on our busiest shifts.';
  const chip = () => byClass(s.node, 'jr-chip').find((b) => b.textContent.startsWith('Kept the queue'));
  assert.equal(chip().textContent, bullet.slice(0, 58) + '…');
  s.type('Bullet 1', 'Made coffee');
  fire(chip(), 'click');
  assert.deepEqual(s.resume().exp[0].bullets, ['Made coffee', bullet, '']);
  s.type('Bullet 3', 'Cleaned up');
  fire(chip(), 'click');
  assert.deepEqual(s.resume().exp[0].bullets, ['Made coffee', bullet, bullet]);
  assert.match(s.text(), /Use one of your SER examples:/);
  const bare = screen(AIM, ctxOf({})).to(3);
  assert.ok(bare.text().includes('Bullet 1') && !bare.text().includes('Use one of your SER examples:'), 'none to offer');
});

test('core skills: up to eight, their ticked skills offered; six strengths at most, and a seventh tap says "Six is plenty."', () => {
  const s = screen();
  const chip = (name) => byClass(s.node, 'jr-chip').find((b) => b.textContent === name);
  fire(chip('Teamwork'), 'click');
  assert.deepEqual(s.resume().skills, ['Customer service', 'Turning up reliably', 'Teamwork']);
  for (const w of ['Patient and steady', 'Asks good questions', 'Reliable and punctual']) fire(chip(w), 'click');
  assert.equal(s.resume().strengths.length, 6);
  const none = screen(AIM, ctxOf({ st: { cs: ['Calm', 'Curiosity', 'Clarity', 'Courage'] } }));
  const tap = (name) => fire(byClass(none.node, 'jr-chip').find((b) => b.textContent === name), 'click');
  for (const w of ['Patient and steady', 'Asks good questions']) tap(w);
  assert.equal(none.resume().strengths.length, 6);
  tap('Good at prioritising');
  assert.equal(none.resume().strengths.length, 6);
  assert.ok(byClass(none.node, 'jr-hint').some((h) => h.textContent === 'Six is plenty.'));
});

test('education near the top is a labelled checkbox, and the preview follows it', () => {
  const s = screen({ ...AIM, resume: { edu: [{ qual: 'Year 12', provider: '', year: '' }] } }).to(4);
  const box = all(s.node, (e) => e.tagName === 'input' && e.getAttribute('type') === 'checkbox')[0];
  assert.equal(byTag(s.node, 'label').find((l) => l.getAttribute('for') === box.id).textContent, 'Put education near the top (best if you have little work experience but recent study)');
  box.checked = true;
  fire(box, 'change');
  assert.equal(s.resume().eduFirst, true);
  assert.deepEqual(byClass(s.node, 'jr-rs-head').map((h) => h.textContent).slice(0, 3), ['PROFESSIONAL SUMMARY', 'EDUCATION', 'CORE SKILLS']);
});

// Found on the live site, 7 December 2026: someone who had told Eluvo nothing was told most of their resume was written.
test('“Most of your resume is already written” is said only when something is; otherwise the rest of her line', () => {
  const fresh = screen({}, { name: 'Sam', now: 5, created: 0, guide: false, areas: {} });
  assert.ok(!/Most of your resume/.test(fresh.text()));
  assert.match(fresh.text(), /Check every line is true and sounds like you\. I never add experience you don’t have\./);
});

test('Download as Word saves the file under their name and marks the resume ready; when it cannot be saved it says so and does not', async () => {
  const s = screen({ ...AIM, resume: { name: 'Sam Lee' } });
  assert.match(s.text(), /Most of your resume is already written from what you’ve told me\. Check every line is true and sounds like you\. I never add experience you don’t have\./);
  s.press('Download as Word');
  await tick();
  assert.deepEqual([s.files[0][0], s.files[0][2], s.files[0][1] instanceof Uint8Array], ['Sam_Lee_Resume.docx', DOCX_TYPE, true]);
  assert.ok(unzip(s.files[0][1])[2].text.includes('SAM LEE'));
  assert.equal(s.resume().ready, true);
  assert.deepEqual(s.said, ['Resume saved. Your kit is lighting up.']);
  assert.match(s.text(), /Your resume is ready\. Update it any time you get a new shift, course or skill\./);
  const no = screen(AIM, ctxOf(), false);
  no.press('Download as Word');
  await tick();
  assert.deepEqual([no.resume().ready, no.said], [undefined, ['Word download isn’t available here. Use Copy as text.']]);
});

test('Copy as text copies her plain-text form, and Mark as ready marks it and says so', () => {
  const s = screen({ ...AIM, resume: { name: 'Sam Lee' } });
  s.press('Copy as text');
  assert.match(s.copied[0], /^SAM LEE\n\[Suburb, State Postcode\]/);
  s.press('Mark as ready');
  assert.deepEqual([s.resume().ready, s.said], [true, ['Marked as ready.']]);
});

test('a name of 200 characters with markup in it is text in the box and in the preview', () => {
  const long = ('<img src=x onerror=alert(1)>' + 'w'.repeat(300)).slice(0, 200);
  const s = screen({ ...AIM, resume: { name: long } });
  assert.equal(all(s.node, (e) => e.tagName === 'img' && e.getAttribute('src') !== 'journey/img/guide-face.webp').length, 0);
  assert.equal(byClass(s.node, 'jr-rs-name')[0].textContent, long.toUpperCase());
});

// Found in the browser walk, 2026-11-25: on a wide screen the app is still a phone-width column (430 px), so a rule that
// put the preview beside the form at 900 px squeezed both to 182 px.
test('journey.css: the resume form and its preview are one column at every screen size', () => {
  const css = fs.readFileSync(new URL('../../journey.css', import.meta.url), 'utf8');
  const rules = [...css.matchAll(/\.jr-split\s*\{([^}]*)\}/g)].map((m) => m[1]);
  assert.ok(rules.length >= 1);
  for (const r of rules) assert.ok(!/grid-template-columns/.test(r), r);
});

// From the review of plan 3, 2026-11-25: "ready" must mean the resume they read, not one that later rewrites itself.
test('Mark as ready and Download keep the resume as it is shown: later answers no longer change it', async () => {
  const s = screen();
  s.press('Mark as ready');
  assert.equal(s.resume().name, 'Sam');
  assert.equal(s.resume().summary, 'Calm and curious young person with experience in customer service and turning up reliably, looking for casual work as a barista.');
  assert.deepEqual(s.resume().skills, ['Customer service', 'Turning up reliably']);
  assert.equal(resumeOf(s.answers(), ctxOf({}, 'Other')).name, 'Sam', 'a change of name or of answers does not rewrite a ready resume');
  const d = screen();
  d.press('Download as Word');
  await tick();
  assert.deepEqual([d.resume().ready, d.resume().name, d.resume().lic.length], [true, 'Sam', 2]);
});
