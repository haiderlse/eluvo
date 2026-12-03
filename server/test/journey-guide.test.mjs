// Her eight AI tasks in the pages (the server plan, part 3): a ✦ button where she has one, shown only when the server
// says it can answer this person. What comes back is offered, and nothing they typed changes unless they choose it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeDocument, byClass, byTag, fire } from './helpers/fake-dom.mjs';
import { drawOffer, AI_FAILED, linesOf } from '../../journey/offer.mjs';
import { drawBlock } from '../../journey/kinds.mjs';
import { viewStep, newJourney, reduce } from '../../journey/engine.mjs';
import { KEY, savable } from '../../journey/store.mjs';
import { DEFS } from '../../journey/areas.mjs';
import { purpose } from '../../journey/content/purpose.mjs';
import { interview, SHAPES } from '../../journey/content/interview.mjs';
import { createPage } from '../../journey/page.mjs';
import { screen, NOW } from './helpers/roadmap-screen.mjs';
import { SAM_AREAS } from './journey-roadmap-kit.test.mjs';
import { checkData } from '../guide/tasks.mjs';

const tick = () => new Promise((r) => setImmediate(r));
// every button under a node that is not inside something hidden
const seen = (node) => (!node || typeof node.tagName !== 'string' || node.hidden ? [] : [...(node.tagName === 'button' ? [node] : []), ...node.childNodes.flatMap(seen)]);
const btn = (node, label) => seen(node).find((b) => b.textContent === label);
const labels = (node) => seen(node).map((b) => b.textContent);
// an answer that can be held back, to see the page while it waits
function held() { let give; const wait = new Promise((r) => { give = r; }); return { ask: () => wait, give }; }

test('linesOf: an answer as its lines, the empty ones dropped', () => {
  assert.deepEqual(linesOf(' one \n\n two\n'), ['one', 'two']);
  assert.deepEqual(linesOf(null), []);
});

test('an offer to pick from: Thinking… while it waits (a second press asks nothing), then her two sentences as buttons', async () => {
  const doc = fakeDocument(), h = held(), used = [];
  let asked = 0;
  const o = drawOffer(doc, { label: 'Suggest two sentences', mode: 'pick', ask: () => { asked += 1; return h.ask(); }, use: (t) => used.push(t) });
  assert.deepEqual(labels(o.node), ['✦ Suggest two sentences']);
  fire(btn(o.node, '✦ Suggest two sentences'), 'click');
  const b = byClass(o.node, 'jr-ai')[0];
  assert.deepEqual([b.textContent, b.getAttribute('aria-disabled'), b.disabled], ['Thinking…', 'true', false], 'it stays a button that can hold focus');
  fire(b, 'click');
  assert.equal(asked, 1);
  h.give('To help people, so that I can pay my way.\n\nTo fix bikes for my street, so that I can save.\nA third she did not ask for.');
  await tick();
  assert.deepEqual(labels(o.node), ['✦ Suggest two sentences', 'To help people, so that I can pay my way.', 'To fix bikes for my street, so that I can save.']);
  assert.equal(b.getAttribute('aria-disabled'), null);
  fire(btn(o.node, 'To fix bikes for my street, so that I can save.'), 'click');
  assert.deepEqual(used, ['To fix bikes for my street, so that I can save.']);
});

test('a draft is offered, never written over what they typed: Use this draft takes it, Keep mine leaves everything as it was', async () => {
  const doc = fakeDocument(), used = [];
  const o = drawOffer(doc, { label: 'Polish my letter', mode: 'draft', ask: async () => 'Dear [employer],\nI would love the [role] job.', use: (t) => used.push(t) });
  fire(btn(o.node, '✦ Polish my letter'), 'click');
  await tick();
  assert.deepEqual(used, [], 'nothing is used until they say so');
  assert.deepEqual(byClass(o.node, 'jr-ai-text').map((p) => p.textContent), ['Dear [employer],', 'I would love the [role] job.']);
  assert.deepEqual(labels(o.node), ['✦ Polish my letter', 'Use this draft', 'Keep mine']);
  // the draft's words are a status that is there from the start, so a screen reader hears them arrive; the buttons are not in it
  assert.equal(byClass(o.node, 'jr-ai-words')[0].getAttribute('role'), 'status');
  assert.equal(byTag(byClass(o.node, 'jr-ai-words')[0], 'button').length, 0);
  fire(btn(o.node, 'Keep mine'), 'click');
  assert.deepEqual([used, labels(o.node)], [[], ['✦ Polish my letter']]);
  assert.equal(doc.activeElement, byClass(o.node, 'jr-ai')[0], 'focus goes back to the button when the draft goes');
  fire(btn(o.node, '✦ Polish my letter'), 'click');
  await tick();
  fire(btn(o.node, 'Use this draft'), 'click');
  assert.deepEqual(used, ['Dear [employer],\nI would love the [role] job.']);
  assert.deepEqual(labels(o.node), ['✦ Polish my letter']);
});

// Found in review (2026-12-04): a draft the page could make nothing of was cleared with nothing changed.
test('a draft the page can take nothing from stays on screen', async () => {
  const doc = fakeDocument();
  const o = drawOffer(doc, { label: 'Draft it for me', mode: 'draft', ask: async () => 'I could not follow the shape.', use: () => false });
  fire(btn(o.node, '✦ Draft it for me'), 'click');
  await tick();
  fire(btn(o.node, 'Use this draft'), 'click');
  assert.deepEqual(byClass(o.node, 'jr-ai-text').map((p) => p.textContent), ['I could not follow the shape.']);
  assert.deepEqual(labels(o.node), ['✦ Draft it for me', 'Use this draft', 'Keep mine']);
});

test('feedback is shown as it comes; a result that is kept is handed on at once', async () => {
  const doc = fakeDocument(), kept = [];
  const shown = drawOffer(doc, { label: 'Get feedback', mode: 'show', ask: async () => 'What worked: clear.\nTry: one example.' });
  fire(btn(shown.node, '✦ Get feedback'), 'click');
  await tick();
  assert.deepEqual(byClass(shown.node, 'jr-ai-text').map((p) => p.textContent), ['What worked: clear.', 'Try: one example.']);
  assert.deepEqual(labels(shown.node), ['✦ Get feedback']);
  const keep = drawOffer(doc, { label: 'Tailor my application', mode: 'keep', ask: async () => 'They ask for: speed.', use: (t) => kept.push(t) });
  fire(btn(keep.node, '✦ Tailor my application'), 'click');
  await tick();
  assert.deepEqual(kept, ['They ask for: speed.']);
  assert.equal(byClass(keep.node, 'jr-ai-text').length, 0, 'the page shows what was kept, not the offer');
});

test('no answer: her line says so, the button is back, and what the page does without AI happens', async () => {
  const doc = fakeDocument();
  let failed = 0;
  for (const ask of [async () => null, async () => { throw new Error('offline'); }, async () => '   ']) {
    const o = drawOffer(doc, { label: 'Get feedback', mode: 'show', ask, failed: () => { failed += 1; } });
    fire(btn(o.node, '✦ Get feedback'), 'click');
    await tick();
    const said = byClass(o.node, 'jr-ai-said')[0];
    assert.deepEqual([said.textContent, said.getAttribute('role')], [AI_FAILED, 'status']);
    assert.deepEqual([labels(o.node), byClass(o.node, 'jr-ai')[0].getAttribute('aria-disabled')], [['✦ Get feedback'], null]);
  }
  assert.equal(failed, 3);
  assert.equal(AI_FAILED, 'The AI guide could not help just now. You can carry on without it.');
});

test('the ai block: it asks for its task with its answers, and what is chosen becomes answers', async () => {
  const doc = fakeDocument(), answers = [], asked = [];
  const block = { kind: 'ai', task: 'purpose_sentences', label: 'Suggest two sentences', offer: 'pick', data: { reasons: ['Money'] }, fill: (t) => [['custom', t], ['useCustom', true]] };
  const d = drawBlock(doc, block, (key, value, at) => answers.push(at === undefined ? [key, value] : [key, value, at]), { ask: async (task, data) => { asked.push([task, data]); return 'To earn, so that I can save.'; } });
  // a newer block (their answers changed) is what is asked with
  d.update({ ...block, data: { reasons: ['Money', 'Helping my family'] } });
  fire(btn(d.node, '✦ Suggest two sentences'), 'click');
  await tick();
  assert.deepEqual(asked, [['purpose_sentences', { reasons: ['Money', 'Helping my family'] }]]);
  fire(btn(d.node, 'To earn, so that I can save.'), 'click');
  assert.deepEqual(answers, [['custom', 'To earn, so that I can save.'], ['useCustom', true]]);
  // with no way to ask (an older page), the button does nothing and breaks nothing
  const bare = drawBlock(doc, block, () => {}, {});
  fire(btn(bare.node, '✦ Suggest two sentences'), 'click');
  await tick();
  assert.equal(byClass(bare.node, 'jr-ai-said')[0].textContent, AI_FAILED);
});

// ---------- where the eight are, and what each sends ----------
const CTX = { name: 'Sam', guide: true, now: NOW, areas: SAM_AREAS };
const stepOf = (def, id) => def.steps.findIndex((s) => s.id === id);
const blocksAt = (def, id, answers, ctx = CTX) => viewStep(def, { step: stepOf(def, id), hist: [], started: true, done: false, doneAt: null, answers }, ctx).blocks;
const aiOf = (blocks) => blocks.filter((b) => b.kind === 'ai');

test('Purpose: "Suggest two sentences" sends her five answers; a sentence picked is theirs, and typing their own takes it back', () => {
  const a = { reasons: ['Helping my family'], top: 'Helping my family', energy: ['Fixing things'], help: ['Older people'], comefor: 'a hand with their phone', doWhat: 'fix things', why: 'I can help my family' };
  const [ai] = aiOf(blocksAt(purpose, 'pp.sentence', a));
  assert.deepEqual([ai.task, ai.label, ai.offer], ['purpose_sentences', 'Suggest two sentences', 'pick']);
  assert.deepEqual(ai.data, { reasons: a.reasons, mostImportant: a.top, energy: a.energy, help: a.help, peopleComeFor: a.comefor });
  assert.equal(checkData(ai.task, JSON.parse(JSON.stringify(ai.data))), true);
  assert.deepEqual(ai.fill('To fix things for older people, so that I can help my family.'), [['custom', 'To fix things for older people, so that I can help my family.'], ['useCustom', true]]);
  const picked = { ...a, custom: 'To fix things for older people, so that I can help my family.', useCustom: true };
  assert.equal(blocksAt(purpose, 'pp.sentence', picked).find((b) => b.kind === 'sentence').text, picked.custom);
  // their own boxes are still there, and a way back to the sentence they built
  const back = blocksAt(purpose, 'pp.sentence', picked).find((b) => b.kind === 'link' && b.key === 'useCustom');
  assert.deepEqual([back.label, back.value], ['Use the sentence I built', false]);
  assert.equal(blocksAt(purpose, 'pp.sentence', a).some((b) => b.kind === 'link' && b.key === 'useCustom'), false);
  assert.equal(aiOf(blocksAt(purpose, 'pp.sentence', a, { ...CTX, guide: false })).length, 0);
});

test('Interview Ready: "Draft it for me" fills Why, What and Where only when chosen; "Turn it into STAR" needs a question and one of their examples', () => {
  const [draft] = aiOf(blocksAt(interview, 'iv.about', { why: 'mine' }));
  assert.deepEqual([draft.task, draft.label, draft.offer], ['about_me', 'Draft it for me', 'draft']);
  assert.deepEqual(Object.keys(draft.data), ['name', 'purpose', 'energy', 'values', 'strengths', 'serExamples', 'roles', 'industries', 'workType']);
  assert.equal(draft.data.name, 'Sam');
  assert.equal(checkData(draft.task, JSON.parse(JSON.stringify(draft.data))), true);
  assert.deepEqual(draft.fill('WHY: I like busy places.\nWHAT: I have served customers.\nWHERE: Now I want cafe work.'), [['why', 'I like busy places.'], ['what', 'I have served customers.'], ['where', 'Now I want cafe work.']]);
  assert.deepEqual(draft.fill('WHAT: only this'), [['what', 'only this']], 'a part it did not give is left as it is');
  assert.deepEqual(draft.fill('no parts at all'), []);
  // as a model may write them: bold labels, another case, a part over two lines, an empty part
  assert.deepEqual(draft.fill('**WHY:** I like busy places.\nThey keep me going.\n**What:** Tills.\nWHERE:\n'), [['why', 'I like busy places. They keep me going.'], ['what', 'Tills.']]);

  const ex = SAM_AREAS.st.ser0ex.trim();
  assert.equal(aiOf(blocksAt(interview, 'iv.shapes', {})).length, 0, 'nothing to turn yet');
  assert.equal(aiOf(blocksAt(interview, 'iv.shapes', { star0q: 'Tell me about a time you worked in a team' })).length, 0);
  const [star] = aiOf(blocksAt(interview, 'iv.shapes', { star0q: 'Tell me about a time you worked in a team', star0s: ex }));
  assert.deepEqual([star.task, star.label, star.offer, star.screen], ['star', 'Turn it into STAR', 'draft', 1]);
  assert.deepEqual(star.data, { question: 'Tell me about a time you worked in a team', skill: SAM_AREAS.st.ser0skill, example: SAM_AREAS.st.ser0ex, result: SAM_AREAS.st.ser0res });
  assert.equal(checkData(star.task, JSON.parse(JSON.stringify(star.data))), true);
  assert.deepEqual(star.fill('S: At the cafe.\nT: Keep the queue moving.\nA: I took orders down the line.\nR: Nobody waited long.'),
    [['star0s', 'At the cafe.'], ['star0t', 'Keep the queue moving.'], ['star0a', 'I took orders down the line.'], ['star0r', 'Nobody waited long.']]);
  assert.deepEqual(star.fill('Situation: At the cafe.\nS:\nT: Keep it moving.'), [['star0s', 'At the cafe.'], ['star0t', 'Keep it moving.']], 'her words for the letters too; an empty part takes nothing from the next line');
});

test('the practice room: "Get feedback" asks the guide about that answer and its shape; with no answer from it, her self-check is there instead', () => {
  const a = { ptype: 'Phone', plevel: 'Gentle', pfresh: true, pans: ['I like fixing things.'] };
  const without = blocksAt(interview, 'iv.practice', a, { ...CTX, guide: false });
  assert.ok(without.some((b) => b.kind === 'link' && b.label === 'Get feedback'), 'as before, with no guide');
  const blocks = blocksAt(interview, 'iv.practice', a);
  const [fb] = aiOf(blocks).filter((b) => b.screen === 0);
  assert.deepEqual([fb.task, fb.label, fb.offer], ['feedback', 'Get feedback', 'show']);
  assert.deepEqual(fb.data, { question: 'Tell me about yourself', answer: 'I like fixing things.', shape: SHAPES[0] });
  assert.equal(checkData(fb.task, fb.data), true);
  assert.deepEqual(fb.failed, ['pfb0', 'failed']);
  // her line for no answer stays on the screen above the self-check (it was gone with the button before)
  const after = blocksAt(interview, 'iv.practice', { ...a, pfb0: 'failed' }).filter((b) => b.screen === 0);
  assert.deepEqual(after.filter((b) => b.kind === 'info' && b.live).map((b) => b.text), [AI_FAILED]);
  assert.ok(after.some((b) => b.kind === 'cards' && b.heading === 'Self-check:'));
  assert.equal(aiOf(after).length, 0);
  assert.equal(blocks.some((b) => b.kind === 'link' && b.screen === 0 && b.label === 'Get feedback'), false, 'one Get feedback, not two');
  // nothing typed yet: there is nothing to give feedback on, so her self-check link is what is there
  assert.equal(aiOf(blocksAt(interview, 'iv.practice', { ...a, pans: [] })).filter((b) => b.screen === 0).length, 0);
  // the self-check, once it is showing, stays
  assert.equal(aiOf(blocksAt(interview, 'iv.practice', { ...a, pfb0: true })).filter((b) => b.screen === 0).length, 0);
});

// ---------- the Roadmap ----------
const AIM = { industries: ['Hospitality and food'], roles: ['Barista'], workType: 'Casual', resume: { suburb: 'Parramatta', name: 'Sam Lee' } };
const SAM = { name: 'Sam', now: NOW, created: 1, areas: SAM_AREAS };
function guided(tab, start, answer = 'A draft.') {
  const asked = [];
  const s = screen(tab, start, SAM, { guide: true, ask: async (task, data) => { asked.push([task, data]); return answer; } });
  return Object.assign(s, { asked });
}

test('the Roadmap shows no ✦ button until the server can answer', () => {
  for (const tab of ['resume', 'linkedin', 'cover']) {
    const s = screen(tab, { ...AIM, linkedin: { has: 'Yes' } }, SAM);
    assert.equal(seen(s.panel()).filter((b) => b.textContent.startsWith('✦')).length, 0, tab);
  }
});

test('the resume: "Improve my summary" offers a draft of the summary and changes it only on Use this draft', async () => {
  const s = guided('resume', AIM, 'A calm, reliable barista with cafe experience, looking for casual work.');
  s.next();   // her second section: the summary
  const before = s.box('Two or three sentences').value;
  s.press('✦ Improve my summary');
  await tick();
  assert.equal(s.asked[0][0], 'resume_summary');
  assert.deepEqual(Object.keys(s.asked[0][1]), ['roles', 'industries', 'workType', 'skills', 'strengths', 'serExamples', 'purpose', 'current']);
  assert.deepEqual([s.asked[0][1].roles, s.asked[0][1].current], [['Barista'], before]);
  assert.equal(checkData('resume_summary', JSON.parse(JSON.stringify(s.asked[0][1]))), true);
  assert.equal(s.box('Two or three sentences').value, before);
  assert.equal((s.answers().resume || {}).summary, undefined);
  s.press('Use this draft');
  assert.equal(s.answers().resume.summary, 'A calm, reliable barista with cafe experience, looking for casual work.');
  assert.equal(s.box('Two or three sentences').value, 'A calm, reliable barista with cafe experience, looking for casual work.');
});

test('LinkedIn and the cover letter: a polished draft is offered; one longer than its box is cut to fit', async () => {
  const li = guided('linkedin', { ...AIM, linkedin: { has: 'Yes' } }, 'I’m a barista who loves a busy morning.');
  const about = li.box('About').value;
  li.press('✦ Polish my About section');
  await tick();
  assert.equal(li.asked[0][0], 'linkedin_about');
  assert.deepEqual(Object.keys(li.asked[0][1]), ['draft', 'roles', 'strengths', 'values']);
  assert.equal(li.asked[0][1].draft, about);
  li.press('Keep mine');
  assert.equal(li.box('About').value, about);
  li.press('✦ Polish my About section');
  await tick();
  li.press('Use this draft');
  assert.equal(li.answers().linkedin.about, 'I’m a barista who loves a busy morning.');

  const cv = guided('cover', AIM, 'x'.repeat(3500));
  cv.press('✦ Polish my letter');
  await tick();
  assert.deepEqual([cv.asked[0][0], Object.keys(cv.asked[0][1])], ['cover_letter', ['letter']]);
  cv.press('Use this draft');
  assert.equal(cv.answers().cover.text.length, 3000);
});

test('a saved job: "Tailor my application" is there once the ad is pasted, and what comes back is kept with the job, to copy', async () => {
  const jobs = [{ id: 'j1', title: 'Barista', employer: 'Corner Cafe', status: 'Saved', dates: { Saved: '2026-11-20' } }];
  const s = guided('tracker', { ...AIM, tracker: jobs }, 'They ask for: speed, a smile, weekends.\nYour summary: A calm barista.');
  fire(byClass(s.panel(), 'jr-rm-stage').find((b) => b.textContent.startsWith('Saved (')), 'click');
  fire(byTag(byClass(s.panel(), 'jr-rm-job')[0], 'button').find((b) => b.textContent === 'Open'), 'click');
  assert.equal(s.button('✦ Tailor my application'), undefined, 'not before there is an ad');
  s.type('Paste the job ad', 'Fast, friendly barista wanted for weekends.');
  s.press('✦ Tailor my application');
  await tick();
  assert.equal(s.asked[0][0], 'tailor');
  assert.deepEqual(Object.keys(s.asked[0][1]), ['jobAd', 'job', 'employer', 'serExamples', 'summary', 'skills']);
  assert.deepEqual([s.asked[0][1].jobAd, s.asked[0][1].job, s.asked[0][1].employer], ['Fast, friendly barista wanted for weekends.', 'Barista', 'Corner Cafe']);
  assert.equal(checkData('tailor', JSON.parse(JSON.stringify(s.asked[0][1]))), true);
  assert.equal(s.answers().tracker[0].tailor, 'They ask for: speed, a smile, weekends.\nYour summary: A calm barista.');
  assert.match(s.text(), /They ask for: speed, a smile, weekends\./);
  assert.equal(byClass(s.panel(), 'jr-pre')[0].textContent, 'They ask for: speed, a smile, weekends.\nYour summary: A calm barista.', 'its lines are kept as lines');
  s.press('Copy');
  assert.deepEqual(s.copied, ['They ask for: speed, a smile, weekends.\nYour summary: A calm barista.']);
});

// Found in review (2026-12-04): the answer was written to the job's place in the list as it was when the sheet was
// drawn, so a job removed while it was thinking sent the result to another job.
test('a tailored result goes to the job it was asked for, wherever that job is by then; if the job has gone, nowhere', async () => {
  const jobs = [{ id: 'a', title: 'Waiter', status: 'Saved', dates: { Saved: '2026-11-20' } }, { id: 'b', title: 'Barista', status: 'Saved', dates: { Saved: '2026-11-21' }, ad: 'Barista wanted.' }, { id: 'c', title: 'Cook', status: 'Saved', dates: { Saved: '2026-11-22' } }];
  for (const gone of [false, true]) {
    const h = held();
    const s = screen('tracker', { ...AIM, tracker: jobs }, SAM, { guide: true, ask: () => h.ask() });
    fire(byClass(s.panel(), 'jr-rm-stage').find((b) => b.textContent.startsWith('Saved (')), 'click');
    fire(byTag(byClass(s.panel(), 'jr-rm-job').find((c) => byTag(c, 'b')[0].textContent === 'Barista'), 'button').find((b) => b.textContent === 'Open'), 'click');
    s.press('✦ Tailor my application');
    s.hub.actions.drop(['tracker'], gone ? 1 : 0);   // the Barista job itself, or the one above it
    h.give('For the barista job.');
    await tick();
    assert.deepEqual(s.answers().tracker.map((j) => [j.id, j.tailor]), gone ? [['a', undefined], ['c', undefined]] : [['b', 'For the barista job.'], ['c', undefined]]);
  }
});

// Found in review (2026-12-04): a job already open when the server said it could answer never got its button.
test('a job that is open when the guide becomes available gets its button', () => {
  const jobs = [{ id: 'b', title: 'Barista', status: 'Saved', dates: { Saved: '2026-11-21' }, ad: 'Barista wanted.' }];
  const s = screen('tracker', { ...AIM, tracker: jobs }, SAM, { ask: async () => 'x' });
  fire(byClass(s.panel(), 'jr-rm-stage').find((b) => b.textContent.startsWith('Saved (')), 'click');
  fire(byTag(byClass(s.panel(), 'jr-rm-job')[0], 'button').find((b) => b.textContent === 'Open'), 'click');
  assert.equal(s.button('✦ Tailor my application'), undefined);
  s.guide = true;
  s.at(s.now);
  assert.ok(s.button('✦ Tailor my application'));
});

// Found in review (2026-12-04): with a tailored result on every job, a full Roadmap passed the size an account takes.
test('a Roadmap as full as it can be, every job with its ad and a tailored result, is still one an account takes', () => {
  const job = (n) => ({ id: 'j' + n, title: 't'.repeat(200), employer: 'e'.repeat(200), link: 'https://example.com/' + 'l'.repeat(1980), status: 'Saved', dates: { Saved: '2026-11-20' }, ad: 'a'.repeat(4000), tailor: 'r'.repeat(4000) });
  const full = { step: 0, hist: [], started: true, done: false, doneAt: null, answers: { tracker: Array.from({ length: 100 }, (_, n) => job(n)) } };
  assert.equal(savable(full, DEFS.rm), true);
});

// ---------- the page ----------
function memory(start = {}) { const data = new Map(Object.entries(start)); return { getItem: (k) => (data.has(k) ? data.get(k) : null), setItem: (k, v) => { data.set(k, String(v)); }, removeItem: (k) => { data.delete(k); } }; }
const AT = stepOf(purpose, 'pp.sentence');
const atSentence = () => { const j = reduce(newJourney(1), { type: 'profile', name: 'Sam', age: '18 to 25' }, DEFS, 2);
  return JSON.stringify({ ...j, areas: { pp: { step: AT, hist: Array.from({ length: AT }, (_, i) => i), started: true, done: false, doneAt: null, answers: { reasons: ['Money'], top: 'Money', doWhat: 'help', why: 'I can save' } } } }); };
function pageWith({ health, reply = { status: 200, json: { text: 'To help, so that I can save.\nTo fix, so that I can learn.' } } }) {
  const doc = fakeDocument(), main = doc.createElement('main'), sent = [];
  const env = { doc, main, storage: memory({ [KEY]: atSentence() }), hash: '#/pp/' + (AT + 1), t: 0,
    getHash: () => env.hash, go(next) { env.hash = next; env.page.render(); }, replace(next) { env.hash = next; }, setTitle() {}, scrollTop() {}, copy: async () => {},
    fetchJson: async (url) => (url === '/api/health' ? health : url === '/api/me' ? { user: { id: 'u1', firstName: 'Sam', ageBand: '18 to 25' } } : url === '/api/journey' ? { areas: {} } : null),
    sendJson: async (method, path, body) => { sent.push([method, path, body]); return path === '/api/guide' ? reply : { status: 200, json: { rev: 1, updatedAt: '2026-12-04T00:00:00.000Z' } }; },
    later: () => {}, now: () => (env.t += 1000) };
  env.page = createPage(env);
  return Object.assign(env, { sent });
}

test('the page: the ✦ button is there once the server says it can answer them; a press posts the task and only its answers', async () => {
  const env = pageWith({ health: { accounts: true, guide: true } });
  await tick(); await tick();
  const ai = btn(env.main, '✦ Suggest two sentences');
  assert.ok(ai, 'offered');
  fire(ai, 'click');
  await tick(); await tick();
  const call = env.sent.find((c) => c[1] === '/api/guide');
  assert.deepEqual([call[0], call[2].task, call[2].data.reasons, call[2].data.mostImportant], ['POST', 'purpose_sentences', ['Money'], 'Money']);
  fire(btn(env.main, 'To fix, so that I can learn.'), 'click');
  const a = env.page.store.get().areas.pp.answers;
  assert.deepEqual([a.custom, a.useCustom], ['To fix, so that I can learn.', true]);
});

test('the page: no button when the server cannot answer them; and a refusal is her line, with nothing changed', async () => {
  const off = pageWith({ health: { accounts: true, guide: false } });
  await tick(); await tick();
  assert.equal(btn(off.main, '✦ Suggest two sentences'), undefined);

  const refused = pageWith({ health: { accounts: true, guide: true }, reply: { status: 429, json: { error: 'guide_limit' } } });
  await tick(); await tick();
  fire(btn(refused.main, '✦ Suggest two sentences'), 'click');
  await tick(); await tick();
  assert.equal(byClass(refused.main, 'jr-ai-said')[0].textContent, AI_FAILED);
  assert.equal(refused.page.store.get().areas.pp.answers.custom, undefined);
});
