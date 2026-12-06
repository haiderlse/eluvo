// Interview Ready and Confidence Builder as sessions (plan 8; the sessions design, section 9): her steps as data, in
// her words, shown a screen at a time; and the screen pieces they need (learn cards, bars, the minute, slow breathing,
// the flight and the ladder).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { newJourney, areaOf, reduce } from '../../journey/engine.mjs';
import { interview, aboutText, practiceQuestions, QBANK } from '../../journey/content/interview.mjs';
import { confidence, suggested, rungsOf, proofFrom, LADDERS } from '../../journey/content/confidence.mjs';
import { AREAS, DEFS } from '../../journey/areas.mjs';
import { ACTIVITY_NAMES } from '../../journey/session.mjs';
import { ACTIVITIES } from '../../journey/activities/index.mjs';
import { drawBlock } from '../../journey/kinds.mjs';
import { drawArt } from '../../journey/activities/art.mjs';
import { proofOf, momentsOf } from '../../journey/proof.mjs';
import { fakeDocument, byClass, byTag, fire } from './helpers/fake-dom.mjs';
import { walker } from './helpers/area-walk.mjs';
import { stretches, metVoice } from '../../journey/content/stretches.mjs';

const sam = () => reduce(newJourney(0), { type: 'profile', name: 'Sam', age: '18 to 25' }, DEFS, 1);
const text = (n) => n.textContent;

// ---------- her words ----------
test('every line of hers in the two areas is in her trial, letter for letter; the new lines are the ones listed here', () => {
  const trial = fs.readFileSync(new URL('../../docs/journey/source/trial-1794966428-ef0b.html', import.meta.url), 'utf8');
  const NEW = ['Do all of Interview Ready', 'Which of the three is this asking?', 'It’s asking: ', 'Start the minute', 'About a minute is plenty.', 'Choose a question', 'To remove a rung, clear its box.',
    'your answer to “Tell me about yourself”', 'your answers to the questions that come up most', 'one full practice behind you', 'One question at a time', 'the one situation to work on first', 'a ladder of small steps',
    'Press Finish, then open the practice room. You’ll get practice cards and a self-check for each answer.'];
  const missing = [];
  for (const file of ['interview', 'confidence']) {
    const src = fs.readFileSync(new URL('../../journey/content/' + file + '.mjs', import.meta.url), 'utf8').split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');
    // every quoted string of the file, of some length; a list of hers joined with • is checked item by item
    for (const m of src.matchAll(/'((?:[^'\\\n]|\\.)*)'/g)) if (m[1].length >= 18 && !NEW.includes(m[1]) && !m[1].split(' • ').every((part) => trial.includes(part))) missing.push(file + ': ' + m[1]);
  }
  assert.deepEqual(missing, []);
  assert.ok(trial.includes('Press Finish, then open the practice room. ') && trial.includes('You’ll get practice cards and a self-check for each answer.'), 'her line for when there is no AI, in its two halves');
});

test('both areas are built, in sessions, and every screen names an activity the player has', () => {
  assert.deepEqual(AREAS.filter((a) => a.id === 'iv' || a.id === 'cf').map((a) => a.built), [true, true]);
  assert.equal(DEFS.iv, interview);
  assert.equal(DEFS.cf, confidence);
  for (const def of [interview, confidence]) {
    assert.deepEqual(def.sessions.flatMap((s) => s.steps), def.steps.map((s) => s.id), 'every step is in a session, in her order');
    for (const step of def.steps) for (const sc of step.screens) assert.ok(ACTIVITY_NAMES.includes(sc.activity) && ACTIVITIES[sc.activity], step.id);
  }
  assert.deepEqual(interview.sessions.map((s) => [s.title, s.minutes]), [['Get ready', 15], ['Your answers', 20], ['Practice room', 10]]);
  assert.deepEqual(confidence.sessions.map((s) => [s.title, s.minutes]), [['Where you’re at', 10], ['Your ladder', 15]]);
});

// ---------- Interview Ready ----------
const WHERE = 'Now I’m looking for casual work as a barista, and your cafe is where I’d like to start.';
const candidate = (v, j, { answer }) => {
  const s = v.stepId;
  if (s === 'iv.start' && v.screen === 1) return answer(j, 'feel', 'They make me really nervous');
  if (s === 'iv.asking' && v.screen === 1) return answer(j, 'quiz0', 'Can you do the job?');
  if (s === 'iv.asking' && v.screen === 2) return answer(j, 'quiz1', 'Will you fit in with the team?');
  if (s === 'iv.about' && v.screen === 0) return answer(answer(j, 'what', 'I’ve worked as a canteen volunteer.'), 'where', WHERE);
  if (s === 'iv.about' && v.screen === 1) return answer(j, 'close', 'That’s what brings me here today.');
  if (s === 'iv.whyjob' && v.screen === 1) return answer(j, 'whyKind', 'I want to help people have a good day.');
  if (s === 'iv.shapes' && v.screen === 1) return answer(answer(j, 'star0q', 'Tell me about a time you worked in a team'), 'star0a', 'I took the till so the others could cook.');
  if (s === 'iv.tricky' && v.screen === 0) return answer(j, 'tricky', ['What’s your availability?']);
  if (s === 'iv.tricky') return answer(j, 'trickyAns', 'Weekends and after 3 on weekdays.', v.blocks.find((b) => b.key === 'trickyAns').at);
  if (s === 'iv.myq') return answer(j, 'myq', ['What training do new staff get?']);
  return j;
};

test('Interview Ready: a person goes through the first two sessions screen by screen and ends with their answers', () => {
  const { seen, j } = walker(interview).walk(sam(), candidate, 'iv.room');
  assert.deepEqual(seen, ['iv.start/0/watch', 'iv.start/1/one', 'iv.start/2/few', 'iv.types/0/few', 'iv.asking/0/few', 'iv.asking/1/one', 'iv.asking/2/one',
    'iv.about/0/build', 'iv.about/1/one', 'iv.about/2/few', 'iv.whyjob/0/watch', 'iv.whyjob/1/build', 'iv.shapes/0/few', 'iv.shapes/1/build', 'iv.shapes/2/build', 'iv.shapes/3/build',
    'iv.tricky/0/few', 'iv.tricky/4/build', 'iv.myq/0/few', 'iv.ready/0/few']);
  const a = areaOf(j, 'iv').answers;
  assert.equal(areaOf(j, 'iv').done, false, 'not lit until a first full practice');
  assert.equal(aboutText(a), 'I’m Sam. What I enjoy most is … I’ve worked as a canteen volunteer. ' + WHERE + ' That’s what brings me here today.');
  assert.deepEqual(a.trickyAns, { 'What’s your availability?': 'Weekends and after 3 on weekdays.' });
  assert.match(interview.keep(a)[1].text, /^1 STAR story • Questions to ask: What training do new staff get\?$/);
});

test('Interview Ready: her starting words come from what they said earlier, and are theirs to change', () => {
  const ctx = { name: 'Sam', areas: { pp: { energy: ['Helping people'], sentence: 'To help people have a good day.' }, st: { ser0skill: 'Customer service', ser0ex: 'I kept the queue moving. ', ser0res: 'My manager noticed.' }, rm: { roles: ['Barista'], workType: 'Casual' } } };
  const about = interview.steps.find((s) => s.id === 'iv.about');
  assert.deepEqual(about.enter({}, ctx), { why: 'I’m Sam. What I enjoy most is helping people.', what: 'I’ve got experience in customer service. I kept the queue moving. My manager noticed.', where: 'Now I’m looking for casual work as a barista, and …' });
  assert.deepEqual(about.enter({ why: 'Mine', what: '', where: 'x' }, ctx), {}, 'what they have written is left alone, an emptied box too');
  assert.deepEqual(interview.steps.find((s) => s.id === 'iv.whyjob').enter({}, ctx), { whyKind: 'I want to help people have a good day.', saw: ['iv.whyjob'] });   // and it is marked as seen (6 December 2026)
  const blocks = interview.steps.find((s) => s.id === 'iv.shapes').blocks({}, ctx);
  assert.ok(blocks.some((b) => b.text === '“One of my strengths is customer service. I kept the queue moving. My manager noticed.”'));
  assert.deepEqual(blocks.find((b) => b.kind === 'suggest').options, ['I kept the queue moving.']);
});

test('Interview Ready: really nervous brings her note, their own reply and the way to Confidence Builder; the quiz says which of her three it is', () => {
  const start = interview.steps[0];
  const nervous = start.blocks({ feel: 'They make me really nervous' }, { areas: { sx: { reply: 'Thanks, I’ve got this.' } } });
  assert.equal(nervous.find((b) => b.kind === 'info').text, 'Thanks for telling me. We’ll go slowly, and here’s your reply for your voice: “Thanks, I’ve got this.”');
  assert.deepEqual([nervous.find((b) => b.kind === 'link').href, nervous.find((b) => b.kind === 'link').label], ['#/cf', 'Try the Confidence Builder first']);
  assert.equal(start.blocks({ feel: 'They make me really nervous' }, {}).find((b) => b.kind === 'info').text, 'Thanks for telling me. We’ll go slowly.');
  assert.equal(start.blocks({ feel: 'I’ve never had one' }, {}).some((b) => b.kind === 'link'), false);
  const asking = interview.steps.find((s) => s.id === 'iv.asking');
  const said = (a) => asking.blocks(a).filter((b) => b.kind === 'info').map((b) => b.text);
  assert.deepEqual(said({ quiz0: 'Will you turn up and try hard?', quiz1: 'Can you do the job?' }), ['Yes.', 'It’s asking: Will you fit in with the team?']);
});

test('Interview Ready: the flight follows the answer: take-off, cruise, coming in, landed', () => {
  const look = interview.steps.find((s) => s.id === 'iv.about').screens[0].look;
  assert.deepEqual([{}, { why: 'a' }, { why: 'a', what: 'b' }, { why: 'a', what: 'b', where: 'c' }, { why: 'a', what: 'b', where: 'c', close: 'd' }].map((a) => look(a).at), [0, 1, 2, 3, 4]);
});

// ---------- Confidence Builder ----------
const RATES = [7, 3, 5, 6, 4, 6, 7, 5];
const builder = (v, j, { answer }) => {
  const s = v.stepId;
  let out = j;
  if (s === 'cf.start' && v.screen === 1) return answer(out, 'overall', 4);
  if (s === 'cf.check') { v.blocks.forEach((b, i) => { out = answer(out, 'r', RATES[i], b.at); }); return out; }
  if (s === 'cf.focus') return answer(out, 'focus', 'Phoning an employer');
  if (s === 'cf.way') return answer(out, 'vline', '“It’s all too much.”');
  if (s === 'cf.proof' && v.screen === 1) return answer(answer(out, 'add', 'A presentation', 0), 'thanked', 'Helping at the canteen');
  if (s === 'cf.ladder' && v.screen === 1) return answer(out, 'firstSure', 5);
  if (s === 'cf.nerves') return answer(out, 'tool', 'Slow breathing');
  if (s === 'cf.acts') return answer(out, 'acts', ['Asking one question']);
  return out;
};

test('Confidence Builder: a person goes through both sessions and ends with a ladder for their focus', () => {
  const { seen, j } = walker(confidence).walk(sam(), builder);
  assert.deepEqual(seen, ['cf.start/0/watch', 'cf.start/1/dial', 'cf.check/0/rounds', 'cf.focus/0/one', 'cf.way/0/one', 'cf.proof/0/watch', 'cf.proof/1/build',
    'cf.ladder/0/build', 'cf.ladder/1/dial', 'cf.nerves/0/one', 'cf.acts/0/few', 'cf.people/0/build']);
  const a = areaOf(j, 'cf').answers;
  assert.equal(areaOf(j, 'cf').done, true);
  assert.deepEqual(rungsOf(a), LADDERS['Phoning an employer']);
  assert.deepEqual(a.first, a.r, 'the first check is kept as it was');
  assert.deepEqual(proofFrom(a), ['A presentation', 'Someone thanked me for: Helping at the canteen']);
  assert.ok(proofOf(j).some((p) => p.text === 'A presentation') && proofOf(j).some((p) => p.text === 'Someone thanked me for: Helping at the canteen'), 'both are in the proof file');
  assert.ok(momentsOf(j).some((m) => m.kind === 'C' && m.name === 'Confidence' && m.note === 'Built my confidence ladder for phoning an employer'));
});

test('Confidence Builder: her suggestion is where they feel least sure; the bars run from strongest; the reply is their own when it is their voice', () => {
  const r = Object.fromEntries(confidence.steps[1].blocks.map((b, i) => [b.at, RATES[i]]));
  assert.equal(suggested({ r }), 'Phoning an employer');
  assert.match(confidence.steps[2].say({ r })[0], /I’d suggest phoning an employer, but you choose\.$/);
  const bars = confidence.steps[2].blocks({ r }).find((b) => b.kind === 'bars');
  assert.deepEqual(bars.items.map((x) => x[1]), [7, 7, 6, 6, 5, 5, 4, 3]);
  const way = confidence.steps[3];
  const reply = (ctx) => way.blocks({ vline: '“It’s all too much.”' }, ctx).find((b) => b.kind === 'info');
  assert.deepEqual([reply({}).lead, reply({}).text], ['Reply: ', 'One rung at a time.']);
  assert.equal(reply({ areas: { sx: { voice: 'ov', reply: 'Thanks. One thing first.' } } }).text, '“Thanks. One thing first.”');
  assert.deepEqual(way.blocks({}, {})[0].options[5], ['“I’ll do it next week.”', 'Snooze Button']);
});

test('Confidence Builder: the ladder is hers for the focus, made again when the focus changes, kept when it has not; a low first rung brings her note', () => {
  const ladder = confidence.steps.find((s) => s.id === 'cf.ladder');
  const made = ladder.enter({ focus: 'Interviews' });
  assert.deepEqual([made.rung, made.rungFor, made.rungs], [LADDERS.Interviews, 'Interviews', 5]);
  assert.deepEqual(ladder.enter({ focus: 'Interviews', rungFor: 'Interviews', rung: ['Mine'] }), {});
  assert.equal(ladder.enter({ focus: 'Trial shifts', rungFor: 'Interviews', rung: ['Mine'] }).rung.length, 4);
  const labels = (a) => ladder.blocks(a).filter((b) => b.kind === 'text').map((b) => b.label);
  assert.deepEqual(labels({ ...made }), ['Rung 1', 'Rung 2', 'Rung 3', 'Rung 4', 'Rung 5']);
  assert.deepEqual(ladder.blocks({ ...made }).find((b) => b.kind === 'link'), { kind: 'link', key: 'rungs', value: 6, label: 'Add a rung' });
  assert.equal(ladder.blocks({ ...made, rungs: 6 }).some((b) => b.kind === 'link'), false, 'six at most');
  assert.equal(ladder.blocks({ ...made, firstSure: 6 }).filter((b) => b.kind === 'info').length, 1);
  assert.equal(ladder.blocks({ ...made, firstSure: 7 }).filter((b) => b.kind === 'info').length, 0);
  assert.equal(ladder.complete({ rung: ['One', ' ', 'Three'], firstSure: 8 }), true);
  assert.equal(ladder.complete({ rung: ['One'], firstSure: 8 }), false);
});

// ---------- the screen pieces ----------
const draw = (block, hooks = {}) => { const doc = fakeDocument(), sent = []; const d = drawBlock(doc, block, (...args) => sent.push(args), hooks); return { ...d, doc, sent }; };

test('cards: her heading, then a card for each thing, with its smaller line', () => {
  const d = draw({ kind: 'cards', heading: 'Three tests for a good answer', items: [{ title: '1. It’s true and it’s yours. ', text: 'Your own example, in your own words.' }, { title: 'Phone', text: 'A short call.', more: [['One tip', 'Find a quiet spot.']] }, { text: 'A story.' }] });
  assert.equal(byClass(d.node, 'jr-q')[0].textContent, 'Three tests for a good answer');
  assert.deepEqual(byClass(d.node, 'jr-learn').map(text), ['1. It’s true and it’s yours. Your own example, in your own words.', 'PhoneA short call.One tip: Find a quiet spot.', 'A story.']);
  assert.equal(byTag(d.node, 'b')[0].textContent, '1. It’s true and it’s yours. ');
});

test('bars: each thing with its number and a bar as long as the number', () => {
  const d = draw({ kind: 'bars', most: 10, items: [['Interviews', 7], ['Phoning an employer', 3], ['<b>x</b>', 0]] });
  assert.deepEqual(byClass(d.node, 'jr-bar').map(text), ['Interviews7', 'Phoning an employer3', '<b>x</b>0']);
  assert.deepEqual(byClass(d.node, 'jr-bar-fill').map((n) => n.className), ['jr-bar-fill jr-w7', 'jr-bar-fill jr-w3', 'jr-bar-fill jr-w0']);
  d.update({ kind: 'bars', most: 10, items: [['Interviews', 9]] });
  assert.deepEqual(byClass(d.node, 'jr-bar').map(text), ['Interviews9']);
});

function ticker() { let fn = null, stopped = 0; return { every: (f) => { fn = f; return () => { fn = null; stopped += 1; }; }, tick(n = 1) { for (let i = 0; i < n && fn; i += 1) fn(); }, running: () => Boolean(fn), stopped: () => stopped }; }

test('timer: the minute counts up from Start, says so in its button, and stops by itself', () => {
  const t = ticker();
  const d = draw({ kind: 'timer', start: 'Start the minute', stop: 'Stop', note: 'About a minute is plenty.' }, { every: t.every });
  const b = byTag(d.node, 'button')[0], time = byClass(d.node, 'jr-timer-time')[0];
  assert.deepEqual([b.textContent, time.textContent, t.running()], ['Start the minute', '0:00', false]);
  assert.match(text(d.node), /About a minute is plenty\./);
  fire(b, 'click'); t.tick(65);
  assert.deepEqual([b.textContent, time.textContent], ['Stop', '1:05']);
  fire(b, 'click');
  assert.deepEqual([b.textContent, time.textContent, t.running()], ['Start the minute', '1:05', false]);
  fire(b, 'click');
  assert.equal(time.textContent, '0:00', 'a new minute starts from nothing');
  t.tick(200);
  assert.deepEqual([time.textContent, t.running(), b.textContent], ['1:30', false, 'Start the minute']);
});

test('breath: in for four, out for six, three times, in her words, then it rests', () => {
  const t = ticker();
  const d = draw({ kind: 'breath', start: 'Try slow breathing', stop: 'Stop', rest: 'Breathe', into: 'In… ', out: 'Out… ' }, { every: t.every });
  const b = byTag(d.node, 'button')[0], ring = byClass(d.node, 'jr-breath')[0];
  assert.deepEqual([ring.textContent, b.textContent], ['Breathe', 'Try slow breathing']);
  fire(b, 'click');
  const seen = [ring.textContent];
  for (let i = 0; i < 9; i += 1) { t.tick(); seen.push(ring.textContent); }
  assert.deepEqual(seen, ['In… 1', 'In… 2', 'In… 3', 'In… 4', 'Out… 1', 'Out… 2', 'Out… 3', 'Out… 4', 'Out… 5', 'Out… 6']);
  assert.equal(b.textContent, 'Stop');
  t.tick(40);
  assert.deepEqual([ring.textContent, b.textContent, t.running()], ['Breathe', 'Try slow breathing', false]);
});

test('link: a way to another area is a real link; scale: a row of the check has its name and what it means', () => {
  const l = draw({ kind: 'link', href: '#/cf', label: 'Try the Confidence Builder first' });
  assert.deepEqual(byTag(l.node, 'a').map((a) => [a.textContent, a.getAttribute('href')]), [['Try the Confidence Builder first', '#/cf']]);
  const s = draw({ kind: 'scale', key: 'r', at: 'Interviews', heading: 'Interviews', note: 'Answering questions face to face, by phone or on video' });
  assert.match(text(s.node), /^InterviewsAnswering questions face to face, by phone or on video/);
  fire(byTag(s.node, 'button')[6], 'click');
  assert.deepEqual(s.sent, [['r', 7, 'Interviews']]);
});

test('rounds: her eight situations come one at a time, each with its 1 to 10', () => {
  const doc = fakeDocument();
  let t = 0, view = null, act = null;
  const make = (r) => ({ activity: 'rounds', look: null, blocks: confidence.steps[1].blocks.map((b) => ({ ...b, value: r[b.at] })) });
  const kept = {};
  const io = { hooks: {}, now: () => (t += 1000), leave() {}, answer: (key, value, where) => { kept[where] = value; view = make(kept); act.update(view); } };
  view = make(kept);
  act = ACTIVITIES.rounds.draw(doc, view, io);
  const shownText = () => text(act.node);
  assert.ok(shownText().includes('Applying online') && !shownText().includes('Phoning an employer'));
  assert.ok(shownText().includes('1 of 8'));
  fire(byClass(act.node, 'jr-num')[6], 'click');
  assert.equal(kept['Applying online'], 7);
  assert.ok(text(act.node).includes('Phoning an employer') && text(act.node).includes('2 of 8'));
});

test('the drawings: the flight says how far it has come; the ladder has a rung for each of theirs', () => {
  const doc = fakeDocument();
  const plane = drawArt(doc, { art: 'plane', at: 1 });
  assert.equal(plane.node.getAttribute('data-at'), '1');
  plane.update({ art: 'plane', at: 4 });
  assert.equal(plane.node.getAttribute('data-at'), '4');
  assert.equal(plane.node.getAttribute('aria-hidden'), 'true');
  const ladder = drawArt(doc, { art: 'ladder', rungs: 5 });
  assert.equal(byClass(ladder.node, 'jr-ladder-rung').length, 5);
  ladder.update({ art: 'ladder', rungs: 3 });
  assert.equal(byClass(ladder.node, 'jr-ladder-rung').length, 3);
});

// ---------- the practice room: Interview Ready's third session ----------
const practiser = (level) => (v, j, tools) => {
  const s = v.stepId;
  if (s === 'iv.room' && v.screen === 1) return tools.answer(tools.answer(j, 'ptype', 'Phone'), 'plevel', level);
  if (s === 'iv.practice' && v.screen === 0) return tools.answer(tools.answer(j, 'pans', 'I said my three points.', 0), 'pfb0', true);
  if (s === 'iv.after') return tools.answer(j, 'pconf', 7);
  return candidate(v, j, tools);
};

test('the practice room is the third session: Interview Ready is done, and so lit, only after a first full practice', () => {
  assert.deepEqual(interview.sessions.map((s) => s.title), ['Get ready', 'Your answers', 'Practice room']);
  const W = walker(interview);
  const before = W.walk(sam(), practiser('Gentle'), 'iv.room');
  assert.equal(areaOf(before.j, 'iv').done, false, 'her answers are ready, and the area is not lit yet');
  const { seen, j } = W.walk(sam(), practiser('Gentle'));
  assert.deepEqual(seen.slice(-7), ['iv.ready/0/few', 'iv.room/0/watch', 'iv.room/1/one', 'iv.practice/0/few', 'iv.practice/1/few', 'iv.practice/2/few', 'iv.practice/3/few'].concat(['iv.after/0/dial']).slice(-7));
  const a = areaOf(j, 'iv').answers;
  assert.deepEqual([areaOf(j, 'iv').done, a.practices, a.pconf], [true, 1, 7]);
  assert.ok(proofOf(j).some((p) => p.text === 'Did a gentle practice interview'));
});

test('practice room: every practice starts with “Tell me about yourself” and ends with their questions; the level sets what comes between', () => {
  const qs = (level, extra = {}, ctx = {}) => practiceQuestions({ plevel: level, ...extra }, ctx);
  assert.deepEqual(qs('Gentle'), ['Tell me about yourself', 'Why do you want this job?', 'What are your strengths?', 'Do you have any questions for us?']);
  assert.deepEqual(qs('Gentle', {}, { areas: { rm: { industries: ['Hospitality and food'] } } })[2], 'How would you handle a busy rush?');
  assert.equal(qs('Real').length, 5);
  assert.ok(qs('Real')[2].startsWith('Tell me about a time'));
  assert.equal(qs('Challenge').length, 7);
  assert.ok(QBANK.tricky.includes(qs('Challenge')[4]) && new Set(qs('Challenge')).size === 7, 'a tricky one, and no question twice');
  assert.notDeepEqual(qs('Real', { practices: 1 }), qs('Real'), 'another practice asks other questions');
});

test('practice room: a question to a screen, with its shape, a peek at their prepared answer on the first, and her self-check after “Get feedback”', () => {
  const step = interview.steps.find((s) => s.id === 'iv.practice');
  const a = { plevel: 'Gentle', ptype: 'Phone', why: 'I’m Sam.', what: 'x', where: 'y', close: 'z', pfb0: true };
  const on = (n) => step.blocks(a, {}).filter((b) => [].concat(b.screen ?? 0).includes(n));
  assert.deepEqual(on(0).filter((b) => b.kind === 'label').map((b) => b.text), ['Tell me about yourself', 'Question 1 of 4 • Phone • Gentle', 'Shape: Why, What, Where, then land the plane']);
  assert.deepEqual(on(0).find((b) => b.kind === 'details'), { kind: 'details', screen: 0, summary: 'Peek at your prepared answer', text: 'I’m Sam. x y z' });
  assert.equal(on(0).find((b) => b.kind === 'text').label, 'Your answer (type it, or say it out loud and jot the key points)');
  assert.deepEqual(on(0).find((b) => b.kind === 'cards').items.map((i) => i.text), ['Did it follow the shape (Why, What, Where, then land the plane)?', 'Was it about a minute?', 'Did you land the plane with a clear closing line?', 'Does it sound like you?']);
  assert.equal(on(0).some((b) => b.kind === 'link'), false, 'asked for already');
  assert.deepEqual(on(1).find((b) => b.kind === 'link'), { kind: 'link', screen: 1, key: 'pfb1', value: true, label: 'Get feedback' });
  assert.equal(on(1).some((b) => b.kind === 'details' || b.kind === 'cards'), false);
  assert.equal(on(2).filter((b) => b.kind === 'label')[2].text, 'Shape: SER: Skill, Example, Result');
  assert.equal(on(3).filter((b) => b.kind === 'label')[2].text, 'Shape: Ask one or two of your questions');
  assert.equal(on(4).length, 0, 'no fifth question at Gentle');
});

test('practice room: practising again starts clean, and the count goes up', () => {
  const room = interview.steps.find((s) => s.id === 'iv.room'), after = interview.steps.find((s) => s.id === 'iv.after');
  const first = room.enter({});
  assert.deepEqual([first.pfresh, first.pans], [true, []]);
  assert.deepEqual(room.enter({ pfresh: true, pans: ['typed'] }), {}, 'coming back to the choice mid-practice keeps what they typed');
  assert.deepEqual(after.leave({ pfresh: true, practices: 1 }), { pfresh: false, practices: 2 });
  const again = room.enter({ pfresh: false, pans: ['old'], pfb0: true, pconf: 7, ploud: 'Loud' });
  assert.deepEqual([again.pans, again.pfb0, again.pconf, again.ploud, again.pfresh], [[], null, null, null, true]);
  assert.deepEqual(interview.again, { label: 'Practise again', step: 'iv.room' });
  const sx = { consent: stretches.steps[0].blocks.find((b) => b.key === 'consent')?.options?.[0], agree: 'Yes', voice: 'ov', vname: 'Flo' };
  assert.equal(after.blocks({}, { areas: { sx } }).some((b) => /^How loud was your /.test(b.text || '')), Boolean(metVoice(sx)), 'asked only of someone who met their voice');
  assert.equal(after.blocks({}, {}).some((b) => /^How loud/.test(b.text || '')), false);
});

// ---------- found in review of plan 8 (2026-12-03) ----------
import { speechOf, viewScreen } from '../../journey/session.mjs';
import { contextOf } from '../../journey/engine.mjs';

test('“Read this to me” reads her cards, the bars and the situation being rated', () => {
  const j = reduce(reduce(sam(), { type: 'start', area: 'iv' }, DEFS, 2), { type: 'goto', area: 'iv', step: 0, screen: 2 }, DEFS, 2);
  const types = { title: 'Types of interview', say: [], blocks: interview.steps[1].blocks };
  assert.match(speechOf(types), /Phone\nA short call, often to check you’re interested and available\.\nOne tip: Find a quiet spot and have your resume in front of you\./);
  assert.match(speechOf({ title: 'x', say: [], blocks: interview.steps[0].blocks({}, {}) }), /Three tests for a good answer\n1\. It’s true and it’s yours\. Your own example, in your own words\./);
  assert.match(speechOf({ title: 'x', say: [], blocks: [{ kind: 'bars', items: [['Interviews', 7]] }, { kind: 'scale', key: 'r', at: 'Trial shifts', heading: 'Trial shifts', note: 'Working while being watched' }] }), /Interviews: 7\nTrial shifts\nWorking while being watched/);
  assert.ok(j);
});

test('a row of the confidence check is named for a screen reader by its situation', () => {
  const s = draw({ kind: 'scale', key: 'r', at: 'Interviews', heading: 'Interviews', note: 'x' });
  assert.equal(s.node.childNodes.find((n) => n.getAttribute && n.getAttribute('role') === 'group').getAttribute('aria-label'), 'Interviews: from 1 (Not at all) to 10 (Very)');
  const plain = draw({ kind: 'scale', key: 'overall' });
  assert.equal(plain.node.childNodes.find((n) => n.getAttribute && n.getAttribute('role') === 'group').getAttribute('aria-label'), 'From 1 (Not at all) to 10 (Very)');
});

test('practice room: every level asks its full number of questions at every practice, with none twice', () => {
  for (let n = 0; n < 24; n += 1) {
    for (const [level, count] of [['Gentle', 4], ['Real', 5], ['Challenge', 7]]) {
      const qs = practiceQuestions({ plevel: level, practices: n }, {});
      assert.deepEqual([qs.length, new Set(qs).size], [count, count], level + ' at practice ' + n + ': ' + qs.join(' | '));
    }
  }
});

test('practice room: Practise again, all the way through the engine: the area stays done, the practice is clean and the count reaches two', () => {
  const W = walker(interview);
  let { j } = W.walk(sam(), practiser('Gentle'));
  const room = interview.steps.findIndex((s) => s.id === 'iv.room');
  j = reduce(j, { type: 'goto', area: 'iv', step: room }, DEFS, 3);
  assert.deepEqual([areaOf(j, 'iv').done, areaOf(j, 'iv').answers.pans, areaOf(j, 'iv').answers.pfb0], [true, [], null]);
  for (let i = 0; i < 12 && W.view(j).stepId !== 'iv.after'; i += 1) j = W.next(practiser('Real')(W.view(j), j, W));
  j = W.next(j);
  assert.deepEqual([areaOf(j, 'iv').answers.practices, areaOf(j, 'iv').done], [2, true]);
  // opened by its own address after that (the phone's Forward), the question step starts clean too
  const direct = reduce(j, { type: 'goto', area: 'iv', step: room + 1 }, DEFS, 4);
  assert.deepEqual([areaOf(direct, 'iv').answers.pans, areaOf(direct, 'iv').answers.pfresh], [[], true]);
});

test('Confidence Builder: another focus asks again how sure they are of its first rung; a fourth idea does not replace their third thing', () => {
  const ladder = confidence.steps.find((s) => s.id === 'cf.ladder');
  assert.equal(ladder.enter({ focus: 'Trial shifts', rungFor: 'Interviews', rung: ['Mine'], firstSure: 9 }).firstSure, null);
  const proof = confidence.steps.find((s) => s.id === 'cf.proof');
  assert.equal(proof.blocks({ add: ['a', 'b', 'c'] }).some((b) => b.kind === 'suggest'), false);
  assert.equal(proof.blocks({ add: ['a', '', 'c'] }).find((b) => b.kind === 'suggest').at, 1);
});

test('Interview Ready: “why this kind of work” starts from their purpose without saying “I want to” twice', () => {
  const enter = interview.steps.find((s) => s.id === 'iv.whyjob').enter;
  const from = (sentence) => enter({}, { areas: { pp: { sentence } } }).whyKind;
  assert.equal(from('To earn my own money.'), 'I want to earn my own money.');
  assert.equal(from('I want to save for a car.'), 'I want to save for a car.');
  assert.equal(from('Save for a car'), 'I want to save for a car.');
});

test('the timer and the breathing stop when their screen has gone', () => {
  for (const block of [{ kind: 'timer', start: 'Start', stop: 'Stop' }, { kind: 'breath', start: 'Go', stop: 'Stop', rest: 'Breathe', into: 'In ', out: 'Out ' }]) {
    const t = ticker(), d = draw(block, { every: t.every });
    fire(byTag(d.node, 'button')[0], 'click');
    t.tick(2);
    d.node.isConnected = false;   // the page drew another screen
    t.tick(1);
    assert.equal(t.running(), false, block.kind);
  }
});

// ---------- the opening clips (the sessions design, section 13) ----------
test('each of the five session openings has its clip, and the clip says her lines there, every word, and nothing else', async () => {
  const { captionsOf, watchTexts } = await import('../../journey/clip.mjs');
  const { CLIPS } = await import('../../journey/clips/data.mjs');
  const I = walker(interview), C = walker(confidence);
  const openings = [
    ['iv', I.view(I.begin(sam())), 'Get ready'],
    ['iw', I.view(I.walk(sam(), candidate, 'iv.whyjob').j), 'Your answers'],
    ['ir', I.view(I.walk(sam(), practiser('Gentle'), 'iv.room').j), 'Practice room'],
    ['cf', C.view(C.begin(sam())), 'Where you’re at'],
    ['cp', C.view(C.walk(sam(), builder, 'cf.proof').j), 'Your ladder'],
  ];
  for (const [id, v, title] of openings) {
    assert.deepEqual([v.activity, v.opening, v.clip, v.session.title], ['watch', true, id, title]);
    const c = captionsOf(CLIPS[id], watchTexts(v));
    assert.ok(c, id + ': the clip fits the lines on its screen');
    assert.equal(c.beats.flatMap((b) => b.spans.map((s) => s.text)).join(' '), watchTexts(v).join(' '), id);
    assert.deepEqual([c.skips, c.says], [[], []], id + ': nothing of the person’s own is in these lines');
    assert.ok(CLIPS[id].seconds > 5 && CLIPS[id].seconds < 40, id);
    assert.ok(fs.statSync(new URL('../../' + CLIPS[id].src, import.meta.url)).size < 2_000_000, id + ': under 2 MB');
  }
});
