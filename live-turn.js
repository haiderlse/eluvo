// Live Kim, the end-of-turn check: has the person finished speaking, or only paused mid-thought? It feeds the
// Smart Turn model (pipecat-ai/smart-turn v3.2, BSD-2) the Whisper log-mel features of the speech segment so far,
// and ends the segment early when the model says the turn is complete. No browser here: the features and the
// decision also run under Node for tests. The model session itself is made in live-media.js. Nothing is stored:
// the last 8 s of microphone audio are kept in memory only, and overwritten as the call goes on.
(function (root) {
  'use strict';
  // The model's input, read from pipecat-ai/smart-turn inference.py and the ONNX metadata: "input_features",
  // float32 [1, 80, 800], from WhisperFeatureExtractor(chunk_length=8) over the last 8 s of 16 kHz audio, zero-padded
  // at the front, with do_normalize=True. Its one output ("logits", [1, 1]) is already P(complete).
  var RATE = 16000, N_SAMPLES = 8 * RATE, N_FFT = 400, HOP = 160, N_MELS = 80, N_FRAMES = N_SAMPLES / HOP, BINS = N_FFT / 2 + 1;

  function lastSeconds(samples) {   // exactly 8 s: the end of a longer segment, or a shorter one with zeros in front
    var out = new Float32Array(N_SAMPLES), n = samples.length;
    if (n >= N_SAMPLES) out.set(samples.subarray(n - N_SAMPLES));
    else out.set(samples, N_SAMPLES - n);
    return out;
  }

  // The slaney mel scale and filter bank, as transformers' mel_filter_bank(201 bins, 80 filters, 0-8000 Hz,
  // norm="slaney", mel_scale="slaney"). Each filter keeps only the bins where it is not zero.
  function hzToMel(f) { return f >= 1000 ? 15 + Math.log(f / 1000) * (27 / Math.log(6.4)) : 3 * f / 200; }
  function melToHz(m) { return m >= 15 ? 1000 * Math.exp((Math.log(6.4) / 27) * (m - 15)) : 200 * m / 3; }
  var MEL = null;
  function melFilters() {
    if (MEL) return MEL;
    var lo = hzToMel(0), hi = hzToMel(RATE / 2), pts = new Float64Array(N_MELS + 2), i, j, list = [];
    for (i = 0; i < N_MELS + 2; i++) pts[i] = melToHz(lo + (hi - lo) * i / (N_MELS + 1));
    for (j = 0; j < N_MELS; j++) {
      var enorm = 2 / (pts[j + 2] - pts[j]), from = -1, w = [];
      for (i = 0; i < BINS; i++) {
        var f = (RATE / 2) * i / (BINS - 1);
        var v = Math.max(0, Math.min((f - pts[j]) / (pts[j + 1] - pts[j]), (pts[j + 2] - f) / (pts[j + 2] - pts[j + 1]))) * enorm;
        if (v > 0) { if (from < 0) from = i; w[i - from] = v; }
      }
      list.push({ from: from, w: Float64Array.from(w) });
    }
    MEL = list;
    return MEL;
  }

  // A complex FFT of length 400 = 5 x 5 x 2 x 2 x 2 x 2, mixed-radix decimation in time, in float64.
  var FACT = [5, 5, 2, 2, 2, 2], COS = new Float64Array(N_FFT), SIN = new Float64Array(N_FFT), SCR = [];
  (function () {
    for (var k = 0; k < N_FFT; k++) { COS[k] = Math.cos(2 * Math.PI * k / N_FFT); SIN[k] = -Math.sin(2 * Math.PI * k / N_FFT); }
    for (var l = 0; l < FACT.length; l++) SCR.push({ r: new Float64Array(5), i: new Float64Array(5), sr: new Float64Array(5), si: new Float64Array(5) });
  })();
  function fft(n, x, off, stride, outR, outI, o, lv) {
    if (n === 1) { outR[o] = x[off]; outI[o] = 0; return; }
    var p = FACT[lv], m = n / p, step = N_FFT / n, wp = N_FFT / p, sc = SCR[lv], q, k, s;
    for (q = 0; q < p; q++) fft(m, x, off + q * stride, stride * p, outR, outI, o + q * m, lv + 1);
    for (k = 0; k < m; k++) {
      for (q = 0; q < p; q++) {   // twiddle each sub-transform's k-th output
        var t = (step * q * k) % N_FFT, yr = outR[o + q * m + k], yi = outI[o + q * m + k];
        sc.r[q] = yr * COS[t] - yi * SIN[t]; sc.i[q] = yr * SIN[t] + yi * COS[t];
      }
      for (s = 0; s < p; s++) {   // then a DFT of size p across them
        var ar = 0, ai = 0;
        for (q = 0; q < p; q++) {
          var u = (wp * q * s) % N_FFT;
          ar += sc.r[q] * COS[u] - sc.i[q] * SIN[u]; ai += sc.r[q] * SIN[u] + sc.i[q] * COS[u];
        }
        sc.sr[s] = ar; sc.si[s] = ai;
      }
      for (s = 0; s < p; s++) { outR[o + k + m * s] = sc.sr[s]; outI[o + k + m * s] = sc.si[s]; }
    }
  }
  var HANN = new Float64Array(N_FFT);   // periodic, as torch.hann_window(400)
  for (var h = 0; h < N_FFT; h++) HANN[h] = 0.5 - 0.5 * Math.cos(2 * Math.PI * h / N_FFT);

  // Whisper's log-mel spectrogram of exactly 8 s of audio, as [80][800] row-major:
  // 1. zero mean, unit variance over the whole 8 s, padding included: (x - mean) / sqrt(var + 1e-7);
  // 2. a centred STFT (reflect padding of 200 at each end), periodic Hann window, power, 801 frames, the last dropped;
  // 3. the mel filters, log10 with a floor of 1e-10, floored again at the maximum minus 8, then (x + 4) / 4.
  function logMel(audio) {
    var n = audio.length, i, j, t, mean = 0, vr = 0;
    for (i = 0; i < n; i++) mean += audio[i];
    mean /= n;
    for (i = 0; i < n; i++) { var d = audio[i] - mean; vr += d * d; }
    var sd = Math.sqrt(vr / n + 1e-7), x = new Float64Array(n);
    for (i = 0; i < n; i++) x[i] = (audio[i] - mean) / sd;
    // the frames that see only the constant front padding are all the same: computed once
    var lead = 1;
    while (lead < n && audio[lead] === audio[0]) lead++;
    var mel = melFilters(), out = new Float64Array(N_MELS * N_FRAMES), buf = new Float64Array(N_FFT);
    var re = new Float64Array(N_FFT), im = new Float64Array(N_FFT), pw = new Float64Array(BINS), max = -Infinity, same = -1;
    for (t = 0; t < N_FRAMES; t++) {
      var c = t * HOP - N_FFT / 2;
      if (same >= 0 && c + N_FFT <= lead) { for (j = 0; j < N_MELS; j++) out[j * N_FRAMES + t] = out[j * N_FRAMES + same]; continue; }
      if (c + N_FFT <= lead && N_FFT / 2 < lead) same = t;
      for (i = 0; i < N_FFT; i++) {
        var at = c + i;
        if (at < 0) at = -at; else if (at >= n) at = 2 * (n - 1) - at;
        buf[i] = x[at] * HANN[i];
      }
      fft(N_FFT, buf, 0, 1, re, im, 0, 0);
      for (i = 0; i < BINS; i++) pw[i] = re[i] * re[i] + im[i] * im[i];
      for (j = 0; j < N_MELS; j++) {
        var f = mel[j], s = 0;
        for (i = 0; i < f.w.length; i++) s += f.w[i] * pw[f.from + i];
        var l = Math.log10(Math.max(s, 1e-10));
        out[j * N_FRAMES + t] = l;
        if (l > max) max = l;
      }
    }
    var res = new Float32Array(N_MELS * N_FRAMES);
    for (i = 0; i < res.length; i++) res[i] = (Math.max(out[i], max - 8) + 4) / 4;
    return res;
  }
  function features(samples) { return logMel(lastSeconds(samples)); }

  // ---------- the decision, for one call ----------
  // Fed every frame the voice detector processed (its speech probability and its 16 kHz samples) and the detector's
  // segment events. In every segment the detector would send (at least minSpeechMs of speech, in whole frames, as the
  // detector counts its minimum), when a pause reaches checkMs of silence (counted as the detector counts it: under
  // silenceP adds a frame, speechP or more resets), it asks the model ONCE for that pause. The model grows surer with
  // every extra moment of silence, so asking again within one pause would end an unfinished turn early: a pause the
  // model calls unfinished waits for the speech to resume (its next pause gets its own check) or for the detector's
  // own fallback. P(complete) >= doneP ends the segment through endSegment(), which makes the detector report its
  // speech end at once. The detector's own later end of that same segment is then refused. One check runs at a time:
  // a pause that falls due while the last one's check is still running is checked as soon as that one is done.
  // opts: predict(features) -> P or a promise of it (or setModel later), endSegment(), onError(e), and the settings.
  // A failed or malformed answer, or none within timeoutMs, turns the check off for the call (onError, once); the
  // detector's own ends go on. A reset (mute, pause) also forgets the audio heard before it.
  function createTurn(opts) {
    var frameMs = opts.frameMs || 32, checkMs = opts.checkMs || 200, doneP = opts.doneP || 0.6;
    var minFrames = Math.floor((opts.minSpeechMs || 250) / frameMs), preFrames = opts.preFrames || 0;
    var speechP = opts.speechP || 0.5, silenceP = opts.silenceP || 0.35, feat = opts.features || features;
    var predict = opts.predict || null, dead = false, timeoutMs = opts.timeoutMs || 800, timer = null;
    var ring = new Float32Array(N_SAMPLES), total = 0, lastLen = 0;   // the last 8 s heard, and how much ever was
    // seg: this segment's number (any change voids a check in flight); heard: speech frames so far (the same);
    // spoke: this segment's speech frames, the one that started it included; asked: this pause has had its check
    var inSeg = false, seg = 0, heard = 0, start = 0, silent = 0, spoke = 0, asked = false, busy = false;
    var marked = false;   // a segment has started since the last reset: clip() can give its audio
    var ending = false, late = false;   // ending: we asked the detector to end it; late: it did, so refuse a second end

    function push(samples) {
      var n = samples.length, at = total % N_SAMPLES;
      if (n >= N_SAMPLES) { ring.set(samples.subarray(n - N_SAMPLES)); total += n; lastLen = n; return; }
      var first = Math.min(n, N_SAMPLES - at);
      ring.set(samples.subarray(0, first), at);
      if (first < n) ring.set(samples.subarray(first), 0);
      total += n; lastLen = n;
    }
    function segmentAudio() {   // from the segment's start (with the detector's pre-speech pad), at most 8 s
      var n = Math.min(total - start, N_SAMPLES), out = new Float32Array(n), from = (total - n) % N_SAMPLES;
      var first = Math.min(n, N_SAMPLES - from);
      out.set(ring.subarray(from, from + first));
      if (first < n) out.set(ring.subarray(0, n - first), first);
      return out;
    }
    function stopTimer() { if (timer !== null) { clearTimeout(timer); timer = null; } }
    function fail(e) {
      busy = false; stopTimer();
      if (!predict) return;
      predict = null;
      if (opts.onError) opts.onError(e);
    }
    function check() {
      var mine = seg, at = heard, p, run = {};
      busy = true; asked = true;
      try { p = predict(feat(segmentAudio())); } catch (e) { fail(e); return; }
      // a run that has not answered in timeoutMs is a failure: the check is off for the call, and its answer ignored
      timer = setTimeout(function () { timer = null; run.over = true; fail(new Error('the model took over ' + timeoutMs + ' ms')); }, timeoutMs);
      Promise.resolve(p).then(function (v) {
        if (run.over) return;
        stopTimer();
        busy = false;
        if (dead || !predict) return;
        if (typeof v !== 'number' || !(v >= 0 && v <= 1)) { fail(new Error('not a probability')); return; }
        if (mine !== seg || at !== heard || !inSeg || ending) return;   // they spoke again, or the segment is over
        if (v >= doneP) { ending = true; opts.endSegment(); }
      }, function (e) { if (!run.over) fail(e); });
    }
    function forget() { ring.fill(0); total = 0; lastLen = 0; marked = false; }   // nothing heard before now reaches the model
    function close() { inSeg = false; ending = false; seg++; }

    return {
      frame: function (prob, samples) {
        if (dead) return;
        push(samples);
        if (!inSeg) return;
        if (prob >= speechP) { silent = 0; spoke++; asked = false; heard++; }
        else if (prob < silenceP) {
          silent += frameMs;
          if (predict && !busy && !ending && !asked && spoke >= minFrames && silent >= checkMs) check();
        }
      },
      speechStart: function () {   // after the frame that started it (a speech frame) was given to frame()
        seg++; inSeg = true; ending = false; late = false; silent = 0; spoke = 1; asked = false;
        start = Math.max(total - (preFrames + 1) * lastLen, total - N_SAMPLES, 0); marked = true;
      },
      speechEnd: function () {   // true: send this clip; false: Smart Turn already ended this segment
        if (late) return false;
        if (ending) late = true;
        close();
        return true;
      },
      misfire: close,
      // the detector was paused (mute, pause, end), maybe under a segment: the audio heard before it is forgotten too
      reset: function () { close(); late = false; forget(); },
      setModel: function (fn) { if (!dead) predict = fn || null; },
      // the last segment's audio, pad included (at most 8 s), for a misfire the page rescues; null if none or off
      clip: function () { return dead || !marked || total <= start ? null : segmentAudio(); },
      alive: function () { return !dead; },
      off: function () { dead = true; predict = null; stopTimer(); close(); ring = new Float32Array(0); total = 0; marked = false; }
    };
  }

  var api = { RATE: RATE, lastSeconds: lastSeconds, logMel: logMel, features: features, createTurn: createTurn };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') root.LiveTurn = api;
})(typeof window !== 'undefined' ? window : globalThis);
