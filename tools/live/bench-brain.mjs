// Benchmark for Live Ali's Claude models: first-word speed and format compliance.
// Goes through the same code path as the server (createBrain with the claude-code backend).
// One conversation per model, interleaved turn by turn (--runs N repeats it): 8 fixed text turns that walk the first steps of the C-Quest arc,
// no camera picture, the story state carried forward from each reply's @@STATE line.
// Prints and stores only timings, counts and check names. Never any reply text.
//
// Usage (from a plain terminal, so a Claude Code session's variables do not leak in):
//   env -i HOME="$HOME" PATH="$PATH" USER="$USER" LANG="${LANG:-C.UTF-8}" \
//     node tools/live/bench-brain.mjs --out bench-brain.json
//   --models a,b   override the models      --dry   use the test fake, no real calls
//   --runs N       repeat the whole interleaved conversation N times (stats pooled)

import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createBrain } from '../../server/live/brain.mjs';
import { createReplyParser, EMOS, spokenText } from '../../server/live/reply.mjs';

const DEFAULT_MODELS = ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'];
const FAKE = fileURLToPath(new URL('../../server/test/fakes/fake-claude.mjs', import.meta.url));
const TURN_TIMEOUT_MS = 60000;

export const TURNS = [
  'I feel stuck',
  "I've got an interview next week for a cafe job",
  "Sure, let's try it",
  "I'd probably freeze and think I'll mess it up",
  'Yeah, that fits',
  "Thanks little voice, I know you're trying to help. I've got this though",
  'Confidence, I think',
  "I'd practise the coffee order tonight and ask to start on the till",
];

const INITIAL_STATE = {
  step: 1, setting: null, voice: null, fits: null, reply: null, skill: null, action: null,
  prediction: null, sealed: false, support: false, emo: 'neutral', chips: [],
};

// Persona rules: under 45 words, except the scene (arc step 3, 40 to 70 words).
export const SCENE_STEP = 3;
export const SCENE_MAX_WORDS = 70;
export const OTHER_MAX_WORDS = 45;
export const wordLimitFor = (step) => (step === SCENE_STEP ? SCENE_MAX_WORDS : OTHER_MAX_WORDS);

export function checkReply(full) {
  const failed = [];
  const emo = /^\s*@@EMO[ \t]+(\S+)[ \t\r]*(\n|$)/.exec(full);
  if (!emo || !EMOS.includes(emo[1])) failed.push('emo-line');
  const stateAt = full.lastIndexOf('@@STATE');
  let parsed = null;
  if (stateAt !== -1) {
    try {
      const p = JSON.parse(full.slice(stateAt + '@@STATE'.length).trim());
      if (p && typeof p === 'object' && !Array.isArray(p)) parsed = p;
    } catch { /* checked below */ }
  }
  if (!parsed) failed.push('state-line');
  const step = typeof parsed?.step === 'number' ? parsed.step : null;
  if (step === null) failed.push('no_step');
  const state = step === null ? null : parsed;
  const spoken = spokenText(full);
  const words = spoken ? spoken.split(/\s+/).length : 0;
  if (words > wordLimitFor(step)) failed.push('word-limit');
  if (/[*_`#]|^\s*(?:[-•]|\d+[.)])\s|^\s*>|\]\(/m.test(spoken)) failed.push('markdown');
  if (/\p{Extended_Pictographic}/u.test(spoken)) failed.push('emoji');
  return { failed, words, step, endsWithQuestion: /\?\s*$/.test(spoken), state };
}

function percentile(values, p) {
  if (!values.length) return 0;
  const s = [...values].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(p * s.length))];
}
const round = (n) => Math.round(n);

async function runTurn(brain, { state, history, text }) {
  const t0 = performance.now();
  let first = null;
  let sentence = null;
  let full = '';
  const parser = createReplyParser({ onEmo() {}, onSentence() { sentence ??= performance.now() - t0; }, onState() {} });
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), TURN_TIMEOUT_MS);
  try {
    for await (const delta of brain.reply({ state, history, text, signal: ac.signal })) {
      first ??= performance.now() - t0;
      full += delta;
      parser.push(delta);
    }
    parser.end();
  } finally {
    clearTimeout(timer);
  }
  const total = performance.now() - t0;
  return { first: first ?? total, sentence: sentence ?? total, total, ...checkReply(full), full };
}

const openBrains = new Set();
let seqCounter = 0;

function makeSession(model, env) {
  const brain = createBrain({ ...env, LLM_BACKEND: 'claude-code', LLM_MODEL: model, LLM_EFFORT: 'low' });
  openBrains.add(brain);
  return { model, brain, state: INITIAL_STATE, history: [] };
}

function closeSession(session) {
  openBrains.delete(session.brain);
  session.brain.close();
}

export function closeAllBrains() {
  for (const brain of openBrains) { try { brain.close(); } catch { /* already gone */ } }
  openBrains.clear();
}

async function playTurn(session, index) {
  const text = TURNS[index];
  const r = await runTurn(session.brain, { state: session.state, history: [...session.history], text });
  session.history.push({ role: 'user', content: text }, { role: 'assistant', content: spokenText(r.full) });
  session.state = r.state ?? session.state;
  return {
    seq: ++seqCounter, turn: index + 1, cold: index === 0, step: r.step,
    first: r.first, sentence: r.sentence, total: r.total, words: r.words,
    failed: r.failed, endsWithQuestion: r.endsWithQuestion,
  };
}

// Interleaved: for each turn index, every model plays that turn (one after another, never
// concurrently) before any model plays the next. Each model keeps its own conversation.
export async function runBenchmark(models, env, { runs = 1, onProgress = () => {} } = {}) {
  const data = new Map(models.map((m) => [m, { rows: [], error: null }]));
  const snapshot = () => models.map((m) => summarise(m, data.get(m).rows, data.get(m).error));
  for (let run = 1; run <= runs; run++) {
    const sessions = models.map((m) => makeSession(m, env));
    try {
      for (let i = 0; i < TURNS.length; i++) {
        for (const session of sessions) {
          const entry = data.get(session.model);
          if (entry.error) continue;
          try {
            entry.rows.push({ run, ...(await playTurn(session, i)) });
          } catch (err) {
            entry.error = `run ${run}, turn ${i + 1}: ${err.code || 'error'}: ${err.message}`;
          }
          onProgress(snapshot());
        }
      }
    } finally {
      sessions.forEach(closeSession);
    }
  }
  return snapshot();
}

export function summarise(model, rows, error) {
  const warm = rows.filter((r) => !r.cold);
  const cold = rows.filter((r) => r.cold);
  const col = (set, k) => set.map((r) => r[k]);
  const bad = rows.filter((r) => r.failed.length);
  const over = rows.filter((r) => r.words > wordLimitFor(r.step));
  const nonScene = rows.filter((r) => r.step !== SCENE_STEP);
  const avg = (set) => (set.length ? Math.round((set.reduce((a, r) => a + r.words, 0) / set.length) * 10) / 10 : 0);
  return {
    model,
    turns: rows.length,
    warmTurns: warm.length,
    coldSentence: round(percentile(col(cold, 'sentence'), 0.5)),
    firstSentenceP50: round(percentile(col(warm, 'sentence'), 0.5)),
    firstSentenceMin: round(warm.length ? Math.min(...col(warm, 'sentence')) : 0),
    firstSentenceMax: round(Math.max(0, ...col(warm, 'sentence'))),
    firstChunkP50: round(percentile(col(warm, 'first'), 0.5)),
    totalP50: round(percentile(col(warm, 'total'), 0.5)),
    passRate: rows.length ? (rows.length - bad.length) / rows.length : 0,
    avgWordsNonScene: avg(nonScene),
    overLimit: over.length,
    overLimitTurns: over.map((r) => ({ run: r.run, turn: r.turn, step: r.step, words: r.words })),
    questionEnds: rows.filter((r) => r.endsWithQuestion).length,
    failedTurns: bad.length,
    failures: bad.map((r) => ({ run: r.run, turn: r.turn, checks: r.failed })),
    perTurn: rows.map((r) => ({
      run: r.run, turn: r.turn, seq: r.seq, cold: r.cold, step: r.step,
      first: round(r.first), sentence: round(r.sentence), total: round(r.total), words: r.words,
    })),
    error,
  };
}

export const CAVEAT = 'Text-only turns on a warm process. With the camera on, the server starts a fresh process for each turn, so real first-word times will be somewhat higher.';

export function formatTable(results) {
  const head = ['model', 'turns', 'first sentence p50/min/max (ms)', 'cold start (ms)', 'first chunk (hidden tag) p50 (ms)', 'total p50 (ms)', 'format pass', 'avg words (non-scene)', 'over limit', 'ends in ?', 'failed turns'];
  const rows = results.map((r) => [
    r.model, String(r.turns), `${r.firstSentenceP50} / ${r.firstSentenceMin} / ${r.firstSentenceMax}`, String(r.coldSentence),
    String(r.firstChunkP50), String(r.totalP50), `${Math.round(r.passRate * 100)}%`, String(r.avgWordsNonScene),
    r.overLimit ? r.overLimitTurns.map((o) => `t${o.turn}(step ${o.step ?? '?'}, ${o.words}w)`).join(' ') : '0',
    `${r.questionEnds}/${r.turns}`,
    r.failedTurns ? r.failures.map((f) => `t${f.turn}:${f.checks.join('+')}`).join(' ') : '0',
  ]);
  const widths = head.map((h, i) => Math.max(h.length, ...rows.map((r) => r[i].length)));
  const line = (cells) => cells.map((c, i) => c.padEnd(widths[i])).join('  ');
  const out = [line(head), line(widths.map((w) => '-'.repeat(w))), ...rows.map(line), '', CAVEAT];
  for (const r of results) if (r.error) out.push(`${r.model}: stopped after ${r.turns} turn(s): ${r.error}`);
  return out.join('\n');
}

export function parseArgs(argv) {
  const opts = { dry: false, models: DEFAULT_MODELS, out: null, runs: 1 };
  const value = (name, i) => {
    const v = argv[i + 1];
    if (v === undefined || v === '' || v.startsWith('--')) throw new Error(`${name} needs a value`);
    return v;
  };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--dry') opts.dry = true;
    else if (argv[i] === '--models') opts.models = value('--models', i++).split(',').map((s) => s.trim()).filter(Boolean);
    else if (argv[i] === '--out') opts.out = value('--out', i++);
    else if (argv[i] === '--runs') {
      opts.runs = Number(value('--runs', i++));
      if (!Number.isInteger(opts.runs) || opts.runs < 1) throw new Error('--runs needs a whole number of 1 or more');
    } else throw new Error(`Unknown argument ${argv[i]}`);
  }
  if (!opts.models.length) throw new Error('--models needs at least one model name');
  return opts;
}

function installSignalCleanup() {
  for (const sig of ['SIGINT', 'SIGTERM']) {
    process.on(sig, () => {
      closeAllBrains();
      process.exit(sig === 'SIGINT' ? 130 : 143);
    });
  }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  installSignalCleanup();
  const env = { ...process.env, LLM_TIMEOUT_MS: String(TURN_TIMEOUT_MS) };
  if (opts.dry) Object.assign(env, { CLAUDE_BIN: process.execPath, CLAUDE_ARGS_PREFIX: FAKE });
  const save = (results) => { if (opts.out) fs.writeFileSync(opts.out, JSON.stringify({ runs: opts.runs, models: results }, null, 2) + '\n'); };
  const results = await runBenchmark(opts.models, env, { runs: opts.runs, onProgress: save });
  console.log(formatTable(results));
  save(results);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((err) => { closeAllBrains(); console.error(err.message); process.exitCode = 1; });
}
