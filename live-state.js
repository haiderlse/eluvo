// Live Kim, the message and turn logic of one call, with no browser in it: server messages and avatar events
// go in, and calls on a CQuest-shaped object (q), a send function and a small ui object come out. q.addUser(text, mode?)
// and q.keepState(state, mode) take the mode a line or a state belongs to, when it is not the mode the page is in now.
// ui: note(text), end(message, needCode), show(), chips(list of {label, text}: the reply buttons to draw now),
// controls({pause, pace, repeat}: which call controls are enabled now), mode({mode, switching, can}: the call's mode,
// 'quest' or 'free', whether a switch is on its way, and whether the switch button works now).
// o.mode: the mode the call starts in. o.name: the guide's name, for the messages.
// Also loadable in Node, for tests. Nothing is stored here.
(function (root) {
  'use strict';
  function copyFor(name) {
    return {
      busy: name + ' is with someone right now. Try again in a few minutes.',
      problem: name + "'s live video had a problem.",
      unreachable: name + "'s video could not connect on this network. Try switching between Wi-Fi and mobile data, then call again.",
      rate: name + ' needs a short break. Try again in a little while.',
      badAudio: 'I could not hear that clearly. Say it again?',
      tooLong: 'That was a long one. Try a shorter piece.',
      retry: name + ' could not answer just then. Say it again?',
      paused: 'The call is paused.'
    };
  }
  // errors that cost one turn, not the call: a short note, and the call goes on
  function notesFor(COPY) {
    return {
      stt_failed: COPY.badAudio, brain_failed: COPY.retry, brain_timeout: COPY.retry, refused: COPY.retry,
      bad_request: COPY.retry, rate_limited: COPY.rate, bad_audio: COPY.badAudio, too_long: COPY.tooLong, paused: COPY.paused
    };
  }
  var MODES = { quest: 1, free: 1 };

  var MAX_TEXT = 300, MAX_CHIPS = 3, CHIP_CHARS = 60;   // a tapped reply: the server takes up to 300 characters
  // a typed message (the call's text box): up to 1000 characters, sent as turn_text with typed: true. The count of
  // what is left shows only near the limit.
  var MAX_TYPED = 1000, TYPED_NEAR = 100;
  function typedLeft(text) {
    if (typeof text !== 'string' || text.length < MAX_TYPED - TYPED_NEAR) return null;
    return Math.max(0, MAX_TYPED - text.length);
  }
  // There is one AI professional, Kim. A choice saved by an older page (ali, or kiran before her) is Kim now.
  var GUIDE = 'kim';
  function guideFor() { return GUIDE; }

  // A story's chips: up to three short strings, each a button whose label is also what it sends. One that is too long
  // is cut at a word (its label then ends in an ellipsis).
  function chipsOf(v) {
    if (!Array.isArray(v)) return [];
    return v.filter(function (c) { return typeof c === 'string' && c.trim(); }).slice(0, MAX_CHIPS).map(function (c) {
      var t = c.trim().replace(/\s+/g, ' ');
      if (t.length <= CHIP_CHARS) return { label: t, text: t };
      var cut = t.slice(0, CHIP_CHARS + 1), sp = cut.lastIndexOf(' ');
      cut = (sp > 0 ? cut.slice(0, sp) : t.slice(0, CHIP_CHARS)).replace(/[\s,;:]+$/, '');
      return { label: cut + '…', text: cut };
    });
  }
  // What kind of answer a reply asked for, from its story: her own "expect" tag ("short": a word or two will do;
  // "long": an open question), else "short" when it offers reply buttons, else "normal" (nothing known).
  // The page listens to the next answer accordingly (live-media.js LISTEN).
  function expectOf(story) {
    if (!story || typeof story !== 'object') return 'normal';
    if (story.expect === 'short' || story.expect === 'long') return story.expect;
    return chipsOf(story.chips).length ? 'short' : 'normal';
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
    var setT = o.setTimeout || function (f, ms) { return setTimeout(f, ms); }, clearT = o.clearTimeout || function (id) { clearTimeout(id); };
    var COPY = copyFor(typeof o.name === 'string' && o.name ? o.name : 'Kim'), NOTE = notesFor(COPY);
    // srv: what the server last said Kim is doing. audible: her voice is playing right now (avatar events).
    // ignoring: we interrupted her, so replies still in flight belong to the cut turn until the next transcript.
    // talking: voice detection heard something (the first flicker). realTalking: it has lasted long enough to be speech;
    // only that one interrupts Kim. Both clear when the segment ends or turns out to be a misfire.
    var s = { ended: false, srv: 'connecting', audible: false, awaitSpoke: false, ignoring: false, turn: null, tail: false,
      talking: false, realTalking: false, newReply: false, recs: [], cur: null, reply: null, chips: [], lastChips: [],
      replay: null, paused: false, slow: false, busyAtStart: null, ready: false, canRepeat: false, aside: null,
      repeatAsked: false, stopSeen: false, ctl: '', thinkingCap: false, userLine: null, mergeable: false, merging: false,
      pending: false, olderEnd: false, stopSent: false, mode: MODES[o.mode] ? o.mode : 'quest', switching: null, uiMode: '', uiType: null,
      barged: false, expect: 'normal', farewell: false, nudgeMs: 0, nudgeTimer: null, nudgeRec: null, nudged: false, muted: false, support: false, awaitTranscript: false, heldTyped: null };
    // tail: the turn was already saved, but the avatar may still be speaking its queued sentences
    // recs: per reply, pieces received and utterances ended, for the current reply and the tail before it. A piece is one
    // /say on the avatar, so one utterance: its sentences arrive as reply_deltas sharing a piece number (one with no
    // number is a piece of its own). texts: each piece's captions; starts: how many of its pieces have begun playing.
    // cur: the piece playing now (when it began, its audio_ms, and where its text sits in the turn's spoken list)
    // reply: the reply asked for last (by hello or a turn): whether the server has begun it (its state thinking; a
    // story or listening before that belongs to the reply before), its story's chips, and whether they were offered.
    // chips: the reply buttons showing now. They appear once Kim has said the whole reply, so they never cover her
    // face while she talks, and clear when the person speaks for real, taps one, a new reply starts, or the call ends.
    // lastChips: the last reply's buttons.
    // replay: "say that again" is playing (its record in recs). Its pieces drive the subtitle and the speaking state,
    // but open no turn, save nothing and send no done_speaking or spoke; when they have all ended the chips come back.
    // paused: the person paused the call. slow: "slower" is on.
    // busyAtStart: whether Kim was talking (or about to) when the person's current voice segment began (null between
    // segments); thinking alone does not count. A segment that ends while she is talking is dropped either way, unless it
    // was real speech (shouldSendClip).
    // mergeable: the last spoken turn's reply has not started her voice yet, so a sentence that goes on from it joins
    // it (live.js sends one turn with both clips' audio; the server drops the old turn). userLine: the person's line,
    // held until her reply starts (or the turn ends without it), so a merged turn replaces it and it is recorded once.
    // merging: a merged turn was sent, so transcripts until the line is recorded replace it.
    // pending: the reply asked for last has had no listening of its own yet (every reply asked for ends in one: its
    // finish, or the stop that drops it). olderEnd: when the last turn was sent, the reply before it was still pending,
    // so the next listening is that one's end (the server sends it first), not this turn's.
    // stopSent: an interrupt went out after the last reply was asked for, so that reply's stop is on its way or done.
    // ready: the call is up (listenReady), so the controls can reach the server. canRepeat: the server keeps a finished
    // reply to say again (its listening says so; a new turn clears it). aside: chips that real speech hid in this segment.
    // repeatAsked, stopSeen: "say that again" was asked after a cut, and the server's stop for that cut has arrived; only
    // then can a speaking state or a replay caption be the replay's, and end the ignore window.
    // thinkingCap: the subtitle is the neutral "…" shown while Kim thinks about a turn, until her voice starts.
    // mode: C-Quest ('quest') or free chat ('free'). switching: a switch to mode was sent and the server has not answered
    // it yet. The server answers every switch with {type: 'mode', value: its mode now, ok}: ok false is a refusal (its
    // reason comes as an error first), and puts back what switching holds. Until the answer everything else from the
    // server belongs to the mode that was left: an error is only its note, a transcript is recorded in that mode, a story's
    // state is kept there (a support story shows), and the rest (her late reply) is dropped. A mode message is always the
    // truth: the page takes the server's mode, switch or not.
    // barged: the current voice segment stopped her voice (a barge-in); its turn is marked so, for the server's counts.
    // nudgeMs: how long a silence after she has finished waits for a check-in (the server's LIVE_NUDGE_MS; 0: never).
    // nudgeTimer: that wait. nudged: a check-in was asked for since the person's last turn (one per silence).
    // muted: the microphone is off. support: her last story asked for support (no check-in after it).
    // awaitTranscript: a spoken turn has been sent and its words are not back yet. It ends on that turn's transcript, on
    // an error, or on the turn's own listening (no words, or it was stopped). heldTyped: a typed message sent meanwhile
    // ({text, grab}). Sent at once it would stop the spoken turn before its transcript, and the spoken words would be
    // lost; so it waits, and goes as soon as the wait ends, after the spoken line is recorded.

    function caption(text) { s.thinkingCap = false; q.setSubtitle(text, ''); }
    function thinking() { s.thinkingCap = true; q.setSubtitle('…', 'thinking'); }
    function unthink() { if (s.thinkingCap) caption(''); }   // the turn came to nothing: no stale "…"

    function controls() {   // the controls are drawn from the state: nothing reaches the server before the call is up
      var up = s.ready && !s.ended;
      var c = { pause: up && !s.switching, pace: up, repeat: up && !s.paused && !s.switching && s.canRepeat && !moreToSay() };
      var key = JSON.stringify(c);
      if (key !== s.ctl) {
        s.ctl = key;
        if (ui.controls) ui.controls(c);
      }
      var m = { mode: s.mode, switching: !!s.switching, can: up && !s.paused && !s.switching };
      key = JSON.stringify(m);
      if (key !== s.uiMode) {
        s.uiMode = key;
        if (ui.mode) ui.mode(m);
      }
      var type = up && !s.switching;   // the text box: whenever the call is up, muted or paused included
      if (type !== s.uiType) {
        s.uiType = type;
        if (ui.typing) ui.typing(type);
      }
    }
    function show() { ui.show(); controls(); }

    function drawChips() { if (ui.chips) ui.chips(s.ended || s.paused ? [] : s.chips); }
    function setChips(list) { s.chips = list; drawChips(); }
    function clearChips() { if (s.chips.length) setChips([]); }
    function offerChips(reply) {   // once per reply: its own chips, or the page's openers after a greeting with none
      if (!reply || !reply.asked || reply.offered || reply !== s.reply) return;
      reply.offered = true;
      var list = reply.chips && reply.chips.length ? reply.chips : reply.openers;
      s.lastChips = list;
      setChips(list);
    }

    function flushUser() {   // the person's held line is recorded now, before anything Kim says after it
      var t = s.userLine;
      s.userLine = null; s.merging = false;
      if (t) q.addUser(t);
    }
    function closeMerge() { s.mergeable = false; flushUser(); }   // nothing can join the last turn any more
    function guide(text, story) { flushUser(); q.addGuide(text, story); }

    function openTurn() { if (!s.turn) s.turn = { sentences: [], spoken: [] }; s.tail = false; return s.turn; }
    function commit(story) {   // once per turn: the turn is cleared before anything is saved
      var t = s.turn;
      if (!t) return;
      s.turn = null; s.tail = true;
      if (!t.sentences.length && !story) return;
      guide(t.sentences.join(' ') || '…', story || null);
    }

    function current() { return s.recs[s.recs.length - 1] || null; }
    function record(reply, replay) {   // a reply's (or a replay's) pieces; mine: the reply asked for last
      return { pieces: 0, piece: null, ends: 0, starts: 0, texts: [], mine: !replay && !!reply, reply: reply, replay: replay,
        complete: false, doneSent: false };
    }
    function addCaption(r, m) {
      var p = typeof m.piece === 'number' ? m.piece : null;
      if (p === null || p !== r.piece) { r.pieces += 1; r.texts.push([]); }   // the first sentence of a piece
      r.piece = p;
      r.texts[r.texts.length - 1].push(m.text);
    }
    function owed(r) { return r.pieces > r.ends; }
    function moreToSay() {   // Kim has more to say: speaking, about to, or pieces still queued on the avatar
      return guideTalking() || s.srv === 'thinking';
    }
    function guideTalking() {   // her voice is playing, or about to: thinking alone is not talking
      return s.audible || s.srv === 'speaking' || s.recs.some(owed);
    }
    function maybeDone(r) {   // once per reply: every piece has ended and the server says the reply is complete
      if (!r || r.doneSent || !r.complete || owed(r)) return;
      r.doneSent = true;
      if (r.replay) {   // a replay is not a reply: no done_speaking, and the last reply's buttons come back
        if (s.replay === r) { s.replay = null; setChips(s.lastChips); }
        return;
      }
      send({ type: 'done_speaking' });
      offerChips(r.reply);   // she has said it all: the reply buttons can cover the lower part of the video now
      s.nudgeRec = r; armNudge(r);
    }

    function nextPieceText() {   // the avatar plays in order: the oldest piece not yet begun is the one starting now
      for (var i = 0; i < s.recs.length; i++) {
        var r = s.recs[i];
        if (r.starts < r.pieces) { r.starts += 1; return r.texts[r.starts - 1].join(' '); }
      }
      return '';
    }

    // the person talks over Kim: stop her, and keep only what she really started to say. why: barge (real speech over her
    // voice), speech (over her thinking), merge, turn, tap, pause or switch: the server counts the barge-ins.
    function cut(why) {
      if (why === 'barge') s.barged = true;
      send({ type: 'interrupt', why: why });
      var t = s.turn, c = s.cur;
      s.turn = null;
      if (t && t.spoken.length) {
        var spoken = t.spoken.slice();
        if (s.audible && c && c.turn === t && c.idx === spoken.length - 1 && c.audioMs > 0) {
          spoken[c.idx] = heardOf(spoken[c.idx], c.audioMs, now() - c.at);   // the audible piece: only what had started
        }
        guide(spoken.join(' '), null);
        caption(spoken[spoken.length - 1]);   // the subtitle shows what was saved of the piece she was on
      } else if (t) caption('');   // nothing of this reply was heard, so nothing was saved
      else unthink();   // a tail already saved, or a replay, keeps its subtitle
      s.ignoring = true; s.audible = false; s.srv = 'listening'; s.recs = []; s.cur = null; s.replay = null;
      s.repeatAsked = false; s.stopSeen = false; s.stopSent = true;
    }
    function restoreAside(m) {   // the turn came to nothing (no transcript): what it hid comes back
      var a = s.reply && !s.reply.heard ? s.reply.aside : null;
      if (!a) return;
      s.reply.aside = null;
      if (typeof m.canRepeat !== 'boolean') s.canRepeat = a.canRepeat;
      if (a.chips.length) { s.lastChips = a.chips; setChips(a.chips); }
    }

    function onError(m) {
      var c = m.code;
      if (NOTE[c]) { ui.note(m.message || NOTE[c]); unthink(); closeMerge(); settled(); }   // the turn is over: nothing joins it
      else if (c === 'busy') ui.end(COPY.busy, false);
      else if (c === 'need_code') ui.end('', true);
      else if (c === 'need_signin') ui.end('', 'signin');   // signed out (here or in another tab), or the account is gone: the call ends, and the page asks to sign in
      else if (c === 'call_ended' || c === 'bad_session') ui.end(m.message || COPY.problem, false);
      else ui.end(COPY.problem, false);   // avatar_auth, video errors and anything unknown
    }

    // server order for a normal turn: transcript, state thinking, state speaking, reply_delta..., story?, state listening
    function onServer(m) {
      if (s.ended || !m) return;
      var t = m.type;
      if (t === 'mode') {   // the server's mode is the truth, whether or not a switch is on its way
        if (!MODES[m.value]) return;
        if (m.ok === false) { if (s.switching) unswitch(m.value); else setMode(m.value); }
        else if (s.switching || m.value !== s.mode) { setMode(m.value); switched(); }
        show();
        return;
      }
      if (s.switching) {   // only the server's answer to the switch (above) ends it
        var from = s.switching.from;   // what the mode that was left still sends is kept there, never dropped
        if (t === 'error') { if (NOTE[m.code]) ui.note(m.message || NOTE[m.code]); else onError(m); }   // a turn's error is only its note
        else if (t === 'transcript' && typeof m.text === 'string' && m.text) { s.awaitTranscript = false; q.addUser(m.text, from); }   // a turn that crossed the switch
        else if (t === 'story' && m.state && typeof m.state === 'object') {
          if (q.keepState) q.keepState(m.state, from);   // its state, with no line: what Kim said of it was saved at the switch
          if (m.state.support === true && q.showSupport) q.showSupport();   // safety still shows
        }
        show();
        return;
      }
      if (t === 'error') { onError(m); return; }
      if (t === 'transcript') {
        // the old turn's transcript, crossing the merged turn that replaces it: the server stops that turn (its
        // listening comes before the merged turn's transcript), so nothing of it is kept, its line included.
        // This relies on that order: session.mjs run() sends the stop's listening synchronously, before the merged
        // turn's transcript. If it ever flipped, the merged turn's transcript would be dropped here, and its reply
        // ignored (the ignore window would stay open).
        if (s.ignoring && s.merging && !s.stopSeen) return;
        commit(null);   // a turn still open when the next one starts is saved as it was
        // the server stops the avatar before every new turn, so no older reply can still be owed an end: one whose
        // queued sentences were stopped without an end reaching us must not take this reply's ends
        s.recs = []; s.replay = null;
        s.ignoring = false; s.tail = false; ui.note(''); clearChips();
        s.repeatAsked = false; s.canRepeat = false;   // a new turn: the server no longer keeps the reply before
        if (s.reply) { s.reply.heard = true; s.reply.aside = null; }
        if (m.text) {   // a spoken turn's line is held until her reply starts; a merged turn's replaces the one it holds
          if (!s.merging) flushUser();
          s.userLine = m.text;
          if (!s.mergeable) flushUser();   // nothing can join this turn (a tapped reply): recorded now, as before
        }
        if (s.newReply && !s.thinkingCap) thinking();   // a server stop before this turn may have cleared it
        settled();   // the spoken words are here: a typed message that waited for them goes now, after this line
      } else if (t === 'state') {
        if (typeof m.canRepeat === 'boolean') s.canRepeat = m.canRepeat;   // the server's own word, ignore window or not
        if (s.ignoring && m.state === 'speaking' && s.repeatAsked && s.stopSeen) { s.ignoring = false; s.repeatAsked = false; }   // the replay
        if (s.ignoring && m.state !== 'listening') return;
        if (s.ignoring) s.stopSeen = true;   // the server has stopped the cut turn: nothing more of it is coming
        s.srv = m.state;
        if (m.state === 'thinking' && s.reply) s.reply.asked = true;
        if (m.state === 'thinking' || m.state === 'speaking') unNudge();   // a reply is on its way
        if (m.state === 'speaking' && s.realTalking) { cut('barge'); show(); return; }
        if (m.state === 'listening') {
          // the end of the reply before the turn just sent, crossing it, is not this turn's. This turn's own finish
          // (it says canRepeat; a stop does not) means it ended with no voice: an empty transcript, an error, no reply.
          // Nothing can join it now. A stop leaves the merge open: only a cut of ours stops a turn, and a merge may follow.
          var own = !s.olderEnd;
          if (s.olderEnd) s.olderEnd = false; else s.pending = false;
          if (own && typeof m.canRepeat === 'boolean') closeMerge();
          commit(null); s.audible = false;
          var r = current();
          if (r && !s.ignoring) { r.complete = true; maybeDone(r); }
          if (s.newReply && !s.ignoring) offerChips(s.reply);   // nothing was spoken for the reply asked for
          if (!s.ignoring) restoreAside(m);
          if (s.newReply) unthink();   // no reply came for the turn asked for
          if (own) settled();   // a spoken turn that ended with no transcript: nothing more to wait for
          // and if it came to nothing, the check-in wait starts again. Not when the server says the turn failed on its
          // side (hearing or the brain): the person did speak, so "are you still there?" would be wrong. Kim says her
          // own line then, and a check-in can follow that line if it goes unanswered.
          if (own && m.failed !== true) rearmNudge();
        }
      } else if (t === 'reply_delta') {
        if (s.ignoring && m.replay === true && s.repeatAsked && s.stopSeen) { s.ignoring = false; s.repeatAsked = false; }
        if (s.ignoring || typeof m.text !== 'string' || !m.text) return;
        if (m.replay === true) {   // "say that again": its own record, and nothing joins the turn
          if (!s.replay) {
            s.replay = record(null, true);
            s.recs = s.recs.filter(owed).concat([s.replay]);
            clearChips();
          }
          addCaption(s.replay, m);
          show();
          return;
        }
        if (s.newReply || !s.recs.length || s.replay) {   // the first sentence of a new reply: the tail before it is history
          s.recs = s.recs.slice(-1).filter(owed).concat([record(s.newReply ? s.reply : null, false)]);
          if (s.newReply) clearChips();
          s.newReply = false; s.replay = null;
        }
        addCaption(current(), m);
        openTurn().sentences.push(m.text);   // the subtitle waits for her voice (utterance_start)
      } else if (t === 'story') {
        if (s.ignoring) {   // the cut turn's story is dropped on purpose: she never finished saying it
          if (s.expect !== 'normal') { s.expect = 'normal'; if (ui.expect) ui.expect('normal'); }   // nor does its question set the wait: nothing is known now
          if (m.state && m.state.support === true) { s.support = true; if (q.showSupport) q.showSupport(); }   // but safety still shows
          return;
        }
        s.support = !!(m.state && m.state.support === true);
        s.expect = expectOf(m.state); if (ui.expect) ui.expect(s.expect);   // how to listen for the answer to this reply
        s.farewell = !!(m.state && m.state.end === true);   // her goodbye: no check-in after it
        if (s.farewell) unNudge();   // the story can arrive after she has finished speaking
        if (s.reply && s.reply.asked && !s.reply.offered) s.reply.chips = chipsOf(m.state && m.state.chips);
        commit(m.state || null);
      }
      show();
    }

    function onAvatar(m) {   // events from the avatar's data channel
      if (s.ended || !m) return;
      if (m.type === 'utterance_start') {
        if (s.ignoring) return;
        var mine = current();
        if (mine && mine.mine && !s.newReply) closeMerge();   // her reply to the last turn has a voice now
        if (s.realTalking) { cut('barge'); show(); return; }
        s.audible = true;
        var own = typeof m.text === 'string' && m.text ? m.text : '', fallback = nextPieceText();
        if (own || fallback) caption(own || fallback);   // the caption is what she is saying now, in place of any "…"
        var tt = null;
        if (!s.tail && !s.replay && own) { tt = openTurn(); tt.spoken.push(own); }   // after the save, or in a replay, it only drives audible
        s.cur = { at: now(), audioMs: typeof m.audio_ms === 'number' ? m.audio_ms : 0, turn: tt, idx: tt ? tt.spoken.length - 1 : -1 };
        var r = current();
        if (s.awaitSpoke && r && r.mine && !s.newReply) { s.awaitSpoke = false; send({ type: 'spoke' }); }   // only this turn's own sentences
      } else if (m.type === 'utterance_end') {
        s.audible = false; s.cur = null;
        for (var i = 0; i < s.recs.length; i++) {   // the avatar plays in order: the oldest reply still owed one ends first
          if (owed(s.recs[i])) { s.recs[i].ends += 1; maybeDone(s.recs[i]); break; }
        }
      } else return;
      show();
    }

    function onSpeechStart() {   // the first flicker of voice: Kim listens, but is not cut off yet
      if (s.ended || s.paused) return;
      s.talking = true; s.aside = null;
      unNudge();   // any voice at all: no check-in in this silence
      // a sentence that goes on while she only thinks about the last one stays a turn (it joins that turn: see live.js),
      // unless it ends over her voice (shouldSendClip)
      s.busyAtStart = guideTalking();
      send({ type: 'speech_start' });
      show();
    }
    function onSpeechRealStart() {   // the voice lasted long enough to be speech: now she stops
      if (s.ended || s.paused) return;
      s.talking = true; s.realTalking = true;
      if (s.chips.length) s.aside = s.chips;   // kept in case this turns out to be a cough (no transcript)
      clearChips();   // the person is answering in their own words
      if (moreToSay()) cut(guideTalking() ? 'barge' : 'speech');
      show();
    }
    // Real speech (realTalking) is always a turn: it has already stopped her. Anything shorter is a backchannel, a cough
    // or her own voice heard back, and is dropped when it ENDS while her voice plays or pieces are owed, wherever it
    // started: sent, it would stop her mid-sentence with no barge-in (a cough that began while she thought). So is one
    // that began while she was talking and ended while she still had more to say. One she had finished by its end (a quick
    // "yes" to her question) is a turn, and so is one that goes on while she only thinks (a merge). Ask this BEFORE
    // speechEnded() clears the flags.
    function shouldSendClip() {
      if (s.realTalking) return true;
      if (guideTalking()) return false;
      return !s.busyAtStart || !moreToSay();
    }
    // the segment ended, or it was a misfire, or the detector was paused under it (mute, pause), which fires nothing
    function speechEnded() { s.talking = false; s.realTalking = false; s.busyAtStart = null; s.barged = false; }

    // A new reply was asked for. aside: the chips that were showing; with whether a repeat was possible, they come back
    // if the server returns to listening with no transcript for this turn (a cough, or a refused turn).
    function sent(hello, aside) {
      s.awaitSpoke = true; s.newReply = true; s.replay = null; s.mergeable = false; s.pending = true; s.stopSent = false;
      // the openers are read now: the greeting itself starts the saved conversation, after which the page has none
      s.reply = { asked: false, chips: null, openers: hello ? openersOf(openers()) : [], offered: false, heard: false,
        aside: { chips: aside || [], canRepeat: s.canRepeat } };
      s.lastChips = []; s.aside = null;
      s.canRepeat = false;   // the server drops its stored reply when a turn begins
      clearChips();
      thinking();   // until her first utterance_start: the last caption is not what she is saying now
    }

    // A tapped reply: sent as the person's turn, with a camera picture (grab() gives one, or null). The person's line
    // is added when the server's transcript comes back, as for a spoken turn, so it is recorded once.
    function chipTapped(text, grab, typed) {
      if (s.ended || s.paused || s.switching || typeof text !== 'string') return null;
      text = text.trim();
      if (!text || text.length > (typed ? MAX_TYPED : MAX_TEXT)) return null;
      // a short sound that began before Send (a key, a cough) and ends just after it would go as a turn, and stop this
      // one: it now counts as begun while she was busy, so it is dropped unless she has finished. Real speech is still sent.
      if (typed && s.talking && !s.realTalking) s.busyAtStart = true;
      closeMerge();   // a tap is a turn of its own: the last line is recorded before its history is read
      unNudge(); s.nudged = false; s.farewell = false;
      var had = s.chips;
      clearChips();
      if (moreToSay()) cut('tap');   // as when the person talks over her: she stops, and only what was heard is kept
      return Promise.resolve(grab ? grab() : null).catch(function () { return null; }).then(function (frame) {
        if (s.ended || s.paused || s.switching) return;
        sent(false, had); s.srv = 'thinking';
        var msg = { type: 'turn_text', text: text };
        if (typed) msg.typed = true;   // the server takes a typed message up to MAX_TYPED
        msg.frame = frame || undefined; msg.state = q.getState(); msg.history = q.getHistory();
        send(msg);
        show();
      });
    }

    // A typed message (the call's text box): a turn like a tapped reply, so she stops if she is speaking and the line
    // is recorded from the server's transcript. It needs no microphone, so it works while muted. Sending is asking for
    // a reply, so while the call is paused it resumes the call first (live.js turns the microphone back on unless muted).
    // null: nothing was sent (the call is not up or is over, a switch is on its way, or the text is empty or too long).
    function typed(text, grab) {
      if (s.ended || !s.ready || s.switching || typeof text !== 'string') return null;
      var t = text.trim();
      if (!t || t.length > MAX_TYPED) return null;
      if (s.paused) resume();
      if (s.awaitTranscript) return holdTyped(t, grab);
      return chipTapped(t, grab, true);
    }
    // A spoken turn's words are not back yet: the typed message waits for them (settled). A second one joins the first;
    // null if together they would pass the limit (the words stay in the box). The promise resolves when it has gone.
    function holdTyped(t, grab) {
      var h = s.heldTyped;
      if (h) {
        if (h.text.length + 1 + t.length > MAX_TYPED) return null;
        h.text += ' ' + t; h.grab = grab;
        return h.gone;
      }
      h = s.heldTyped = { text: t, grab: grab, done: null, gone: null };
      h.gone = new Promise(function (resolve) { h.done = resolve; });
      return h.gone;
    }
    function dropHeld() { var h = s.heldTyped; s.heldTyped = null; if (h) h.done(); }
    // The wait for a spoken turn's transcript is over (it came, or it never will): what was typed meanwhile goes now.
    function settled() {
      s.awaitTranscript = false;
      var h = s.heldTyped;
      if (!h) return;
      s.heldTyped = null;
      Promise.resolve(chipTapped(h.text, h.grab, true)).then(h.done, h.done);
    }

    // A switch to the other mode. What belongs to the mode being left is saved there first: the person's held line, and
    // what Kim had really started to say (she is stopped, as for a barge-in). Then the page's mode changes, and the switch
    // goes with the new mode's state and history. false: no switch (not up, paused, ended, one on its way, same mode).
    function switchMode(value, grab) {
      if (s.ended || !s.ready || s.paused || s.switching || !MODES[value] || value === s.mode) return false;
      if (s.heldTyped) return false;   // a typed message is waiting to go, in this mode
      closeMerge();
      var had = s.chips, cutNow = moreToSay();
      unNudge();
      if (cutNow) cut('switch'); else commit(null);
      s.switching = { from: s.mode, chips: cutNow ? [] : had, canRepeat: cutNow ? false : s.canRepeat };
      s.ignoring = true; s.reply = null; s.newReply = false; s.awaitSpoke = false;
      s.lastChips = []; s.aside = null; s.canRepeat = false;
      clearChips(); caption('');
      setMode(value);
      show();
      return Promise.resolve(grab ? grab() : null).catch(function () { return null; }).then(function (frame) {
        if (s.ended || !s.switching || s.mode !== value) return;
        send({ type: 'mode', value: value, state: q.getState(), history: q.getHistory(), frame: frame || undefined });
      });
    }
    function setMode(value) {   // the call's mode, and the page's with it
      if (value === s.mode) return;
      s.mode = value;
      if (q.setMode) q.setMode(value);
    }
    function switched() {   // the server has switched: the greeting in the new mode follows, as after hello
      s.switching = null; s.nudged = false; s.awaitTranscript = false;
      s.ignoring = false; s.recs = []; s.replay = null; s.repeatAsked = false; s.stopSeen = false;
      s.turn = null; s.tail = false; s.olderEnd = false; s.mergeable = false;
      sent(true);
    }
    function unswitch(value) {   // refused: the call stays in the mode the server is in (the one it was in), as it was
      var w = s.switching;
      s.switching = null; s.ignoring = false;
      setMode(MODES[value] ? value : w.from);
      s.canRepeat = w.canRepeat;
      if (w.chips.length) { s.lastChips = w.chips; setChips(w.chips); }
    }

    // The call controls, none of which acts before the call is up (a message sent earlier would be lost).
    // "Say that again" is asked for only when Kim has nothing more to say; the server ignores it during a turn and
    // within 3 s of the last one. It keeps the ignore window: the replay itself ends it (see onServer).
    function repeat() {
      if (s.ended || !s.ready || s.paused || s.switching || moreToSay()) return false;
      s.repeatAsked = true;
      unNudge();
      send({ type: 'repeat' });
      return true;
    }
    function pause() {   // Kim stops if she has more to say, and listens for nothing until resume
      if (s.ended || !s.ready || s.paused || s.switching) return;
      closeMerge();
      unNudge();
      if (moreToSay()) cut('pause');
      speechEnded();   // the detector stops mid-segment without a callback: a stale real start would cut her later
      s.paused = true; drawChips();
      send({ type: 'pause_call' });
      show();
    }
    function resume() {
      if (s.ended || !s.paused) return;
      s.paused = false; drawChips();
      send({ type: 'resume_call' });
      show();
    }
    function pace(slow) {   // from her next piece on, for this call
      if (s.ended || !s.ready) return;
      s.slow = !!slow;
      send({ type: 'pace', value: s.slow ? 'slow' : 'normal' });
    }

    // The check-in after a silence. Armed when she has said a whole reply (done_speaking), unless the person is paused,
    // muted, switching modes, already had one in this silence, or her reply asked for support or said to take their time.
    // Any voice, a turn, a tap, a repeat, a pause or the end cancels it. When it falls due it goes as a turn of its own:
    // the server sends the brain the silence marker and records (quiet) as the person's line.
    function unNudge() { if (s.nudgeTimer !== null) { clearT(s.nudgeTimer); s.nudgeTimer = null; } }
    function quiet() {   // nothing is going on: no voice, no turn, no reply on its way
      return !s.ended && s.ready && !s.paused && !s.muted && !s.switching && !s.talking && !moreToSay() && s.srv === 'listening';
    }
    // she told them to take their time, or (fail safe, even with no support flag) gave the helpline numbers
    var NO_NUDGE = /\b(?:take\s+your\s+time|take\s+a\s+moment|no\s+rush|have\s+a\s+think)\b|\b13\s*11\s*14\b|\b1800\s*55\s*1800\b|\b1800\s*650\s*890\b|\b000\b/i;
    // she said goodbye: asking "are you still there?" five seconds later is the least human thing she could do. The
    // rules ask her to mark it ("end": true in the story); her own words are the fail safe when the mark is missing.
    var GOODBYE = /\b(?:bye|goodbye|good\s+bye|see\s+you|talk\s+soon|take\s+care(?!\s+of))\b/i;
    function armNudge(r) {
      unNudge();
      if (!(s.nudgeMs > 0) || s.nudged || s.support || s.farewell || !quiet()) return;
      var said = r.texts.map(function (t) { return t.join(' '); }).join(' ');
      if (NO_NUDGE.test(said) || GOODBYE.test(said)) return;
      s.nudgeTimer = setT(nudgeNow, s.nudgeMs);
    }
    // A sound that came to nothing (a cough, a word the detector or Whisper missed, a voice further away) cancelled the
    // wait when it started. It starts again from here, so she still asks again: without this she listened on and on
    // after a one-word answer that was dropped. Still one check-in per silence (s.nudged).
    function rearmNudge() { if (s.nudgeRec && s.nudgeTimer === null) armNudge(s.nudgeRec); }
    function nudgeNow() {
      s.nudgeTimer = null;
      if (s.nudged || !quiet()) return;
      s.nudged = true;
      closeMerge();
      sent(false, s.chips); s.srv = 'thinking';
      send({ type: 'nudge', state: q.getState(), history: q.getHistory() });
      show();
    }

    controls();   // disabled until the call is up
    return {
      s: s, COPY: COPY, repeat: repeat, pause: pause, resume: resume, pace: pace,
      onServer: function (m) { onServer(m); controls(); }, onAvatar: function (m) { onAvatar(m); controls(); }, onSpeechStart: onSpeechStart,
      onSpeechRealStart: onSpeechRealStart, onMisfire: function () { speechEnded(); rearmNudge(); }, dropped: rearmNudge, speechEnded: speechEnded, shouldSendClip: shouldSendClip,
      barged: function () { return s.barged; },
      expect: function () { return s.expect; },   // short, long or normal: what her last reply asked for
      // for the reason line of a dropped segment: her voice plays now, or more is owed, or all is quiet
      guide: function () { return s.audible ? 'audible' : guideTalking() ? 'owed' : 'quiet'; },   // ask before speechEnded(), as shouldSendClip
      // for the pill: she is speaking until every piece of her reply has ended, the short pauses between pieces
      // included (the server says listening as soon as the reply is complete, before the avatar has said it all)
      speaking: function () { return !s.ended && guideTalking(); },
      setNudgeMs: function (ms) { s.nudgeMs = typeof ms === 'number' && ms > 0 ? ms : 0; },
      setMuted: function (on) { s.muted = !!on; if (s.muted) unNudge(); },
      chipTapped: function (text, grab) { return chipTapped(text, grab, false); },
      typed: function (text, grab) { var r = typed(text, grab); controls(); return r; },
      switchMode: function (value, grab) { var r = switchMode(value, grab); controls(); return r; },
      // a spoken turn is about to be sent; false: it must not be (the call is paused or over). merged: its audio is the
      // last turn's and this one's (only while canMerge()), so it replaces that turn, line and all.
      turnSent: function (merged) {
        if (s.ended || s.paused || s.switching) return false;
        merged = !!merged && s.mergeable;
        if (merged) s.merging = true;
        else flushUser();   // the line before is its own, and is recorded before this turn's history is read
        // Kim was only thinking: she is stopped, as for a barge-in, so nothing of the old turn's reply can join this one.
        // A merge always gets a stop of its own, once: none if one was already sent for the turn it joins (a barge-in),
        // so the old turn's transcript that may cross it is told apart from the merged one.
        if (merged ? !s.stopSent : s.srv === 'thinking' && !guideTalking() && !s.ignoring) cut(merged ? 'merge' : 'turn');
        unNudge(); s.nudged = false; s.farewell = false;   // the person has had a turn: the next silence may get its check-in
        s.olderEnd = s.pending;   // the reply before has not ended yet: its listening comes first
        sent(false, s.chips.length ? s.chips : s.aside); s.srv = 'thinking'; s.mergeable = true; show();
        s.awaitTranscript = true;   // until its words are back, a typed message waits (see typed)
        return true;
      },
      canMerge: function () { return !s.ended && !s.paused && s.mergeable; },
      helloSent: function () { if (!s.ended) { sent(true); controls(); } },
      listenReady: function () {   // the call is up: the controls work from now on
        if (s.ended) return;
        s.ready = true;
        if (s.srv === 'connecting') { s.srv = 'listening'; ui.show(); }
        controls();
      },
      end: function () {   // the call is over; keep what Kim had really started to say
        if (s.ended) return;
        var t = s.turn;
        unNudge();
        closeMerge();   // the person's last line is recorded, even if her reply never started
        s.ended = true; s.turn = null; s.awaitTranscript = false;
        dropHeld();
        if (t && t.spoken.length) guide(t.spoken.join(' '), null);
        s.chips = []; drawChips();
        controls();
      }
    };
  }

  // "Talk it through live": a call started from a step of the journey (journey/screens/kim.mjs leaves the moment in
  // this tab's session storage; the server checks it again, server/live/moment.mjs). null when there is none.
  var MOMENT_KEY = 'eluvo-kim-moment';
  var MOMENT_OF = {
    'pp.sentence': { mode: 'free', title: 'Your purpose in a sentence', back: 'index.html#/pp', backLabel: 'Back to your sentence' },
    'sx.reply': { mode: 'quest', title: 'Your kind reply', back: 'index.html#/sx', backLabel: 'Back to your reply' }
  };
  function momentFrom(raw) {
    var got, m, send;
    if (typeof raw !== 'string' || !raw || raw.length > 4000) return null;
    try { got = JSON.parse(raw); } catch (e) { return null; }
    if (!got || typeof got !== 'object' || Array.isArray(got) || typeof got.id !== 'string' || !Object.prototype.hasOwnProperty.call(MOMENT_OF, got.id)) return null;
    if (got.answers !== undefined && (!got.answers || typeof got.answers !== 'object' || Array.isArray(got.answers))) return null;
    m = MOMENT_OF[got.id];
    send = { id: got.id };
    if (got.answers) send.answers = got.answers;
    return { id: got.id, mode: m.mode, note: 'You came from “' + m.title + '”. Kim knows that’s what you’re working on.', back: m.back, backLabel: m.backLabel, send: send };
  }

  var api = { createCallState: createCallState, MAX_TEXT: MAX_TEXT, MAX_TYPED: MAX_TYPED, typedLeft: typedLeft, guideFor: guideFor, expectOf: expectOf, momentFrom: momentFrom, MOMENT_KEY: MOMENT_KEY };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') root.LiveHelpers = Object.assign(root.LiveHelpers || {}, api);
})(typeof window !== 'undefined' ? window : globalThis);
