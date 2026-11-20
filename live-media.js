// Live Ali, the browser's camera, microphone and voice detection. Nothing here is stored: audio and pictures
// live in memory just long enough to be sent over the call, and the pure helpers also run under Node for tests.
(function (root) {
  'use strict';
  // Voice detection (vad-web 0.0.30, onnxruntime-web 1.22.0) comes from this site only: vendor/vad/, filled by
  // `node tools/live/fetch-vad.mjs`, which checks a SHA-384 hash of every file. No third-party script is loaded.
  var VENDOR = 'vendor/vad/';
  var FRAME_MS = 32, PAUSE_MS = 350, BARGE_MS = 400;   // BARGE_MS: speech needed before Ali is cut off
  // PRE_SPEECH_MS: audio kept before the first frame the detector calls speech. That frame comes 0-300 ms after the
  // sound really starts, so 300 ms left a quiet first syllable cut or bare (measured, Task 3.1); 500 ms keeps a margin.
  var PRE_SPEECH_MS = 500;
  // MIN_SPEECH_MS: the least speech the detector sends as a segment at all (shorter is a misfire).
  // The end of a turn (live-turn.js; server/README.md, "When Ali answers"). In every segment the detector would send,
  // when a pause reaches TURN_CHECK_MS of silence the Smart Turn model is asked, once for that pause, whether the
  // person has finished; P(complete) >= TURN_DONE_P ends the turn there. Otherwise the next pause (after more speech)
  // gets its own check, or the detector ends the turn after REDEMPTION_MS of silence. Without the model (not fetched,
  // failed, or ?turn=off in the page address) it is the plain PLAIN_REDEMPTION_MS pause, as before. The model comes
  // from this site only: vendor/turn/, filled by `node tools/live/fetch-turn.mjs`, which checks its SHA-384 hash.
  var MIN_SPEECH_MS = 250;
  // The detector's own thresholds (R3-2): a frame of POSITIVE_P or more is speech to it, under NEGATIVE_P is silence.
  // Lowered a little from 0.5 / 0.35, because the owner's real microphone path (echo cancelling, noise suppression,
  // room) gives clearly spoken answers low scores. Barge-in over her voice keeps its own, stricter count (BARGE_P), and
  // the rest of the page's counts (speech heard, pauses, Smart Turn) stay at 0.5 / 0.35.
  var POSITIVE_P = 0.45, NEGATIVE_P = 0.3, BARGE_P = 0.5, SILENT_P = 0.35;
  var TURN_CHECK_MS = 200, TURN_DONE_P = 0.6, REDEMPTION_MS = 1600, PLAIN_REDEMPTION_MS = 700;
  var TURN_TIMEOUT_MS = 800;   // a check that takes longer is a failure: the plain pause for the rest of the call
  var TURN_MODEL = 'vendor/turn/smart-turn-v3.2-cpu.onnx';
  function turnOn(search) { return !/(?:^|[?&])turn=off(?:&|$)/.test(search || ''); }

  // ---------- pure helpers ----------
  function floatTo16kWav(samples, rate) {
    rate = rate || 16000;
    var n = samples.length, out = new Uint8Array(44 + 2 * n), dv = new DataView(out.buffer);
    function tag(o, s) { for (var i = 0; i < 4; i++) out[o + i] = s.charCodeAt(i); }
    tag(0, 'RIFF'); dv.setUint32(4, 36 + 2 * n, true); tag(8, 'WAVE'); tag(12, 'fmt ');
    dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
    dv.setUint32(24, rate, true); dv.setUint32(28, rate * 2, true); dv.setUint16(32, 2, true); dv.setUint16(34, 16, true);
    tag(36, 'data'); dv.setUint32(40, 2 * n, true);
    for (var i = 0; i < n; i++) {
      var s = Math.max(-1, Math.min(1, samples[i]));
      dv.setInt16(44 + 2 * i, Math.round(s < 0 ? s * 32768 : s * 32767), true);
    }
    return out;
  }
  // A sentence that goes on while Ali is still thinking about the last turn joins it: one turn whose audio is the last
  // turn's, JOIN_GAP_MS of silence, then the new clip. null when there is nothing to join, or the whole would pass the
  // MAX_CLIP_S cap of every turn (the new clip then goes alone).
  var MAX_CLIP_S = 30, JOIN_GAP_MS = 200;
  function joinClips(prev, next, rate) {
    rate = rate || 16000;
    if (!prev || !prev.length) return null;
    var gap = Math.round(rate * JOIN_GAP_MS / 1000), n = prev.length + gap + next.length;
    if (n > MAX_CLIP_S * rate) return null;
    var out = new Float32Array(n);
    out.set(prev); out.set(next, prev.length + gap);
    return out;
  }
  // Barge-in: speech that lasts bargeMs makes the segment real speech, which stops Ali. A segment can now stay open for
  // 1.6 s of quiet (REDEMPTION_MS), so the count starts again after resetMs of quiet (the plain 0.7 s pause): short
  // sounds far apart ("mm" … "right") never add up. Silence and speech are counted as the detector counts them.
  // frame(p) gives true once, on the frame that makes it real.
  function createBarge(o) {
    var frameMs = o.frameMs, bargeMs = o.bargeMs, resetMs = o.resetMs, voiced = 0, silent = 0, real = false;
    return {
      start: function () { voiced = 0; silent = 0; real = false; },
      frame: function (p) {
        if (real) return false;
        if (p >= BARGE_P) {
          silent = 0; voiced += frameMs;
          if (voiced >= bargeMs) { real = true; return true; }
        } else if (p < SILENT_P) {
          silent += frameMs;
          if (silent >= resetMs) voiced = 0;
        }
        return false;
      }
    };
  }
  // How much real speech a segment holds (frames the detector scores 0.5 or more), sent with its turn: an empty
  // transcript after this much speech gets the guide's "sorry, I missed that". The detector reports the frame that
  // starts a segment before the start itself, so start(p) counts that frame when it is 0.5 or more (or not known).
  function createVoiced(o) {
    var frameMs = o.frameMs, ms = 0;
    return { start: function (p) { ms = typeof p === 'number' && p < 0.5 ? 0 : frameMs; }, frame: function (p) { if (p >= 0.5) ms += frameMs; }, ms: function () { return ms; } };
  }
  // A segment's numbers, for the reason line of one the page did not send (never audio): its length, its frames the
  // detector scores 0.5 or more and 0.35 or more, and its peak. start(p): the frame that started it (POSITIVE_P or more;
  // 0.5 when not known).
  function createSegStats(o) {
    var frameMs = o.frameMs, n = 0, n50 = 0, n35 = 0, peak = 0;
    function add(p) { n++; if (p >= 0.5) n50++; if (p >= 0.35) n35++; if (p > peak) peak = p; }
    return {
      start: function (p) { n = 0; n50 = 0; n35 = 0; peak = 0; add(typeof p === 'number' && p >= POSITIVE_P ? p : 0.5); },
      frame: add,
      info: function () { return { lenMs: n * frameMs, n50: n50, n35: n35, peak: Math.round(peak * 100) / 100 }; }
    };
  }
  // R3-2: a segment the detector calls a misfire (under its minimum of speech frames) is still sent as a turn when it
  // looks like speech: the guide is quiet (not audible, nothing owed: over her voice the rules stay as they are), it lasts
  // RESCUE.lenMs or more, it has RESCUE.n35 frames of 0.35 or more or RESCUE.n50 of 0.5 or more, and its peak is
  // RESCUE.peak or more. Whisper is then the judge: an empty transcript is only counted, with no "missed" line.
  var RESCUE = { lenMs: 450, n35: 6, n50: 3, peak: 0.6 };
  function rescuable(st, guide) {
    return guide === 'quiet' && !!st && st.lenMs >= RESCUE.lenMs && (st.n35 >= RESCUE.n35 || st.n50 >= RESCUE.n50) && st.peak >= RESCUE.peak;
  }
  // The audio of the last segment, for a rescued misfire (the detector gives none): the last `seconds` of 16 kHz
  // microphone audio, in memory only, overwritten as the call goes on. start(): a segment starts on the frame just
  // pushed, with preFrames of pad before it (as the detector's own pad). clip(): from there to now, or null.
  // The Smart Turn check keeps the same ring (live-turn.js clip()); this one is used only when that check is off.
  function createClipRing(o) {
    var size = Math.round((o.seconds || 8) * 16000), preFrames = o.preFrames || 0;
    var ring = new Float32Array(size), total = 0, lastLen = 0, start = -1;
    return {
      push: function (samples) {
        var n = samples.length, at = total % size;
        if (n >= size) { ring.set(samples.subarray(n - size)); total += n; lastLen = n; return; }
        var first = Math.min(n, size - at);
        ring.set(samples.subarray(0, first), at);
        if (first < n) ring.set(samples.subarray(first), 0);
        total += n; lastLen = n;
      },
      start: function () { start = Math.max(total - (preFrames + 1) * lastLen, 0); },
      clip: function () {
        if (start < 0 || total <= start) return null;
        var n = Math.min(total - start, size), out = new Float32Array(n), from = (total - n) % size, first = Math.min(n, size - from);
        out.set(ring.subarray(from, from + first));
        if (first < n) out.set(ring.subarray(0, n - first), first);
        return out;
      },
      reset: function () { ring.fill(0); total = 0; lastLen = 0; start = -1; }
    };
  }
  var FRAME_MAX = 512, FRAME_QUALITY = 0.6;   // the camera picture: at most this wide, at this JPEG quality
  function scaleSize(w, h, max) {
    max = max || FRAME_MAX;
    var big = Math.max(w, h);
    if (big <= max) return { w: w, h: h };
    var k = max / big;
    return { w: Math.round(w * k), h: Math.round(h * k) };
  }
  function toBase64(bytes) {
    var s = '';
    for (var i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(s);
  }
  // The avatar service lists ICE servers as plain strings ("stun:host:3478", its AVATAR_ICE_SERVERS); the Node
  // server's own AVATAR_ICE_SERVERS JSON may give RTCIceServer objects. RTCPeerConnection needs objects, and refuses
  // the whole list if a TURN server has no username and credential, so those are dropped, as is anything unreadable.
  // A TURN string may carry them as turn:user:pass@host:port.
  var ICE_URL = /^(stuns?|turns?):(.+)$/;
  function iceUrlOk(u) { return typeof u === 'string' && ICE_URL.test(u) && !/\s/.test(u); }
  function isTurn(u) { return /^turns?:/.test(u); }
  function iceFromString(str) {
    var m = ICE_URL.exec(str.trim());
    if (!m) return null;
    var at = m[2].lastIndexOf('@'), cred = at >= 0 ? m[2].slice(0, at) : '', colon = cred.indexOf(':');
    if (at < 0) return iceUrlOk(str.trim()) ? { urls: str.trim() } : null;
    if (!isTurn(m[1] + ':') || colon <= 0) return null;
    var out;
    try {
      out = { urls: m[1] + ':' + m[2].slice(at + 1), username: decodeURIComponent(cred.slice(0, colon)),
        credential: decodeURIComponent(cred.slice(colon + 1)) };
    } catch (e) { return null; }
    return iceUrlOk(out.urls) && out.credential ? out : null;
  }
  function iceFromObject(o) {
    var urls = o.urls, list = typeof urls === 'string' ? [urls] : urls;
    if (!Array.isArray(list) || !list.length) return null;
    for (var i = 0; i < list.length; i++) if (!iceUrlOk(list[i])) return null;
    var out = { urls: Array.isArray(urls) ? list.slice() : urls };
    if (typeof o.username === 'string' && o.username) out.username = o.username;
    if (typeof o.credential === 'string' && o.credential) out.credential = o.credential;
    return out;
  }
  function normalizeIceServers(list) {
    var out = [];
    if (!Array.isArray(list)) return out;
    for (var i = 0; i < list.length; i++) {
      var e = list[i], s = null;
      if (typeof e === 'string') s = iceFromString(e);
      else if (e && typeof e === 'object' && !Array.isArray(e)) s = iceFromObject(e);
      if (!s) continue;
      var urls = typeof s.urls === 'string' ? [s.urls] : s.urls, turn = false;
      for (var j = 0; j < urls.length; j++) if (isTurn(urls[j])) turn = true;
      if (turn && !(s.username && s.credential)) continue;
      out.push(s);
    }
    return out;
  }
  var helpers = { FRAME_MAX: FRAME_MAX, FRAME_QUALITY: FRAME_QUALITY, BARGE_MS: BARGE_MS, floatTo16kWav: floatTo16kWav, scaleSize: scaleSize, toBase64: toBase64, normalizeIceServers: normalizeIceServers,
    joinClips: joinClips, MAX_CLIP_S: MAX_CLIP_S, JOIN_GAP_MS: JOIN_GAP_MS, createBarge: createBarge, createVoiced: createVoiced, createSegStats: createSegStats, PRE_SPEECH_MS: PRE_SPEECH_MS,
    POSITIVE_P: POSITIVE_P, NEGATIVE_P: NEGATIVE_P, BARGE_P: BARGE_P, RESCUE: RESCUE, rescuable: rescuable, createClipRing: createClipRing,
    TURN_CHECK_MS: TURN_CHECK_MS, TURN_DONE_P: TURN_DONE_P, TURN_TIMEOUT_MS: TURN_TIMEOUT_MS, MIN_SPEECH_MS: MIN_SPEECH_MS, REDEMPTION_MS: REDEMPTION_MS, PLAIN_REDEMPTION_MS: PLAIN_REDEMPTION_MS, turnOn: turnOn };
  if (typeof module !== 'undefined' && module.exports) module.exports = helpers;
  if (typeof window === 'undefined') return;
  root.LiveHelpers = helpers;

  // ---------- camera and microphone (only ever called from the Start live click) ----------
  function getMedia() {
    return navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true }, video: { width: 1280 } });
  }
  var canvas = null;
  function clearFrame() { if (canvas) { canvas.width = 0; canvas.height = 0; canvas = null; } }   // forget the last picture
  function grabFrame(video) {   // a small JPEG of the camera, as base64, or null
    return new Promise(function (resolve) {
      if (!video || !video.videoWidth) { resolve(null); return; }
      try {
        var d = scaleSize(video.videoWidth, video.videoHeight, FRAME_MAX);
        canvas = canvas || document.createElement('canvas');
        canvas.width = d.w; canvas.height = d.h;
        canvas.getContext('2d').drawImage(video, 0, 0, d.w, d.h);
        canvas.toBlob(function (blob) {
          if (!blob) { resolve(null); return; }
          var r = new FileReader();
          r.onload = function () { resolve(String(r.result).split(',')[1] || null); };
          r.onerror = function () { resolve(null); };
          r.readAsDataURL(blob);
        }, 'image/jpeg', FRAME_QUALITY);
      } catch (e) { resolve(null); }
    });
  }

  // ---------- voice detection ----------
  function loadScript(url) {
    return new Promise(function (resolve, reject) {
      var s = document.createElement('script'), t = setTimeout(function () { s.remove(); reject(new Error('timeout')); }, 15000);
      s.src = url; s.async = true;
      s.onload = function () { clearTimeout(t); resolve(); };
      s.onerror = function () { clearTimeout(t); s.remove(); reject(new Error('load')); };
      document.head.appendChild(s);
    });
  }
  function base() { return new URL(VENDOR, document.baseURI).href; }
  var loading = null;
  function loadVad() {   // fails with {code:'setup'} when vendor/vad/ is missing
    if (root.vad && root.ort) return Promise.resolve();
    if (!loading) {
      loading = loadScript(base() + 'ort.wasm.min.js').then(function () { return loadScript(base() + 'bundle.min.js'); })
        .catch(function () { loading = null; throw { code: 'setup' }; });
    }
    return loading;
  }
  // The end-of-turn model, once per page: an onnxruntime session (the runtime the detector loaded), or null, and then
  // the check is simply off. A failure is one console line, with no audio in it; the next call tries again.
  var turnLoading = null;
  function loadTurn() {
    if (!turnLoading) {
      turnLoading = Promise.resolve().then(function () {
        if (!root.LiveTurn || !root.ort || !turnOn(location.search)) return null;
        return fetch(new URL(TURN_MODEL, document.baseURI).href).then(function (r) {
          if (!r.ok) throw new Error('the model file answered ' + r.status + '; run node tools/live/fetch-turn.mjs');
          return r.arrayBuffer();
        }).then(function (buf) { return root.ort.InferenceSession.create(new Uint8Array(buf)); }).then(function (s) {
          if (s.inputNames[0] !== 'input_features') throw new Error('the model has an unexpected input');
          return s;
        });
      }).catch(function (e) {
        turnLoading = null;
        console.warn('Live: no end-of-turn model, so Ali waits for a plain pause (' + ((e && e.message) || 'error') + ')');
        return null;
      });
    }
    return turnLoading;
  }
  function predictor(sess) {   // features [1, 80, 800] in, P(complete) out
    return function (features) {
      var feeds = {};
      feeds[sess.inputNames[0]] = new root.ort.Tensor('float32', features, [1, 80, 800]);
      return sess.run(feeds).then(function (out) { return out[sess.outputNames[0]].data[0]; });
    };
  }

  // cb: stream, ended(), onSpeechStart, onSpeechRealStart, onSpeechEnd(Float32Array, {speechMs, stats}),
  // onMisfire?(stats, clip, {speechMs}), onPause. stats: the segment's numbers (createSegStats), for the reason line of a
  // segment that is not sent, and to decide a rescue (rescuable). clip(): the misfire's audio from our own ring (pad
  // included), or null; it is read only when a rescue is decided, and is never kept beyond that turn.
  // The detector it gives back has resetSpeech(): call it when pausing the detector (mute, pause), which fires no
  // callback, so a half-counted segment cannot later fire a false real start.
  // The end-of-turn check only decides WHEN a segment ends: it makes the detector end it early, and the clip then goes
  // through onSpeechEnd like any other. Until its model is ready, and for good after any failure, the detector waits
  // the plain pause.
  function startVad(cb) {
    var ended = { code: 'ended' };
    function gone(v, started) {   // release a detector nobody wants: destroy() only works on one that was started
      if (v.turn) v.turn.off();
      var done = started ? v.destroy() : v.start().then(function () { return v.destroy(); });
      Promise.resolve(done).catch(function () { try { v.model.release(); } catch (e) {} });
      return Promise.reject(ended);
    }
    return loadVad().then(function () {
      if (cb.ended()) return Promise.reject(ended);
      var speaking = false, silent = 0, paused = false, b = base(), det = null, turn = null;
      var barge = createBarge({ frameMs: FRAME_MS, bargeMs: BARGE_MS, resetMs: PLAIN_REDEMPTION_MS });
      var voiced = createVoiced({ frameMs: FRAME_MS }), stats = createSegStats({ frameMs: FRAME_MS }), lastP = 0;
      var preFrames = Math.floor(PRE_SPEECH_MS / FRAME_MS), spare = null;   // spare: the clip ring while Smart Turn is off
      function ownRing() { return !turn || !turn.alive(); }
      function misfireClip() { return turn && turn.alive() ? turn.clip() : spare ? spare.clip() : null; }
      function plain(why) {   // back to the plain pause, for the rest of this call
        if (turn) turn.off();
        try { if (det) det.setOptions({ redemptionMs: PLAIN_REDEMPTION_MS }); } catch (e) {}
        console.warn('Live: end-of-turn check off for this call (' + why + ')');
      }
      if (root.LiveTurn) {
        turn = root.LiveTurn.createTurn({
          frameMs: FRAME_MS, checkMs: TURN_CHECK_MS, doneP: TURN_DONE_P, minSpeechMs: MIN_SPEECH_MS, timeoutMs: TURN_TIMEOUT_MS,
          preFrames: preFrames,
          // the detector reports its speech end at once, with the audio it holds for the segment
          endSegment: function () {
            try { det.frameProcessor.endSegment(det.handleFrameProcessorEvent); } catch (e) { plain('the detector could not end the segment'); }
          },
          onError: function (e) { plain((e && e.message) || 'the model failed'); }
        });
      }
      function resetSpeech() { speaking = false; silent = 0; paused = false; barge.start(); if (turn) turn.reset(); if (spare) spare.reset(); }
      function useTurn(v) {   // the model is loaded while the call starts; until then (and without it) the plain pause
        if (!turn) return;
        if (!v.frameProcessor || typeof v.frameProcessor.endSegment !== 'function' || typeof v.handleFrameProcessorEvent !== 'function') {
          turn.off(); return;
        }
        loadTurn().then(function (sess) {
          if (!sess || cb.ended()) { turn.off(); return; }
          v.setOptions({ redemptionMs: REDEMPTION_MS });
          turn.setModel(predictor(sess));
        });
      }
      return root.vad.MicVAD.new({
        model: 'v5', startOnLoad: false, baseAssetPath: b, onnxWASMBasePath: b,
        positiveSpeechThreshold: POSITIVE_P, negativeSpeechThreshold: NEGATIVE_P,
        redemptionMs: PLAIN_REDEMPTION_MS, preSpeechPadMs: PRE_SPEECH_MS, minSpeechMs: MIN_SPEECH_MS,
        getStream: function () { return Promise.resolve(new MediaStream(cb.stream.getAudioTracks())); },
        pauseStream: function () { return Promise.resolve(); },        // End stops the tracks, not the detector
        resumeStream: function (st) { return Promise.resolve(st); },
        onSpeechStart: function () {
          speaking = true; silent = 0; paused = false; barge.start(); voiced.start(lastP); stats.start(lastP);
          if (turn) turn.speechStart();
          if (spare) spare.start();
          cb.onSpeechStart();
        },
        onVADMisfire: function () {   // rescued clips skip Smart Turn: the segment has already ended
          speaking = false;
          if (turn) turn.misfire();
          if (cb.onMisfire) cb.onMisfire(stats.info(), misfireClip, { speechMs: voiced.ms() });
        },
        onSpeechEnd: function (audio) {
          speaking = false;
          if (turn && !turn.speechEnd()) return;   // the end-of-turn check already ended this segment
          cb.onSpeechEnd(audio, { speechMs: voiced.ms(), stats: stats.info() });
        },
        onFrameProcessed: function (p, frame) {   // a short silence inside a segment tells the server the person may be done
          if (turn && frame) turn.frame(p.isSpeech, frame);
          if (frame && ownRing()) { spare = spare || createClipRing({ seconds: 8, preFrames: preFrames }); spare.push(frame); }
          lastP = p.isSpeech;
          if (!speaking) return;
          voiced.frame(p.isSpeech); stats.frame(p.isSpeech);
          if (barge.frame(p.isSpeech) && cb.onSpeechRealStart) cb.onSpeechRealStart();
          if (p.isSpeech >= 0.5) { silent = 0; paused = false; }
          else if (p.isSpeech < 0.35) { silent += FRAME_MS; if (silent >= PAUSE_MS && !paused) { paused = true; cb.onPause(); } }
        }
      }).then(function (v) { v.resetSpeech = resetSpeech; v.turn = turn; det = v; useTurn(v); return v; });
    }).then(function (v) {
      if (cb.ended()) return gone(v, false);   // End was pressed while it was loading
      return v.start().then(function () { return cb.ended() ? gone(v, true) : v; });
    });
  }
  function destroyVad(v) {
    if (v.turn) v.turn.off();   // a check still running is then ignored, and the audio it kept is let go
    try { var p = v.destroy(); if (p && p.catch) p.catch(function () {}); } catch (e) {}
  }
  root.LiveMedia = { destroyVad: destroyVad, getMedia: getMedia, grabFrame: grabFrame, clearFrame: clearFrame, loadVad: loadVad, startVad: startVad, toBase64: toBase64 };
})(typeof window !== 'undefined' ? window : globalThis);
