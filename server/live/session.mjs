// Orchestrates one live call: transcribe, stream the brain reply, group its sentences into a few pieces
// (speech-chunks.mjs) and send each piece to the avatar, and handle barge-in. Never logs or stores text, audio or frames.
import { randomUUID } from 'node:crypto';
import { createReplyParser } from './reply.mjs';
import { createSpeechChunker } from './speech-chunks.mjs';
import { parseSpeedMap } from './avatar.mjs';
import { stats as sharedStats } from './stats.mjs';

const HELLO_TEXT = '(The person has just started a live video call. Greet them in one or two sentences.)';
const BACKCHANNEL_GAP_MS = 4000;
const WRAP_UP_EMOS = new Set(['warm', 'happy']);
const DONE_SPEAKING_MS = 20000; // with no done_speaking from the page, a reply counts as spoken after this
const HOLD_MS = 600; // a first sentence under 4 words waits this long for the next one
const MSG = {
  busy: 'Ali is with someone right now. Try again in a few minutes.',
  video: "Ali's video had a problem.",
  brain: 'Ali could not answer just then. Try again.',
  stt: 'I could not hear that. Try again.',
};

// speedMap: Ali's speech speed per mood (avatar.mjs SPEEDS, or AVATAR_SPEED_MAP). holdMs: how long a short first
// sentence waits to be joined with the next one.
export function createLiveSession({
  brain, avatar, avatarSessionId: id, emoMap, speedMap = parseSpeedMap(process.env.AVATAR_SPEED_MAP), transcribe, send,
  stats = sharedStats, now = Date.now, doneSpeakingMs = DONE_SPEAKING_MS, holdMs = HOLD_MS,
}) {
  let active = null;
  let closed = false;
  // /say returns once a sentence is queued, so the server cannot hear when Ali stops. speaking: a /say
  // succeeded since the last /stop. waiting: the finished turn whose end gestures wait for done_speaking.
  let speaking = false;
  let waiting = null; // { end, timer }: end is the gesture before listening (hint, wrap_up or none)
  let epoch = 0; // bumped by every new turn and every stop, so a late gesture can tell it is stale
  const pendingStops = new Set();
  let lastBackchannel = -Infinity;
  let pieceSeq = 0; // numbers every piece of the call; captions of one piece share it, so the page can count pieces

  const emit = (msg) => { try { send(msg); } catch { /* socket gone */ } };
  const gesture = (state) => avatar.state(id, state).catch(() => {});

  function clearWaiting() {
    if (waiting) clearTimeout(waiting.timer);
    waiting = null;
  }

  function trackStop(p) {
    pendingStops.add(p);
    p.finally(() => pendingStops.delete(p));
    return p;
  }

  // Stops Ali now. A /say already on the wire gets one follow-up /stop once it settles.
  function stopNow() {
    const t = active;
    active = null;
    speaking = false;
    epoch += 1;
    clearWaiting();
    if (t) {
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

  async function interrupt() {
    if (closed) return;
    await stopNow();
  }

  function begin(hello = false) {
    const t = { hello, probe: null, turnId: null, controller: new AbortController(), interrupted: false, failed: false, chain: Promise.resolve(), emo: 'neutral', sayCount: 0 };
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

  // One piece: one /say with its sentences joined, and one caption (reply_delta) per sentence, all with its number.
  function queueSay(t, sentences) {
    t.chain = t.chain.then(async () => {
      if (cancelled(t)) return;
      if (t.sayCount === 0) {
        stats.mark(t.turnId, 'first_sentence'); // the first piece is posted
        emit({ type: 'state', state: 'speaking' });
      }
      t.sayCount += 1;
      pieceSeq += 1;
      for (const text of sentences) emit({ type: 'reply_delta', text, piece: pieceSeq });
      t.inflight = avatar.say(id, sentences.join(' '), emoMap[t.emo], { speed: speedMap[t.emo] }).then(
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
    // after a probe head tilt has been sent (if any), without holding up the brain
    (t.probe ?? Promise.resolve()).then(() => gesture('silent_thinking'));
    let first = true;
    try {
      for await (const delta of brain.reply({ ...args, signal: t.controller.signal })) {
        if (cancelled(t)) break;
        if (first) { first = false; stats.mark(t.turnId, 'first_token'); }
        parser.push(delta);
      }
      if (!cancelled(t)) parser.end(); // also ends the chunker, if the marker never came
    } catch (e) {
      if (!cancelled(t)) chunker.end(); // the sentences that did arrive are still spoken, as before
      await t.chain;
      if (!cancelled(t)) emit({ type: 'error', code: e?.code || 'brain_failed', message: MSG.brain });
      return { story: null, ok: false };
    }
    await t.chain;
    return { story, ok: true };
  }

  // The reply is complete. The page hears listening now; the avatar's end gestures wait until
  // Ali has actually finished speaking (doneSpeaking, or the fallback timer).
  async function finish(t, { story, ok }) {
    if (active !== t || t.interrupted) return;
    const good = ok && !t.failed;
    if (good && story) emit({ type: 'story', state: story });
    emit({ type: 'state', state: 'listening' });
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

  // A turn is spoken (transcribeAudio), typed or tapped (typed: text from the page), or the greeting (neither).
  async function run({ turnId, text, transcribeAudio, typed = false, state, history, frame, hello = false }) {
    while (active || pendingStops.size || speaking) {
      if (active) await stopNow();
      else if (pendingStops.size) await Promise.all([...pendingStops]);
      else await stopQuietly();
    }
    if (closed) return;
    const t = begin(hello);
    t.turnId = turnId || randomUUID();
    if (transcribeAudio) {
      try {
        text = await transcribe(transcribeAudio);
      } catch {
        if (t.interrupted) return;
        emit({ type: 'error', code: 'stt_failed', message: MSG.stt });
        return finish(t, { story: null, ok: false });
      }
      if (t.interrupted) return;
      stats.mark(t.turnId, 'stt_done');
    }
    if (transcribeAudio || typed) {
      text = String(text ?? '').trim();
      if (!text) return finish(t, { story: null, ok: false });
      emit({ type: 'transcript', text }); // the page shows the person's line from this, for both paths
      if (text.endsWith('?')) t.probe = gesture('probe'); // a head tilt while Ali thinks about the question
    }
    emit({ type: 'state', state: 'thinking' });
    return finish(t, await streamReply(t, { state, history, text, frame }));
  }

  const guard = (fn) => (...a) => (closed ? undefined : fn(...a));

  return {
    hello: guard(({ state, history, frame, turnId } = {}) => run({ turnId, text: HELLO_TEXT, state, history, frame, hello: true })),
    // {audio} is transcribed first; {text} (a tapped reply) skips that and is otherwise the same turn
    turn: guard(({ audio, text, frame, state, history, turnId } = {}) => (typeof text === 'string'
      ? run({ turnId, text, typed: true, state, history, frame })
      : run({ turnId, transcribeAudio: audio, state, history, frame }))),
    interrupt,
    doneSpeaking: guard(doneSpeaking),
    speechStart: guard(() => gesture('listening')),
    pause: guard(async () => {
      const at = now();
      if (active || at - lastBackchannel < BACKCHANNEL_GAP_MS) return;
      lastBackchannel = at;
      await gesture('backchannel');
    }),
    async close() {
      if (closed) return;
      closed = true;
      clearWaiting();
      if (active) await stopNow();
      await Promise.all([...pendingStops]);
      try { await brain.close(); } catch { /* ignore */ }
      await avatar.close(id).catch(() => {});
    },
  };
}
