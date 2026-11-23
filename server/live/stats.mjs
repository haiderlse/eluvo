// Per-turn latency marks. Stores only stage names and millisecond numbers, never text.

export const STAGES = ['vad_end', 'ws_in', 'stt_done', 'first_token', 'first_sentence', 'utterance_start'];
// Why a turn ended with no reply (counts only). The page reports the last four for clips it never sent (too_short:
// under the detector's or the page's minimum; ignored_noise: a sound over the guide that was not real speech; paused;
// background: a voice further away than the person, not clearly louder than the room; unheard: a sound at the person's
// level that the voice detector never took for speech, so it was no segment at all).
export const NO_REPLY = ['empty_transcript', 'stt_failed', 'interrupted_before_stt', 'interrupted_in_brain', 'too_short', 'merged', 'paused', 'ignored_noise', 'background', 'unheard'];
// Kim's own spoken lines for a turn that failed on our side, by kind (live/sorry.mjs). "missed" is counted apart, as before.
export const SORRY = ['stt', 'brain', 'cut', 'type', 'hello'];
const WINDOW = 50;

function pct(sorted, p) {
  const idx = Math.max(0, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[idx];
}

export function createStats() {
  const turns = new Map(); // turnId -> { stage: ms }, insertion order = age
  const reasons = new Map(); // turnId -> why it got no reply (same window as turns)
  const noReplies = {}; // reason -> count, since the server started
  let bargeIns = 0; // the person's real speech stopped the guide's voice
  let bargeEmpty = 0; // ... and the turn it became had no words (a sign of the guide's own voice or a noise)
  let bargeEcho = 0; // ... whose words were mostly the guide's own, from the reply it stopped (her voice heard back)
  const turnOverVoice = { empty: 0, words: 0 }; // spoken turns that stopped her voice with no barge-in, by transcript
  let nudges = 0; // check-ins after a silence
  let missed = 0; // "sorry, I missed that" lines
  let rescued = 0; // spoken turns the page rescued from a detector misfire (it heard a real answer only faintly)
  const sorry = {}; // kind -> how many times she said one of her own lines for a failure on our side

  function mark(turnId, stage, at = Date.now()) {
    let t = turns.get(turnId);
    if (!t) {
      t = {};
      turns.set(turnId, t);
      while (turns.size > WINDOW) {
        const old = turns.keys().next().value;
        turns.delete(old);
        reasons.delete(old);
      }
    }
    t[stage] = at;
  }

  // A turn (turnId, or null for a clip the page dropped) ended with no reply. Only the first reason of a turn counts.
  function noReply(turnId, reason) {
    if (!NO_REPLY.includes(reason)) return;
    if (turnId != null) {
      if (reasons.has(turnId)) return;
      reasons.set(turnId, reason);
      while (reasons.size > WINDOW) reasons.delete(reasons.keys().next().value);
    }
    noReplies[reason] = (noReplies[reason] || 0) + 1;
  }

  function summary() {
    const per = {};
    for (const t of turns.values()) {
      const times = Object.values(t);
      const base = t.vad_end ?? Math.min(...times);
      for (const stage of STAGES.slice(1)) {
        if (t[stage] === undefined) continue;
        (per[stage] ??= []).push(t[stage] - base);
      }
    }
    const p50 = {};
    const p95 = {};
    for (const [stage, vals] of Object.entries(per)) {
      const sorted = vals.sort((a, b) => a - b);
      p50[stage] = pct(sorted, 50);
      p95[stage] = pct(sorted, 95);
    }
    return { count: turns.size, p50, p95, noReply: { ...noReplies }, bargeIns, bargeEmpty, bargeEcho, turnOverVoice: { ...turnOverVoice }, nudges, missed, rescued, sorry: { ...sorry } };
  }

  // One line per turn for the console: milliseconds from the end of speech, stage names only, never text.
  const LINE = [['stt', 'stt_done'], ['first_token', 'first_token'], ['first_sentence', 'first_sentence'], ['first_word', 'utterance_start']];
  function turnLine(turnId) {
    const t = turns.get(turnId);
    if (!t) return null;
    const base = t.vad_end ?? t.ws_in ?? Math.min(...Object.values(t));
    const parts = LINE.filter(([, stage]) => t[stage] !== undefined).map(([name, stage]) => `${name}=${Math.round(t[stage] - base)}`);
    if (reasons.has(turnId)) parts.push(`no_reply=${reasons.get(turnId)}`);
    return ['[live] turn', ...parts].join(' ');
  }

  return {
    mark, summary, turnLine, noReply,
    bargeIn: () => { bargeIns += 1; },
    falseBarge: () => { bargeEmpty += 1; },
    bargeEcho: () => { bargeEcho += 1; },
    turnOverVoice: (empty) => { turnOverVoice[empty ? 'empty' : 'words'] += 1; },
    nudge: () => { nudges += 1; },
    missed: () => { missed += 1; },
    rescued: () => { rescued += 1; },
    sorry: (kind) => { if (SORRY.includes(kind)) sorry[kind] = (sorry[kind] || 0) + 1; },
  };
}

export const stats = createStats();
