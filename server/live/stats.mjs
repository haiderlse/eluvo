// Per-turn latency marks. Stores only stage names and millisecond numbers, never text.

export const STAGES = ['vad_end', 'ws_in', 'stt_done', 'first_token', 'first_sentence', 'utterance_start'];
const WINDOW = 50;

function pct(sorted, p) {
  const idx = Math.max(0, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[idx];
}

export function createStats() {
  const turns = new Map(); // turnId -> { stage: ms }, insertion order = age

  function mark(turnId, stage, at = Date.now()) {
    let t = turns.get(turnId);
    if (!t) {
      t = {};
      turns.set(turnId, t);
      while (turns.size > WINDOW) turns.delete(turns.keys().next().value);
    }
    t[stage] = at;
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
    return { count: turns.size, p50, p95 };
  }

  return { mark, summary };
}

export const stats = createStats();
