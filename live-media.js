// Live Ali, the browser's camera, microphone and voice detection. Nothing here is stored: audio and pictures
// live in memory just long enough to be sent over the call, and the pure helpers also run under Node for tests.
(function (root) {
  'use strict';
  // Voice detection (vad-web 0.0.30, onnxruntime-web 1.22.0) comes from this site only: vendor/vad/, filled by
  // `node tools/live/fetch-vad.mjs`, which checks a SHA-384 hash of every file. No third-party script is loaded.
  var VENDOR = 'vendor/vad/';
  var FRAME_MS = 32, PAUSE_MS = 350, REDEMPTION_MS = 700;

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
  function scaleSize(w, h, max) {
    max = max || 768;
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
  var helpers = { floatTo16kWav: floatTo16kWav, scaleSize: scaleSize, toBase64: toBase64 };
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
        var d = scaleSize(video.videoWidth, video.videoHeight, 768);
        canvas = canvas || document.createElement('canvas');
        canvas.width = d.w; canvas.height = d.h;
        canvas.getContext('2d').drawImage(video, 0, 0, d.w, d.h);
        canvas.toBlob(function (blob) {
          if (!blob) { resolve(null); return; }
          var r = new FileReader();
          r.onload = function () { resolve(String(r.result).split(',')[1] || null); };
          r.onerror = function () { resolve(null); };
          r.readAsDataURL(blob);
        }, 'image/jpeg', 0.7);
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
  function startVad(cb) {   // cb: stream, ended(), onSpeechStart, onSpeechEnd(Float32Array), onMisfire?, onPause
    var ended = { code: 'ended' };
    function gone(v, started) {   // release a detector nobody wants: destroy() only works on one that was started
      var done = started ? v.destroy() : v.start().then(function () { return v.destroy(); });
      Promise.resolve(done).catch(function () { try { v.model.release(); } catch (e) {} });
      return Promise.reject(ended);
    }
    return loadVad().then(function () {
      if (cb.ended()) return Promise.reject(ended);
      var speaking = false, silent = 0, paused = false, b = base();
      return root.vad.MicVAD.new({
        model: 'v5', startOnLoad: false, baseAssetPath: b, onnxWASMBasePath: b,
        positiveSpeechThreshold: 0.5, negativeSpeechThreshold: 0.35,
        redemptionMs: REDEMPTION_MS, preSpeechPadMs: 300, minSpeechMs: 250,
        getStream: function () { return Promise.resolve(new MediaStream(cb.stream.getAudioTracks())); },
        pauseStream: function () { return Promise.resolve(); },        // End stops the tracks, not the detector
        resumeStream: function (st) { return Promise.resolve(st); },
        onSpeechStart: function () { speaking = true; silent = 0; paused = false; cb.onSpeechStart(); },
        onVADMisfire: function () { speaking = false; if (cb.onMisfire) cb.onMisfire(); },
        onSpeechEnd: function (audio) { speaking = false; cb.onSpeechEnd(audio); },
        onFrameProcessed: function (p) {   // a short silence inside a segment tells the server the person may be done
          if (!speaking) return;
          if (p.isSpeech >= 0.5) { silent = 0; paused = false; }
          else if (p.isSpeech < 0.35) { silent += FRAME_MS; if (silent >= PAUSE_MS && !paused) { paused = true; cb.onPause(); } }
        }
      });
    }).then(function (v) {
      if (cb.ended()) return gone(v, false);   // End was pressed while it was loading
      return v.start().then(function () { return cb.ended() ? gone(v, true) : v; });
    });
  }
  function destroyVad(v) { try { var p = v.destroy(); if (p && p.catch) p.catch(function () {}); } catch (e) {} }
  root.LiveMedia = { destroyVad: destroyVad, getMedia: getMedia, grabFrame: grabFrame, clearFrame: clearFrame, loadVad: loadVad, startVad: startVad, toBase64: toBase64 };
})(typeof window !== 'undefined' ? window : globalThis);
