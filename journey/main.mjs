// The map page's own script: hands the browser to journey/page.mjs. Nothing else lives here.
import { withVoice } from './voice.mjs';
import { createPage } from './page.mjs';
import { CARD, cardPlan } from './card.mjs';

const win = window, doc = document;
const base = typeof win.ELUVO_API === 'string' && win.location.protocol !== 'file:' ? win.ELUVO_API.replace(/\/+$/, '') : null;
let storage = null;
try { storage = win.localStorage; } catch (e) { storage = null; }

// a file handed to the browser's own downloads, through a link that is pressed for the person and then taken away
const saveFile = (name, data, type) => new Promise((resolve) => {
  try {
    const url = win.URL.createObjectURL(new win.Blob([data], { type }));
    const link = doc.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', name);
    link.hidden = true;
    doc.body.appendChild(link);
    link.click();
    doc.body.removeChild(link);
    win.setTimeout(() => win.URL.revokeObjectURL(url), 60000);
    resolve(true);
  } catch (e) { resolve(false); }
});

// "Read this to me" (the sessions design, section 12): the phone's own voice, Australian English when it has one.
const synth = win.speechSynthesis && typeof win.SpeechSynthesisUtterance === 'function' ? win.speechSynthesis : null;
if (synth) synth.getVoices();   // some browsers list their voices only once asked
let turn = 0;   // a reading stopped before its voice was found never starts
function speak(text, done) {
  synth.cancel();
  const mine = (turn += 1);
  const end = (why) => { if (done) done(why); };
  withVoice(synth, (fn, ms) => win.setTimeout(fn, ms), (voice) => {
    if (mine !== turn) return;
    if (!voice) { end('no voice'); return; }   // no voice of the phone's own: their words stay on the phone
    const say = new win.SpeechSynthesisUtterance(text);
    say.voice = voice;
    say.lang = voice.lang;
    say.onend = () => end();
    say.onerror = () => end();
    synth.speak(say);
  });
}
function hush() { turn += 1; synth.cancel(); }
// leaving the page for another (a tab at the bottom, a link) stops the reading: some browsers read on otherwise
if (synth) win.addEventListener('pagehide', hush);

// The purpose card as a picture: their sentence on yellow bands, in Look C's colours (journey/card.mjs lays it out).
async function saveImage(sentence) {
  try {
    if (doc.fonts && doc.fonts.load) await doc.fonts.load('800 88px "Bricolage Grotesque"');
    const canvas = doc.createElement('canvas');
    canvas.width = CARD.width;
    canvas.height = CARD.height;
    const c = canvas.getContext('2d');
    const font = (weight, size) => weight + ' ' + size + 'px "Bricolage Grotesque", "Segoe UI", sans-serif';
    const plan = cardPlan(sentence, (t, size) => { c.font = font(800, size); return c.measureText(t).width; });
    c.fillStyle = '#FFFFFF';
    c.fillRect(0, 0, CARD.width, CARD.height);
    c.textBaseline = 'top';
    c.fillStyle = '#2B3BFF';
    c.font = font(800, 56);
    c.fillText('eluvo', CARD.margin, CARD.margin);
    c.fillStyle = '#4A4A68';
    c.font = font(600, 36);
    c.fillText('My why, in my own words', CARD.margin, plan.heading);
    const height = Math.round(plan.size * 1.18), band = plan.size * 1.08;
    c.font = font(800, plan.size);
    for (const l of plan.lines) {
      c.fillStyle = '#FFE45E';
      c.fillRect(l.x - 12, l.y + (height - band) / 2, l.width + 24, band);
      c.fillStyle = '#16133A';
      c.fillText(l.text, l.x, l.y + (height - plan.size) / 2);
    }
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    return blob ? saveFile('Eluvo-my-why.png', blob, 'image/png') : false;
  } catch (e) { return false; }
}

const mainEl = doc.getElementById('main');
const page = createPage({
  doc,
  main: mainEl,
  storage,
  getHash: () => win.location.hash,
  go: (hash) => { if (win.location.hash === hash) page.render(); else win.location.hash = hash; },
  replace: (hash) => win.history.replaceState(null, '', hash),
  setTitle: (text) => { if (win.EluvoApp) win.EluvoApp.setTitle(text); doc.title = text + ' · Eluvo'; },
  // the shell's <main> is what scrolls (app.css); the window too, for a browser where it is the page
  // at once, not smoothly: a smooth scroll still under way would be stopped part way by focus moving to the new heading
  scrollTop: () => { if (mainEl.scrollTo) mainEl.scrollTo({ top: 0, behavior: 'instant' }); else mainEl.scrollTop = 0; win.scrollTo(0, 0); },
  copy: (text) => win.navigator.clipboard.writeText(text),
  print: () => win.print(),
  // calls with Kim are paused while the page's <html> says data-kim-calls="off" (KIM_CALLS in tools/build-site.mjs)
  kimCalls: doc.documentElement.getAttribute('data-kim-calls') !== 'off',
  // to the call page, leaving it the moment for this tab only (live-state.js momentFrom reads it once)
  callKim: (moment) => { try { win.sessionStorage.setItem('eluvo-kim-moment', JSON.stringify(moment)); } catch (e) { /* the call still opens, as an ordinary one */ } win.location.href = 'quest.html'; },
  saveFile,
  speak: synth ? speak : undefined,
  hush: synth ? hush : undefined,
  saveImage,
  // a clip (journey/activities/watch.mjs): nothing is fetched until it is played
  audio: typeof win.Audio === 'function' ? (src) => { const a = new win.Audio(); a.preload = 'none'; a.src = src; return a; } : undefined,
  // Kim's film in a clip: the kind this phone can show, not fetched until it is played; nothing when it can show neither
  video: (sources, poster) => {
    const v = win.document.createElement('video');
    const can = (type) => typeof v.canPlayType === 'function' && v.canPlayType(type) !== '';
    const src = can('video/mp4; codecs="avc1.4D401E, mp4a.40.2"') ? sources.mp4 : can('video/webm; codecs="vp9, opus"') ? sources.webm : null;
    if (!src) return null;
    v.preload = 'none'; v.playsInline = true; v.setAttribute('playsinline', '');
    if (poster) v.poster = poster;
    v.src = src;
    return v;
  },
  frame: (fn) => { let id = win.requestAnimationFrame(function again() { fn(); id = win.requestAnimationFrame(again); }); return () => win.cancelAnimationFrame(id); },
  fetchJson: (path) => (base === null ? Promise.resolve(null)
    : win.fetch(base + path, { cache: 'no-store', credentials: 'include' }).then((r) => (r.ok ? r.json() : null)).catch(() => null)),
  // a change sent to the server as JSON, with their sign-in: what it answered, or null when it could not be reached
  sendJson: (method, path, body) => (base === null ? Promise.resolve(null)
    : win.fetch(base + path, { method, cache: 'no-store', credentials: 'include', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
      .then((r) => r.json().catch(() => null).then((json) => ({ status: r.status, json }))).catch(() => null)),
  // the server's voice, asked to get ready (it takes a few seconds to start); nothing of the person's is sent
  sayReady: () => { if (base !== null) win.fetch(base + '/api/say/ready', { method: 'POST', cache: 'no-store', credentials: 'include' }).catch(() => {}); },
  // a short line said by the server in the clips' voice: the sound, as an address this page can play (or null)
  sayUrl: (text) => (base === null ? Promise.resolve(null)
    : win.fetch(base + '/api/say', { method: 'POST', cache: 'no-store', credentials: 'include', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text }) })
      .then((r) => (r.ok ? r.blob() : null)).then((sound) => (sound ? win.URL.createObjectURL(sound) : null)).catch(() => null)),
  later: (fn, ms) => win.setTimeout(fn, ms),
  now: () => Date.now(),
});
win.addEventListener('online', () => page.online());
win.addEventListener('hashchange', () => page.render());
// Answers cleared on the More page, or changed in another tab: a page brought back by Back must not show or re-save the old ones.
win.addEventListener('pageshow', (e) => { if (e.persisted) page.reload(); });
win.addEventListener('storage', () => page.reload());
// The phone woke up, or the tab was brought back: what is on screen may be yesterday's (this week's counts, this month's plan).
doc.addEventListener('visibilitychange', () => { if (doc.visibilityState === 'visible') page.render(); });
