// Watch with a clip (plan 5): the guide's words as sound, lighting up as they are said, with her lines under "Read it
// instead"; and the drawings a screen's look names (journey/activities/art.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeDocument, byClass, byTag, fire } from './helpers/fake-dom.mjs';
import { ACTIVITIES } from '../../journey/activities/index.mjs';
import { drawArt } from '../../journey/activities/art.mjs';
import { drawSession } from '../../journey/screens/session.mjs';
import { begun, view, sessionWalk, SAM } from './helpers/session-walk.mjs';

const text = (n) => n.textContent;
// A sound as the page hands one over: nothing is fetched until play().
function fakeAudio() {
  const a = { src: null, currentTime: 0, plays: 0, pauses: 0, listeners: {},
    play() { a.plays += 1; return Promise.resolve(); }, pause() { a.pauses += 1; },
    addEventListener(type, fn) { (a.listeners[type] ??= []).push(fn); },
    emit(type) { for (const fn of a.listeners[type] ?? []) fn(); } };
  return a;
}
const CLIP = { src: 'journey/clips/zz.mp3', seconds: 9.4, parts: [
  { line: 0, text: 'Hello there.', times: [[0.5, 0.9], [0.9, 1.4]] },
  { line: 1, text: 'It leads to your why', times: [[2, 2.2], [2.2, 2.4], [2.4, 2.6], [2.6, 2.8], [2.8, 3]], own: true },
  { line: 2, text: 'The end.', times: [[7, 7.4], [7.4, 8]] },
] };
const made = (why) => ({ areaTitle: 'Made up', title: 'First', stepId: 'zz.a', screen: 0, activity: 'watch', clip: 'zz', look: null,
  say: ['Hello there.', 'It leads to your why' + (why ? ': “' + why + '”' : '') + '.', 'The end.'], blocks: [],
  session: { title: 'Part one', minutes: 5, leave: 'a thing', holds: ['First'], part: 1, parts: 1 } });
function draw(v, { sound = true, clips = { zz: CLIP } } = {}) {
  const doc = fakeDocument(), audio = fakeAudio(), frames = [], calls = [];
  const hooks = { clips, hush: () => calls.push('hush'),
    ...(sound ? { audio: (src) => { audio.src = src; return audio; }, frame: (fn) => { frames.push(fn); return () => { frames.splice(frames.indexOf(fn), 1); }; } } : {}) };
  const act = ACTIVITIES.watch.draw(doc, v, { answer() {}, leave() {}, hooks, now: () => 99999 });
  const at = (t) => { audio.currentTime = t; for (const fn of [...frames]) fn(); };
  const play = () => byClass(act.node, 'jr-clip-play')[0];
  const said = () => byClass(act.node, 'jr-said').map(text);
  return { doc, act, node: act.node, audio, frames, calls, at, play, said };
}

test('with a clip: a stage with Play and its length; her lines wait under Read it instead; nothing is fetched yet', () => {
  const d = draw(made('To help'));
  assert.equal(byClass(d.node, 'jr-clip').length, 1);
  assert.equal(text(d.play()), 'Play');
  assert.deepEqual(byClass(d.node, 'jr-clip-length').map(text), ['9 seconds']);
  assert.equal(d.audio.src, null, 'the sound is asked for only when Play is tapped');
  const read = byTag(d.node, 'details')[0];
  assert.equal(text(byTag(read, 'summary')[0]), 'Read it instead');
  assert.deepEqual(byTag(byClass(read, 'jr-guidecard')[0], 'p').map(text), ['Eluvo guide', 'Hello there.', 'It leads to your why: “To help”.', 'The end.']);
  assert.equal(byClass(d.node, 'jr-clip-words')[0].getAttribute('aria-hidden'), 'true', 'the voice says them: a screen reader is not told twice');
  assert.deepEqual(byClass(d.node, 'jr-clip-words')[0].children.map(text), ['Hello', 'there.'], 'the first sentence waits, unlit');
  assert.deepEqual(d.said(), []);
});

test('Play fetches and plays, stops any reading aloud, and the button says Pause; Pause pauses', () => {
  const d = draw(made('To help'));
  fire(d.play(), 'click');
  assert.deepEqual([d.audio.src, d.audio.plays, text(d.play()), d.calls], ['journey/clips/zz.mp3', 1, 'Pause', ['hush']]);
  assert.equal(d.frames.length, 1);
  fire(d.play(), 'click');
  assert.deepEqual([d.audio.pauses, text(d.play()), d.frames.length], [1, 'Play', 0]);
  fire(d.play(), 'click');
  assert.deepEqual([d.audio.plays, text(d.play())], [2, 'Pause']);
});

test('the words light up as they are said, a sentence at a time, and their own words show highlighted in the pause', () => {
  const d = draw(made('To help'));
  fire(d.play(), 'click');
  d.at(0.6);
  assert.deepEqual(d.said(), ['Hello']);
  d.at(1);
  assert.deepEqual(d.said(), ['Hello', 'there.']);
  d.at(2.5);
  assert.deepEqual(byClass(d.node, 'jr-clip-words')[0].children.map(text), ['It', 'leads', 'to', 'your', 'why', ': “', 'To help', '”.']);
  assert.equal(text(byClass(d.node, 'jr-clip-words')[0]), 'It leads to your why: “To help”.', 'spaced as her line is, so a line breaks between words');
  assert.deepEqual(d.said(), ['It', 'leads', 'to']);
  assert.equal(byClass(d.node, 'jr-clip')[0].getAttribute('data-own'), null);
  d.at(4);
  assert.deepEqual(byClass(d.node, 'jr-mark').map(text), ['To help']);
  assert.equal(byClass(d.node, 'jr-clip')[0].getAttribute('data-own'), '1');
  assert.equal(byClass(d.node, 'jr-clip')[0].getAttribute('data-beat'), '1');
  d.at(7.2);
  assert.deepEqual(d.said(), ['The']);
  assert.equal(byClass(d.node, 'jr-clip')[0].getAttribute('data-own'), null);
});

test('with no words of their own, the pause kept for them is passed over', () => {
  const d = draw(made(''));
  fire(d.play(), 'click');
  d.at(4);
  assert.ok(d.audio.currentTime > 6.5 && d.audio.currentTime < 7, 'moved on to ' + d.audio.currentTime);
});

test('at its end the button says Play again, and that starts from the top', () => {
  const d = draw(made('To help'));
  fire(d.play(), 'click');
  d.at(9);
  d.audio.emit('ended');
  assert.deepEqual([text(d.play()), d.frames.length], ['Play again', 0]);
  fire(d.play(), 'click');
  assert.deepEqual([d.audio.currentTime, d.audio.plays, text(d.play())], [0, 2, 'Pause']);
});

test('a sound that cannot be fetched: the stage goes, her lines open, and a line says so', () => {
  const d = draw(made('To help'));
  fire(d.play(), 'click');
  d.audio.emit('error');
  assert.equal(byClass(d.node, 'jr-clip')[0].hidden, true);
  assert.equal(byTag(d.node, 'details')[0].hasAttribute('open'), true);
  assert.deepEqual(byClass(d.node, 'jr-hint').map(text), ['The sound couldn’t be played. Here are the words.']);
  assert.equal(d.frames.length, 0);
});

// Found in review (2026-12-01): on a slow connection Pause can be tapped before the sound has loaded; the browser then
// refuses the play that was under way (AbortError), which is not a sound that cannot be played.
test('Pause tapped before the sound has loaded is a pause, not a failure; a play the phone refuses shows her lines', async () => {
  const d = draw(made('To help'));
  d.audio.play = () => { d.audio.plays += 1; return Promise.reject(Object.assign(new Error('interrupted'), { name: 'AbortError' })); };
  fire(d.play(), 'click');
  fire(d.play(), 'click');
  await new Promise((r) => setImmediate(r));
  assert.equal(byClass(d.node, 'jr-clip')[0].hidden, false);
  assert.equal(text(d.play()), 'Play');
  d.audio.play = () => Promise.reject(Object.assign(new Error('no'), { name: 'NotAllowedError' }));
  fire(d.play(), 'click');
  await new Promise((r) => setImmediate(r));
  assert.equal(byClass(d.node, 'jr-clip')[0].hidden, true);
});

test('when the stage goes while its button has focus, focus moves to Read it instead', () => {
  const d = draw(made('To help'));
  fire(d.play(), 'click');
  d.play().focus();
  d.audio.emit('error');
  assert.equal(d.doc.activeElement, byTag(d.node, 'summary')[0]);
});

test('hush stops the sound; a newer view keeps the stage and brings the lines up to date', () => {
  const d = draw(made('To help'));
  d.act.hush();
  assert.equal(d.audio.pauses, 0, 'nothing to stop before Play');
  fire(d.play(), 'click');
  d.act.hush();
  assert.deepEqual([d.audio.pauses, text(d.play()), d.frames.length], [1, 'Play', 0]);
  d.act.update(made('To fix things'));
  assert.ok(byTag(d.node, 'p').some((p) => text(p) === 'It leads to your why: “To fix things”.'));
});

test('no clip is offered when the phone cannot play one, when the screen names none, or when her lines no longer fit the recording', () => {
  const plain = (d) => { assert.equal(byClass(d.node, 'jr-clip').length, 0); assert.equal(byTag(d.node, 'details').length, 0); assert.equal(byClass(d.node, 'jr-guidecard').length, 1); assert.equal(d.act.hush(), undefined); };
  plain(draw(made('x'), { sound: false }));
  plain(draw({ ...made('x'), clip: null }));
  plain(draw({ ...made('x'), clip: 'other' }));
  plain(draw({ ...made('x'), say: ['Hello you.', 'It leads to your why.', 'The end.'] }));
});

test('her labels and notes on a Watch screen are drawn with the guide’s words', () => {
  const v = { ...made('x'), clip: null, blocks: [{ kind: 'label', small: true, text: 'Three tests' }, { kind: 'info', id: 't0', lead: '1. Live it. ', text: 'You act on it.' }] };
  const d = draw(v);
  const card = byClass(d.node, 'jr-guidecard')[0];
  assert.deepEqual(byClass(card, 'jr-small').map(text), ['Three tests']);
  assert.deepEqual(byClass(card, 'jr-note').map(text), ['1. Live it. You act on it.']);
});

test('the Purpose opening has its clip, and the app’s own table of clips is used when a test gives none', () => {
  const doc = fakeDocument();
  const act = ACTIVITIES.watch.draw(doc, view(begun()), { answer() {}, leave() {}, hooks: { audio: () => fakeAudio(), frame: () => () => {} }, now: () => 1 });
  assert.deepEqual(byClass(act.node, 'jr-clip-length').map(text), ['18 seconds']);
  assert.equal(byClass(act.node, 'jr-compass').length, 1, 'the compass is its drawing');
});

// ---------- the drawings ----------
test('the compass holds the reason that matters most at its centre, highlighted; empty until there is one', () => {
  const doc = fakeDocument();
  const art = drawArt(doc, { art: 'compass', centre: '' });
  assert.equal(art.node.getAttribute('aria-hidden'), 'true', 'a drawing: what it shows is said on the screen itself');
  assert.deepEqual(byClass(art.node, 'jr-mark').map(text), []);
  art.update({ art: 'compass', centre: 'Helping my family' });
  assert.deepEqual(byClass(art.node, 'jr-mark').map(text), ['Helping my family']);
  assert.equal(byClass(art.node, 'jr-compass')[0].getAttribute('data-set'), '1');
});

test('the runway runs from Today to the date, with the goal above it and the first step at its start', () => {
  const doc = fakeDocument();
  const art = drawArt(doc, { art: 'runway', date: '1 March 2027' });
  assert.deepEqual(byClass(art.node, 'jr-runway-ends')[0].children.map(text), ['Today', '1 March 2027']);
  assert.equal(byClass(art.node, 'jr-runway-goal')[0].hidden, true);
  assert.equal(byClass(art.node, 'jr-runway-step')[0].hidden, true);
  art.update({ art: 'runway', date: '1 March 2027', goal: 'Get a casual job by 1 March 2027', first: 'Book my RSA', when: 'Tomorrow' });
  assert.deepEqual(byClass(art.node, 'jr-mark').map(text), ['Get a casual job by 1 March 2027']);
  assert.equal(text(byClass(art.node, 'jr-runway-step')[0]), 'Book my RSA');
  assert.equal(byClass(art.node, 'jr-runway-step')[0].hidden, false);
});

test('an unknown drawing is nothing at all', () => {
  assert.equal(drawArt(fakeDocument(), { art: 'dragon' }), null);
  assert.equal(drawArt(fakeDocument(), null), null);
});

// ---------- the frame ----------
const frameOf = (v, hooks = {}) => {
  const doc = fakeDocument(), calls = [];
  const s = drawSession(doc, v, { answer() {}, next: () => calls.push('next'), back: () => calls.push('back'), leave: () => calls.push('leave') }, { now: (() => { let t = 0; return () => (t += 1000); })(), ...hooks });   // a second passes between any two things
  return { doc, s, calls };
};

test('the frame draws a screen’s drawing above its activity, and keeps it up to date', () => {
  const { j } = sessionWalk(SAM, 'pp.energy');
  const back = { ...view(j) };
  const podium = sessionWalk(SAM).views.find((v) => v.activity === 'podium');
  const { s } = frameOf(podium);
  assert.deepEqual(byClass(s.node, 'jr-compass').length, 1);
  assert.deepEqual(byClass(byClass(s.node, 'jr-compass')[0], 'jr-mark').map(text), ['My own money, paying my own way']);
  assert.equal(byClass(frameOf(back).s.node, 'jr-art').length, 0, 'a screen with no look has none');
});

test('Next, Back, ×, Read this to me and the page’s own hush all stop a clip that is playing', () => {
  for (const [how, press] of [['next', (s) => fire(byClass(s.node, 'jr-s-next')[0], 'click')], ['later', (s) => fire(byClass(s.node, 'jr-link')[0], 'click')],
    ['x', (s) => fire(byClass(s.node, 'jr-s-x')[0], 'click')], ['page', (s) => s.hush()], ['read aloud', (s) => fire(byClass(s.node, 'jr-s-read')[0], 'click')]]) {
    const audio = fakeAudio();
    const { s } = frameOf(view(begun()), { audio: () => audio, frame: () => () => {}, speak() {}, hush() {} });
    fire(byClass(s.node, 'jr-clip-play')[0], 'click');
    press(s);
    assert.equal(audio.pauses, 1, how);
  }
});

// Kim's face (the owner's decision of 6 December 2026): a clip recorded from her avatar is a picture as well as a sound.
const FACE = { ...CLIP, video: { mp4: 'journey/clips/zz.mp4', webm: 'journey/clips/zz.webm' }, poster: 'journey/clips/kim.jpg' };
// A film as the page hands one over: an element for the circle, whose clock and counts are read through `f`.
function wired(f) { Object.defineProperty(f.node, 'currentTime', { get: () => f.currentTime, set: (v) => { f.currentTime = v; } }); return f.node; }
function drawFace({ canVideo = true, clip = FACE } = {}) {
  const doc = fakeDocument(), audio = fakeAudio(), frames = [], asked = [];
  let video = null;
  const hooks = { clips: { zz: clip }, hush() {}, audio: (src) => { audio.src = src; return audio; },
    frame: (fn) => { frames.push(fn); return () => { frames.splice(frames.indexOf(fn), 1); }; },
    ...(canVideo ? { video: (sources) => { asked.push(sources); const f = fakeAudio(); video = f; f.node = doc.createElement('video'); return f.node && Object.assign(f.node, { play: () => f.play(), pause: () => f.pause(), addEventListener: (t, fn) => f.addEventListener(t, fn) }) && wired(f); } } : {}) };
  const act = ACTIVITIES.watch.draw(doc, made('To help'), { answer() {}, leave() {}, hooks, now: () => 99999 });
  const tick = () => { for (const fn of [...frames]) fn(); };
  return { act, node: act.node, audio, asked, tick, video: () => video, play: () => byClass(act.node, 'jr-clip-play')[0], said: () => byClass(act.node, 'jr-said').map(text) };
}

test('a clip with Kim’s face: her picture waits in a circle, said to be an AI, and no film is fetched before Play', () => {
  const d = drawFace();
  const face = byClass(d.node, 'jr-clip-face')[0];
  assert.ok(face, 'the circle');
  assert.deepEqual(byTag(face, 'img').map((i) => [i.getAttribute('src'), i.getAttribute('alt')]), [['journey/clips/kim.jpg', 'Kim']]);
  assert.deepEqual(byClass(d.node, 'jr-clip-who').map(text), ['Kim is an AI.']);
  assert.deepEqual([d.asked.length, d.audio.src], [0, null]);
});

// The kangaroo guide (the owner's kangaroo, 13 December 2026) talks in a circle the same way; it is not Kim, so it is not
// named as her, and the line under Kim's face is hers alone.
test('a clip with the kangaroo’s face: its picture in the circle, not named as Kim', () => {
  const d = drawFace({ clip: { ...FACE, poster: 'journey/clips/roo.jpg', who: 'roo' } });
  const face = byClass(d.node, 'jr-clip-face')[0];
  assert.deepEqual(byTag(face, 'img').map((i) => [i.getAttribute('src'), i.getAttribute('alt')]), [['journey/clips/roo.jpg', 'Eluvo’s guide, a kangaroo']]);
  assert.deepEqual(byClass(d.node, 'jr-clip-who').map(text), []);
  fire(d.play(), 'click');
  assert.deepEqual(d.asked, [FACE.video], 'its film plays as hers does');
});

test('Play plays her film, not the sound alone, and the words follow the film', () => {
  const d = drawFace();
  fire(d.play(), 'click');
  assert.deepEqual(d.asked, [FACE.video]);
  assert.deepEqual([d.video().plays, d.audio.src, text(d.play())], [1, null, 'Pause']);
  assert.equal(byTag(byClass(d.node, 'jr-clip-face')[0], 'video').length, 1, 'the film is in the circle');
  assert.equal(byTag(byClass(d.node, 'jr-clip-face')[0], 'img')[0].hidden, true);
  d.video().currentTime = 1; d.tick();
  assert.deepEqual(d.said(), ['Hello', 'there.']);
  fire(d.play(), 'click');
  assert.equal(d.video().pauses, 1);
});

test('her film cannot be played: the sound carries on from the same moment and her picture stays', () => {
  const d = drawFace();
  fire(d.play(), 'click');
  d.video().currentTime = 2.5;
  d.video().emit('error');
  assert.deepEqual([d.audio.src, d.audio.plays, d.audio.currentTime], ['journey/clips/zz.mp3', 1, 2.5]);
  assert.equal(byTag(byClass(d.node, 'jr-clip-face')[0], 'img')[0].hidden, false, 'her still picture is back');
  assert.equal(byClass(d.node, 'jr-clip')[0].hidden, false, 'the stage stays');
  d.audio.currentTime = 7.5; d.tick();
  assert.deepEqual(d.said(), ['The', 'end.']);
});

test('a phone with no way to show a film plays the sound as before, with her picture', () => {
  const d = drawFace({ canVideo: false });
  assert.equal(byClass(d.node, 'jr-clip-face').length, 1);
  fire(d.play(), 'click');
  assert.deepEqual([d.audio.src, d.audio.plays], ['journey/clips/zz.mp3', 1]);
});
