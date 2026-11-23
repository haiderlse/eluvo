// Orchestrates one live call: transcribe, stream the brain reply, group its sentences into a few pieces
// (speech-chunks.mjs) and send each piece to the avatar, and handle barge-in. Never logs or stores text, audio or frames.
import { randomUUID } from 'node:crypto';
import { createReplyParser } from './reply.mjs';
import { createSpeechChunker } from './speech-chunks.mjs';
import { parseSpeedMap } from './avatar.mjs';
import { stats as sharedStats, NO_REPLY } from './stats.mjs';
import { createSorry, MISSED_LINES } from './sorry.mjs';
import { watchedReply, BRAIN_WAIT_MS } from './brain-watch.mjs';
import { speakable } from './speakable.mjs';

export { MISSED_LINES };

// What the brain is told when a call starts, or when it switches to the other mode (a greeting, not a turn).
export const HELLO_TEXTS = Object.freeze({
  quest: '(The person has just started a live video call. Greet them in one or two sentences.)',
  free: '(The person has just started a relaxed open chat with you on a live video call. Greet them in one short sentence and invite them to talk about whatever they like.)',
});
// The check-in after a silence: what the brain is told (the rules say how to answer it), and the person's line in the
// history, which records honestly that they said nothing. One per silence: none again until the person has a turn.
export const NUDGE_TEXT = '[The person has been quiet for a few seconds.]';
export const QUIET_MARK = '(quiet)';
// A real speech segment (MISSED_SPEECH_MS or more, as the page measured it) that came back with no words: the guide
// asks again with one of MISSED_LINES (live/sorry.mjs), through the avatar and not the brain, at most once every MISSED_GAP_MS. The person's
// line in the history is MISSED_MARK, so it is honest about what was heard. Not after a turn that stopped the guide's
// voice without a barge-in: that was most likely a noise or her own voice heard back (see run).
export const MISSED_MARK = '(inaudible)';
const MISSED_SPEECH_MS = 400; // the page's barge-in threshold: a cough or an "mm" is shorter
const MISSED_GAP_MS = 20000;
const BACKCHANNEL_GAP_MS = 4000;
const WRAP_UP_EMOS = new Set(['warm', 'happy']);
const DONE_SPEAKING_MS = 20000; // with no done_speaking from the page, a reply counts as spoken after this
// After a first try at a reply that failed or went quiet before any text, the brain gets one more, shorter, try
// before Kim says that she lost her thread: 8 s and then 5 s is the longest anyone waits for her to speak.
const BRAIN_RETRY_MS = 5000;
const HOLD_MS = 600; // a first sentence under 4 words waits this long for the next one
const REPEAT_GAP_MS = 3000; // "say that again" at most once in this long
const SLOW = 0.9; // "slower": every speed times this, kept inside what the avatar accepts
const MIN_SPEED = 0.8;
const MAX_SPEED = 1.3;

// The person clearly asks Kim to look: the frame goes to the brain on that turn whatever the count. Whole words and
// phrases only (case-insensitive); "see" alone is not here, so "I see what you mean" does not match.
export const LOOK_REQUESTS = [
  'can you see', 'could you see', 'look at', 'take a look', 'have a look', 'what am i holding', 'what am i wearing',
  "what's this", 'what is this', 'do you like my', 'how do i look', 'behind me', 'show you', 'on camera',
];
// barge_echo: a barge-in whose words are mostly (ECHO_SHARE of them or more) words of the reply it stopped, a sign of
// the guide's own voice heard back. Words are compared in memory only, and never logged.
const ECHO_SHARE = 0.6;
const wordsOf = (text) => String(text ?? '').toLowerCase().match(/[a-z0-9']+/g) || [];
function isEcho(text, replyWords) {
  const words = wordsOf(text);
  if (!words.length) return false;
  return words.filter((w) => replyWords.has(w)).length / words.length >= ECHO_SHARE;
}

const LOOK_RE = new RegExp(`\\b(?:${LOOK_REQUESTS.map((p) => p.replace(/'/g, "['\u2019]").replace(/ /g, '\\s+')).join('|')})\\b`, 'i');
export const wantsLook = (text) => typeof text === 'string' && LOOK_RE.test(text);

// LIVE_FRAME_EVERY: an integer 0..100 (0 = never, 1 = every turn); anything else is the default, 10.
const FRAME_EVERY = 10;
export function parseFrameEvery(v) {
  const s = String(v ?? '').trim();
  if (!/^\d{1,3}$/.test(s)) return FRAME_EVERY;
  const n = Number(s);
  return n <= 100 ? n : FRAME_EVERY;
}
export const parseFrameHello = (v) => String(v ?? '').trim() !== '0';

const MSG = {
  busy: 'Kim is with someone right now. Try again in a few minutes.',
  video: "Kim's video had a problem.",
  brain: 'Kim could not answer just then. Try again.',
  stt: 'I could not hear that. Try again.',
  paused: 'The call is paused.',
};

// frameEvery / frameHello: which turns pass the camera picture to the brain (LIVE_FRAME_EVERY, LIVE_FRAME_HELLO).
// speedMap: Kim's speech speed per mood (avatar.mjs SPEEDS, or AVATAR_SPEED_MAP). holdMs: how long a short first
// sentence waits to be joined with the next one. mode: 'quest' (C-Quest) or 'free' (free chat), which sets the greeting;
// switchTo() changes it, and the brain with it, during the call.
export function createLiveSession({
  brain, mode = 'quest', avatar, avatarSessionId: id, emoMap, speedMap = parseSpeedMap(process.env.AVATAR_SPEED_MAP), transcribe, send,
  stats = sharedStats, now = Date.now, doneSpeakingMs = DONE_SPEAKING_MS, holdMs = HOLD_MS,
  brainWaitMs = BRAIN_WAIT_MS, brainRetryMs = BRAIN_RETRY_MS, random = Math.random,
  frameEvery = parseFrameEvery(process.env.LIVE_FRAME_EVERY), frameHello = parseFrameHello(process.env.LIVE_FRAME_HELLO),
  missedGapMs = MISSED_GAP_MS,
}) {
  let active = null;
  let closed = false;
  // /say returns once a sentence is queued, so the server cannot hear when Kim stops. speaking: a /say
  // succeeded since the last /stop. waiting: the finished turn whose end gestures wait for done_speaking.
  let speaking = false;
  let waiting = null; // { end, timer }: end is the gesture before listening (hint, wrap_up or none)
  let epoch = 0; // bumped by every new turn and every stop, so a late gesture can tell it is stale
  const pendingStops = new Set();
  let lastBackchannel = -Infinity;
  let pieceSeq = 0; // numbers every piece of the call; captions of one piece share it, so the page can count pieces
  // The last completed reply's pieces ({sentences, emo}), kept in memory only so "say that again" can replay them.
  // A new turn clears them (a cut or failed reply leaves nothing to repeat), and so does close.
  let lastReply = null;
  let lastRepeat = -Infinity;
  let slow = false; // "slower", for this call only
  let counted = 0; // user turns that reached the brain this call (not repeats, refusals or empty transcripts)
  let paused = false; // the person paused the call: no listening gestures until they resume
  let generation = 0; // bumped by a mode switch: a turn still waiting to start belongs to the mode that was left
  let lastMissed = -Infinity;
  const sorry = createSorry({ random, now, gapMs: missedGapMs }); // her own lines for a turn that came to nothing
  let nudged = false; // a check-in was asked for since the person's last turn
  // the sentences posted to the avatar since the last turn (or replay) began, and the words of those a barge-in stopped,
  // kept for the barge-in's own turn (barge_echo); in memory only
  let posted = [];
  let bargeWords = null;
  // this call's counts, numbers only: the ws layer prints them when the call ends. turnOverVoice: spoken turns that
  // stopped her voice without a barge-in (not merged), by whether their transcript was empty.
  const calls = { turns: 0, bargeIns: 0, bargeEmpty: 0, bargeEcho: 0, turnOverVoice: { empty: 0, words: 0 }, nudges: 0, missed: 0, rescued: 0, sorry: {}, noReply: {} };

  const emit = (msg) => { try { send(msg); } catch { /* socket gone */ } };
  const gesture = (state) => avatar.state(id, state).catch(() => {});
  // why a person's turn (t: its turn object, or null for a clip the page dropped) ended with no reply; once per turn
  function noReply(t, reason) {
    if (!NO_REPLY.includes(reason)) return;
    if (t) {
      if (t.noReply) return;
      t.noReply = reason;
    }
    stats.noReply(t ? t.turnId : null, reason);
    calls.noReply[reason] = (calls.noReply[reason] || 0) + 1;
  }

  function clearWaiting() {
    if (waiting) clearTimeout(waiting.timer);
    waiting = null;
  }

  function trackStop(p) {
    pendingStops.add(p);
    p.finally(() => pendingStops.delete(p));
    return p;
  }

  // Stops Kim now. A /say already on the wire gets one follow-up /stop once it settles. why: what stopped it, as the
  // page says ('merge': a merged turn replaces it; 'pause'; anything else is counted by the stage it was at).
  function stopNow(why) {
    const t = active;
    active = null;
    speaking = false;
    epoch += 1;
    clearWaiting();
    if (t) {
      if (t.user && t.sayCount === 0 && !t.failed) {
        noReply(t, why === 'merge' ? 'merged' : why === 'pause' ? 'paused' : t.stage === 'stt' ? 'interrupted_before_stt' : 'interrupted_in_brain');
      }
      t.interrupted = true;
      t.chunker?.cancel(); // a held first fragment and the rest not yet sent are dropped, and their timer cleared
      t.controller.abort();
    }
    emit({ type: 'state', state: 'listening' });
    const inflight = t?.inflight;
    const p = (async () => {
      await avatar.stop(id).catch(() => {});
      if (inflight && (await inflight)) await avatar.stop(id).catch(() => {});
    })();
    return trackStop(p);
  }

  // Before a new reply: the last one's queued sentences must not play before or over it.
  function stopQuietly() {
    speaking = false;
    return trackStop(avatar.stop(id).catch(() => {}));
  }

  // why (from the page): 'barge' when the person's real speech stopped the guide's voice, which is counted
  async function interrupt({ why } = {}) {
    if (closed) return;
    if (why === 'barge') {
      calls.bargeIns += 1;
      stats.bargeIn();
      bargeWords = active || speaking ? new Set(wordsOf(posted.join(' '))) : null;
    }
    await stopNow(why);
  }

  // replay: "say that again", the stored pieces said again with no brain call and nothing saved
  function begin(hello = false, replay = false) {
    const t = { hello, replay, probe: null, turnId: null, controller: new AbortController(), interrupted: false, failed: false, chain: Promise.resolve(), emo: 'neutral', sayCount: 0, pieces: [] };
    if (!replay) lastReply = null;
    posted = [];
    active = t;
    epoch += 1;
    clearWaiting();
    return t;
  }

  const cancelled = (t) => t.interrupted || t.failed;

  function fail(t, code) {
    if (cancelled(t)) return;
    t.failed = true;
    t.chunker?.cancel();
    t.controller.abort();
    emit(code === 'busy'
      ? { type: 'error', code: 'busy', message: MSG.busy }
      : { type: 'error', code, message: MSG.video });
  }

  function speedOf(emo) {
    const base = speedMap[emo];
    if (typeof base !== 'number') return undefined; // the avatar's own speed
    const v = Math.min(MAX_SPEED, Math.max(MIN_SPEED, slow ? base * SLOW : base));
    return Math.round(v * 1000) / 1000;
  }

  // One piece: one /say with its sentences joined, and one caption (reply_delta) per sentence, all with its number.
  // A replayed piece keeps the mood it was first said in (emo); its captions are marked replay, so the page saves nothing.
  function queueSay(t, sentences, emo) {
    if (!t.replay) t.pieces.push({ sentences: [...sentences], emo: null });
    const stored = t.pieces.at(-1);
    t.chain = t.chain.then(async () => {
      if (cancelled(t)) return;
      const mood = t.replay ? emo : t.emo;
      if (!t.replay) stored.emo = mood;
      if (t.sayCount === 0) {
        if (!t.replay && !t.nudge) stats.mark(t.turnId, 'first_sentence'); // the first piece is posted (a nudge is not timed)
        emit({ type: 'state', state: 'speaking' });
      }
      t.sayCount += 1;
      pieceSeq += 1;
      posted.push(...sentences);
      for (const text of sentences) emit(t.replay ? { type: 'reply_delta', text, piece: pieceSeq, replay: true } : { type: 'reply_delta', text, piece: pieceSeq });
      // her voice gets the numbers written out (speakable); the captions above keep what she wrote
      t.inflight = avatar.say(id, speakable(sentences.join(' ')), emoMap[mood], { speed: speedOf(mood) }).then(
        () => { if (!cancelled(t)) speaking = true; return true; },
        (e) => { fail(t, e?.code || 'error'); return false; },
      );
      await t.inflight;
      t.inflight = null;
    });
  }

  async function streamReply(t, args) {
    let story = null;
    const chunker = createSpeechChunker({ onPiece: (p) => queueSay(t, p), holdMs });
    t.chunker = chunker;
    const parser = createReplyParser({
      onEmo: (e) => { t.emo = e; },
      onSentence: (s) => chunker.sentence(s),
      onState: (s) => { story = s; },
      onSpokenEnd: () => chunker.end(), // the rest is posted now, not after the long @@STATE line has streamed
    });
    // after a probe head tilt has been sent (if any), without holding up the brain; not once the turn is cut (a pause)
    (t.probe ?? Promise.resolve()).then(() => { if (!cancelled(t)) gesture('silent_thinking'); });
    let first = true;
    // Every wait for the brain's next text has a limit (live/brain-watch.mjs). A try that fails or goes quiet before
    // any text gets one more try: nothing has been said, so nothing is said twice. Once she has started there is no
    // second try; she finishes what arrived and says she lost the rest (run).
    for (let tries = 1; ; tries += 1) {
      try {
        for await (const delta of watchedReply(brain, args, { signal: t.controller.signal, waitMs: tries === 1 ? brainWaitMs : brainRetryMs })) {
          if (cancelled(t)) break;
          if (first) { first = false; if (!t.nudge) stats.mark(t.turnId, 'first_token'); }
          parser.push(delta);
        }
        if (!cancelled(t)) parser.end(); // also ends the chunker, if the marker never came
        break;
      } catch (e) {
        if (first && tries === 1 && !cancelled(t)) continue;
        if (!cancelled(t)) chunker.end(); // the sentences that did arrive are still spoken, as before
        await t.chain;
        if (cancelled(t)) return { story: null, ok: false };
        emit({ type: 'error', code: e?.code || 'brain_failed', message: MSG.brain });
        return { story: null, ok: false, ours: t.hello ? 'hello' : t.sayCount > 0 ? 'cut' : 'brain' };
      }
    }
    await t.chain;
    return { story, ok: true };
  }

  // The reply is complete. The page hears listening now; the avatar's end gestures wait until
  // Kim has actually finished speaking (doneSpeaking, or the fallback timer).
  // failed: the turn came to nothing through a fault on our side (hearing or the brain). The page is told, so it does
  // not ask the person 5 s later whether they are still there, as it would after a sound with no words.
  async function finish(t, { story, ok, failed = false }) {
    if (active !== t || t.interrupted) return;
    const good = ok && !t.failed;
    if (good && story) emit({ type: 'story', state: story });
    if (good && t.sayCount > 0 && !t.canned) lastReply = t.pieces; // a missed line is not a reply to say again
    // the page enables "say that again" from this
    emit(failed ? { type: 'state', state: 'listening', canRepeat: !!lastReply, failed: true } : { type: 'state', state: 'listening', canRepeat: !!lastReply });
    active = null;
    if (t.sayCount === 0) {
      await gesture('listening');
      return;
    }
    // the greeting always ends on a small smile (hint), which takes the place of wrap_up
    const w = { end: t.hello ? 'hint' : good && WRAP_UP_EMOS.has(t.emo) ? 'wrap_up' : null, timer: null };
    w.timer = setTimeout(() => { doneSpeaking(); }, doneSpeakingMs);
    w.timer.unref?.();
    waiting = w;
  }

  async function doneSpeaking() {
    if (closed || active) return; // a newer turn owns the avatar now
    speaking = false;
    const w = waiting;
    if (!w) return;
    clearWaiting();
    const at = epoch;
    if (w.end) {
      await gesture(w.end);
      if (at !== epoch || closed) return;
    }
    await gesture('listening');
  }

  // One of her own lines (live/sorry.mjs), through the avatar only. p: what sorry.pick() gave. It is not a reply, so
  // the reply before it (before: what "say that again" had) is kept to repeat. mark: the person's line was not shown
  // yet, and is MISSED_MARK (speech with no words, or hearing failed). failed: the fault was ours (see finish).
  function countOwn(kind) {
    if (kind === 'missed') {
      calls.missed += 1;
      stats.missed();
      return;
    }
    calls.sorry[kind] = (calls.sorry[kind] || 0) + 1;
    stats.sorry(kind);
  }
  async function sayOwn(t, before, p, { mark = true, failed = false } = {}) {
    lastReply = before;
    if (p.kind === 'missed' || p.kind === 'type') lastMissed = now();
    countOwn(p.kind);
    t.canned = true;
    t.emo = 'warm';
    if (mark) emit({ type: 'transcript', text: MISSED_MARK });
    emit({ type: 'state', state: 'thinking' });
    queueSay(t, [p.line]);
    await t.chain;
    return finish(t, { story: null, ok: true, failed });
  }

  // A turn is spoken (transcribeAudio), typed or tapped (typed: text from the page), the greeting (hello), or the
  // check-in after a silence (nudge). speechMs: how much real speech the page heard in a spoken turn. merged: it replaces
  // the turn before (the page joined their audio). barge: its speech stopped the guide's voice. rescued: the page sent a
  // segment its detector called a misfire (faint speech); it is counted, and an empty transcript gets no missed line.
  // overVoice: a spoken turn that is about to stop her voice with no barge-in (the page's barge-in stops her first). Its
  // transcript is counted (turn_over_voice); an empty one is most likely a noise or her own voice heard back, so it gets
  // no missed line, only the honest (inaudible) for the person, since she has been stopped.
  async function run({ turnId, text, transcribeAudio, typed = false, state, history, frame, hello = false, nudge = false, speechMs, merged = false, barge = false, rescued = false }) {
    const gen = generation;
    const overVoice = Boolean(transcribeAudio) && !barge && !merged && (speaking || Boolean(active?.sayCount));
    const echoWords = barge ? bargeWords : null;
    if (transcribeAudio) bargeWords = null;
    while (active || pendingStops.size || speaking) {
      if (active) await stopNow(merged ? 'merge' : undefined);
      else if (pendingStops.size) await Promise.all([...pendingStops]);
      else await stopQuietly();
    }
    if (closed || gen !== generation) return;
    const before = lastReply;
    const t = begin(hello);
    t.turnId = turnId || randomUUID();
    t.nudge = nudge;
    t.user = Boolean(transcribeAudio || typed);
    if (t.user) {
      calls.turns += 1;
      if (transcribeAudio && rescued) {
        calls.rescued += 1;
        stats.rescued();
      }
      nudged = false; // the person has had a turn: the next silence may get its check-in
    }
    if (transcribeAudio) {
      t.stage = 'stt';
      try {
        text = await transcribe(transcribeAudio);
      } catch {
        if (t.interrupted) return;
        noReply(t, 'stt_failed');
        emit({ type: 'error', code: 'stt_failed', message: MSG.stt });
        // the fault is ours and her voice runs on this machine: she says so, rather than leaving a note and silence
        sorry.nothing();
        const own = overVoice ? null : sorry.pick('stt');
        if (own) return sayOwn(t, before, own, { failed: true });
        return finish(t, { story: null, ok: false, failed: true });
      }
      if (t.interrupted) {
        // The call ended while this line was being turned into text. It is still the last thing the person said, so it
        // is passed on once, for whoever saves the call; nothing is spoken and nothing goes to the brain.
        const last = t.atClose ? String(text ?? '').trim() : '';
        if (last) emit({ type: 'transcript', text: last });
        return;
      }
      stats.mark(t.turnId, 'stt_done');
    }
    t.stage = 'brain';
    if (transcribeAudio || typed) {
      text = String(text ?? '').trim();
      if (overVoice) {
        calls.turnOverVoice[text ? 'words' : 'empty'] += 1;
        stats.turnOverVoice(!text);
      }
      if (echoWords && text && isEcho(text, echoWords)) {
        calls.bargeEcho += 1;
        stats.bargeEcho();
      }
      if (!text) {
        noReply(t, 'empty_transcript');
        if (barge) {
          calls.bargeEmpty += 1;
          stats.falseBarge();
        }
        if (overVoice) {
          emit({ type: 'transcript', text: MISSED_MARK }); // she was stopped by something with no words: say so
          return finish(t, { story: null, ok: false });
        }
        if (transcribeAudio && !rescued && speechMs >= MISSED_SPEECH_MS) {
          sorry.nothing(); // real speech that came to nothing: the third in a row points to the text box
          const own = now() - lastMissed >= missedGapMs ? sorry.pick('missed') : null;
          if (own) return sayOwn(t, before, own);
        }
        return finish(t, { story: null, ok: false });
      }
      sorry.heard(); // their words got through: a run of turns that came to nothing ends here
      emit({ type: 'transcript', text }); // the page shows the person's line from this, for both paths
      if (text.endsWith('?')) t.probe = gesture('probe'); // a head tilt while Kim thinks about the question
    }
    if (nudge) {
      calls.nudges += 1;
      stats.nudge();
      emit({ type: 'transcript', text: QUIET_MARK }); // the person's line: honestly, they said nothing
    }
    // Only some turns carry the picture; the rest drop it here, unstored and unlogged.
    let send = false;
    if (hello) send = frameHello;
    else if (!nudge) {
      counted += 1;
      send = (frameEvery > 0 && counted % frameEvery === 0) || wantsLook(text);
    }
    emit({ type: 'state', state: 'thinking' });
    const r = await streamReply(t, { state, history, text, frame: send ? frame : undefined });
    if (r.ours && active === t && !cancelled(t)) {
      // the brain failed and nothing more is coming: she says so in her own words (after what she had already said)
      sorry.nothing();
      const own = sorry.pick(r.ours);
      if (own) {
        countOwn(own.kind);
        t.emo = 'warm';
        queueSay(t, [own.line]);
        await t.chain;
      }
    }
    return finish(t, { ...r, failed: Boolean(r.ours) });
  }

  // "Say that again": only when no turn is active, at most once every REPEAT_GAP_MS, and never while paused.
  // Nothing goes to the brain and nothing is counted. The tail of the reply, if still queued, is stopped first.
  async function repeat() {
    if (active || paused || !lastReply) return;
    const at = now();
    if (at - lastRepeat < REPEAT_GAP_MS) return;
    lastRepeat = at;
    const pieces = lastReply;
    while (pendingStops.size || speaking) {
      if (pendingStops.size) await Promise.all([...pendingStops]);
      else await stopQuietly();
      if (active || closed || paused) return; // a turn began, or the call was paused, meanwhile
    }
    if (active || closed || paused) return;
    const t = begin(false, true);
    for (const p of pieces) queueSay(t, p.sentences, p.emo);
    await t.chain;
    if (active !== t || t.interrupted) return;
    emit({ type: 'state', state: 'listening', canRepeat: !!lastReply });
    active = null;
    // The page sends no done_speaking for a replay. The avatar's gestures never start over speech, so it is put back
    // in listening now: a reply's end gestures that were still waiting were cleared when the replay began.
    await gesture('listening');
  }

  const guard = (fn) => (...a) => (closed ? undefined : fn(...a));

  // A turn sent while paused (it crossed the pause on the way) is refused: the call stays paused until resume_call.
  function refusePaused() {
    emit({ type: 'error', code: 'paused', message: MSG.paused });
    emit({ type: 'state', state: 'listening' });
  }

  // A switch to the other mode: Kim stops (listening), the page hears the new mode, the old brain is closed, and the new
  // one greets the person as hello does, with that mode's state and history. The camera count carries on.
  function switchTo({ mode: next, brain: nextBrain, state, history, frame, turnId } = {}) {
    generation += 1;
    lastReply = null; // nothing of the last mode is said again
    nudged = false; // a new mode, a new silence
    if (active) stopNow(); // its listening goes out now, before the mode; the stop itself is awaited by run
    const old = brain;
    brain = nextBrain;
    mode = next;
    emit({ type: 'mode', value: next, ok: true }); // the switch is done: the page takes this mode
    if (old !== nextBrain) Promise.resolve().then(() => old.close()).catch(() => {});
    return run({ turnId, text: HELLO_TEXTS[next], state, history, frame, hello: true });
  }

  return {
    hello: guard(({ state, history, frame, turnId } = {}) => run({ turnId, text: HELLO_TEXTS[mode], state, history, frame, hello: true })),
    switchTo: guard(switchTo),
    mode: () => mode,
    // {audio} is transcribed first; {text} (a tapped reply) skips that and is otherwise the same turn
    turn: guard(({ audio, text, frame, state, history, turnId, speechMs, merged, barge, rescued } = {}) => {
      if (paused) {
        noReply({ turnId }, 'paused');
        return refusePaused();
      }
      return typeof text === 'string'
        ? run({ turnId, text, typed: true, state, history, frame })
        : run({ turnId, transcribeAudio: audio, state, history, frame, speechMs, merged: merged === true, barge: barge === true, rescued: rescued === true });
    }),
    // The check-in after a silence, asked for by the page. Refused while paused, during a turn, and when one was already
    // asked for since the person's last turn (the page is handed back to listening, except during a turn, which ends
    // in its own listening).
    nudge: guard(({ state, history, turnId } = {}) => {
      if (paused) return refusePaused();
      if (active) return undefined;
      if (nudged) return emit({ type: 'state', state: 'listening', canRepeat: !!lastReply });
      nudged = true;
      return run({ turnId, text: NUDGE_TEXT, nudge: true, state, history });
    }),
    // A clip the page did not send (too_short, ignored_noise, paused, background): counted, nothing else.
    dropped: guard((reason) => {
      if (['too_short', 'ignored_noise', 'paused', 'background', 'unheard'].includes(reason)) noReply(null, reason);
    }),
    counts: () => ({ ...calls, turnOverVoice: { ...calls.turnOverVoice }, sorry: { ...calls.sorry }, noReply: { ...calls.noReply } }),
    // whether a nudge now would go to the brain (else nudge() refuses it): the ws layer counts only those
    canNudge: () => !closed && !paused && !active && !nudged,
    isPaused: () => paused,
    interrupt,
    doneSpeaking: guard(doneSpeaking),
    speechStart: guard(() => (paused ? undefined : gesture('listening'))),
    pause: guard(async () => {
      const at = now();
      if (paused || active || at - lastBackchannel < BACKCHANNEL_GAP_MS) return;
      lastBackchannel = at;
      await gesture('backchannel');
    }),
    repeat: guard(repeat),
    repeatable: () => (lastReply ? lastReply.length : 0), // how many pieces "say that again" would replay
    pace: guard((value) => { slow = value === 'slow'; }), // from the next piece on
    // Pause: the page has stopped Kim (interrupt) and its voice detection; the avatar shows no listening gestures.
    pauseCall: guard(async () => {
      paused = true;
      clearWaiting(); // a reply's end gestures would end in listening
      await gesture('paused');
    }),
    resumeCall: guard(async () => {
      paused = false;
      await gesture('listening');
    }),
    async close() {
      if (closed) return;
      closed = true;
      lastReply = null;
      clearWaiting();
      if (active) {
        if (active.stage === 'stt') active.atClose = true; // its line may still come: see run
        await stopNow();
      }
      await Promise.all([...pendingStops]);
      try { await brain.close(); } catch { /* ignore */ }
      await avatar.close(id).catch(() => {});
    },
  };
}
