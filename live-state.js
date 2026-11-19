// Live Ali, the message and turn logic of one call, with no browser in it: server messages and avatar events
// go in, and calls on a CQuest-shaped object (q), a send function and a small ui object come out.
// ui: note(text), end(message, needCode), show(), chips(list of {label, text}: the reply buttons to draw now).
// Also loadable in Node, for tests. Nothing is stored here.
(function (root) {
  'use strict';
  var COPY = {
    busy: 'Ali is with someone right now. Try again in a few minutes.',
    problem: "Ali's live video had a problem.",
    rate: 'Ali needs a short break. Try again in a little while.',
    badAudio: 'I could not hear that clearly. Say it again?',
    tooLong: 'That was a long one. Try a shorter piece.',
    retry: 'Ali could not answer just then. Say it again?'
  };
  // errors that cost one turn, not the call: a short note, and the call goes on
  var NOTE = {
    stt_failed: COPY.badAudio, brain_failed: COPY.retry, brain_timeout: COPY.retry, refused: COPY.retry,
    bad_request: COPY.retry, rate_limited: COPY.rate, bad_audio: COPY.badAudio, too_long: COPY.tooLong
  };

  var MAX_TEXT = 300, MAX_CHIPS = 3, CHIP_CHARS = 60;   // a tapped reply: the server takes up to 300 characters

  // A story's chips: up to three short strings, each a button whose label is also what it sends.
  function chipsOf(v) {
    if (!Array.isArray(v)) return [];
    return v.filter(function (c) { return typeof c === 'string' && c.trim(); }).slice(0, MAX_CHIPS)
      .map(function (c) { var t = c.trim().slice(0, CHIP_CHARS); return { label: t, text: t }; });
  }
  // The page's opening chips, as [label, text] pairs (the label can be shorter than what it sends).
  function openersOf(list) {
    if (!Array.isArray(list)) return [];
    return list.filter(function (c) { return Array.isArray(c) && typeof c[0] === 'string' && typeof c[1] === 'string' && c[1].trim(); })
      .map(function (c) { return { label: c[0], text: c[1] }; });
  }

  var ABBREVIATIONS = { mr: 1, mrs: 1, ms: 1, dr: 1 };
  // A piece's sentences, cut with the server's rule (reply.mjs): . ! or ? followed by a space, not after Mr, Dr...
  function sentencesOf(text) {
    var out = [], from = 0;
    for (var i = 0; i < text.length - 1; i++) {
      var ch = text.charAt(i);
      if ((ch !== '.' && ch !== '!' && ch !== '?') || !/\s/.test(text.charAt(i + 1))) continue;
      var w = ch === '.' && /([A-Za-z]+)$/.exec(text.slice(from, i));
      if (w && ABBREVIATIONS[w[1].toLowerCase()]) continue;
      out.push(text.slice(from, i + 1).trim()); from = i + 1;
    }
    var last = text.slice(from).trim();
    if (last) out.push(last);
    return out.filter(Boolean);
  }
  // What of a piece had plausibly been heard after elapsed ms: each sentence gets a share of audioMs by its length,
  // and those that had started are kept. The first is always kept.
  function heardOf(text, audioMs, elapsed) {
    var parts = sentencesOf(text), total = 0, at = 0, keep = [];
    parts.forEach(function (p) { total += p.length; });
    for (var i = 0; i < parts.length; i++) {
      if (i > 0 && (at / total) * audioMs > elapsed) break;
      keep.push(parts[i]); at += parts[i].length;
    }
    return keep.join(' ');
  }

  function createCallState(o) {
    var q = o.q, send = o.send, ui = o.ui, now = o.now || Date.now, openers = o.openers || function () { return []; };
    // srv: what the server last said Ali is doing. audible: his voice is playing right now (avatar events).
    // ignoring: we interrupted him, so replies still in flight belong to the cut turn until the next transcript.
    // talking: voice detection heard something (the first flicker). realTalking: it has lasted long enough to be speech;
    // only that one interrupts Ali. Both clear when the segment ends or turns out to be a misfire.
    var s = { ended: false, srv: 'connecting', audible: false, awaitSpoke: false, ignoring: false, turn: null, tail: false,
      talking: false, realTalking: false, newReply: false, recs: [], cur: null, reply: null, chips: [], lastChips: [] };
    // tail: the turn was already saved, but the avatar may still be speaking its queued sentences
    // recs: per reply, pieces received and utterances ended, for the current reply and the tail before it. A piece is one
    // /say on the avatar, so one utterance: its sentences arrive as reply_deltas sharing a piece number (one with no
    // number is a piece of its own). texts: each piece's captions; starts: how many of its pieces have begun playing.
    // cur: the piece playing now (when it began, its audio_ms, and where its text sits in the turn's spoken list)
    // reply: the reply asked for last (by hello or a turn): whether the server has begun it (its state thinking; a
    // story or listening before that belongs to the reply before), its story's chips, and whether they were offered.
    // chips: the reply buttons showing now. They appear once Ali has said the whole reply, so they never cover his
    // face while he talks, and clear when the person speaks for real, taps one, a new reply starts, or the call ends.
    // lastChips: the last reply's buttons.

    function drawChips() { if (ui.chips) ui.chips(s.ended ? [] : s.chips); }
    function setChips(list) { s.chips = list; drawChips(); }
    function clearChips() { if (s.chips.length) setChips([]); }
    function offerChips(reply) {   // once per reply: its own chips, or the page's openers after a greeting with none
      if (!reply || !reply.asked || reply.offered || reply !== s.reply) return;
      reply.offered = true;
      var list = reply.chips && reply.chips.length ? reply.chips : reply.openers;
      s.lastChips = list;
      setChips(list);
    }

    function openTurn() { if (!s.turn) s.turn = { sentences: [], spoken: [] }; s.tail = false; return s.turn; }
    function commit(story) {   // once per turn: the turn is cleared before anything is saved
      var t = s.turn;
      if (!t) return;
      s.turn = null; s.tail = true;
      if (!t.sentences.length && !story) return;
      q.addGuide(t.sentences.join(' ') || '…', story || null);
    }

    function current() { return s.recs[s.recs.length - 1] || null; }
    function owed(r) { return r.pieces > r.ends; }
    function moreToSay() {   // Ali has more to say: speaking, about to, or pieces still queued on the avatar
      return s.audible || s.srv === 'speaking' || s.srv === 'thinking' || s.recs.some(owed);
    }
    function maybeDone(r) {   // once per reply: every piece has ended and the server says the reply is complete
      if (!r || r.doneSent || !r.complete || owed(r)) return;
      r.doneSent = true;
      send({ type: 'done_speaking' });
      offerChips(r.reply);   // he has said it all: the reply buttons can cover the lower part of the video now
    }

    function nextPieceText() {   // the avatar plays in order: the oldest piece not yet begun is the one starting now
      for (var i = 0; i < s.recs.length; i++) {
        var r = s.recs[i];
        if (r.starts < r.pieces) { r.starts += 1; return r.texts[r.starts - 1].join(' '); }
      }
      return '';
    }

    function cut() {   // the person talks over Ali: stop him, and keep only what he really started to say
      send({ type: 'interrupt' });
      var t = s.turn, c = s.cur;
      s.turn = null;
      if (t && t.spoken.length) {
        var spoken = t.spoken.slice();
        if (s.audible && c && c.turn === t && c.idx === spoken.length - 1 && c.audioMs > 0) {
          spoken[c.idx] = heardOf(spoken[c.idx], c.audioMs, now() - c.at);   // the audible piece: only what had started
        }
        q.addGuide(spoken.join(' '), null);
      }
      s.ignoring = true; s.audible = false; s.srv = 'listening'; s.recs = []; s.cur = null;
    }

    function onError(m) {
      var c = m.code;
      if (NOTE[c]) ui.note(m.message || NOTE[c]);
      else if (c === 'busy') ui.end(COPY.busy, false);
      else if (c === 'need_code') ui.end('', true);
      else if (c === 'call_ended' || c === 'bad_session') ui.end(m.message || COPY.problem, false);
      else ui.end(COPY.problem, false);   // avatar_auth, video errors and anything unknown
    }

    // server order for a normal turn: transcript, state thinking, state speaking, reply_delta..., story?, state listening
    function onServer(m) {
      if (s.ended || !m) return;
      var t = m.type;
      if (t === 'error') { onError(m); return; }
      if (t === 'transcript') {
        commit(null);   // a turn still open when the next one starts is saved as it was
        // the server stops the avatar before every new turn, so no older reply can still be owed an end: one whose
        // queued sentences were stopped without an end reaching us must not take this reply's ends
        s.recs = [];
        s.ignoring = false; s.tail = false; ui.note(''); clearChips();
        if (m.text) q.addUser(m.text);
      } else if (t === 'state') {
        if (s.ignoring && m.state !== 'listening') return;
        s.srv = m.state;
        if (m.state === 'thinking' && s.reply) s.reply.asked = true;
        if (m.state === 'speaking' && s.realTalking) { cut(); ui.show(); return; }
        if (m.state === 'listening') {
          commit(null); s.audible = false;
          var r = current();
          if (r && !s.ignoring) { r.complete = true; maybeDone(r); }
          if (s.newReply && !s.ignoring) offerChips(s.reply);   // nothing was spoken for the reply asked for
        }
      } else if (t === 'reply_delta') {
        if (s.ignoring || typeof m.text !== 'string' || !m.text) return;
        if (s.newReply || !s.recs.length) {   // the first sentence of a new reply: the tail before it is history
          s.recs = s.recs.slice(-1).filter(owed).concat([{ pieces: 0, piece: null, ends: 0, starts: 0, texts: [], mine: s.newReply,
            reply: s.newReply ? s.reply : null, complete: false, doneSent: false }]);
          if (s.newReply) clearChips();
          s.newReply = false;
        }
        var r2 = current(), p = typeof m.piece === 'number' ? m.piece : null;
        if (p === null || p !== r2.piece) { r2.pieces += 1; r2.texts.push([]); }   // the first sentence of a piece
        r2.piece = p;
        r2.texts[r2.texts.length - 1].push(m.text);
        openTurn().sentences.push(m.text);   // the subtitle waits for his voice (utterance_start)
      } else if (t === 'story') {
        if (s.ignoring) {   // the cut turn's story is dropped on purpose: he never finished saying it
          if (m.state && m.state.support === true && q.showSupport) q.showSupport();   // but safety still shows
          return;
        }
        if (s.reply && s.reply.asked && !s.reply.offered) s.reply.chips = chipsOf(m.state && m.state.chips);
        commit(m.state || null);
      }
      ui.show();
    }

    function onAvatar(m) {   // events from the avatar's data channel
      if (s.ended || !m) return;
      if (m.type === 'utterance_start') {
        if (s.ignoring) return;
        if (s.realTalking) { cut(); ui.show(); return; }
        s.audible = true;
        var own = typeof m.text === 'string' && m.text ? m.text : '', fallback = nextPieceText();
        if (own || fallback) q.setSubtitle(own || fallback, '');   // the caption is what he is saying now
        var tt = null;
        if (!s.tail && own) { tt = openTurn(); tt.spoken.push(own); }   // after the save it only drives audible
        s.cur = { at: now(), audioMs: typeof m.audio_ms === 'number' ? m.audio_ms : 0, turn: tt, idx: tt ? tt.spoken.length - 1 : -1 };
        var r = current();
        if (s.awaitSpoke && r && r.mine && !s.newReply) { s.awaitSpoke = false; send({ type: 'spoke' }); }   // only this turn's own sentences
      } else if (m.type === 'utterance_end') {
        s.audible = false; s.cur = null;
        for (var i = 0; i < s.recs.length; i++) {   // the avatar plays in order: the oldest reply still owed one ends first
          if (owed(s.recs[i])) { s.recs[i].ends += 1; maybeDone(s.recs[i]); break; }
        }
      } else return;
      ui.show();
    }

    function onSpeechStart() {   // the first flicker of voice: Ali listens, but is not cut off yet
      if (s.ended) return;
      s.talking = true;
      send({ type: 'speech_start' });
      ui.show();
    }
    function onSpeechRealStart() {   // the voice lasted long enough to be speech: now he stops
      if (s.ended) return;
      s.talking = true; s.realTalking = true;
      clearChips();   // the person is answering in their own words
      if (moreToSay()) cut();
      ui.show();
    }
    // a segment that ended before real speech while Ali has more to say is a backchannel or a cough: drop it.
    // Ask this BEFORE speechEnded() clears the flags.
    function shouldSendClip() { return !moreToSay() || s.realTalking; }
    function speechEnded() { s.talking = false; s.realTalking = false; }   // the segment ended, or it was a misfire

    function sent(hello) {   // a new reply was asked for
      s.awaitSpoke = true; s.newReply = true;
      // the openers are read now: the greeting itself starts the saved conversation, after which the page has none
      s.reply = { asked: false, chips: null, openers: hello ? openersOf(openers()) : [], offered: false }; s.lastChips = [];
      clearChips();
    }

    // A tapped reply: sent as the person's turn, with a camera picture (grab() gives one, or null). The person's line
    // is added when the server's transcript comes back, as for a spoken turn, so it is recorded once.
    function chipTapped(text, grab) {
      if (s.ended || typeof text !== 'string') return null;
      text = text.trim();
      if (!text || text.length > MAX_TEXT) return null;
      clearChips();
      if (moreToSay()) cut();   // as when the person talks over him: he stops, and only what was heard is kept
      return Promise.resolve(grab ? grab() : null).catch(function () { return null; }).then(function (frame) {
        if (s.ended) return;
        sent(); s.srv = 'thinking';
        send({ type: 'turn_text', text: text, frame: frame || undefined, state: q.getState(), history: q.getHistory() });
        ui.show();
      });
    }

    return {
      s: s, COPY: COPY, onServer: onServer, onAvatar: onAvatar, onSpeechStart: onSpeechStart,
      onSpeechRealStart: onSpeechRealStart, onMisfire: speechEnded, speechEnded: speechEnded, shouldSendClip: shouldSendClip,
      chipTapped: chipTapped,
      turnSent: function () { if (s.ended) return; sent(); s.srv = 'thinking'; ui.show(); },
      helloSent: function () { if (!s.ended) sent(true); },
      listenReady: function () { if (!s.ended && s.srv === 'connecting') { s.srv = 'listening'; ui.show(); } },
      end: function () {   // the call is over; keep what Ali had really started to say
        if (s.ended) return;
        var t = s.turn;
        s.ended = true; s.turn = null;
        if (t && t.spoken.length) q.addGuide(t.spoken.join(' '), null);
        s.chips = []; drawChips();
      }
    };
  }

  var api = { createCallState: createCallState };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') root.LiveHelpers = Object.assign(root.LiveHelpers || {}, api);
})(typeof window !== 'undefined' ? window : globalThis);
