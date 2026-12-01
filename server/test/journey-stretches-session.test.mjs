// Stretches as two sessions (plan 6; the sessions design, section 9): "Meet your loudest voice" and "Lead it", behind
// its own yes. Her ten steps are as they were (journey-stretches.test.mjs and its fixtures): this file is how the player
// shows them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newJourney, areaOf, reduce, contextOf, blockScreens } from '../../journey/engine.mjs';
import { stretches } from '../../journey/content/stretches.mjs';
import { purpose } from '../../journey/content/purpose.mjs';
import { VOICES } from '../../journey/content/voices.mjs';
import { DEFS } from '../../journey/areas.mjs';
import { ACTIVITY_NAMES, sessionOf, cardOf, viewScreen } from '../../journey/session.mjs';
import { captionsOf, watchTexts } from '../../journey/clip.mjs';
import { CLIPS } from '../../journey/clips/data.mjs';
import { drawSession } from '../../journey/screens/session.mjs';
import { drawEarned } from '../../journey/screens/earned.mjs';
import { fakeDocument, byTag } from './helpers/fake-dom.mjs';
import { walker } from './helpers/area-walk.mjs';

const W = walker(stretches);
const M = VOICES.MOMENTS;
const YES = 'I’m okay to look at what holds me back';
const sam = () => reduce(newJourney(0), { type: 'profile', name: 'Sam', age: '18 to 25' }, DEFS, 1);
// The Doubter wherever it is one of the thoughts, the Leader everywhere else; and a name for it.
const asSam = (consent = YES) => (v, j, { answer, view }) => {
  const s = v.stepId;
  let out = j;
  if (s === 'sx.consent' && v.screen === 1) return answer(out, 'consent', consent);
  if (s === 'sx.quiz') { M.forEach((m, i) => { out = answer(out, 'q' + i, m.a.db ? 'db' : 'leader'); }); return out; }
  if (s === 'sx.name') return answer(out, 'vname', 'Nervous Ned');
  if (s === 'sx.when' && v.screen === 1) return answer(out, 'when', ['Interviews', 'Phone calls']);
  if (s === 'sx.job') return answer(out, 'job', v.blocks[0].options[0]);
  if (s === 'sx.fear') return answer(out, 'fear', v.blocks[0].options[1]);
  if (s === 'sx.scenes') { const key = 'scene' + v.screen; out = answer(out, key, v.screen === 0 ? 'voice' : 'leader'); assert.ok(view(out).blocks.some((b) => b.kind === 'info')); return out; }
  if (s === 'sx.loud') return answer(out, 'loud', 'Noticeable');
  return out;
};

test('Sam says yes and goes through both sessions screen by screen, ending with his voice, his reply and the C to build', () => {
  const { seen, j } = W.walk(sam(), asSam());
  assert.deepEqual(seen, ['sx.consent/0/watch', 'sx.consent/1/one', 'sx.quiz/0/one', 'sx.voice/0/reveal', 'sx.name/0/build', 'sx.when/0/watch', 'sx.when/1/few',
    'sx.job/0/one', 'sx.fear/0/one', 'sx.reply/0/build', 'sx.scenes/0/one', 'sx.scenes/1/one', 'sx.loud/0/one']);
  assert.equal(areaOf(j, 'sx').done, true);
  assert.deepEqual(stretches.keep(areaOf(j, 'sx').answers).map((k) => k.text), ['Doubter (“Nervous Ned”) says “' + VOICES.V.db.says + '”', VOICES.V.db.reply, 'C to build: Confidence • How loud now: Noticeable']);
});

test('her ten steps are in two sessions, each step in one, in her order', () => {
  assert.deepEqual(stretches.sessions.map((s) => [s.id, s.title, s.minutes, s.leave]), [
    ['meet', 'Meet your loudest voice', 10, 'the name of your loudest voice, and how it has helped you'], ['lead', 'Lead it', 12, 'a kind reply to your voice']]);
  assert.deepEqual(stretches.sessions.flatMap((s) => s.steps), stretches.steps.map((s) => s.id));
  assert.deepEqual([sessionOf(stretches, 'sx.name').part, sessionOf(stretches, 'sx.when').part, sessionOf(stretches, 'sx.loud').parts], [4, 1, 6]);
  assert.deepEqual(cardOf(stretches, areaOf(sam(), 'sx')), { kicker: 'Stretches', title: 'Meet your loudest voice', line: 'About 10 minutes. You’ll leave with the name of your loudest voice, and how it has helped you.', button: 'Start' });
});

test('every block sits on a screen its step declares, every screen names an activity the player draws, and every screen draws', () => {
  const { views } = W.walk(sam(), asSam());
  for (const step of stretches.steps) {
    assert.ok(Array.isArray(step.screens) && step.screens.length, step.id);
    for (const s of step.screens) assert.ok(ACTIVITY_NAMES.includes(s.activity), step.id + ': ' + s.activity);
  }
  for (const v of views) {
    const step = stretches.steps.find((s) => s.id === v.stepId);
    for (const b of v.blocks) for (const n of blockScreens(b)) assert.ok(n < step.screens.length, v.stepId + ': a block on screen ' + n);
    const drawn = drawSession(fakeDocument(), v, { answer() {}, next() {}, back() {}, leave() {} }, { now: () => 0 });
    assert.ok(drawn.node.textContent.length > 0, v.stepId + '/' + v.screen);
  }
});

test('the opening: her first two lines with the clip; her line about the yes and her two answers have the next screen', () => {
  const j = W.begin(sam()), v = W.view(j);
  assert.deepEqual([v.activity, v.opening, v.nextLabel, v.clip, v.session.title], ['watch', true, 'Start', 'sx', 'Meet your loudest voice']);
  assert.deepEqual(v.say, stretches.steps[0].say.slice(0, 2));
  assert.deepEqual(v.blocks, []);
  const q = W.view(W.next(j));
  assert.deepEqual([q.activity, q.say, q.blocks.map((b) => b.options), q.canNext], ['one', [stretches.steps[0].say[2]], [[YES, 'Not now']], false]);
});

test('“Not now” finishes the area kindly: nothing more is asked, and there is no card to keep', () => {
  const { seen, j } = W.walk(sam(), asSam('Not now'));
  assert.deepEqual(seen, ['sx.consent/0/watch', 'sx.consent/1/one']);
  assert.equal(areaOf(j, 'sx').done, true);
  const node = drawEarned(fakeDocument(), stretches, areaOf(j, 'sx'), contextOf(j, 2), { copy() {}, restart() {}, saveImage() {}, next: null, now: () => 0 });
  assert.ok(node.textContent.includes('That’s completely fine.'));
  assert.equal(byTag(node, 'button').some((b) => b.textContent === 'Copy'), false);
});

test('without the yes, every later screen shows only the way back to the question, with none of her lines', () => {
  const j = sam();
  stretches.steps.slice(1).forEach((step, n) => {
    for (let screen = 0; screen < step.screens.length; screen += 1) {
      const v = viewScreen(stretches, { ...areaOf(j, 'sx'), started: true, step: n + 1, screen }, contextOf(j, 2));
      assert.deepEqual([v.say, v.canNext], [[], false], step.id + '/' + screen);
      assert.deepEqual(v.blocks.map((b) => [b.kind, b.jump]), [['link', 'sx.consent']], step.id + '/' + screen + ': the way back, and nothing else');
      assert.equal(v.why, null, step.id + '/' + screen + ': not her why either');
    }
    const first = viewScreen(stretches, { ...areaOf(j, 'sx'), started: true, step: n + 1, screen: 0 }, contextOf(j, 2));
    assert.equal(first.blocks.length, 1, step.id);
    const drawn = drawSession(fakeDocument(), first, { answer() {}, next() {}, back() {}, leave() {} }, { now: () => 0 });
    assert.ok(drawn.node.textContent.includes('This part needs your yes first.'), step.id);
  });
});

test('the second session opens on a screen of its own; her question, with the name they gave the voice, has the next', () => {
  const { j } = W.walk(sam(), asSam(), 'sx.when');
  const v = W.view(j);
  assert.deepEqual([v.activity, v.screen, v.opening, v.nextLabel, v.session.title, v.say, v.blocks, v.canNext], ['watch', 0, true, 'Start', 'Lead it', [], [], true]);
  const q = W.view(W.next(j));
  assert.deepEqual([q.activity, q.say, q.blocks.map((b) => b.key), q.canNext], ['few', ['When does your Nervous Ned speak up most?'], ['when'], false]);
});

test('the loudest voice is shown as what the app noticed: its name, what it says, how it helped and how it holds them back', () => {
  const { views } = W.walk(sam(), asSam());
  const v = views.find((x) => x.stepId === 'sx.voice');
  assert.deepEqual(v.say, ['Your loudest voice is the Doubter.']);
  assert.deepEqual(v.blocks.map((b) => b.id), ['name', 'says', 'helped', 'holds', 'others']);
});

test('see it at work: a scene to a screen; the first cannot be left until it is answered, and her reply to the choice shows under it', () => {
  const { j } = W.walk(sam(), asSam(), 'sx.scenes');
  let v = W.view(j);
  assert.deepEqual([v.screen, v.say, v.blocks.map((b) => b.kind), v.canNext], [0, ['Two quick scenes. Who leads: your voice, or your Leader?'], ['label', 'choice'], false]);
  let out = W.answer(j, 'scene0', 'leader');
  v = W.view(out);
  assert.deepEqual([v.blocks.map((b) => b.kind), v.canNext], [['label', 'choice', 'info'], true]);
  assert.equal(v.blocks[2].text, 'That’s your Leader leading. That’s a Confidence moment.');
  out = W.next(out);
  v = W.view(out);
  assert.deepEqual([v.screen, v.say, v.blocks.map((b) => b.key || b.id), v.canNext, v.last], [1, [], ['scene1', 'scene1'], false, true]);
});

test('the keep card of Stretches is copied or downloaded, never saved as an image; Purpose’s still can be', () => {
  const { j } = W.walk(sam(), asSam());
  const actions = { copy() {}, restart() {}, saveImage() {}, download() {}, next: null, now: () => 0 };
  const labels = (node) => byTag(node, 'button').map((b) => b.textContent);
  assert.deepEqual(labels(drawEarned(fakeDocument(), stretches, areaOf(j, 'sx'), contextOf(j, 2), actions)), ['Copy', 'Download', 'Go through it again']);
  const pp = { step: 0, hist: [], started: true, done: true, doneAt: 1, answers: { sentence: 'To help people.' } };
  assert.ok(labels(drawEarned(fakeDocument(), purpose, pp, contextOf(j, 2), actions)).includes('Save as an image'));
});

test('the clip says her first two lines, every word, and nothing else', () => {
  const c = captionsOf(CLIPS.sx, watchTexts(W.view(W.begin(sam()))));
  assert.equal(c.beats.flatMap((b) => b.spans.map((s) => s.text)).join(' '), stretches.steps[0].say.slice(0, 2).join(' '));
  assert.deepEqual(c.skips, []);
  assert.equal(c.beats.some((b) => b.spans.some((s) => s.theirs)), false);
});
