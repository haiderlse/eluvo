// Orchestrates one live call: transcribe, stream the brain reply, send each finished
// sentence to the avatar, and handle barge-in. Never logs or stores text, audio or frames.
import { randomUUID } from 'node:crypto';
import { createReplyParser } from './reply.mjs';
import { stats as sharedStats } from './stats.mjs';

const HELLO_TEXT = '(The person has just started a live video call. Greet them in one or two sentences.)';
const BACKCHANNEL_GAP_MS = 4000;
const WRAP_UP_EMOS = new Set(['warm', 'happy']);
const MSG = {
  busy: 'Ali is with someone right now. Try again in a few minutes.',
  video: "Ali's video had a problem.",
  brain: 'Ali could not answer just then. Try again.',
  stt: 'I could not hear that. Try again.',
};

export function createLiveSession({ brain, avatar, avatarSessionId: id, emoMap, transcribe, send, stats = sharedStats, now = Date.now }) {
  let active = null;
  let closed = false;
  let lastBackchannel = -Infinity;

  const emit = (msg) => { try { send(msg); } catch { /* socket gone */ } };
  const gesture = (state) => avatar.state(id, state).catch(() => {});

  async function interrupt() {
    if (closed) return;
    const t = active;
    active = null;
    if (t) {
      t.interrupted = true;
      t.controller.abort();
    }
    emit({ type: 'state', state: 'listening' });
    // Let an in-flight /say settle first so /stop cannot overtake it.
    if (t) await t.chain;
    await avatar.stop(id).catch(() => {});
  }

  function begin() {
    const t = { turnId: null, controller: new AbortController(), interrupted: false, failed: false, chain: Promise.resolve(), emo: 'neutral', sayCount: 0 };
    active = t;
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
      try {
        await avatar.say(id, text, emoMap[t.emo]);
      } catch (e) {
        fail(t, e?.code || 'error');
      }
    });
  }

  async function streamReply(t, args) {
    let story = null;
    const parser = createReplyParser({
      onEmo: (e) => { t.emo = e; },
      onSentence: (s) => queueSay(t, s),
      onState: (s) => { story = s; },
    });
    gesture('silent_thinking');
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

  async function finish(t, { story, ok }) {
    if (t.interrupted) return;
    if (ok && !t.failed) {
      if (story) emit({ type: 'story', state: story });
      if (t.sayCount > 0 && WRAP_UP_EMOS.has(t.emo)) await gesture('wrap_up');
    }
    if (active === t) active = null;
    emit({ type: 'state', state: 'listening' });
    await gesture('listening');
  }

  async function run({ turnId, text, transcribeAudio, state, history, frame }) {
    while (active) await interrupt();
    if (closed) return;
    const t = begin();
    t.turnId = turnId || randomUUID();
    if (transcribeAudio) {
      try {
        text = await transcribe(transcribeAudio);
      } catch {
        if (t.interrupted) return;
        emit({ type: 'error', code: 'stt_failed', message: MSG.stt });
        return finish(t, { story: null, ok: false });
      }
      stats.mark(t.turnId, 'stt_done');
      if (t.interrupted) return;
      text = String(text ?? '').trim();
      if (!text) return finish(t, { story: null, ok: false });
      emit({ type: 'transcript', text });
    }
    emit({ type: 'state', state: 'thinking' });
    return finish(t, await streamReply(t, { state, history, text, frame }));
  }

  const guard = (fn) => (...a) => (closed ? undefined : fn(...a));

  return {
    hello: guard(({ state, history, frame, turnId } = {}) => run({ turnId, text: HELLO_TEXT, state, history, frame })),
    turn: guard(({ audio, frame, state, history, turnId } = {}) => run({ turnId, transcribeAudio: audio, state, history, frame })),
    interrupt,
    speechStart: guard(() => gesture('listening')),
    pause: guard(async () => {
      const at = now();
      if (active || at - lastBackchannel < BACKCHANNEL_GAP_MS) return;
      lastBackchannel = at;
      await gesture('backchannel');
    }),
    async close() {
      if (closed) return;
      if (active) await interrupt();
      closed = true;
      try { await brain.close(); } catch { /* ignore */ }
      await avatar.close(id).catch(() => {});
    },
  };
}
