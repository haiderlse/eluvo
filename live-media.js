// Live Kim, the browser's camera, microphone and voice detection. Nothing here is stored: audio and pictures
// live in memory just long enough to be sent over the call, and the pure helpers also run under Node for tests.
(function (root) {
  'use strict';
  // Voice detection (vad-web 0.0.30, onnxruntime-web 1.22.0) comes from this site only: vendor/vad/, filled by
  // `node tools/live/fetch-vad.mjs`, which checks a SHA-384 hash of every file. No third-party script is loaded.
  var VENDOR = 'vendor/vad/';
  var FRAME_MS = 32, PAUSE_MS = 350, BARGE_MS = 400;   // BARGE_MS: speech needed before Kim is cut off
  // PRE_SPEECH_MS: audio kept before the first frame the detector calls speech. That frame comes 0-300 ms after the
  // sound really starts, so 300 ms left a quiet first syllable cut or bare (measured, Task 3.1); 500 ms keeps a margin.
  var PRE_SPEECH_MS = 500;
  // MIN_SPEECH_MS: the least speech the detector sends as a segment at all (shorter is a misfire).
  // The end of a turn (live-turn.js; server/README.md, "When Kim answers"). In every segment the detector would send,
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
  // A sentence that goes on while Kim is still thinking about the last turn joins it: one turn whose audio is the last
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
  // Barge-in: speech that lasts bargeMs makes the segment real speech, which stops Kim. A segment can now stay open for
  // 1.6 s of quiet (REDEMPTION_MS), so the count starts again after resetMs of quiet (the plain 0.7 s pause): short
  // sounds far apart ("mm" … "right") never add up. Silence and speech are counted as the detector counts them.
  // frame(p) gives true once, on the frame that makes it real. o.person(): optional, whether the segment so far counts
  // as the person (isPerson); until it does, the segment is not real, and each later speech frame asks again.
  function createBarge(o) {
    var frameMs = o.frameMs, bargeMs = o.bargeMs, resetMs = o.resetMs, person = o.person, voiced = 0, silent = 0, real = false;
    return {
      start: function () { voiced = 0; silent = 0; real = false; },
      frame: function (p) {
        if (real) return false;
        if (p >= BARGE_P) {
          silent = 0; voiced += frameMs;
          if (voiced >= bargeMs && (!person || person())) { real = true; return true; }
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
  // rescue.lenMs or more, it has rescue.n35 frames of 0.35 or more, and its peak is rescue.peak or more. The page also
  // asks that it is the person's level, clearly above the room (isPerson). Whisper is then the judge: an empty
  // transcript is only counted, with no "missed" line.
  // How the page listens depends on what Kim's last reply asked for (live-state.js expectOf: her "expect" tag, or
  // reply buttons on screen):
  //   short   a word or two will do ("Retail or an office?"): a faint one-word answer is rescued, and the detector
  //           ends the turn after a short pause. On the owner's microphone "retail" and "supermarket" scored 2-3
  //           frames of 0.35 and a peak of 0.45-0.51; the old bar (6 frames, peak 0.6) dropped them, and Kim went on
  //           listening.
  //   long    an open question: a pause to think must not end the turn, so the detector waits longer.
  //   normal  nothing known (no tag, no buttons): the wait as it was.
  // The bar for a rescue is the same low one in every mode: people answer an open question in one word too ("What do
  // you enjoy doing?" "Retail."), Kim tags such questions long, and a higher bar there would drop that answer again.
  // redemptionMs applies only while the end-of-turn check runs (listenFor); without it the plain pause stays.
  // A short burst always gets the short wait: every segment starts on it, and gets its mode's wait only once it holds
  // WAIT_SPEECH_MS of speech (createVoiced's count). A bare "Yeah", or a faint "Retail" after a question tagged long,
  // used to wait the whole 2 s before it was even rescued, about 3.7 s to Kim's first word. The cost: an "Um…" on its
  // own can now go as a turn after the short wait; what follows while Kim thinks joins it (the merge, joinClips).
  var WAIT_SPEECH_MS = 600;
  var LISTEN = {
    short: { redemptionMs: 700, rescue: { lenMs: 450, n35: 2, peak: 0.45 } },
    normal: { redemptionMs: REDEMPTION_MS, rescue: { lenMs: 450, n35: 2, peak: 0.45 } },
    long: { redemptionMs: 2000, rescue: { lenMs: 450, n35: 2, peak: 0.45 } }
  };
  function listenMode(expect) { return LISTEN.hasOwnProperty(expect) ? LISTEN[expect] : LISTEN.normal; }
  var RESCUE = LISTEN.normal.rescue;
  function rescuable(st, guide, expect) {
    var r = listenMode(expect).rescue;
    return guide === 'quiet' && !!st && st.lenMs >= r.lenMs && st.n35 >= r.n35 && st.peak >= r.peak;
  }
  // the silence the detector waits before it ends a turn itself. smart: the end-of-turn check is running. speechMs: the
  // speech in the segment so far (0 between segments, so the next one starts short).
  function listenFor(expect, smart, speechMs) {
    if (!smart) return PLAIN_REDEMPTION_MS;
    return speechMs >= WAIT_SPEECH_MS ? listenMode(expect).redemptionMs : LISTEN.short.redemptionMs;
  }
  // The detector's settings change with the moment, and are asked for on every frame: dial(want) passes on only the
  // ones that differ from the last time, so the detector is set when something changes and not 31 times a second.
  // A setting is remembered only once set() has taken it: if the detector refuses one, it is tried again next time.
  function createDial(set) {
    var cur = {};
    return function (want) {
      var diff = null, k;
      for (k in want) if (want.hasOwnProperty(k) && want[k] !== cur[k]) { diff = diff || {}; diff[k] = want[k]; }
      if (!diff) return false;
      try { set(diff); } catch (e) { return false; }
      for (k in diff) cur[k] = diff[k];
      return true;
    };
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
  // Only the person in front of the screen counts (bug-background-report.md). A webcam microphone also hears a TV or
  // people nearby, and the detector takes their voices for speech. The person sits close, so their voice is clearly
  // louder than the room. Each 16 kHz frame's level (frameDb) is kept, as numbers in memory only, for about LEVEL.bgMs.
  // The background is LEVEL.bgPct of those frames, leaving out the person's own turns (segments sent as turns) and the
  // segment being decided, except what of it played under her voice (the echo canceller leaves the room under it, and
  // the person rarely talks over her): voices further away are part of it. A continuous background keeps the detector's
  // segment open, so an answer can sit inside a long segment of the TV: a segment's level is its loudest LEVEL.winMs
  // (power mean). isPerson: a segment counts as the person only when it is LEVEL.margin dB or more above the background;
  // and, while other voices are about (LEVEL.bgSpeech of the background frames are speech), not more than
  // LEVEL.belowPerson dB below the person's own level, learned from their last LEVEL.personKeep transcribed turns
  // (personLevel).
  // In a quiet room the background is the room's hiss, so a faint answer still passes.
  var LEVEL = { bgMs: 12000, bgPct: 0.8, minBgMs: 1000, winMs: 500, longMs: 4000, margin: 8, belowPerson: 10, bgSpeech: 0.25, personKeep: 5 };
  function frameDb(samples) {
    var s = 0, n = samples.length;
    for (var i = 0; i < n; i++) s += samples[i] * samples[i];
    return 10 * Math.log10((n ? s / n : 0) + 1e-12);
  }
  // the person's own level: the second loudest of their last transcribed turns (the loudest alone while there is one).
  // A turn of the room that slipped through (sent before the background was known, and transcribed) is quieter than
  // the person, so it cannot pull the level down; one odd loud turn cannot push it up.
  function personLevel(xs) {
    if (!xs.length) return null;
    var a = xs.slice().sort(function (x, y) { return y - x; });
    return a.length > 1 ? a[1] : a[0];
  }
  function round1(v) { return v === null ? null : Math.round(v * 10) / 10; }
  // o.frameMs; o.audible(): her voice plays now. frame(samples, p): every frame the detector scored, in order. start():
  // a segment begins (the frame just given is its first); end(): it ended, and its level; settle(kept): kept, it was
  // sent as the person's turn (its frames leave the background, and its level waits for heard()), or else it is the
  // room's. heard(): the person's last sent turn came back with words. reset(): forget a segment half-way (mute, pause).
  // level(): {db: the segment so far, or null; bg; bgSpeech; person}, levels in dBFS, or null while not known.
  var OUT = -1;   // a frame that is not the room's: the person's turn, or a segment forgotten half-way
  function createLevels(o) {
    var cap = Math.round(LEVEL.bgMs / o.frameMs), minBg = Math.round(LEVEL.minBgMs / o.frameMs), win = Math.max(1, Math.round(LEVEL.winMs / o.frameMs));
    var audible = o.audible || function () { return false; };
    var dbs = new Float32Array(cap), sp = new Uint8Array(cap), aud = new Uint8Array(cap), tag = new Int32Array(cap), pos = new Int32Array(cap), count = 0, at = 0;
    var longF = Math.round(LEVEL.longMs / o.frameMs);
    var seg = null, ids = 0, pending = null, person = [], held = null;
    function bgLevel() {
      var a = [], n = 0, cur = seg && !seg.ended ? seg.id : null;
      for (var i = 0; i < count; i++) {
        // the segment being decided is left out, except what played under her voice and what is older than longMs: a
        // voice that has gone on that long without a pause is the room's (an answer is shorter)
        if (tag[i] === OUT || (tag[i] === cur && !aud[i] && pos[i] >= seg.pw.length - longF)) continue;
        a.push(dbs[i]); n += sp[i];
      }
      if (a.length < minBg) return held || { bg: null, speech: false };   // the person talked for most of it: the last known
      a.sort(function (x, y) { return x - y; });
      held = { bg: a[Math.min(a.length - 1, Math.floor(a.length * LEVEL.bgPct))], speech: n >= a.length * LEVEL.bgSpeech };
      return held;
    }
    function segDb() {   // the loudest win frames in a row (all of it, when shorter)
      if (!seg || !seg.pw.length) return null;
      var w = Math.min(win, seg.pw.length), sum = 0, best = 0;
      for (var i = 0; i < seg.pw.length; i++) {
        sum += seg.pw[i];
        if (i >= w) sum -= seg.pw[i - w];
        if (i >= w - 1 && sum > best) best = sum;
      }
      return 10 * Math.log10(best / w + 1e-12);
    }
    function level() {
      var b = bgLevel();
      return { db: round1(segDb()), bg: round1(b.bg), bgSpeech: b.speech, person: round1(personLevel(person)) };
    }
    function drop(id) { for (var i = 0; i < count; i++) if (tag[i] === id) tag[i] = OUT; }
    function settle(kept) {
      if (!seg) return;
      // only a segment judged the person against a known background leaves it (one sent before anything was known may
      // well be the room)
      if (kept) { pending = segDb(); if (seg.bgKnown) drop(seg.id); }
      seg = null;
    }
    var lastAt = -1;
    return {
      frame: function (samples, p) {
        var db = frameDb(samples);
        dbs[at] = db; sp[at] = p >= 0.5 ? 1 : 0; aud[at] = audible() ? 1 : 0; tag[at] = seg && !seg.ended ? seg.id : 0; pos[at] = seg && !seg.ended ? seg.pw.length : 0;
        if (seg && !seg.ended) seg.pw.push(Math.pow(10, db / 10));
        lastAt = at; at = (at + 1) % cap; if (count < cap) count++;
        return db;   // this frame's level, for the count of words the detector never heard
      },
      start: function () {
        if (seg) settle(false);   // one that was never settled is the room's
        seg = { id: ++ids, pw: [], ended: false };
        if (lastAt >= 0 && tag[lastAt] === 0) { tag[lastAt] = seg.id; pos[lastAt] = 0; seg.pw.push(Math.pow(10, dbs[lastAt] / 10)); }   // the frame that started it
        lastAt = -1;
      },
      end: function () { if (!seg) return null; var lv = level(); seg.ended = true; seg.bgKnown = lv.bg !== null; return lv; },
      settle: settle,
      heard: function () {
        if (pending !== null) { person.push(pending); if (person.length > LEVEL.personKeep) person.shift(); }
        pending = null;
      },
      reset: function () { if (seg) drop(seg.id); seg = null; lastAt = -1; },
      level: level
    };
  }
  // Words the detector never hears. A word that scores under the start threshold on every frame is no segment at
  // all, so no rule above ever sees it and nothing showed it happened. This counts them: a run of frames clearly
  // above the room (UNHEARD.margin dB, more than isPerson asks, so only a close voice or a loud noise counts) that
  // lasts UNHEARD.minMs and started no segment is reported once, when it ends (UNHEARD.gapMs of quiet), as numbers
  // only: its length, the detector's best score in it, and its level. busy: a segment is open (the detector did hear
  // it), or Kim is not quiet, or the microphone is off: nothing is counted, and a run in progress is dropped.
  var UNHEARD = { margin: 12, minMs: 250, gapMs: 100 };
  function createUnheard(o) {
    var frameMs = o.frameMs, run = 0, gap = 0, peak = 0, top = -Infinity;
    function reset() { run = 0; gap = 0; peak = 0; top = -Infinity; }
    return {
      frame: function (db, bg, p, busy) {
        if (busy || typeof bg !== 'number') { reset(); return null; }
        if (db >= bg + UNHEARD.margin) { run += frameMs + gap; gap = 0; if (p > peak) peak = p; if (db > top) top = db; return null; }
        if (!run) return null;
        gap += frameMs;
        if (gap < UNHEARD.gapMs) return null;
        var out = run >= UNHEARD.minMs ? { lenMs: run, peak: Math.round(peak * 100) / 100, db: round1(top) } : null;
        reset();
        return out;
      },
      reset: reset
    };
  }
  function isPerson(lv) {
    if (!lv || typeof lv.db !== 'number' || typeof lv.bg !== 'number') return true;   // nothing measured: as before
    if (lv.db < lv.bg + LEVEL.margin) return false;
    if (lv.bgSpeech && typeof lv.person === 'number' && lv.db < lv.person - LEVEL.belowPerson) return false;
    return true;
  }
  // Why an ended segment is not sent, or null to send it: a voice further away (background), a backchannel or a noise
  // over the guide (ignored_noise), or under 0.2 s (too_short). o: {wanted: shouldSendClip(), samples: its length, level}.
  function dropReason(o) {
    if (!isPerson(o.level)) return 'background';
    if (!o.wanted) return 'ignored_noise';
    if (o.samples < 3200) return 'too_short';
    return null;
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
    POSITIVE_P: POSITIVE_P, NEGATIVE_P: NEGATIVE_P, BARGE_P: BARGE_P, RESCUE: RESCUE, LISTEN: LISTEN, WAIT_SPEECH_MS: WAIT_SPEECH_MS, listenFor: listenFor, createDial: createDial, rescuable: rescuable, createClipRing: createClipRing,
    LEVEL: LEVEL, frameDb: frameDb, createLevels: createLevels, isPerson: isPerson, dropReason: dropReason, UNHEARD: UNHEARD, createUnheard: createUnheard,
    TURN_CHECK_MS: TURN_CHECK_MS, TURN_DONE_P: TURN_DONE_P, TURN_TIMEOUT_MS: TURN_TIMEOUT_MS, MIN_SPEECH_MS: MIN_SPEECH_MS, REDEMPTION_MS: REDEMPTION_MS, PLAIN_REDEMPTION_MS: PLAIN_REDEMPTION_MS, turnOn: turnOn };
  if (typeof module !== 'undefined' && module.exports) module.exports = helpers;
  if (typeof window === 'undefined') return;
  root.LiveHelpers = helpers;

  // ---------- camera and microphone (only ever called from the Start live click) ----------
  // No automatic gain (bug-background-report.md): it raises the gain whenever only the room is heard, so a TV's loud
  // moments reached the person's own level (-17 against -8 dBFS measured), and only the person counts by being louder.
  function getMedia() {
    return navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: false }, video: { width: 1280 } });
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
        console.warn('Live: no end-of-turn model, so Kim waits for a plain pause (' + ((e && e.message) || 'error') + ')');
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

  // cb: stream, ended(), onSpeechStart, onSpeechRealStart, onSpeechEnd(Float32Array, {speechMs, stats, level}),
  // onUnheard?({lenMs, peak, level}) with guide?() ('quiet' when Kim is silent and the microphone is on): a sound at the
  // person's level that started no segment (createUnheard), numbers only,
  // onMisfire?(stats, clip, {speechMs, level}), onPause, levels? (createLevels: fed every frame and every segment here;
  // the caller settles each ended segment), person?() (whether the segment so far counts as the person: until it does,
  // it is not real speech and stops nothing). stats: the segment's numbers (createSegStats), for the reason line of a
  // segment that is not sent, and to decide a rescue (rescuable). level: its level and the background's (levels.end()). clip(): the misfire's audio from our own ring (pad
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
      var barge = createBarge({ frameMs: FRAME_MS, bargeMs: BARGE_MS, resetMs: PLAIN_REDEMPTION_MS, person: cb.person });
      var levels = cb.levels || null;
      var voiced = createVoiced({ frameMs: FRAME_MS }), stats = createSegStats({ frameMs: FRAME_MS }), lastP = 0;
      var preFrames = Math.floor(PRE_SPEECH_MS / FRAME_MS), spare = null;   // spare: the clip ring while Smart Turn is off
      var unheard = createUnheard({ frameMs: FRAME_MS }), room = null, roomAt = 0;   // words the detector never heard
      function ownRing() { return !turn || !turn.alive(); }
      function misfireClip() { return turn && turn.alive() ? turn.clip() : spare ? spare.clip() : null; }
      var expect = 'normal', smart = false;   // what Kim's last reply asked for; whether the end-of-turn check runs
      var dial = createDial(function (d) { det.setOptions(d); });   // a refusal is caught by the dial, and tried again
      // the detector's settings for this moment (asked on every frame; set only when one changes): how long a pause
      // ends the turn, by what was asked and how much has been said in this segment
      function tune() {
        if (det) dial({ redemptionMs: listenFor(expect, smart, speaking ? voiced.ms() : 0) });
      }
      function plain(why) {   // back to the plain pause, for the rest of this call
        if (turn) turn.off();
        smart = false; tune();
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
      function resetSpeech() { unheard.reset(); speaking = false; silent = 0; paused = false; barge.start(); if (turn) turn.reset(); if (spare) spare.reset(); if (levels) levels.reset(); tune(); }
      function useTurn(v) {   // the model is loaded while the call starts; until then (and without it) the plain pause
        if (!turn) return;
        if (!v.frameProcessor || typeof v.frameProcessor.endSegment !== 'function' || typeof v.handleFrameProcessorEvent !== 'function') {
          turn.off(); return;
        }
        loadTurn().then(function (sess) {
          if (!sess || cb.ended()) { turn.off(); return; }
          smart = true; tune();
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
          if (levels) levels.start();
          if (turn) turn.speechStart();
          if (spare) spare.start();
          tune();
          cb.onSpeechStart();
        },
        onVADMisfire: function () {   // rescued clips skip Smart Turn: the segment has already ended
          speaking = false; tune();   // the next segment starts on the short wait again
          if (turn) turn.misfire();
          var level = levels ? levels.end() : null;
          if (cb.onMisfire) cb.onMisfire(stats.info(), misfireClip, { speechMs: voiced.ms(), level: level });
          else if (levels) levels.settle(false);
        },
        onSpeechEnd: function (audio) {
          speaking = false; tune();
          if (turn && !turn.speechEnd()) return;   // the end-of-turn check already ended this segment
          cb.onSpeechEnd(audio, { speechMs: voiced.ms(), stats: stats.info(), level: levels ? levels.end() : null });
        },
        onFrameProcessed: function (p, frame) {   // a short silence inside a segment tells the server the person may be done
          if (turn && frame) turn.frame(p.isSpeech, frame);
          if (frame && ownRing()) { spare = spare || createClipRing({ seconds: 8, preFrames: preFrames }); spare.push(frame); }
          var db = frame && levels ? levels.frame(frame, p.isSpeech) : null;   // before the barge count, which asks levels about this frame
          if (db !== null && cb.onUnheard) {   // a sound at the person's level that started no segment (createUnheard)
            if (roomAt++ % 8 === 0) room = levels.level().bg;   // the room's level moves slowly: asked 4 times a second
            var u = unheard.frame(db, room, p.isSpeech, speaking || (cb.guide ? cb.guide() !== 'quiet' : false));
            if (u) cb.onUnheard({ lenMs: u.lenMs, peak: u.peak, level: { db: u.db, bg: room } });
          }
          lastP = p.isSpeech;
          if (!speaking) return;
          voiced.frame(p.isSpeech); stats.frame(p.isSpeech);
          tune();   // enough speech in this segment for the mode's own wait?
          if (barge.frame(p.isSpeech) && cb.onSpeechRealStart) cb.onSpeechRealStart();
          if (p.isSpeech >= 0.5) { silent = 0; paused = false; }
          else if (p.isSpeech < 0.35) { silent += FRAME_MS; if (silent >= PAUSE_MS && !paused) { paused = true; cb.onPause(); } }
        }
      }).then(function (v) {
        v.resetSpeech = resetSpeech; v.turn = turn; det = v;
        // how to listen for the next answer (short, long or normal): the page calls it after each of Kim's replies
        v.setExpect = function (mode) { expect = mode; tune(); };
        tune(); useTurn(v); return v;
      });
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
