// Live Ali: a photoreal video call with Ali on the Eluvo website. The page (artifact/c-quest.html) exposes
// window.CQuest; this file adds the camera, the hands-free microphone, the WebRTC video and the live socket.
// The message and turn logic is in live-state.js, the camera and voice detection in live-media.js.
// Privacy: nothing here is stored. Audio and camera pictures are held in memory just long enough to send.
(function () {
  'use strict';
  var Q = window.CQuest, M = window.LiveMedia, H = window.LiveHelpers;
  if (!Q || !M || !H || !H.createCallState || !H.normalizeIceServers) return;   // standalone artifact, or a scripts failure: the page stays as it was
  var $ = function (id) { return document.getElementById(id); };
  var ENDED = { code: 'ended' };   // not an error: the call was ended while it was still being set up
  var TXT = {
    noMedia: 'Live needs your camera and microphone. You can keep talking to Ali in text.',
    setup: 'Live mode needs one more setup step on this computer. Run: node tools/live/fetch-vad.mjs',
    pill: { connecting: 'Connecting', listening: 'Listening', thinking: 'Thinking', speaking: 'Speaking', muted: 'Muted', paused: 'Paused' }
  };
  var MOOD = { listening: 'listening', thinking: 'thinking', speaking: 'talking', connecting: 'idle', muted: 'idle', paused: 'idle' };
  var health = null, call = null;
  var btn = $('liveBtn'), video = $('liveVideo'), audio = $('liveAudio'), selfView = $('selfView');
  var pill = $('livePill'), stage = $('liveStage'), muteBtn = $('liveMute'), chipsEl = $('liveChips');
  var repeatBtn = $('liveRepeat'), slowBtn = $('liveSlow'), pauseBtn = $('livePause');

  function note(t) { var n = $('liveNote'); n.textContent = t || ''; n.hidden = !t; }
  function send(c, msg) { if (!c.ended && c.ws && c.ws.readyState === 1) c.ws.send(JSON.stringify(msg)); }
  function check(c) { if (c.ended) throw ENDED; }

  function show(c) {   // the pill: what Ali is doing right now
    var s = c.st.s.paused ? 'paused' : c.muted ? 'muted' : c.st.s.audible ? 'speaking' : c.st.s.srv;
    pill.textContent = TXT.pill[s] || TXT.pill.listening;
    stage.dataset.mood = MOOD[s] || 'idle';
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

  // ---------- Ali's video: WebRTC, receive only ----------
  function postJson(path, body) {
    return Q.fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body || {}) })
      .then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (j) {
          if (j.error === 'avatar_auth') throw { code: 'problem' };   // the server's own key: a video problem, never a code prompt
          if (j.error === 'busy') throw { code: 'busy' };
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
    pc.onconnectionstatechange = function () { if (pc.connectionState === 'failed') end(c, c.st.COPY.problem); };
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
        send(c, { type: 'start', avatarSessionId: sess.session_id });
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
        if (m.type === 'ready') { c.onReady(); return; }
        if (m.type !== 'error') c.accepted = true;   // the server took the start: the video session is the call's now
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
  function forget(c) { if (c.held) { clearTimeout(c.held.timer); c.held = null; } }
  function hold(c, samples) {
    forget(c);
    var h = c.held = { samples: samples, timer: setTimeout(function () { if (c.held === h) c.held = null; }, HOLD_MS) };
  }
  function sync(c) { if (c.held && !c.st.canMerge()) forget(c); }   // after anything that can close the merge
  function startListening(c) {
    return M.startVad({
      stream: c.stream,
      ended: function () { return c.ended; },
      onSpeechStart: function () { c.st.onSpeechStart(); },
      onSpeechRealStart: function () { c.st.onSpeechRealStart(); },
      onMisfire: function () { c.st.onMisfire(); },
      onPause: function () { if (!c.muted) send(c, { type: 'pause' }); },
      onSpeechEnd: function (samples) {
        var t0 = performance.now();
        var wanted = c.st.shouldSendClip();   // before speechEnded clears the flags
        c.st.speechEnded();
        if (!wanted || c.muted || c.ended || samples.length < 3200) return;   // a backchannel over Ali, or under 0.2 s, is not a turn
        var cap = H.MAX_CLIP_S * 16000;
        if (samples.length > cap) samples = samples.subarray(samples.length - cap);
        M.grabFrame(selfView).then(function (frame) {
          if (c.ended || c.muted) return;
          // Ali is still thinking about the last turn: this one goes on from it, so both go as one turn (the server drops
          // the old one), unless together they would pass the cap
          var joined = c.held && c.st.canMerge() ? H.joinClips(c.held.samples, samples, 16000) : null;
          if (!c.st.turnSent(!!joined)) return;   // paused while the picture was taken: dropped
          var clip = joined || samples;
          hold(c, clip);
          send(c, { type: 'turn', audio: H.toBase64(H.floatTo16kWav(clip, 16000)), frame: frame || undefined, state: Q.getState(), history: Q.getHistory(), vadMs: Math.round(performance.now() - t0) });
        });
      }
    }).then(function (v) {
      if (c.ended) { M.destroyVad(v); return; }
      c.vad = v;
    });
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
  function end(c, message, needCode) {   // safe to call twice, and at any point of the set-up
    if (!c || c.ended) return;
    c.st.end();   // marks the call ended, and saves what Ali had started to say
    c.ended = true;
    forget(c);   // the last turn's audio is let go
    release(c);
    if (c.abort) c.abort();
    if (c.ws) { c.ws.onopen = c.ws.onmessage = c.ws.onerror = c.ws.onclose = null; try { c.ws.close(1000); } catch (e) {} }
    if (c.dc) c.dc.onmessage = null;
    if (c.pc) { c.pc.ontrack = c.pc.onconnectionstatechange = null; try { c.pc.close(); } catch (e) {} }
    if (c.vad) M.destroyVad(c.vad);
    if (c.stream) c.stream.getTracks().forEach(function (t) { t.stop(); });   // the camera light goes off
    [video, audio, selfView].forEach(function (el) { el.srcObject = null; });
    M.clearFrame();
    if (call === c) call = null;
    btn.disabled = false;
    resetControls();
    Q.setLiveActive(false);
    note(message || '');
    if (needCode) Q.needCode();
  }
  function begin() {
    if (call) return;
    note('');
    if (health && health.locked && !Q.code()) { Q.needCode(); return; }
    if (!navigator.mediaDevices || !window.RTCPeerConnection) { note(TXT.noMedia); return; }
    var c = call = { ended: false, muted: false };
    c.st = H.createCallState({
      q: Q, send: function (m) { send(c, m); },
      openers: function () { return Q.openers ? Q.openers() : []; },
      ui: { note: note, end: function (m, nc) { end(c, m, nc); }, show: function () { show(c); }, chips: function (list) { drawChips(c, list); },
        controls: drawControls }
    });
    btn.disabled = true;
    if (Q.stopDictation) Q.stopDictation();   // the dictation microphone must not run beside the call
    M.loadVad().then(function () {   // the voice-detection files first, so a missing setup never asks for the camera
      check(c);
      return M.getMedia().catch(function () { throw { code: 'nomedia' }; });   // the first and only time the camera and microphone are asked for
    }).then(function (stream) {
      c.stream = stream;
      if (c.ended) { stream.getTracks().forEach(function (t) { t.stop(); }); throw ENDED; }   // ended during the permission prompt: release it now
      selfView.srcObject = stream; selfView.play().catch(function () {});
      Q.setLiveActive(true); show(c); Q.setSubtitle('Connecting to Ali…', '');
      return postJson('/avatar/sessions');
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
      end(c, code === 'busy' ? m.busy : code === 'rate_limited' ? m.rate : code === 'setup' ? TXT.setup : code === 'nomedia' ? TXT.noMedia : code === 'need_code' ? '' : m.problem, code === 'need_code');
    })
    .then(function () { if (call === null) btn.disabled = false; });
  }
  btn.addEventListener('click', begin);
  $('liveEnd').addEventListener('click', function () { end(call, ''); });
  muteBtn.addEventListener('click', function () {   // the microphone is off; Ali may keep talking
    var c = call; if (!c || c.ended || !c.stream) return;
    c.muted = !c.muted;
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
  pauseBtn.addEventListener('click', function () {   // Ali stops, and nothing is heard until Resume
    var c = call; if (!c || c.ended || !c.stream) return;
    if (c.st.s.paused) c.st.resume(); else c.st.pause();
    sync(c);
    applyMic(c);
    toggle(pauseBtn, c.st.s.paused, 'Resume', 'Pause');
    show(c);
  });
  $('liveStoryBtn').addEventListener('click', function () { $('storyBtn').click(); });
  $('liveLogBtn').addEventListener('click', function () { $('logBtn').click(); });
  window.addEventListener('pagehide', function () { end(call, ''); });

  // ---------- is Live switched on? ----------
  Q.fetch('/api/health').then(function (r) { return r.ok ? r.json() : null; }).then(function (h) {
    health = h;
    if (h && h.live === true) Q.setLiveAvailable(true);
  }).catch(function () {});
})();
