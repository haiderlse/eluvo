// Live Ali: a photoreal video call with Ali on the Eluvo website. The page (artifact/c-quest.html) exposes
// window.CQuest; this file adds the camera, the hands-free microphone, the WebRTC video and the live socket.
// Privacy: nothing here is stored. Audio and camera pictures are held in memory just long enough to send.
(function () {
  'use strict';
  var Q = window.CQuest, M = window.LiveMedia, H = window.LiveHelpers;
  if (!Q || !M || !H) return;   // standalone artifact, or a scripts failure: the page stays as it was
  var $ = function (id) { return document.getElementById(id); };
  var TXT = {
    busy: 'Ali is with someone right now. Try again in a few minutes.',
    problem: 'Ali’s live video had a problem.',
    noMedia: 'Live needs your camera and microphone. You can keep talking to Ali in text.',
    rate: 'Ali needs a short break. Try again in a little while.',
    badAudio: 'I could not hear that clearly. Say it again?',
    tooLong: 'That was a long one. Try a shorter piece.',
    pill: { connecting: 'Connecting', listening: 'Listening', thinking: 'Thinking', speaking: 'Speaking', muted: 'Muted' }
  };
  var MOOD = { listening: 'listening', thinking: 'thinking', speaking: 'talking', connecting: 'idle', muted: 'idle' };
  var health = null, call = null;
  var btn = $('liveBtn'), video = $('liveVideo'), audio = $('liveAudio'), selfView = $('selfView');
  var pill = $('livePill'), stage = $('liveStage'), muteBtn = $('liveMute');

  function note(t) { var n = $('liveNote'); n.textContent = t || ''; n.hidden = !t; }
  function send(c, msg) { if (c.ws && c.ws.readyState === 1) c.ws.send(JSON.stringify(msg)); }
  function sub(t) { Q.setSubtitle(t, ''); }

  // ---------- the pill: what Ali is doing right now ----------
  function show(c) {
    var s = c.muted ? 'muted' : c.speaking ? 'speaking' : c.srv;
    pill.textContent = TXT.pill[s] || TXT.pill.listening;
    stage.dataset.mood = MOOD[s] || 'idle';
  }

  // ---------- what Ali said goes into the story, once per turn ----------
  function commit(c, story) {
    var t = c.turn;
    if (!t) return;
    c.turn = null;
    if (!t.sentences.length && !story) return;
    Q.addGuide(t.sentences.join(' ') || '…', story || null);
  }
  function openTurn(c) { if (!c.turn) c.turn = { sentences: [], cut: false }; return c.turn; }

  // ---------- messages from the server ----------
  function onMessage(c, m) {
    if (m.type === 'ready') { c.onReady && c.onReady(); return; }
    if (m.type === 'transcript') {
      if (c.turn && c.turn.sentences.length) commit(c, null);
      c.turn = null;
      if (m.text) Q.addUser(m.text);
    } else if (m.type === 'state') {
      c.srv = m.state;
      if (m.state === 'listening') { commit(c, null); c.speaking = false; }
    } else if (m.type === 'reply_delta') {
      if (typeof m.text === 'string' && m.text) { openTurn(c).sentences.push(m.text); sub(m.text); }
    } else if (m.type === 'story') {
      if (c.turn && c.turn.cut) c.turn = null;   // the turn was cut off: what was spoken is already saved
      else commit(c, m.state || null);
    } else if (m.type === 'error') { onError(c, m); return; }
    show(c);
  }
  function onError(c, m) {
    var code = m.code;
    if (code === 'busy') end(c, TXT.busy);
    else if (code === 'call_ended') end(c, m.message || TXT.problem);
    else if (code === 'need_code') end(c, '', true);
    else if (code === 'rate_limited') note(TXT.rate);
    else if (code === 'bad_audio') note(TXT.badAudio);
    else if (code === 'too_long') note(TXT.tooLong);
    else end(c, TXT.problem);
  }

  // ---------- Ali's video: WebRTC, receive only ----------
  function postJson(path, body) {
    return Q.fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body || {}) })
      .then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (j) {
          if (r.status === 401 || r.status === 403) throw { code: 'need_code' };
          if (r.status === 429) throw { code: 'rate_limited' };
          if (!r.ok) throw { code: j.error === 'busy' ? 'busy' : 'problem' };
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
  function onEvent(c, e) {   // the avatar service tells us when his voice starts and stops
    var m;
    try { m = JSON.parse(e.data); } catch (x) { return; }
    if (m.type === 'utterance_start') {
      c.speaking = true; c.audible = true;
      if (c.awaitSpoke) { c.awaitSpoke = false; send(c, { type: 'spoke' }); }
    } else if (m.type === 'utterance_end') { c.speaking = false; c.audible = false; }
    else return;
    show(c);
  }
  function connectVideo(c, sess) {
    var pc = c.pc = new RTCPeerConnection({ iceServers: sess.ice_servers || [] });
    var remote = new MediaStream();
    pc.addTransceiver('audio', { direction: 'recvonly' });
    pc.addTransceiver('video', { direction: 'recvonly' });
    var dc = pc.createDataChannel('events');
    dc.onmessage = function (e) { onEvent(c, e); };
    pc.ontrack = function (e) {
      remote.addTrack(e.track);
      if (e.track.kind === 'video') { video.srcObject = remote; video.play().catch(function () {}); }
      else { audio.srcObject = remote; audio.play().catch(function () {}); }
    };
    pc.onconnectionstatechange = function () { if (pc.connectionState === 'failed') end(c, TXT.problem); };
    return pc.createOffer().then(function (o) { return pc.setLocalDescription(o); }).then(function () { return gathered(pc); })
      .then(function () { return postJson('/avatar/sessions/' + encodeURIComponent(sess.session_id) + '/offer', { type: 'offer', sdp: pc.localDescription.sdp }); })
      .then(function (ans) { return pc.setRemoteDescription({ type: ans.type || 'answer', sdp: ans.sdp }); });
  }

  // ---------- the live socket ----------
  function openSocket(c, sess) {
    return new Promise(function (resolve, reject) {
      var ws = c.ws = new WebSocket(Q.wsUrl()), done = false;
      function fail(code) { if (!done) { done = true; reject({ code: code }); } }
      c.onReady = function () {
        send(c, { type: 'start', avatarSessionId: sess.session_id });
        M.grabFrame(selfView).then(function (frame) {
          if (c.ended) return;
          c.awaitSpoke = true;
          send(c, { type: 'hello', state: Q.getState(), history: Q.getHistory(), frame: frame || undefined });
          done = true; resolve();
        });
      };
      ws.onopen = function () { send(c, { type: 'auth', code: Q.code() }); };
      ws.onmessage = function (e) { var m; try { m = JSON.parse(e.data); } catch (x) { return; } onMessage(c, m); };
      ws.onerror = function () { fail('problem'); };
      ws.onclose = function (e) {
        if (!done) { fail(e.code === 4401 ? 'need_code' : 'problem'); return; }
        if (!c.ended) end(c, e.code === 4401 ? '' : TXT.problem, e.code === 4401);
      };
    });
  }

  // ---------- hands-free listening ----------
  function startListening(c) {
    return M.startVad({
      stream: c.stream,
      onSpeechStart: function () {
        // talking over Ali: he stops now, and what he had already said stays in the story
        if (c.srv === 'speaking' || c.audible) {
          send(c, { type: 'interrupt' });
          if (c.turn) { c.turn.cut = true; commit(c, null); c.turn = { sentences: [], cut: true }; }
          c.speaking = false; c.audible = false; c.srv = 'listening';
        }
        send(c, { type: 'speech_start' });
        show(c);
      },
      onPause: function () { send(c, { type: 'pause' }); },
      onSpeechEnd: function (samples) {
        var t0 = performance.now();
        if (c.muted || c.ended || samples.length < 3200) return;   // under 0.2 s is not a turn
        if (samples.length > 30 * 16000) samples = samples.subarray(samples.length - 30 * 16000);
        var wav = H.floatTo16kWav(samples, 16000);
        M.grabFrame(selfView).then(function (frame) {
          if (c.ended) return;
          c.awaitSpoke = true; c.srv = 'thinking';
          send(c, { type: 'turn', audio: H.toBase64(wav), frame: frame || undefined, state: Q.getState(), history: Q.getHistory(), vadMs: Math.round(performance.now() - t0) });
          show(c);
        });
      }
    }).then(function (v) { c.vad = v; });
  }

  // ---------- start and end ----------
  function end(c, message, needCode) {
    if (!c || c.ended) return;
    c.ended = true;
    if (c.turn && c.turn.sentences.length) commit(c, null);
    try { if (c.vad) c.vad.destroy(); } catch (e) {}
    if (c.stream) c.stream.getTracks().forEach(function (t) { t.stop(); });   // the camera light goes off
    try { if (c.ws) { c.ws.onclose = null; c.ws.close(1000); } } catch (e) {}
    try { if (c.pc) { c.pc.onconnectionstatechange = null; c.pc.close(); } } catch (e) {}
    [video, audio, selfView].forEach(function (el) { el.srcObject = null; });
    if (call === c) call = null;
    muteBtn.setAttribute('aria-pressed', 'false'); muteBtn.textContent = 'Mute';
    Q.setLiveActive(false);
    note(message || '');
    if (needCode) Q.needCode();
  }
  function begin() {
    if (call) return;
    note('');
    if (health && health.locked && !Q.code()) { Q.needCode(); return; }
    if (!navigator.mediaDevices || !window.RTCPeerConnection) { note(TXT.noMedia); return; }
    var c = call = { ended: false, muted: false, speaking: false, audible: false, srv: 'connecting', turn: null, awaitSpoke: false };
    btn.disabled = true;
    M.getMedia().then(function (stream) {   // the first and only time the camera and microphone are asked for
      c.stream = stream;
      if (c.ended) { stream.getTracks().forEach(function (t) { t.stop(); }); return; }
      selfView.srcObject = stream; selfView.play().catch(function () {});
      Q.setLiveActive(true); show(c); sub('Connecting to Ali…');
      return postJson('/avatar/sessions').then(function (sess) {
        return connectVideo(c, sess).then(function () { return openSocket(c, sess); });
      }).then(function () { return startListening(c); }).then(function () {
        if (c.ended) return;
        c.srv = 'listening'; show(c);
      });
    }, function () { call = null; note(TXT.noMedia); })
    .catch(function (e) {
      var code = e && e.code;
      end(c, code === 'busy' ? TXT.busy : code === 'rate_limited' ? TXT.rate : code === 'need_code' ? '' : TXT.problem, code === 'need_code');
    })
    .then(function () { btn.disabled = false; });
  }
  btn.addEventListener('click', begin);
  $('liveEnd').addEventListener('click', function () { end(call, ''); });
  muteBtn.addEventListener('click', function () {
    var c = call; if (!c) return;
    c.muted = !c.muted;
    c.stream.getAudioTracks().forEach(function (t) { t.enabled = !c.muted; });
    try { if (c.vad) { if (c.muted) c.vad.pause(); else c.vad.start(); } } catch (e) {}
    muteBtn.setAttribute('aria-pressed', String(c.muted)); muteBtn.textContent = c.muted ? 'Unmute' : 'Mute';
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
