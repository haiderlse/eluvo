// Live Ali, the browser's camera, microphone and voice detection. Nothing here is stored: audio and pictures
// live in memory just long enough to be sent over the call, and the pure helpers also run under Node for tests.
(function (root) {
  'use strict';
  var VAD_VER = '0.0.30', ORT_VER = '1.22.0';
  var CDN = 'https://cdn.jsdelivr.net/npm/';
  var SOURCES = [
    { ort: CDN + 'onnxruntime-web@' + ORT_VER + '/dist/', vad: CDN + '@ricky0123/vad-web@' + VAD_VER + '/dist/' },
    { ort: 'vendor/vad/', vad: 'vendor/vad/' }
  ];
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

  // ---------- voice detection: the CDN first, then the copy in vendor/vad/ ----------
  function loadScript(url) {
    return new Promise(function (resolve, reject) {
      var s = document.createElement('script'), t = setTimeout(function () { s.remove(); reject(new Error('timeout')); }, 10000);
      s.src = url; s.async = true;
      s.onload = function () { clearTimeout(t); resolve(); };
      s.onerror = function () { clearTimeout(t); s.remove(); reject(new Error('load')); };
      document.head.appendChild(s);
    });
  }
  function abs(p) { return /^https?:/.test(p) ? p : new URL(p, document.baseURI).href; }
  function create(src, cb) {
    var ort = abs(src.ort), vad = abs(src.vad);
    return loadScript(ort + 'ort.wasm.min.js').then(function () { return loadScript(vad + 'bundle.min.js'); }).then(function () {
      var speaking = false, silent = 0, paused = false;
      return root.vad.MicVAD.new({
        model: 'v5', startOnLoad: false, baseAssetPath: vad, onnxWASMBasePath: ort,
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
    });
  }
  function startVad(cb) {   // cb: stream, onSpeechStart, onSpeechEnd(Float32Array), onPause
    var i = 0, last = null;
    function next() {
      if (i >= SOURCES.length) return Promise.reject(last || new Error('vad'));
      return create(SOURCES[i++], cb).catch(function (e) { last = e; return next(); });
    }
    return next().then(function (v) { return v.start().then(function () { return v; }); });
  }
  root.LiveMedia = { getMedia: getMedia, grabFrame: grabFrame, startVad: startVad, toBase64: toBase64 };
})(typeof window !== 'undefined' ? window : globalThis);
