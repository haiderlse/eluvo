// The kit's last two sections: LinkedIn wording to copy, and a cover letter starter. In the wording of the trial
// (version 1794966428-ef0b, lines 1121 to 1153). The headline, the About and the letter are her starting wording
// until the person types in them; then they are theirs.
import { el } from '../dom.mjs';
import { button } from '../kinds-base.mjs';
import { HAS_LINKEDIN, linkedinOf, coverOf } from '../content/roadmap.mjs';
import { resumeOf } from '../content/resume.mjs';
import { field, guide, pick, guidePart } from './parts.mjs';
import { answersOf } from '../engine.mjs';
import { topValues } from '../content/values.mjs';
import { addSection } from './kit.mjs';

const note = (doc, text) => el(doc, 'p', { class: 'jr-note', text });
const row = (doc, ...kids) => el(doc, 'div', { class: 'jr-row' }, kids);

function drawLinkedin(doc, first, actions) {
  let L = linkedinOf(first.answers, first.ctx), skills = '';
  const has = pick(doc, { label: 'Do you have a profile?', quiet: true, path: ['linkedin', 'has'], options: HAS_LINKEDIN, value: L.has }, actions);
  const later = note(doc, 'No problem. I’ll offer it again at your monthly review.');
  const check = note(doc, 'Quick check: photo • headline • About • experience • skills. Here’s wording for anything missing.');
  const headline = field(doc, { label: 'Headline', path: ['linkedin', 'headline'], value: L.headline }, actions);
  const about = field(doc, { label: 'About', path: ['linkedin', 'about'], value: L.about, multi: true, max: 1200, rows: 8 }, actions);
  // her ✦ button under the About (trial line 1132)
  let now = first;
  const polish = guidePart(doc, { label: 'Polish my About section', mode: 'draft', task: 'linkedin_about',
    data: () => ({ draft: L.about, roles: now.answers.roles, strengths: answersOf(now.ctx, 'st').cs, values: topValues(answersOf(now.ctx, 'vl')) }),
    use: (text) => actions.put(['linkedin', 'about'], text.slice(0, 1200)) }, first, actions);
  const skillsText = el(doc, 'p', { class: 'jr-copytext' });
  const wording = el(doc, 'div', { class: 'jr-stack' }, check,
    headline.node, row(doc, button(doc, 'jr-add', 'Copy headline', () => actions.copy(L.headline))),
    about.node, polish.node, row(doc, button(doc, 'jr-add', 'Copy About', () => actions.copy(L.about))),
    el(doc, 'p', { class: 'jr-q', text: 'Skills to add' }), skillsText, row(doc, button(doc, 'jr-add', 'Copy', () => actions.copy(skills))),
    note(doc, 'You copy the wording into LinkedIn yourself. Eluvo never logs in to your account.'),
    row(doc, el(doc, 'button', { class: 'app-btn app-btn-plum', attrs: { type: 'button' }, on: { click: () => { actions.put(['linkedin'], { has: L.has, headline: L.headline, about: L.about, status: 'done' }); actions.say('LinkedIn ticked off.'); } } }, 'I’ve updated my LinkedIn')));
  function update(view) {
    now = view;
    polish.set(view);
    L = linkedinOf(view.answers, view.ctx);
    skills = resumeOf(view.answers, view.ctx).skills.join(', ');
    has.set(L.has);
    later.hidden = L.has !== 'Not now';
    wording.hidden = !L.has || L.has === 'Not now';
    check.hidden = L.has !== 'Yes';
    headline.set(L.headline);
    about.set(L.about);
    if (skillsText.textContent !== skills) skillsText.textContent = skills;
  }
  update(first);
  return { node: el(doc, 'div', { class: 'jr-stack' },
    guide(doc, 'LinkedIn is like an online resume where employers can find you. It helps most for office, admin, tech, health and community jobs. For hospitality, retail and trades it matters less, but it doesn’t hurt. Do you have a profile?'),
    has.node, later, wording), update };
}

function drawCover(doc, first, actions) {
  let C = coverOf(first.answers, first.ctx);
  const letter = field(doc, { label: 'Your cover letter starter', path: ['cover', 'text'], value: C.text, multi: true, max: 3000, rows: 14 }, actions);
  // her ✦ button under the letter (trial line 1150)
  const polish = guidePart(doc, { label: 'Polish my letter', mode: 'draft', task: 'cover_letter', data: () => ({ letter: C.text }), use: (text) => actions.put(['cover', 'text'], text.slice(0, 3000)) }, first, actions);
  const save = el(doc, 'button', { class: 'app-btn app-btn-plum', attrs: { type: 'button' }, on: { click: () => { actions.put(['cover'], { text: C.text, ready: true }); actions.say('Cover letter starter saved.'); } } });   // the letter as shown is what is saved
  function update(view) {
    C = coverOf(view.answers, view.ctx);
    polish.set(view);
    letter.set(C.text);
    const label = C.ready ? 'Saved ✓' : 'Save my starter';
    if (save.textContent !== label) save.textContent = label;
  }
  update(first);
  return { node: el(doc, 'div', { class: 'jr-stack' },
    guide(doc, 'Some jobs ask for a cover letter. A starter means you’re never facing a blank page. You’ll change a few lines for each job, and I’ll help when you apply.'),
    letter.node, polish.node, row(doc, save, button(doc, 'jr-add', 'Copy', () => actions.copy(C.text)))), update };
}

addSection('linkedin', drawLinkedin);
addSection('cover', drawCover);
