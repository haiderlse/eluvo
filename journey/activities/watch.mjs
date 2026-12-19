// The opening screen of a session (the sessions design, section 5): the area, the session, its minutes, what they will
// leave with, the guide's words, and what the session holds. Later and Start are the frame's (journey/screens/session.mjs).
// With a clip (plan 5; journey/clip.mjs): a stage with the session's drawing, the sentence being said in large words that
// light up as the voice says them (the person's own words highlighted, in the pause the voice leaves for them), and Play.
// Her lines are then under "Read it instead". Nothing plays by itself and the sound is fetched only when Play is tapped.
// Without a clip (the screen names none, the phone cannot play one, or her lines no longer fit the recording), the
// guide's words are her lines as text, as before.
//   io.hooks.audio(src) -> the page's Audio · io.hooks.frame(fn) -> stop(): fn on every animation frame
//   io.hooks.say(text) -> Promise<a sound's address | null>: the clip's voice saying the person's own words (optional)
//   io.hooks.sayReady(): get that voice ready, with no words sent (optional)
//   io.hooks.sayOn() -> is there such a voice for this person now (optional; yes when not given)
//   io.hooks.video(sources, poster) -> a film not yet fetched, or nothing when the phone can show none (optional)
//   io.hooks.clips: the table of clips (the app's own when not given) · io.hooks.hush(): stop any reading aloud
import { el, fill } from '../dom.mjs';
import { blockSyncer } from '../screens/sync.mjs';
import { captionsOf, watchTexts, SOON } from '../clip.mjs';
import { CLIPS } from '../clips/data.mjs';
import { drawArt } from './art.mjs';

const ART_OF = { pp: { art: 'compass', centre: '' }, vl: { art: 'cards' } };
const CLOSES = /^[”’.,;:!?)]/, OPENS = /[“‘(]$/;
const QUIET = 'journey/clips/quiet.mp3';   // a moment of silence (see voiceEl)
// Under her face: the first words of her agreed line on Ask for support (journey/screens/support.mjs, KIM_IS).
export const KIM_AI = 'Kim is an AI.';
const ROO_ALT = 'Eluvo’s guide, a kangaroo';
export const NO_SOUND = 'The sound couldn’t be played. Here are the words.';

function drawStage(doc, view, captions, clip, io, onFail) {
  // A clip recorded from Kim's avatar (it names her picture) shows her in a circle beside the session's drawing: her
  // still picture until Play, then her film (io.hooks.video), whose own clock the words follow as they follow a sound's.
  // A clip of the kangaroo guide (clip.who 'roo', tools/clips/roo_clip.py) is shown the same way, but it is not Kim.
  const roo = clip.who === 'roo';
  const pic = clip.poster ? el(doc, 'img', { attrs: { src: clip.poster, alt: roo ? ROO_ALT : 'Kim' } }) : null;
  const faceBox = pic ? el(doc, 'div', { class: 'jr-clip-face' }, pic) : null;
  const art = drawArt(doc, view.look && view.look.art ? view.look : ART_OF[view.clip] || null);
  const words = el(doc, 'p', { class: 'jr-clip-words', attrs: { 'aria-hidden': 'true' } });
  const play = el(doc, 'button', { class: 'jr-clip-play', attrs: { type: 'button' }, on: { click: toggle } }, 'Play');
  const node = el(doc, 'section', { class: 'jr-clip', attrs: { 'data-clip': view.clip, 'data-beat': '0', 'aria-label': 'The guide’s words, as sound' } },
    faceBox ? [el(doc, 'div', { class: 'jr-clip-head' }, faceBox, art ? art.node : null), roo ? null : el(doc, 'p', { class: 'jr-clip-who', text: KIM_AI })] : art ? art.node : null, words,
    el(doc, 'div', { class: 'jr-clip-bar' }, play, el(doc, 'span', { class: 'jr-clip-length', text: Math.round(captions.seconds) + ' seconds' })));
  let caps = captions, audio = null, stop = null, state = 'idle', beat = -1, spans = [];
  // Their own words, said in the pause kept for them (the server plan, part 4). Nothing of theirs is sent until they
  // press Play: opening the screen only gets the server's voice ready (hooks.sayReady, with no words).
  //   voices: the words -> the sound asked of the server for them ({ url: undefined while it is coming, null when
  //           there is none; tries }).
  //   voiceEl: the one sound their words are played through. A phone plays a sound only if a tap started it once,
  //           so it is started on a moment of silence inside the tap on Play; after that it may play when a pause comes.
  //   saying: the pause being spoken now, while the clip waits. said: the pauses already spoken in this play-through.
  const voices = new Map(), said = new Set();
  let voiceEl = null, saying = null;
  const MOST_TRIES = 3, MOST_SAY_MS = 45000;
  const now = io.now || Date.now;
  const speaks = () => Boolean(io.hooks.say) && (!io.hooks.sayOn || io.hooks.sayOn()) && caps.says.length > 0;
  function makeReady() { if (speaks() && io.hooks.sayReady) io.hooks.sayReady(); }
  function askVoices() {
    if (!speaks()) return;
    for (const s of caps.says) {
      const had = voices.get(s.text);
      if (had && (had.url !== null || had.tries >= MOST_TRIES)) continue;
      const v = had || { url: undefined, tries: 0 };
      v.url = undefined;
      v.tries += 1;
      voices.set(s.text, v);
      let asking;
      try { asking = Promise.resolve(io.hooks.say(s.text)); } catch (e) { asking = Promise.resolve(null); }
      asking.then((url) => { v.url = typeof url === 'string' && url ? url : null; }, () => { v.url = null; });
    }
  }
  function unlock() {
    if (voiceEl || !speaks()) return;
    voiceEl = io.hooks.audio(QUIET);
    voiceEl.addEventListener('ended', () => { if (saying) goOn(); });
    voiceEl.addEventListener('error', () => { if (saying) unsaid(); });
    const started = voiceEl.play();
    if (started && typeof started.catch === 'function') started.catch(() => {});
  }
  // A start cut short by Pause (AbortError) is a pause: their words are still to be said. Any other refusal (a phone
  // that will not let the sound start) leaves the pause as it was before there was a voice: silent.
  const voicePlay = () => { const started = voiceEl.play(); if (started && typeof started.catch === 'function') started.catch((e) => { if (saying && !(e && e.name === 'AbortError')) unsaid(); }); };
  // The clip waits; their words are said; then it goes on from the end of the pause.
  function sayNow(s) {
    said.add(s.at);
    saying = { s, since: now() };
    audio.pause();
    voiceEl.src = voices.get(s.text).url;
    try { voiceEl.currentTime = 0; } catch (e) { /* not loaded yet */ }
    voicePlay();
  }
  // Their words have been said: the clip goes on from the end of the pause (at once, or on Play if it is paused).
  function goOn() {
    const { s } = saying;
    saying = null;
    audio.currentTime = Math.max(audio.currentTime, s.until - SOON);
    if (state === 'playing') start();
  }
  // Their words could not be said: the clip goes on from where it stopped, through the pause, in silence.
  function unsaid() {
    saying = null;
    if (state === 'playing') start();
  }
  function show(n) {
    beat = n;
    spans = caps.beats[n].spans.map((s) => ({ ...s, node: el(doc, 'span', { text: s.text }) }));
    // a space between words, so a line breaks between them; none before closing marks or after an opening one
    fill(doc, words, spans.flatMap((s, i) => (i && !CLOSES.test(s.text) && !OPENS.test(spans[i - 1].text) ? [' ', s.node] : [s.node])));
    node.setAttribute('data-beat', String(n));
  }
  function light(t) {
    let own = false;
    for (const s of spans) {
      const lit = t >= s.at[0];
      const cls = lit ? (s.theirs ? 'jr-mark' : 'jr-said') : '';
      if (s.node.className !== cls) s.node.className = cls;
      if (lit && s.theirs) own = true;
    }
    if (own) node.setAttribute('data-own', '1'); else node.removeAttribute('data-own');
  }
  function tick() {
    if (saying) {
      // a sound that neither ends nor fails does not hold the clip for ever
      if (now() - saying.since > MOST_SAY_MS) { voiceEl.pause(); goOn(); }
      light(audio.currentTime);
      return;
    }
    const due = voiceEl && caps.says.find((s) => !said.has(s.at) && audio.currentTime >= s.at && audio.currentTime < s.until - 2 * SOON && voices.get(s.text) && voices.get(s.text).url);
    if (due) { sayNow(due); light(audio.currentTime); return; }
    const skip = caps.skips.find(([from, to]) => audio.currentTime >= from && audio.currentTime < to);
    if (skip) audio.currentTime = skip[1];
    const t = audio.currentTime;
    let n = 0;
    while (n + 1 < caps.beats.length && t >= caps.beats[n + 1].at[0]) n += 1;
    if (n !== beat) show(n);
    light(t);
  }
  function set(next) {
    state = next;
    play.textContent = state === 'playing' ? 'Pause' : state === 'ended' ? 'Play again' : 'Play';
    node.setAttribute('data-state', state);
    if (state === 'playing') { if (!stop) stop = io.hooks.frame(tick); } else if (stop) { stop(); stop = null; }
  }
  function pause() { if (audio && state === 'playing') { (saying ? voiceEl : audio).pause(); set('paused'); } }
  function failed() { if (saying) { voiceEl.pause(); saying = null; } if (stop) { stop(); stop = null; } state = 'failed'; const had = doc.activeElement === play; node.hidden = true; onFail(had); }
  // What is played: her film when the clip has one and the phone can show it, the sound alone otherwise. A film that
  // will not play gives way to the sound from the same moment (the two are cut from one recording), with her picture back.
  let film = null, filmGone = false;
  function listen(m) {
    m.addEventListener('ended', () => { if (audio === m && state === 'playing') set('ended'); });
    m.addEventListener('error', () => { if (audio !== m) return; if (m === film) noFilm(); else failed(); });
    return m;
  }
  function open() {
    if (clip.video && io.hooks.video && !filmGone) {
      film = io.hooks.video(clip.video, clip.poster);
      if (film) { faceBox.append(film); pic.hidden = true; return listen(film); }
    }
    return listen(io.hooks.audio(clip.src));
  }
  function noFilm() {
    const t = film.currentTime || 0;
    filmGone = true; film.hidden = true; pic.hidden = false; film = null;
    audio = open();
    try { audio.currentTime = t; } catch (e) { /* not loaded yet */ }
    if (state === 'playing' && !saying) start();
  }
  function toggle() {
    if (state === 'playing') { pause(); return; }
    if (!audio) audio = open();
    if (state === 'ended') { audio.currentTime = 0; said.clear(); saying = null; }
    if (io.hooks.hush) io.hooks.hush();
    set('playing');
    askVoices();   // their words, now that they have asked to hear it; one that did not come is asked for again
    unlock();
    // paused while their words were being said: those go on, not the clip under them
    if (saying) { saying.since = now(); voicePlay(); return; }
    start();
  }
  function start() {
    const m = audio, started = m.play();
    // a play cut short by Pause before the sound had loaded (AbortError) is a pause; any other refusal is a failure
    // (of her film: the sound takes over)
    if (started && typeof started.catch === 'function') started.catch((e) => { if (m !== audio) return; if (e && e.name === 'AbortError') { if (state === 'playing') set('paused'); } else if (m === film) noFilm(); else failed(); });
  }
  show(0);
  light(-1);
  set('idle');
  makeReady();
  return { node, pause, update(next, nextCaptions) { caps = nextCaptions; makeReady(); if (art && next.look && next.look.art) art.update(next.look); if (state === 'idle') { show(0); light(-1); } } };
}

export function drawWatch(doc, first, io) {
  const s = first.session;
  const lines = el(doc, 'div', { class: 'jr-guidelines' });
  const notes = el(doc, 'div', { class: 'jr-guidenotes' });
  const syncer = blockSyncer(doc, notes, { answer: io.answer, hooks: io.hooks, now: io.now, fallback: io.fallback });
  const said = (view, firstTime) => {
    const words = view.say.join('\n');
    if (lines.said !== words) { lines.said = words; fill(doc, lines, view.say.map((line) => el(doc, 'p', { text: line }))); }
    syncer.sync(view.blocks || [], firstTime);
    notes.hidden = !(view.blocks || []).length;
  };
  said(first, true);
  const card = el(doc, 'section', { class: 'jr-guidecard' }, el(doc, 'p', { class: 'jr-guidename', text: 'Eluvo guide' }), lines, notes);

  const clips = io.hooks.clips || CLIPS;
  const clip = first.clip && Object.hasOwn(clips, first.clip) && io.hooks.audio && io.hooks.frame ? clips[first.clip] : null;
  const captions = clip ? captionsOf(clip, watchTexts(first)) : null;
  const sorry = el(doc, 'p', { class: 'jr-hint', attrs: { role: 'status' } });
  const summary = el(doc, 'summary', { text: 'Read it instead' });
  const readIt = captions ? el(doc, 'details', { class: 'jr-readit' }, summary, card) : null;
  // the sound failed: her lines open, and focus, when it was on the button that has gone, goes to them
  const stage = captions ? drawStage(doc, first, captions, clip, io, (hadFocus) => { readIt.setAttribute('open', ''); sorry.textContent = NO_SOUND; if (hadFocus) summary.focus(); }) : null;

  const node = el(doc, 'div', { class: 'jr-act-watch' },
    el(doc, 'p', { class: 'jr-eyebrow', text: first.areaTitle }),
    el(doc, 'h1', { class: 'jr-title', attrs: { tabindex: -1 }, text: s ? s.title : first.title }),
    s ? el(doc, 'p', { class: 'jr-watch-time', text: 'About ' + s.minutes + ' minutes' }) : null,
    s ? el(doc, 'p', { class: 'jr-lede', text: 'You’ll leave with ' + s.leave + '.' }) : null,
    stage ? [stage.node, sorry, readIt] : first.say.length || (first.blocks || []).length ? card : null,
    s ? el(doc, 'section', { class: 'jr-holds' }, el(doc, 'h2', { class: 'jr-holds-title', text: 'In this session' }),
      el(doc, 'ol', null, s.holds.map((title) => el(doc, 'li', { text: title })))) : null);
  return {
    node,
    update(next) {
      said(next, false);
      // their own words on the stage follow their answers; lines that no longer fit the recording leave it as it was
      const fresh = stage ? captionsOf(clip, watchTexts(next)) : null;
      if (fresh) stage.update(next, fresh);
    },
    hush() { if (stage) stage.pause(); },
  };
}
