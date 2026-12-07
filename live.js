// The call with Kim, Eluvo's AI professional: a photoreal video call on the Eluvo website. The page
// (artifact/c-quest.html) exposes window.CQuest; this file adds the camera, the hands-free microphone, the text box,
// the WebRTC video and the live socket. There is no text-only chat: when video cannot run, the page says why.
// The message and turn logic is in live-state.js, the camera and voice detection in live-media.js.
// Privacy: nothing here is stored. Audio and camera pictures are held in memory just long enough to send.
(function () {
  'use strict';
  var Q = window.CQuest, M = window.LiveMedia, H = window.LiveHelpers;
  if (!Q || !M || !H || !H.createCallState || !H.normalizeIceServers) return;   // a scripts failure: the page stays as it was
  var $ = function (id) { return document.getElementById(id); };
  var ENDED = { code: 'ended' };   // not an error: the call was ended while it was still being set up
  var TXT = {
    // video cannot run: what is wrong and how to fix it. The Call button is the way to try again.
    noMedia: 'Kim needs your camera and microphone for a video call. Allow both for this site (the camera icon in the address bar, or your phone’s settings for this browser), then try again.',
    noRtc: 'This browser can’t make a video call from this page. Open Eluvo in a current Chrome, Edge or Safari, at an https address, then try again.',
    setup: 'Video calls need one more setup step on this computer. Run: node tools/live/fetch-vad.mjs',
    again: ' Try again in a moment.',
    pill: { connecting: 'Connecting', listening: 'Listening', thinking: '{name} is thinking…', speaking: '{name} is speaking', muted: 'Muted', paused: 'Paused' },
    mode: { quest: 'C-Quest', free: 'Free chat' },
    call: 'Call Kim', retry: 'Try the call again', starting: 'Starting the call…'
  };
  // One AI professional. A choice saved by an older page (ali, or kiran) is Kim now, and the old key is let go.
  var guide = { id: H.guideFor ? H.guideFor(null) : 'kim', name: 'Kim' };
  try { guide.id = H.guideFor(localStorage.getItem('cquest-guide')); localStorage.removeItem('cquest-guide'); } catch (e) {}
  var MOOD = { listening: 'listening', thinking: 'thinking', speaking: 'talking', connecting: 'idle', muted: 'idle', paused: 'idle' };
  var health = null, call = null;
  var btn = $('liveBtn'), btnTxt = $('liveBtnTxt'), video = $('liveVideo'), audio = $('liveAudio'), selfView = $('selfView');
  var pill = $('livePill'), stage = $('liveStage'), muteBtn = $('liveMute'), chipsEl = $('liveChips');
  var repeatBtn = $('liveRepeat'), slowBtn = $('liveSlow'), pauseBtn = $('livePause');
  var typeForm = $('liveForm'), typeIn = $('liveText'), typeSend = $('liveSend'), typeCount = $('liveCount');
  function pickedMode() {   // the call chosen before it starts: C-Quest or Free chat
    var r = document.querySelector('input[name="callMode"]:checked');
    return r && r.value === 'free' ? 'free' : 'quest';
  }
  // A call started from a step of the journey ("Talk it through live"): read once, so a later visit to this page is an
  // ordinary one. Its kind of call is picked, and the way back to the step is shown.
  var moment = null;
  try { moment = H.momentFrom ? H.momentFrom(sessionStorage.getItem(H.MOMENT_KEY)) : null; sessionStorage.removeItem(H.MOMENT_KEY); } catch (e) {}
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  // In the call: a switch to the other mode and a mode tag. They are made here, with the Clear free chat buttons.
  var modeBtn = el('button', 'sbtn', 'Free chat');
  modeBtn.type = 'button'; modeBtn.id = 'liveMode'; modeBtn.disabled = true;
  $('liveEnd').parentNode.insertBefore(modeBtn, $('liveEnd'));
  var nameTag = stage.querySelector('.nametag'), modeTag = el('span', 'modetag', TXT.mode.quest);
  modeTag.id = 'liveModeTag';
  nameTag.parentNode.insertBefore(modeTag, nameTag.nextSibling);
  // Clear free chat: on the live stage and in the transcript while a call is in free chat, and outside a call a small
  // link under the Call button while a free chat is saved in this browser. Each asks for a second tap.
  var clearBtns = [mkClear('liveClearFree', 'pill', 'Clear free chat', $('liveLogBtn')),
    mkClear('logClearFree', 'pill', 'Clear free chat', $('logClose')),   // in the dialog's header, beside Close
    mkClear('freeClearLink', 'freeclear', 'Clear free chat history', $('preLinksEnd'))];
  clearBtns[1].style.marginLeft = 'auto';
  function mkClear(id, cls, text, before) {
    var b = el('button', cls, text);
    b.type = 'button'; b.id = id; b.hidden = true; b.dataset.label = text;
    before.parentNode.insertBefore(b, before);
    b.addEventListener('click', function () { clearTap(b); });
    b.addEventListener('blur', function () { disarm(b); });
    return b;
  }
  function disarm(b) { clearTimeout(b._t); b.textContent = b.dataset.label; b.removeAttribute('data-armed'); }
  function clearTap(b) {
    if (!b.hasAttribute('data-armed')) {   // the first tap asks
      b.setAttribute('data-armed', ''); b.textContent = 'Tap again to clear';
      b._t = setTimeout(function () { disarm(b); }, 5000);
      return;
    }
    disarm(b);
    Q.clearFree();
    note('Free chat history cleared.');
    drawClear();
  }
  function drawClear() {   // which of the Clear free chat buttons show now
    var free = !!call && !call.ended && Q.mode() === 'free';
    clearBtns[0].hidden = clearBtns[1].hidden = !free;
    clearBtns[2].hidden = !!call || !(health && health.live === true) || !Q.hasFree();
    clearBtns.forEach(function (b) { if (b.hidden) disarm(b); });
  }

  // what a call has to say once it is over: brought into view, so it is never missed above or below the screen
  function note(t) { var n = $('liveNote'); n.textContent = t || ''; n.hidden = !t; if (t && n.scrollIntoView) { try { n.scrollIntoView({ block: 'center' }); } catch (e) {} } }
  function label(t) { if (btnTxt) btnTxt.textContent = t; }   // the Call button: Call Kim, Starting…, or Try the call again
  function send(c, msg) { if (!c.ended && c.ws && c.ws.readyState === 1) c.ws.send(JSON.stringify(msg)); }
  function check(c) { if (c.ended) throw ENDED; }
  function focusIn(el) { try { el.focus({ preventScroll: true }); } catch (e) {} }   // where a keyboard or a screen reader is now

  function show(c) {   // the pill: what Kim is doing right now (speaking until his whole reply is said), or the mode a switch is going to (it is aria-live)
    var s = c.st.s.paused ? 'paused' : c.muted ? 'muted' : c.st.speaking() ? 'speaking' : c.st.s.srv;
    pill.textContent = c.st.s.switching ? 'Switching to ' + TXT.mode[c.st.s.mode] + '…' : (TXT.pill[s] || TXT.pill.listening).replace('{name}', guide.name);
    stage.dataset.mood = MOOD[s] || 'idle';
  }
  function drawMode(c, m) {   // the switch button names the other mode; the tag names this one
    modeTag.textContent = TXT.mode[m.mode];
    modeBtn.textContent = m.mode === 'quest' ? TXT.mode.free : TXT.mode.quest;
    modeBtn.setAttribute('aria-label', 'Switch to ' + (m.mode === 'quest' ? 'Free chat' : 'C-Quest'));
    modeBtn.disabled = !m.can;
    if (call === c) drawClear();
    if (call === c && c.st) show(c);   // not while the call state is still being made (it draws at once)
  }

  // ---------- before a call: her picture, and the mode picked ----------
  function showFace(list) {   // the server's small thumbnail of her face, when it has one (never the portrait)
    var k = list.filter(function (a) { return a.id === guide.id; })[0], img = $('kimFace');
    if (k && img && /^live\/thumbs\/[a-z0-9_-]+\.jpg$/.test(k.image || '')) img.src = Q.url(k.image);
  }
  Array.prototype.forEach.call(document.querySelectorAll('input[name="callMode"]'), function (r) {
    r.addEventListener('change', function () { if (!call) { Q.setMode(pickedMode()); drawClear(); } });   // the transcript and the story follow the choice
  });
  if (moment) {
    var momentRadio = document.querySelector('input[name="callMode"][value="' + moment.mode + '"]');
    if (momentRadio) { momentRadio.checked = true; Q.setMode(moment.mode); drawClear(); }
    var momentNote = $('momentNote'), momentBack = $('momentBack');
    if (momentNote) { momentNote.textContent = moment.note; momentNote.hidden = false; }
    if (momentBack) { momentBack.textContent = moment.backLabel; momentBack.href = moment.back; momentBack.hidden = false; }
  }

  function drawChips(c, list) {   // the reply buttons: live-state.js decides which, and when
    var focused = chipsEl.contains(document.activeElement);   // removing a focused button would drop keyboard focus
    chipsEl.textContent = '';
    list.forEach(function (item) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'chip'; b.textContent = item.label;
      b.addEventListener('click', function () {
        if (call === c) { c.st.chipTapped(item.text, function () { return M.grabFrame(selfView); }); sync(c); }
      });
      chipsEl.appendChild(b);
    });
    chipsEl.hidden = !list.length;
    if (focused && !list.length && !pauseBtn.disabled) pauseBtn.focus();   // the next control along, not the page top
  }
  function drawControls(on) {   // live-state.js says which call controls work now: none before the call is up
    pauseBtn.disabled = !on.pause; slowBtn.disabled = !on.pace; repeatBtn.disabled = !on.repeat;
  }

  // ---------- the text box: type instead of speaking ----------
  function drawTyping(on) {   // live-state.js: enabled while the call is up, muted or paused included
    typeIn.disabled = !on;
    drawCount();
  }
  function drawCount() {   // Send needs something to send; the count shows only near the limit
    var left = H.typedLeft(typeIn.value);
    typeCount.hidden = left === null;
    typeCount.textContent = left === null ? '' : left + ' left';
    typeSend.disabled = typeIn.disabled || !typeIn.value.trim();
  }
  typeIn.addEventListener('input', drawCount);
  typeForm.addEventListener('submit', function (e) {   // Enter, or Send
    e.preventDefault();
    var c = call; if (!c || c.ended || !c.st) return;
    var wasPaused = c.st.s.paused;
    var going = c.st.typed(typeIn.value, function () { return M.grabFrame(selfView); });
    if (!going) return;   // not sent (a switch is on its way, or nothing to send): the words stay in the box
    typeIn.value = ''; drawCount();
    if (wasPaused) { applyMic(c); toggle(pauseBtn, false, 'Resume', 'Pause'); }   // typing resumed the call
    sync(c); show(c);
  });

  // ---------- Kim's video: WebRTC, receive only ----------
  function postJson(path, body) {
    return Q.fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body || {}) })
      .then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (j) {
          if (j.error === 'avatar_auth') throw { code: 'problem' };   // the server's own key: a video problem, never a code prompt
          if (j.error === 'busy') throw { code: 'busy' };
          if (r.status === 401 && j.error === 'need_signin') throw { code: 'need_signin' };   // signed out: not an access-code matter
          if (r.status === 401 || r.status === 403) throw { code: 'need_code' };
          if (r.status === 429) throw { code: 'rate_limited' };
          if (!r.ok) throw { code: 'problem' };
          return j;
        });
      });
  }
  function gathered(pc) {
    return new Promise(function (resolve) {
      if (pc.iceGatheringState === 'complete') { resolve(); return; }
      var t = setTimeout(resolve, 3000);
      pc.addEventListener('icegatheringstatechange', function () { if (pc.iceGatheringState === 'complete') { clearTimeout(t); resolve(); } });
    });
  }
  function connectVideo(c, sess) {
    var pc = c.pc = new RTCPeerConnection({ iceServers: H.normalizeIceServers(sess.ice_servers) });   // the avatar's strings become RTCIceServer objects
    var remote = new MediaStream();
    pc.addTransceiver('audio', { direction: 'recvonly' });
    pc.addTransceiver('video', { direction: 'recvonly' });
    c.dc = pc.createDataChannel('events');   // the avatar says here when his voice starts and stops
    c.dc.onmessage = function (e) {
      if (c.ended) return;
      var m; try { m = JSON.parse(e.data); } catch (x) { return; }
      c.st.onAvatar(m);
      sync(c);
    };
    pc.ontrack = function (e) {
      if (c.ended) return;
      remote.addTrack(e.track);
      if (e.track.kind === 'video') { video.srcObject = remote; video.play().catch(function () {}); }
      else { audio.srcObject = remote; audio.play().catch(function () {}); }
    };
    // A video that never connects (the caller's network cannot reach Kim, and there is no relay) ends the call with
    // words for that, where a video that drops part way says it had a problem. It is not waited for for ever.
    var up = false;
    function lost() { end(c, up ? c.st.COPY.problem : c.st.COPY.unreachable); }
    c.videoWait = setTimeout(function () { if (!up && !c.ended) lost(); }, VIDEO_WAIT_MS);
    pc.onconnectionstatechange = function () {
      if (pc.connectionState === 'connected') { up = true; clearTimeout(c.videoWait); }
      else if (pc.connectionState === 'failed') lost();
    };
    return pc.createOffer().then(function (o) { check(c); return pc.setLocalDescription(o); }).then(function () { return gathered(pc); })
      .then(function () { check(c); return postJson('/avatar/sessions/' + encodeURIComponent(sess.session_id) + '/offer', { type: 'offer', sdp: pc.localDescription.sdp }); })
      .then(function (ans) { check(c); return pc.setRemoteDescription({ type: ans.type || 'answer', sdp: ans.sdp }); });
  }

  // ---------- the live socket: always settles, even when the call is ended part way ----------
  function openSocket(c, sess) {
    return new Promise(function (resolve, reject) {
      var ws = c.ws = new WebSocket(Q.wsUrl()), done = false;
      function fail(code) { if (!done) { done = true; reject({ code: code }); } }
      c.abort = function () { fail('ended'); };
      c.onReady = function () {
        var start = { type: 'start', avatarSessionId: sess.session_id, mode: c.mode };
        if (moment && c.mode === moment.mode) start.moment = moment.send;
        if (c.guide.id) start.avatar = c.guide.id;
        send(c, start);
        M.grabFrame(selfView).then(function (frame) {
          if (c.ended) { fail('ended'); return; }
          c.st.helloSent();
          send(c, { type: 'hello', state: Q.getState(), history: Q.getHistory(), frame: frame || undefined });
          done = true; resolve();
        });
      };
      ws.onopen = function () { send(c, { type: 'auth', code: Q.code() }); };
      ws.onmessage = function (e) {
        if (c.ended) return;
        var m; try { m = JSON.parse(e.data); } catch (x) { return; }
        if (m.type === 'ready') { c.st.setNudgeMs(m.nudgeMs); c.onReady(); return; }
        if (m.type !== 'error') c.accepted = true;   // the server took the start: the video session is the call's now
        if (m.type === 'transcript' && m.text && c.levels) c.levels.heard();   // the person's last sent turn had words
        c.st.onServer(m);
        sync(c);
      };
      ws.onerror = function () { fail('problem'); };
      ws.onclose = function (e) {
        if (c.ended) return;
        if (!done) { fail(e.code === 4401 ? 'need_code' : 'problem'); return; }
        end(c, e.code === 4401 ? '' : c.st.COPY.problem, e.code === 4401);
      };
    });
  }

  // ---------- hands-free listening ----------
  // The last spoken turn's audio, kept in memory only (never stored) while a sentence that goes on from it can still
  // join it: until his reply to it starts (live-state.js canMerge), the call ends, or HOLD_MS pass.
  var HOLD_MS = 30000;
  var VIDEO_WAIT_MS = 25000;   // how long Kim's video may take to connect before the call says it could not
  function forget(c) { if (c.held) { clearTimeout(c.held.timer); c.held = null; } }
  function hold(c, samples) {
    forget(c);
    var h = c.held = { samples: samples, timer: setTimeout(function () { if (c.held === h) c.held = null; }, HOLD_MS) };
  }
  // why a segment was not sent, as numbers only (never audio or text): which rule dropped it, its length, its frames
  // the detector scored 0.5 or more and 0.35 or more, its peak, and whether the guide's voice played or was owed
  // the segment's level and the room's background level (dBFS), when known
  function diag(path, stats, guide, level) {
    var d = { path: path, guide: guide };
    if (stats) { d.lenMs = stats.lenMs; d.n50 = stats.n50; d.n35 = stats.n35; d.peak = stats.peak; }
    if (level) { if (typeof level.db === 'number') d.db = level.db; if (typeof level.bg === 'number') d.bg = level.bg; }
    return d;
  }
  function sync(c) { if (c.held && !c.st.canMerge()) forget(c); }   // after anything that can close the merge
  function startListening(c) {
    // the room's level and the person's (numbers only, in memory): only a voice clearly louder than the room acts as the
    // person (H.isPerson). Everywhere a sound would act as the person: a turn, a barge-in or an interrupt while the guide
    // thinks (person() below), a merge into the last turn and a rescue (segmentEnded, onMisfire).
    var levels = c.levels = H.createLevels({ frameMs: 32, audible: function () { return c.st.s.audible; } });
    return M.startVad({
      stream: c.stream,
      levels: levels,
      person: function () { return H.isPerson(levels.level()); },
      ended: function () { return c.ended; },
      onSpeechStart: function () { c.st.onSpeechStart(); },
      onSpeechRealStart: function () { c.st.onSpeechRealStart(); },
      // the detector's own misfire (under its minimum of speech): counted on the server as too_short, with no audio.
      // One that looks like speech while the guide is quiet (rescuable, R3-2) is sent as a turn instead, marked
      // rescued, with its audio from our own ring: the detector heard a real answer only faintly.
      onMisfire: function (stats, clip, info) {
        var guide = c.st.guide(), level = info && info.level, can = H.rescuable(stats, guide, c.st.expect());
        var samples = !c.muted && !c.ended && can && H.isPerson(level) && clip ? clip() : null;
        if (samples && samples.length) { segmentEnded(samples, { speechMs: info && info.speechMs, stats: stats, level: level }, true); return; }
        levels.settle(false);
        c.st.onMisfire();
        var bg = can && !H.isPerson(level);   // it looked like speech, but a voice further away
        if (!c.muted) send(c, { type: 'dropped', reason: bg ? 'background' : 'too_short', diag: diag(bg ? 'level' : 'misfire', stats, guide, level) });
      },
      // a sound at the person's level that the detector never took for speech: only counted on the server (numbers,
      // never audio), at most once every 2 s, so the log shows when words are not being heard at all
      guide: function () { return c.muted || c.ended ? 'off' : c.st.guide(); },
      onUnheard: function (info) {
        var t = performance.now();
        if (c.muted || c.ended || (c.unheardAt && t - c.unheardAt < 2000)) return;
        c.unheardAt = t;
        send(c, { type: 'dropped', reason: 'unheard', diag: diag('no_segment', { lenMs: info.lenMs, peak: info.peak }, 'quiet', info.level) });
      },
      onPause: function () { if (!c.muted) send(c, { type: 'pause' }); },
      onSpeechEnd: function (samples, info) { segmentEnded(samples, info, false); }
    }).then(function (v) {
      if (c.ended) { M.destroyVad(v); return; }
      c.vad = v;
      v.setExpect(c.st.expect());   // a reply may have ended while the detector was loading
    });
    // a segment that ended: sent as a turn through the same rules (shouldSendClip, merge), or dropped with its reason.
    // rescued: a misfire sent anyway (above); the server counts it, and gives no "missed" line if Whisper hears nothing.
    function segmentEnded(samples, info, rescued) {
      var t0 = performance.now();
      var wanted = c.st.shouldSendClip(), barged = c.st.barged(), guide = c.st.guide();   // before speechEnded clears the flags
      c.st.speechEnded();
      var level = info && info.level, why = H.dropReason({ wanted: wanted, samples: samples.length, level: level });
      levels.settle(!why && !c.muted && !c.ended);   // only a turn that is sent is the person's: the rest is the room
      if (c.muted || c.ended) return;
      // a voice further away, a backchannel or a noise over Kim, or under 0.2 s, is not a turn: the server only counts why
      if (why) {
        var path = why === 'background' ? 'level' : why === 'too_short' ? 'short_clip' : 'not_wanted';
        send(c, { type: 'dropped', reason: why, diag: diag(path, info && info.stats, guide, level) });
        c.st.dropped();   // it came to nothing: the wait for Kim's check-in starts again
        return;
      }
      var speechMs = info && typeof info.speechMs === 'number' ? info.speechMs : undefined;
      var cap = H.MAX_CLIP_S * 16000;
      if (samples.length > cap) samples = samples.subarray(samples.length - cap);
      M.grabFrame(selfView).then(function (frame) {
        if (c.ended || c.muted) return;
        // Kim is still thinking about the last turn: this one goes on from it, so both go as one turn (the server drops
        // the old one), unless together they would pass the cap
        var joined = c.held && c.st.canMerge() ? H.joinClips(c.held.samples, samples, 16000) : null;
        if (!c.st.turnSent(!!joined)) { send(c, { type: 'dropped', reason: 'paused' }); return; }   // paused while the picture was taken
        var clip = joined || samples;
        hold(c, clip);
        send(c, { type: 'turn', audio: H.toBase64(H.floatTo16kWav(clip, 16000)), frame: frame || undefined, state: Q.getState(), history: Q.getHistory(),
          vadMs: Math.round(performance.now() - t0), speechMs: speechMs, merged: !!joined, barge: barged, rescued: rescued || undefined });
      });
    }
  }

  // ---------- the microphone switch: off while muted or paused ----------
  function applyMic(c) {
    var off = c.muted || c.st.s.paused;
    c.stream.getAudioTracks().forEach(function (t) { t.enabled = !off; });   // while off, no audio goes anywhere
    try { if (c.vad) { if (off) c.vad.pause(); else c.vad.start(); } } catch (e) {}
    if (off) {   // pausing the detector fires no callback: forget the segment it was in, here and in the state unit
      if (c.vad && c.vad.resetSpeech) c.vad.resetSpeech();
      c.st.onMisfire();
    }
  }
  function toggle(b, on, onText, offText) { b.setAttribute('aria-pressed', String(on)); b.textContent = on ? onText : offText; }
  function resetControls() {
    toggle(muteBtn, false, 'Unmute', 'Mute'); toggle(slowBtn, false, 'Normal speed', 'Slower'); toggle(pauseBtn, false, 'Resume', 'Pause');
    drawControls({ pause: false, pace: false, repeat: false });   // the next call enables them once it is up
  }

  // ---------- start and end ----------
  function release(c) {   // a video session the socket never took: close it now rather than at the server's timeout
    if (!c.sess || c.accepted) return;
    Q.fetch('/avatar/sessions/' + encodeURIComponent(c.sess.session_id), { method: 'DELETE', keepalive: true }).catch(function () {});
  }
  function end(c, message, needCode) {   // safe to call twice, and at any point of the set-up. needCode: true (ask for the access code) or 'signin'
    if (!c || c.ended) return;
    var inCall = stage.contains(document.activeElement);   // asked before the stage is hidden
    c.st.end();   // marks the call ended, and saves what Kim had started to say
    c.ended = true;
    forget(c);   // the last turn's audio is let go
    release(c);
    if (c.abort) c.abort();
    if (c.ws) { c.ws.onopen = c.ws.onmessage = c.ws.onerror = c.ws.onclose = null; try { c.ws.close(1000); } catch (e) {} }
    if (c.dc) c.dc.onmessage = null;
    clearTimeout(c.videoWait);
    if (c.pc) { c.pc.ontrack = c.pc.onconnectionstatechange = null; try { c.pc.close(); } catch (e) {} }
    if (c.vad) M.destroyVad(c.vad);
    if (c.stream) c.stream.getTracks().forEach(function (t) { t.stop(); });   // the camera light goes off
    [video, audio, selfView].forEach(function (el) { el.srcObject = null; });
    M.clearFrame();
    if (call === c) call = null;
    btn.disabled = false;
    resetControls();
    modeBtn.disabled = true;
    typeIn.value = ''; drawTyping(false);
    Q.setMode(pickedMode());   // the page shows the conversation of the call picked for next time
    Q.setLiveActive(false);
    drawClear();
    note(message || '');
    label(message ? TXT.retry : TXT.call);   // after a problem, the Call button is the way to try again
    // the stage is gone: focus goes back to Call (or the page, with no Call button), unless the person is elsewhere
    if (inCall || !document.activeElement || document.activeElement === document.body) focusIn(btn.hidden ? $('main') : btn);
    if (needCode === 'signin') { if (Q.needSignIn) Q.needSignIn(); }   // the call ended because the person is signed out: the page says so, with the way back in
    else if (needCode) Q.needCode();
  }
  function begin(mode) {   // mode: 'quest' (C-Quest) or 'free' (Free chat)
    if (call) return;
    note('');
    if (health && health.locked && !Q.code()) { Q.needCode(); return; }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.RTCPeerConnection) { note(TXT.noRtc); label(TXT.retry); return; }
    var c = call = { ended: false, muted: false, mode: mode, guide: guide };
    label(TXT.starting);
    Q.setMode(mode);   // before anything reads the conversation: the greeting gets this mode's state and history
    c.st = H.createCallState({
      q: Q, send: function (m) { send(c, m); }, mode: mode, name: guide.name,
      openers: function () { return Q.openers ? Q.openers() : []; },
      ui: { note: note, end: function (m, nc) { end(c, m, nc); }, show: function () { show(c); }, chips: function (list) { drawChips(c, list); },
        expect: function (mode) { if (c.vad && c.vad.setExpect) c.vad.setExpect(mode); },
        controls: drawControls, typing: drawTyping, mode: function (m) { drawMode(c, m); } }
    });
    btn.disabled = true;
    drawClear();
    M.loadVad().then(function () {   // the voice-detection files first, so a missing setup never asks for the camera
      check(c);
      return M.getMedia().catch(function () { throw { code: 'nomedia' }; });   // the first and only time the camera and microphone are asked for
    }).then(function (stream) {
      c.stream = stream;
      if (c.ended) { stream.getTracks().forEach(function (t) { t.stop(); }); throw ENDED; }   // ended during the permission prompt: release it now
      selfView.srcObject = stream; selfView.play().catch(function () {});
      label(TXT.call);
      Q.setLiveActive(true); show(c); focusIn(stage);   // the call is on screen: focus goes to it ("Video call with Kim")
      Q.setSubtitle('Connecting to ' + c.guide.name + '…', '');
      return postJson('/avatar/sessions', c.guide.id ? { avatar: c.guide.id } : {});
    }).then(function (sess) {
      c.sess = sess;
      if (c.ended) release(c);   // End was pressed while the session was being made
      check(c);
      return connectVideo(c, sess).then(function () { check(c); return openSocket(c, sess); });
    }).then(function () { check(c); return startListening(c); })
    .then(function () { c.st.listenReady(); })   // does not overwrite a state the server already sent
    .catch(function (e) {
      var code = e && e.code;
      if (code === 'ended') { end(c, ''); return; }
      var m = c.st.COPY;
      end(c, code === 'busy' ? m.busy : code === 'rate_limited' ? m.rate : code === 'setup' ? TXT.setup : code === 'nomedia' ? TXT.noMedia : code === 'need_code' || code === 'need_signin' ? '' : m.problem + TXT.again, code === 'need_signin' ? 'signin' : code === 'need_code');
    })
    .then(function () { if (call === null) btn.disabled = false; });
  }
  btn.addEventListener('click', function () { begin(pickedMode()); });
  modeBtn.addEventListener('click', function () {   // C-Quest to Free chat, or back: she greets again in the new mode
    var c = call; if (!c || c.ended) return;
    c.st.switchMode(c.st.s.mode === 'quest' ? 'free' : 'quest', function () { return M.grabFrame(selfView); });
    sync(c);
  });
  $('liveEnd').addEventListener('click', function () { end(call, ''); });
  muteBtn.addEventListener('click', function () {   // the microphone is off; Kim may keep talking
    var c = call; if (!c || c.ended || !c.stream) return;
    c.muted = !c.muted;
    c.st.setMuted(c.muted);   // no check-in after a silence while muted
    applyMic(c);
    toggle(muteBtn, c.muted, 'Unmute', 'Mute');
    show(c);
  });
  repeatBtn.addEventListener('click', function () { var c = call; if (c && !c.ended) c.st.repeat(); });
  slowBtn.addEventListener('click', function () {
    var c = call; if (!c || c.ended) return;
    c.st.pace(!c.st.s.slow);
    toggle(slowBtn, c.st.s.slow, 'Normal speed', 'Slower');
  });
  pauseBtn.addEventListener('click', function () {   // Kim stops, and nothing is heard until Resume
    var c = call; if (!c || c.ended || !c.stream) return;
    if (c.st.s.paused) c.st.resume(); else c.st.pause();
    sync(c);
    applyMic(c);
    toggle(pauseBtn, c.st.s.paused, 'Resume', 'Pause');
    show(c);
  });
  $('liveStoryBtn').addEventListener('click', function () { Q.openStory(this); });
  $('liveLogBtn').addEventListener('click', function () { Q.openLog(); });
  window.addEventListener('pagehide', function () { end(call, ''); });

  // ---------- can Kim take a call? The page asks the server (and asks again on Try again), and says so when she cannot ----------
  drawTyping(false);
  Q.onHealth(function (h) {
    health = h;
    var on = !!h && h.live === true;
    if (on) showFace(Array.isArray(h.avatars) ? h.avatars.filter(function (a) { return a && typeof a.id === 'string'; }) : []);
    Q.setLiveAvailable(on);
    drawClear();
  });
})();
