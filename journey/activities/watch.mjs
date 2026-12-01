// The opening screen of a session (the sessions design, section 5): the area, the session, its minutes, what they will
// leave with, the guide's words, and what the session holds. Later and Start are the frame's (journey/screens/session.mjs).
// With a clip (plan 5; journey/clip.mjs): a stage with the session's drawing, the sentence being said in large words that
// light up as the voice says them (the person's own words highlighted, in the pause the voice leaves for them), and Play.
// Her lines are then under "Read it instead". Nothing plays by itself and the sound is fetched only when Play is tapped.
// Without a clip (the screen names none, the phone cannot play one, or her lines no longer fit the recording), the
// guide's words are her lines as text, as before.
//   io.hooks.audio(src) -> the page's Audio · io.hooks.frame(fn) -> stop(): fn on every animation frame
//   io.hooks.clips: the table of clips (the app's own when not given) · io.hooks.hush(): stop any reading aloud
import { el, fill } from '../dom.mjs';
import { blockSyncer } from '../screens/sync.mjs';
import { captionsOf, watchTexts } from '../clip.mjs';
import { CLIPS } from '../clips/data.mjs';
import { drawArt } from './art.mjs';

const ART_OF = { pp: { art: 'compass', centre: '' }, vl: { art: 'cards' } };
const CLOSES = /^[”’.,;:!?)]/, OPENS = /[“‘(]$/;
export const NO_SOUND = 'The sound couldn’t be played. Here are the words.';

function drawStage(doc, view, captions, clip, io, onFail) {
  const art = drawArt(doc, view.look && view.look.art ? view.look : ART_OF[view.clip] || null);
  const words = el(doc, 'p', { class: 'jr-clip-words', attrs: { 'aria-hidden': 'true' } });
  const play = el(doc, 'button', { class: 'jr-clip-play', attrs: { type: 'button' }, on: { click: toggle } }, 'Play');
  const node = el(doc, 'section', { class: 'jr-clip', attrs: { 'data-clip': view.clip, 'data-beat': '0', 'aria-label': 'The guide’s words, as sound' } },
    art ? art.node : null, words,
    el(doc, 'div', { class: 'jr-clip-bar' }, play, el(doc, 'span', { class: 'jr-clip-length', text: Math.round(captions.seconds) + ' seconds' })));
  let caps = captions, audio = null, stop = null, state = 'idle', beat = -1, spans = [];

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
  function pause() { if (audio && state === 'playing') { audio.pause(); set('paused'); } }
  function failed() { if (stop) { stop(); stop = null; } state = 'failed'; const had = doc.activeElement === play; node.hidden = true; onFail(had); }
  function toggle() {
    if (state === 'playing') { pause(); return; }
    if (!audio) {
      audio = io.hooks.audio(clip.src);
      audio.addEventListener('ended', () => { if (state === 'playing') set('ended'); });
      audio.addEventListener('error', failed);
    }
    if (state === 'ended') audio.currentTime = 0;
    if (io.hooks.hush) io.hooks.hush();
    set('playing');
    const started = audio.play();
    // a play cut short by Pause before the sound had loaded (AbortError) is a pause; any other refusal is a failure
    if (started && typeof started.catch === 'function') started.catch((e) => { if (e && e.name === 'AbortError') { if (state === 'playing') set('paused'); } else failed(); });
  }
  show(0);
  light(-1);
  set('idle');
  return { node, pause, update(next, nextCaptions) { caps = nextCaptions; if (art && next.look && next.look.art) art.update(next.look); if (state === 'idle') { show(0); light(-1); } } };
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
