// A stand-in for the browser's voice detector (vad-web 0.0.30, vendor/vad/bundle.min.js), so live-media.js startVad
// can run under Node with scripted scores. The rules of one frame are the library's own FrameProcessor.process, read
// from the bundle: a frame at the start threshold or more is speech; the first one starts a segment; a frame under
// the end threshold counts towards the wait (redemption), and a speech frame starts that count again; when the wait
// is over the segment ends, as speech when it holds enough speech frames, else as a misfire. The thresholds and the
// wait are read from the options on every frame, so setOptions takes effect at once.
import fs from 'node:fs';
import vm from 'node:vm';

const read = (file) => fs.readFileSync(new URL('../../../' + file, import.meta.url), 'utf8');
export const FRAME = 512, FRAME_MS = 32;

// a 32 ms frame of a tone whose level is db dBFS (RMS)
export function tone(db) {
  const a = Math.SQRT2 * Math.pow(10, db / 20), f = new Float32Array(FRAME);
  for (let i = 0; i < FRAME; i++) f[i] = a * Math.sin((2 * Math.PI * 440 * i) / 16000);
  return f;
}

function fakeDetector(opts, log) {
  let options = { positiveSpeechThreshold: opts.positiveSpeechThreshold, negativeSpeechThreshold: opts.negativeSpeechThreshold,
    redemptionMs: opts.redemptionMs, preSpeechPadMs: opts.preSpeechPadMs, minSpeechMs: opts.minSpeechMs };
  let active = false, speaking = false, redemption = 0, speechFrames = 0, buffer = [];
  const frames = (ms) => Math.floor(ms / FRAME_MS);
  const reset = () => { speaking = false; buffer = []; redemption = 0; speechFrames = 0; };
  const concat = (list) => { const out = new Float32Array(list.length * FRAME); list.forEach((b, i) => out.set(b.frame, i * FRAME)); return out; };
  const ended = (buf, emit) => {
    if (buf.filter((b) => b.isSpeech).length >= frames(options.minSpeechMs)) emit({ msg: 'end', audio: concat(buf) });
    else emit({ msg: 'misfire' });
  };
  const det = {
    frameProcessor: {
      setOptions(e) { options = { ...options, ...e }; },
      endSegment(emit) { const buf = buffer, was = speaking; reset(); if (was) ended(buf, emit); return {}; },
    },
    setOptions(e) { log.set.push({ ...e }); det.frameProcessor.setOptions(e); },
    handleFrameProcessorEvent(e) {
      if (e.msg === 'frame') opts.onFrameProcessed(e.probs, e.frame);
      else if (e.msg === 'start') opts.onSpeechStart();
      else if (e.msg === 'misfire') opts.onVADMisfire();
      else if (e.msg === 'end') opts.onSpeechEnd(e.audio);
    },
    start: async () => { active = true; },
    pause: () => { active = false; reset(); },
    destroy: async () => { active = false; },
    model: { release() {} },
    options: () => ({ ...options }),
    // one frame from the microphone: its score, and its level in dBFS (the room's hiss when not given)
    feed(p, db = -60) {
      if (!active) return;
      const emit = det.handleFrameProcessorEvent, frame = tone(db);
      const isSpeech = p >= options.positiveSpeechThreshold;
      emit({ msg: 'frame', probs: { isSpeech: p, notSpeech: 1 - p }, frame });
      buffer.push({ frame, isSpeech });
      if (isSpeech) { speechFrames += 1; redemption = 0; }
      if (isSpeech && !speaking) { speaking = true; emit({ msg: 'start' }); }
      if (p < options.negativeSpeechThreshold && speaking && ++redemption >= frames(options.redemptionMs)) {
        redemption = 0; speechFrames = 0; speaking = false;
        const buf = buffer; buffer = [];
        ended(buf, emit);
      }
      if (!speaking) { while (buffer.length > frames(options.preSpeechPadMs)) buffer.shift(); speechFrames = 0; }
    },
    feedN(n, p, db) { for (let i = 0; i < n; i++) det.feed(p, db); },
  };
  return det;
}

// The page's voice detection (live-media.js, with live-turn.js when turn is given) in a small fake browser.
//   search: the page address's query. turn: null (no end-of-turn model: the plain pause), or the P(complete) it answers.
//   guide(): 'quiet', 'owed' or 'audible', as live-state.js says it.
// Gives { det, log, H, levels }: log.set holds every setOptions call, log.events what the page was told.
export async function startPage({ search = '', turn = null, guide = () => 'quiet' } = {}) {
  const log = { set: [], events: [], unheard: [], warned: [] };
  const win = {};
  win.ort = {
    Tensor: function Tensor() {},
    InferenceSession: { create: async () => ({ inputNames: ['input_features'], outputNames: ['logits'], run: async () => ({ logits: { data: [turn] } }) }) },
  };
  let det = null;
  win.vad = { MicVAD: { new: async (opts) => { det = fakeDetector(opts, log); log.made = { ...opts }; return det; } } };
  const ctx = { window: win, document: { baseURI: 'http://site.test/quest.html' }, location: { search }, URL, setTimeout, clearTimeout,
    console: { warn: (m) => log.warned.push(String(m)) }, MediaStream: function MediaStream() {},
    fetch: async () => ({ ok: true, status: 200, arrayBuffer: async () => new ArrayBuffer(8) }) };
  vm.createContext(ctx);
  if (turn !== null) vm.runInContext(read('live-turn.js'), ctx);
  vm.runInContext(read('live-media.js'), ctx);
  const H = win.LiveHelpers, levels = H.createLevels({ frameMs: FRAME_MS, audible: () => guide() === 'audible' });
  const v = await win.LiveMedia.startVad({
    stream: { getAudioTracks: () => [] }, levels, ended: () => false, guide,
    person: () => H.isPerson(levels.level()),
    onSpeechStart: () => log.events.push('start'),
    onSpeechRealStart: () => log.events.push('real'),
    onPause: () => log.events.push('pause'),
    onMisfire: (stats) => { levels.settle(false); log.events.push('misfire'); log.misfire = stats; },
    onSpeechEnd: (audio, info) => { levels.settle(true); log.events.push('end'); log.end = info; },
    onUnheard: (run) => { log.unheard.push(run); },
  });
  for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r));   // the end-of-turn model loads after the detector
  return { det, v, log, H, levels, win };
}
