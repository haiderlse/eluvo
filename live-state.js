// Live Ali, the message and turn logic of one call, with no browser in it: server messages and avatar events
// go in, and calls on a CQuest-shaped object (q), a send function and a small ui object come out.
// Also loadable in Node, for tests. Nothing is stored here.
(function (root) {
  'use strict';
  var COPY = {
    busy: 'Ali is with someone right now. Try again in a few minutes.',
    problem: "Ali's live video had a problem.",
    rate: 'Ali needs a short break. Try again in a little while.',
    badAudio: 'I could not hear that clearly. Say it again?',
    tooLong: 'That was a long one. Try a shorter piece.'
  };

  function createCallState(o) {
    var q = o.q, send = o.send, ui = o.ui;
    // srv: what the server last said Ali is doing. audible: his voice is playing right now (avatar events).
    // ignoring: we interrupted him, so replies still in flight belong to the cut turn until the next transcript.
    var s = { ended: false, srv: 'connecting', audible: false, awaitSpoke: false, ignoring: false, turn: null, tail: false };
    // tail: the turn was already saved, but the avatar may still be speaking its queued sentences

    function openTurn() { if (!s.turn) s.turn = { sentences: [], spoken: [] }; s.tail = false; return s.turn; }
    function commit(story) {   // once per turn: the turn is cleared before anything is saved
      var t = s.turn;
      if (!t) return;
      s.turn = null; s.tail = true;
      if (!t.sentences.length && !story) return;
      q.addGuide(t.sentences.join(' ') || '…', story || null);
    }

    function onError(m) {
      var c = m.code;
      if (c === 'busy') ui.end(COPY.busy, false);
      else if (c === 'call_ended') ui.end(m.message || COPY.problem, false);
      else if (c === 'need_code') ui.end('', true);
      else if (c === 'rate_limited') ui.note(COPY.rate);
      else if (c === 'bad_audio') ui.note(COPY.badAudio);
      else if (c === 'too_long') ui.note(COPY.tooLong);
      else ui.end(COPY.problem, false);
    }

    // server order for a normal turn: transcript, state thinking, state speaking, reply_delta..., story?, state listening
    function onServer(m) {
      if (s.ended || !m) return;
      var t = m.type;
      if (t === 'error') { onError(m); return; }
      if (t === 'transcript') {
        commit(null);   // a turn still open when the next one starts is saved as it was
        s.ignoring = false; s.tail = false; ui.note('');
        if (m.text) q.addUser(m.text);
      } else if (t === 'state') {
        if (s.ignoring && m.state !== 'listening') return;
        s.srv = m.state;
        if (m.state === 'listening') { commit(null); s.audible = false; }
      } else if (t === 'reply_delta') {
        if (s.ignoring || typeof m.text !== 'string' || !m.text) return;
        openTurn().sentences.push(m.text);
        q.setSubtitle(m.text, '');
      } else if (t === 'story') {
        if (s.ignoring) return;   // the cut turn's story is dropped on purpose: he never finished saying it
        commit(m.state || null);
      }
      ui.show();
    }

    function onAvatar(m) {   // events from the avatar's data channel
      if (s.ended || !m) return;
      if (m.type === 'utterance_start') {
        if (s.ignoring) return;
        s.audible = true;
        if (!s.tail && typeof m.text === 'string' && m.text) openTurn().spoken.push(m.text);   // after the save it only drives audible
        if (s.awaitSpoke) { s.awaitSpoke = false; send({ type: 'spoke' }); }
      } else if (m.type === 'utterance_end') s.audible = false;
      else return;
      ui.show();
    }

    function onSpeechStart() {   // the person started talking
      if (s.ended) return;
      if (s.srv === 'speaking' || s.audible) {
        send({ type: 'interrupt' });
        var t = s.turn;   // keep only what Ali really started to say
        s.turn = null;
        if (t && t.spoken.length) q.addGuide(t.spoken.join(' '), null);
        s.ignoring = true; s.audible = false; s.srv = 'listening';
      }
      send({ type: 'speech_start' });
      ui.show();
    }

    return {
      s: s, COPY: COPY, onServer: onServer, onAvatar: onAvatar, onSpeechStart: onSpeechStart,
      turnSent: function () { if (s.ended) return; s.awaitSpoke = true; s.srv = 'thinking'; ui.show(); },
      helloSent: function () { if (!s.ended) s.awaitSpoke = true; },
      listenReady: function () { if (!s.ended && s.srv === 'connecting') { s.srv = 'listening'; ui.show(); } },
      end: function () {   // the call is over; keep what Ali had really started to say
        if (s.ended) return;
        var t = s.turn;
        s.ended = true; s.turn = null;
        if (t && t.spoken.length) q.addGuide(t.spoken.join(' '), null);
      }
    };
  }

  var api = { createCallState: createCallState };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') root.LiveHelpers = Object.assign(root.LiveHelpers || {}, api);
})(typeof window !== 'undefined' ? window : globalThis);
