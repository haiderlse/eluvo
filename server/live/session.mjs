// Orchestrates one live call: transcribe, stream the brain reply, send each finished
// sentence to the avatar, and handle barge-in. Never logs or stores text, audio or frames.
import { randomUUID } from 'node:crypto';
import { createReplyParser } from './reply.mjs';
import { stats as sharedStats } from './stats.mjs';

const HELLO_TEXT = '(The person has just started a live video call. Greet them in one or two sentences.)';
const BACKCHANNEL_GAP_MS = 4000;
const WRAP_UP_EMOS = new Set(['warm', 'happy']);
const DONE_SPEAKING_MS = 20000; // with no done_speaking from the page, a reply counts as spoken after this
const MSG = {
  busy: 'Ali is with someone right now. Try again in a few minutes.',
  video: "Ali's video had a problem.",
  brain: 'Ali could not answer just then. Try again.',
  stt: 'I could not hear that. Try again.',
};

export function createLiveSession({ brain, avatar, avatarSessionId: id, emoMap, transcribe, send, stats = sharedStats, now = Date.now, doneSpeakingMs = DONE_SPEAKING_MS }) {
  let active = null;
  let closed = false;
  // /say returns once a sentence is queued, so the server cannot hear when Ali stops. speaking: a /say
  // succeeded since the last /stop. waiting: the finished turn whose end gestures wait for done_speaking.
  let speaking = false;
  let waiting = null; // { end, timer }: end is the gesture before listening (hint, wrap_up or none)
  let epoch = 0; // bumped by every new turn and every stop, so a late gesture can tell it is stale
  const pendingStops = new Set();
  let lastBackchannel = -Infinity;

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
    t.controller.abort();
    emit(code === 'busy'
      ? { type: 'error', code: 'busy', message: MSG.busy }
      : { type: 'error', code, message: MSG.video });
  }

  function queueSay(t, text) {
    t.chain = t.chain.then(async () => {
      if (cancelled(t)) return;
      if (t.sayCount === 0) {
        stats.mark(t.turnId, 'first_sentence');
        emit({ type: 'state', state: 'speaking' });
      }
      t.sayCount += 1;
      emit({ type: 'reply_delta', text });
      t.inflight = avatar.say(id, text, emoMap[t.emo]).then(
        () => { if (!cancelled(t)) speaking = true; return true; },
        (e) => { fail(t, e?.code || 'error'); return false; },
      );
      await t.inflight;
      t.inflight = null;
    });
  }

  async function streamReply(t, args) {
    let story = null;
    const parser = createReplyParser({
      onEmo: (e) => { t.emo = e; },
      onSentence: (s) => queueSay(t, s),
      onState: (s) => { story = s; },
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
      if (!cancelled(t)) parser.end();
    } catch (e) {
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

  async function run({ turnId, text, transcribeAudio, state, history, frame, hello = false }) {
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
      text = String(text ?? '').trim();
      if (!text) return finish(t, { story: null, ok: false });
      emit({ type: 'transcript', text });
      if (text.endsWith('?')) t.probe = gesture('probe'); // a head tilt while Ali thinks about the question
    }
    emit({ type: 'state', state: 'thinking' });
    return finish(t, await streamReply(t, { state, history, text, frame }));
  }

  const guard = (fn) => (...a) => (closed ? undefined : fn(...a));

  return {
    hello: guard(({ state, history, frame, turnId } = {}) => run({ turnId, text: HELLO_TEXT, state, history, frame, hello: true })),
    turn: guard(({ audio, frame, state, history, turnId } = {}) => run({ turnId, transcribeAudio: audio, state, history, frame })),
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
