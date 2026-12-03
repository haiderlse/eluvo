// The spoken sentence (the server plan, part 4; agreed with the author on 3 December 2026): in the pause the Goals
// clip leaves for the person's own words, the clip's voice says them. The sound is asked of the server
// (hooks.say(text) -> a sound's address, or null); until it has arrived, and with no server, the clip pauses in
// silence as before.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeDocument, byClass, fire } from './helpers/fake-dom.mjs';
import { captionsOf, watchTexts } from '../../journey/clip.mjs';
import { CLIPS } from '../../journey/clips/data.mjs';
import { ACTIVITIES } from '../../journey/activities/index.mjs';
import { createPage } from '../../journey/page.mjs';
import { KEY } from '../../journey/store.mjs';
import { DEFS } from '../../journey/areas.mjs';
import { newJourney, reduce } from '../../journey/engine.mjs';

const tick = () => new Promise((r) => setImmediate(r));
const text = (n) => n.textContent;
const CLIP = { src: 'journey/clips/zz.mp3', seconds: 9.4, parts: [
  { line: 0, text: 'Hello there.', times: [[0.5, 0.9], [0.9, 1.4]] },
  { line: 1, text: 'It leads to your why', times: [[2, 2.2], [2.2, 2.4], [2.4, 2.6], [2.6, 2.8], [2.8, 3]], own: true },
  { line: 2, text: 'Done with work or skills', times: [[6, 6.2], [6.2, 6.4], [6.4, 6.6], [6.6, 6.8], [6.8, 7]], own: true, then: 'by around' },
] };
const lines = (why, date = '1 March 2027') => ['Hello there.', 'It leads to your why' + (why ? ': “' + why + '”' : '') + '.', 'Done with work or skills by around ' + date + '.'];
const made = (why, date) => ({ areaTitle: 'Made up', title: 'First', stepId: 'zz.a', screen: 0, activity: 'watch', clip: 'zz', look: null, say: lines(why, date), blocks: [],
  session: { title: 'Part one', minutes: 5, leave: 'a thing', holds: ['First'], part: 1, parts: 1 } });

test('captions name what the voice is to say in each pause: their words, with her words that lead into them', () => {
  const c = captionsOf(CLIP, lines('To help.'));
  assert.deepEqual(c.says.map((s) => s.text), ['To help', 'by around 1 March 2027']);
  assert.ok(c.says[0].at > 3 && c.says[0].at < 3.5 && c.says[0].until === 6, JSON.stringify(c.says[0]));
  assert.deepEqual([c.says[1].until], [9.4]);
  assert.deepEqual(captionsOf(CLIP, lines('')).says.map((s) => s.text), ['by around 1 March 2027'], 'a pause with nothing of theirs has nothing to say');
  // the real Goals clip
  const gl = captionsOf(CLIPS.gl, ['Today we’re working on your career goals for the next three months. Your goals are the smaller steps that connect you to your why: “To help customers in a busy cafe, so that I can pay my own way.”.',
    'Not your whole life plan. Just what you’d like to be different with work, study or skills by around 25 February 2027.']);
  assert.deepEqual(gl.says.map((s) => s.text), ['To help customers in a busy cafe, so that I can pay my own way', 'by around 25 February 2027']);
});

// A sound as the page hands one over. Every one made is kept, in the order made: the clip, then the one sound their
// words are played through (its address changes; a phone lets a sound play later only if a tap started it once).
function draw(v, say, more = {}) {
  const doc = fakeDocument(), els = [], frames = [], asked = [], clock = { t: 100000 };
  const audio = (src) => {
    const a = { src, currentTime: 0, played: [], pauses: 0, listeners: {},
      play() { a.played.push(a.src); return Promise.resolve(); }, pause() { a.pauses += 1; },
      addEventListener(type, fn) { (a.listeners[type] ??= []).push(fn); },
      emit(type) { for (const fn of a.listeners[type] ?? []) fn(); } };
    els.push(a);
    return a;
  };
  let warmed = 0;
  const hooks = { clips: { zz: CLIP }, hush() {}, audio, frame: (fn) => { frames.push(fn); return () => { frames.splice(frames.indexOf(fn), 1); }; },
    ...(say ? { say: (t) => { asked.push(t); return say(t); }, sayReady: () => { warmed += 1; } } : {}), ...more };
  const act = ACTIVITIES.watch.draw(doc, v, { answer() {}, leave() {}, hooks, now: () => clock.t });
  const main = () => els[0], voice = () => els[1];
  const at = (t) => { main().currentTime = t; for (const fn of [...frames]) fn(); };
  const play = () => byClass(act.node, 'jr-clip-play')[0];
  return { act, node: act.node, asked, main, voice, els, at, play, frames, clock, warmed: () => warmed };
}
const urlOf = (t) => 'blob:' + t;
const QUIET = 'journey/clips/quiet.mp3';
// Play, and the sounds asked for have arrived
async function playing(v, say = async (t) => urlOf(t), more) {
  const d = draw(v, say, more);
  fire(d.play(), 'click');
  await tick();
  return d;
}

test('nothing of theirs is sent until they press Play: opening the screen only gets the voice ready, with no words', async () => {
  const d = draw(made('To help.'), async (t) => urlOf(t));
  await tick();
  assert.deepEqual([d.asked, d.warmed()], [[], 1]);
  d.act.update(made('To help.'));
  await tick();
  assert.deepEqual(d.asked, []);
  fire(d.play(), 'click');
  assert.deepEqual(d.asked, ['To help', 'by around 1 March 2027']);
  // a screen with nothing of theirs to say asks for no voice at all; nor one with no voice to ask
  const none = draw({ ...made(''), say: ['Hello there.', 'It leads to your why.', 'Done with work or skills.'] }, async (t) => urlOf(t));
  assert.equal(none.warmed(), 0);
  assert.doesNotThrow(() => fire(draw(made('To help.'), null).play(), 'click'));
});

test('on the tap of Play, the one sound their words will be played through is started on a moment of silence, so a phone lets it play later', async () => {
  const d = await playing(made('To help.'));
  assert.equal(d.els.length, 2);
  assert.deepEqual(d.voice().played, [QUIET]);
  fire(d.play(), 'click');
  fire(d.play(), 'click');
  assert.equal(d.els.length, 2, 'made once');
  // with no voice to ask there is no second sound
  const plain = draw(made('To help.'), null);
  fire(plain.play(), 'click');
  assert.equal(plain.els.length, 1);
});

test('while the server has no voice for this person, the clip is exactly as it was: no second sound, nothing asked', async () => {
  let on = false;
  const d = draw(made('To help.'), async (t) => urlOf(t), { sayOn: () => on });
  assert.equal(d.warmed(), 0);
  fire(d.play(), 'click');
  await tick();
  assert.deepEqual([d.els.length, d.asked], [1, []]);
  fire(d.play(), 'click');   // Pause
  // the server answers that it has one: the next Play asks, and makes the sound ready
  on = true;
  d.act.update(made('To help.'));
  assert.equal(d.warmed(), 1);
  fire(d.play(), 'click');
  assert.deepEqual([d.els.length, d.asked.length], [2, 2]);
});

test('in the pause, the clip waits while the voice says their words, then goes on from the end of the pause', async () => {
  const d = await playing(made('To help.'));
  d.at(2.5);
  assert.equal(d.main().pauses, 0, 'not before the pause');
  d.at(3.2);
  assert.equal(d.main().pauses, 1, 'the clip waits');
  assert.deepEqual(d.voice().played, [QUIET, urlOf('To help')]);
  assert.equal(text(d.play()), 'Pause', 'it is still playing, to the person');
  assert.equal(byClass(d.node, 'jr-clip')[0].getAttribute('data-own'), '1', 'their words are lit while they are said');
  d.at(3.2);
  assert.equal(d.voice().played.length, 2, 'said once');
  const plays = d.main().played.length;
  d.voice().emit('ended');
  assert.ok(d.main().currentTime > 5.7 && d.main().currentTime < 6, 'on from the end of the pause: ' + d.main().currentTime);
  assert.equal(d.main().played.length, plays + 1, 'the clip goes on');
  // the date, at the end
  d.at(7.3);
  assert.equal(d.voice().played.at(-1), urlOf('by around 1 March 2027'));
  d.voice().emit('ended');
  assert.ok(d.main().currentTime > 9.1, 'to the end');
});

test('the silence it was started on coming to its end is not their words ending', async () => {
  const d = await playing(made('To help.'));
  d.voice().emit('ended');
  d.at(3.2);
  assert.equal(d.main().pauses, 1);
  assert.equal(d.voice().played.at(-1), urlOf('To help'));
});

test('Pause while their words are being said pauses them, and Play goes on with them', async () => {
  const d = await playing(made('To help.'));
  d.at(3.2);
  const before = d.voice().pauses, mainPlays = d.main().played.length, said = d.voice().played.length;
  fire(d.play(), 'click');
  assert.deepEqual([d.voice().pauses, text(d.play())], [before + 1, 'Play']);
  fire(d.play(), 'click');
  assert.deepEqual([d.voice().played.length, d.voice().played.at(-1), d.main().played.length, text(d.play())], [said + 1, urlOf('To help'), mainPlays, 'Pause'], 'their words go on, not the clip under them');
  // leaving the screen stops it too
  d.act.hush();
  assert.equal(d.voice().pauses, before + 2);
});

// Found in review (2026-12-04).
test('Pause as their words are starting or ending loses nothing: they are said on Play, and the clip does not replay a pause already spoken', async () => {
  // Pause before the sound has started: the browser refuses the start with AbortError, which is a pause, not a failure
  const d = await playing(made('To help.'));
  let refuse;
  d.voice().play = () => { d.voice().played.push(d.voice().src); return new Promise((_, no) => { refuse = no; }); };
  d.at(3.2);
  fire(d.play(), 'click');
  refuse(Object.assign(new Error('interrupted'), { name: 'AbortError' }));
  await tick();
  assert.equal(text(d.play()), 'Play');
  const plays = d.main().played.length;
  d.voice().play = () => { d.voice().played.push(d.voice().src); return Promise.resolve(); };
  fire(d.play(), 'click');
  assert.deepEqual([d.voice().played.at(-1), d.main().played.length], [urlOf('To help'), plays], 'their words, not the clip');
  // Pause, and then the sound ends: the clip is moved to the end of the pause, and waits for Play
  const e = await playing(made('To help.'));
  e.at(3.2);
  fire(e.play(), 'click');
  e.voice().emit('ended');
  assert.ok(e.main().currentTime > 5.7, 'past the pause: ' + e.main().currentTime);
  const before = e.main().played.length;
  fire(e.play(), 'click');
  assert.equal(e.main().played.length, before + 1, 'Play goes on with the clip');
});

test('a sound that has not arrived, or that the server could not make, changes nothing: the clip pauses in silence as before', async () => {
  const waiting = [];
  const late = draw(made('To help.'), () => new Promise((r) => { waiting.push(r); }));
  fire(late.play(), 'click');
  await tick();
  late.at(3.2);
  assert.equal(late.main().pauses, 0);
  for (const give of waiting) give(null);
  await tick();
  const none = await playing(made('To help.'), async () => null);
  none.at(3.2);
  assert.equal(none.main().pauses, 0);
  const broken = await playing(made('To help.'), async () => { throw new Error('offline'); });
  broken.at(3.2);
  assert.equal(broken.main().pauses, 0);
  // one that arrives when its pause is nearly over is not started: there is no room left to say it in
  const waiting2 = [];
  const nearly = draw(made('To help.'), (t) => new Promise((r) => { waiting2.push(() => r(urlOf(t))); }));
  fire(nearly.play(), 'click');
  await tick();
  nearly.at(5.9);
  for (const give of waiting2) give();
  await tick();
  nearly.at(5.95);
  assert.equal(nearly.main().pauses, 0);
});

test('their words could not be played after all, or never came to an end: the clip goes on', async () => {
  const d = await playing(made('To help.'));
  d.at(3.2);
  const plays = d.main().played.length;
  d.voice().emit('error');
  assert.equal(d.main().played.length, plays + 1);
  assert.equal(d.main().currentTime, 3.2, 'from where it was: the pause is kept, in silence, as it was before there was a voice');
  assert.equal(byClass(d.node, 'jr-clip')[0].hidden, false, 'the clip itself has not failed');
  // a phone that will not let the sound start: the same
  const refused = await playing(made('To help.'), async (t) => urlOf(t), {});
  refused.voice().play = () => { refused.voice().played.push('refused'); return Promise.reject(Object.assign(new Error('no'), { name: 'NotAllowedError' })); };
  refused.at(3.2);
  await tick();
  assert.deepEqual([refused.main().played.length, refused.main().currentTime], [2, 3.2]);
  // a sound that neither ends nor fails does not hold the clip for ever
  const stuck = await playing(made('To help.'));
  stuck.at(3.2);
  const before = stuck.main().played.length;
  stuck.clock.t += 20000;
  stuck.at(3.2);
  assert.equal(stuck.main().played.length, before, 'twenty seconds is still their sentence');
  stuck.clock.t += 30000;
  stuck.at(3.2);
  assert.equal(stuck.main().played.length, before + 1);
  assert.ok(stuck.voice().pauses >= 1, 'and the sound that was stuck is stopped');
});

test('Play again says their words again; words that have changed are asked for on the next Play', async () => {
  const d = await playing(made('To help.'));
  d.at(3.2);
  d.voice().emit('ended');
  d.at(9.3);
  d.main().emit('ended');
  fire(d.play(), 'click');
  d.at(3.2);
  assert.equal(d.voice().played.filter((src) => src === urlOf('To help')).length, 2);
  fire(d.play(), 'click');   // Pause
  d.act.update(made('To fix things.'));
  await tick();
  assert.deepEqual(d.asked, ['To help', 'by around 1 March 2027'], 'not until they play it');
  fire(d.play(), 'click');
  assert.deepEqual(d.asked, ['To help', 'by around 1 March 2027', 'To fix things']);
});

test('a sound that came back as nothing is asked for again when Play is tapped, a few times and no more', async () => {
  let n = 0;
  const d = draw(made('To help.'), async () => { n += 1; return null; });
  for (let i = 0; i < 10; i += 1) { fire(d.play(), 'click'); await tick(); }
  assert.equal(n, 6, 'two sentences, three tries each');
});

// ---------- the page ----------
function memory(start = {}) { const data = new Map(Object.entries(start)); return { getItem: (k) => (data.has(k) ? data.get(k) : null), setItem: (k, v) => { data.set(k, String(v)); }, removeItem: (k) => { data.delete(k); } }; }
function pageWith(health, me = { user: { id: 'u1', firstName: 'Sam', ageBand: '18 to 25' } }) {
  let j = reduce(newJourney(1), { type: 'profile', name: 'Sam', age: '18 to 25' }, DEFS, 2);
  j = { ...j, areas: { pp: { step: 0, hist: [], started: true, done: true, doneAt: 5, answers: { sentence: 'To help customers.' } } } };
  const doc = fakeDocument(), main = doc.createElement('main'), said = [];
  const env = { doc, main, storage: memory({ [KEY]: JSON.stringify(j) }), hash: '#/gl', t: 0,
    getHash: () => env.hash, go(next) { env.hash = next; env.page.render(); }, replace(next) { env.hash = next; }, setTitle() {}, scrollTop() {}, copy: async () => {},
    fetchJson: async (url) => (url === '/api/health' ? health : url === '/api/me' ? me : url === '/api/journey' ? { areas: {} } : null),
    sendJson: async () => ({ status: 200, json: { rev: 1, updatedAt: '2026-12-04T00:00:00.000Z' } }),
    sayUrl: async (t) => { said.push(t); return 'blob:x'; }, sayReady: () => { env.readied += 1; }, readied: 0,
    audio: (src) => { const a = { src, currentTime: 0, play: async () => {}, pause() {}, addEventListener() {} }; env.sounds.push(a); return a; }, sounds: [], frame: () => () => {},
    later: () => {}, now: () => (env.t += 1000) };
  env.page = createPage(env);
  return Object.assign(env, { said });
}

test('the page gets the voice ready when the Goals opening is shown, and sends their sentence only on Play, only when the server has a voice for this signed-in person', async () => {
  const play = (env) => fire(byClass(env.main, 'jr-clip-play')[0], 'click');
  const on = pageWith({ accounts: true, say: true });
  await tick(); await tick(); await tick();
  assert.deepEqual([on.said, on.readied], [[], 1]);
  play(on);
  await tick();
  assert.equal(on.said[0], 'To help customers', JSON.stringify(on.said));
  assert.match(on.said[1], /^by around \d+ \w+ \d{4}$/);
  on.page.render();
  await tick();
  assert.equal(on.readied, 1, 'made ready once');
  // the screen drawn again (they came back to it) and played: the same words are not sent a second time
  on.go('#/');
  on.go('#/gl');
  play(on);
  await tick();
  assert.equal(on.said.length, 2);
  const off = pageWith({ accounts: true, say: false });
  await tick(); await tick(); await tick();
  play(off);
  await tick();
  assert.deepEqual([off.said, off.readied], [[], 0]);
  assert.equal(off.sounds.length, 1, 'and the clip plays as it always has: one sound');
  const out = pageWith({ accounts: true, say: true }, null);
  await tick(); await tick(); await tick();
  play(out);
  await tick();
  assert.deepEqual([out.said, out.readied], [[], 0], 'signed out, nothing is sent');
});
