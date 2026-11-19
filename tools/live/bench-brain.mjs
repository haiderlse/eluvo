// Benchmark for Live Ali's Claude models: first-word speed and format compliance.
// Goes through the same code path as the server (createBrain with the claude-code backend).
// One conversation per model: 8 fixed text turns that walk the first steps of the C-Quest arc,
// no camera picture, the story state carried forward from each reply's @@STATE line.
// Prints and stores only timings, counts and check names. Never any reply text.
//
// Usage (from a plain terminal, so a Claude Code session's variables do not leak in):
//   env -i HOME="$HOME" PATH="$PATH" USER="$USER" LANG="${LANG:-C.UTF-8}" \
//     node tools/live/bench-brain.mjs --out bench-brain.json
//   --models a,b   override the models      --dry   use the test fake, no real calls

import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createBrain } from '../../server/live/brain.mjs';
import { createReplyParser, EMOS, spokenText } from '../../server/live/reply.mjs';

const DEFAULT_MODELS = ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'];
const FAKE = fileURLToPath(new URL('../../server/test/fakes/fake-claude.mjs', import.meta.url));
const MAX_WORDS = 60;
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

export function checkReply(full) {
  const failed = [];
  const emo = /^\s*@@EMO[ \t]+(\S+)[ \t\r]*(\n|$)/.exec(full);
  if (!emo || !EMOS.includes(emo[1])) failed.push('emo-line');
  const stateAt = full.lastIndexOf('@@STATE');
  let state = null;
  if (stateAt !== -1) {
    try {
      const parsed = JSON.parse(full.slice(stateAt + '@@STATE'.length).trim());
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && typeof parsed.step === 'number') state = parsed;
    } catch { /* checked below */ }
  }
  if (!state) failed.push('state-line');
  const spoken = spokenText(full);
  const words = spoken ? spoken.split(/\s+/).length : 0;
  if (words > MAX_WORDS) failed.push('word-limit');
  if (/[*_`#]|^\s*(?:[-•]|\d+[.)])\s|^\s*>|\]\(/m.test(spoken)) failed.push('markdown');
  if (/\p{Extended_Pictographic}/u.test(spoken)) failed.push('emoji');
  return { failed, words, endsWithQuestion: /\?\s*$/.test(spoken), state };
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

async function benchModel(model, env) {
  const brain = createBrain({ ...env, LLM_BACKEND: 'claude-code', LLM_MODEL: model, LLM_EFFORT: 'low' });
  const rows = [];
  let error = null;
  let state = INITIAL_STATE;
  const history = [];
  try {
    for (const [i, text] of TURNS.entries()) {
      const r = await runTurn(brain, { state, history: [...history], text });
      history.push({ role: 'user', content: text }, { role: 'assistant', content: spokenText(r.full) });
      state = r.state ?? state;
      rows.push({ turn: i + 1, first: r.first, sentence: r.sentence, total: r.total, words: r.words, failed: r.failed, endsWithQuestion: r.endsWithQuestion });
    }
  } catch (err) {
    error = `${err.code || 'error'}: ${err.message}`;
  } finally {
    brain.close();
  }
  return summarise(model, rows, error);
}

export function summarise(model, rows, error) {
  const col = (k) => rows.map((r) => r[k]);
  const bad = rows.filter((r) => r.failed.length);
  return {
    model,
    turns: rows.length,
    firstTokenP50: round(percentile(col('first'), 0.5)),
    firstTokenMin: round(rows.length ? Math.min(...col('first')) : 0),
    firstTokenMax: round(Math.max(0, ...col('first'))),
    firstSentenceP50: round(percentile(col('sentence'), 0.5)),
    totalP50: round(percentile(col('total'), 0.5)),
    passRate: rows.length ? (rows.length - bad.length) / rows.length : 0,
    avgWords: rows.length ? Math.round((col('words').reduce((a, b) => a + b, 0) / rows.length) * 10) / 10 : 0,
    questionEnds: rows.filter((r) => r.endsWithQuestion).length,
    failedTurns: bad.length,
    failures: bad.map((r) => ({ turn: r.turn, checks: r.failed })),
    perTurn: rows.map((r) => ({ turn: r.turn, first: round(r.first), sentence: round(r.sentence), total: round(r.total), words: r.words })),
    error,
  };
}

export function formatTable(results) {
  const head = ['model', 'turns', 'first-token p50/min/max (ms)', 'first-sentence p50 (ms)', 'total p50 (ms)', 'format pass', 'avg words', 'ends in ?', 'failed turns'];
  const rows = results.map((r) => [
    r.model, String(r.turns), `${r.firstTokenP50} / ${r.firstTokenMin} / ${r.firstTokenMax}`, String(r.firstSentenceP50),
    String(r.totalP50), `${Math.round(r.passRate * 100)}%`, String(r.avgWords), `${r.questionEnds}/${r.turns}`,
    r.failedTurns ? r.failures.map((f) => `t${f.turn}:${f.checks.join('+')}`).join(' ') : '0',
  ]);
  const widths = head.map((h, i) => Math.max(h.length, ...rows.map((r) => r[i].length)));
  const line = (cells) => cells.map((c, i) => c.padEnd(widths[i])).join('  ');
  const out = [line(head), line(widths.map((w) => '-'.repeat(w))), ...rows.map(line)];
  for (const r of results) if (r.error) out.push(`${r.model}: stopped after ${r.turns} turn(s): ${r.error}`);
  return out.join('\n');
}

function parseArgs(argv) {
  const opts = { dry: false, models: DEFAULT_MODELS, out: null };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--dry') opts.dry = true;
    else if (argv[i] === '--models') opts.models = String(argv[++i] || '').split(',').map((s) => s.trim()).filter(Boolean);
    else if (argv[i] === '--out') opts.out = argv[++i];
    else throw new Error(`Unknown argument ${argv[i]}`);
  }
  if (!opts.models.length) throw new Error('--models needs at least one model name');
  return opts;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const env = { ...process.env, LLM_TIMEOUT_MS: String(TURN_TIMEOUT_MS) };
  if (opts.dry) Object.assign(env, { CLAUDE_BIN: process.execPath, CLAUDE_ARGS_PREFIX: FAKE });
  const results = [];
  for (const model of opts.models) results.push(await benchModel(model, env));
  console.log(formatTable(results));
  if (opts.out) fs.writeFileSync(opts.out, JSON.stringify({ models: results }, null, 2) + '\n');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((err) => { console.error(err.message); process.exitCode = 1; });
}
