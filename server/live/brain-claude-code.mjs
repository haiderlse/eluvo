// Stage 1 brain: headless Claude Code processes on the owner's subscription.
// Nothing the person says or shows is logged or written by this file: stdin and stdout are
// only piped, stderr is drained and dropped, and the CLI runs with no session persistence.
// Only the newest picture reaches Claude: a process keeps every message it was sent, so a process
// answers at most one reply that carried a camera picture. Then it is stopped, and a fresh one is
// started at once and waits idle, so the next turn does not wait for it. The fresh process gets the
// earlier conversation as text. LLM_KEEP_PROCESS=1 keeps one process instead (owner testing only).
// Starting the CLI takes most of a second before it can ask Claude anything (measured 2026-11-23: the first
// answer from Claude came 1.7 s after a message sent as the process started, 1.0 s after one sent to a process
// that had been waiting). So a process is also started when the brain is made, and the moment a turn is stopped
// or times out. A waiting process is sent nothing, so it asks Claude nothing; close() stops it with the rest.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn as nodeSpawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { userContent, historyText, brainError } from './brain-content.mjs';

const RULES_PATH = fileURLToPath(new URL('../rules.txt', import.meta.url));
const DEFAULT_TIMEOUT_MS = 20000;
const KILL_GRACE_MS = 500;

// The CLI needs a home, a locale and a network path; it gets nothing else from the server's environment,
// so no API key, avatar token or access code ever reaches it. No CLAUDE_CODE_*, CLAUDE_* or ANTHROPIC_* variable
// passes (a server started inside a Claude Code session would hand that session's internals on), except
// CLAUDE_CONFIG_DIR, where a user may have moved their login. FAKE_CLAUDE_* is for the test fake.
const ENV_ALLOW = new Set(['PATH', 'HOME', 'USER', 'LOGNAME', 'SHELL', 'LANG', 'LC_ALL', 'LC_CTYPE', 'TERM', 'TMPDIR',
  'XDG_CONFIG_HOME', 'XDG_DATA_HOME', 'XDG_CACHE_HOME', 'XDG_RUNTIME_DIR', 'NODE_EXTRA_CA_CERTS', 'HTTPS_PROXY', 'HTTP_PROXY', 'NO_PROXY',
  'CLAUDE_CONFIG_DIR']);
export function childEnv(env) {
  return Object.fromEntries(Object.entries(env).filter(([k, v]) => v !== undefined
    && (ENV_ALLOW.has(k) || k.startsWith('FAKE_CLAUDE_'))));
}

// Flags from spec 5.4. `--verbose` is required by the CLI for stream-json output in -p mode.
// Never `--bare`: it turns off subscription login.
export function buildArgs(env, rulesPath = RULES_PATH) {
  const prefix = (env.CLAUDE_ARGS_PREFIX || '').split(/\s+/).filter(Boolean);
  return [
    ...prefix,
    '-p',
    '--verbose',
    '--input-format', 'stream-json',
    '--output-format', 'stream-json',
    '--include-partial-messages',
    '--tools', '',
    '--strict-mcp-config',
    '--setting-sources', '',
    '--no-session-persistence',
    '--system-prompt-file', rulesPath,
    '--model', env.LLM_MODEL || 'claude-opus-5-5',
    '--effort', env.LLM_EFFORT || 'low',
  ];
}

// rulesPath: the system prompt file, fixed for the life of every process (a mode switch makes a new brain).
// name: the guide's name, for the earlier conversation replayed into a fresh process.
// profile: the person's PROFILE: line, put before every message (never logged).
export function createClaudeCodeBrain(env, { spawn = nodeSpawn, rulesPath = RULES_PATH, name = 'Kim', profile = '' } = {}) {
  let proc = null; // { child, fresh }
  let cwd = null; // one empty scratch directory, reused across respawns, removed on close()
  let turn = null; // the reply in flight
  let closed = false;
  const keep = env.LLM_KEEP_PROCESS === '1';

  // Stop one specific process (default: the current one), gracefully: SIGTERM lets the CLI remove its
  // own session registry files; SIGKILL follows after KILL_GRACE_MS if it has not exited. We stop
  // reading its output at once (proc is cleared), so the caller never waits for it to die.
  function kill(p = proc) {
    if (!p) return;
    if (proc === p) proc = null;
    // Once only: a second SIGTERM could cut short the CLI's own tidying up after the first.
    if (p.stopping || p.child.exitCode !== null || p.child.signalCode) return;
    p.stopping = true;
    p.child.kill('SIGTERM');
    const timer = setTimeout(() => p.child.kill('SIGKILL'), KILL_GRACE_MS);
    timer.unref();
    p.child.once('exit', () => clearTimeout(timer));
  }

  // End a turn at once: drop buffered deltas, kill its process, free the brain for the next reply, and start
  // the process that reply will use, so it is ready by the time the person has spoken again.
  function failTurn(t, err) {
    if (t.error) return;
    t.error = err;
    t.queue.length = 0;
    if (turn === t) turn = null;
    kill(t.proc);
    prestart();
    t.wake?.();
  }

  function handleLine(p, line) {
    const t = turn;
    if (proc !== p || !t || t.error || !line.trim()) return; // ignore a process we already killed
    let ev;
    try { ev = JSON.parse(line); } catch { return; }
    if (ev.type === 'stream_event' && ev.event?.type === 'content_block_delta' && ev.event.delta?.type === 'text_delta') {
      t.queue.push({ delta: ev.event.delta.text });
      t.wake?.();
    } else if (ev.type === 'result') {
      if (ev.is_error) failTurn(t, brainError('brain_failed', 'Claude Code reported an error.'));
      else { t.finished = true; t.queue.push({ done: true }); t.wake?.(); }
    }
  }

  function start() {
    cwd ??= fs.mkdtempSync(path.join(os.tmpdir(), 'live-kim-'));
    // Use the subscription login, not an API key that may be set for stage 2.
    const child = spawn(env.CLAUDE_BIN || 'claude', buildArgs(env, rulesPath), { cwd, env: childEnv(env), stdio: ['pipe', 'pipe', 'pipe'] });
    const p = { child, fresh: true };
    proc = p;
    let buf = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      buf += chunk;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        handleLine(p, buf.slice(0, i));
        buf = buf.slice(i + 1);
      }
    });
    child.stderr.on('data', () => {});
    child.stdin.on('error', () => {});
    const gone = () => {
      if (proc !== p) return;
      proc = null;
      // An exit after the result is fine: the consumer still drains what is buffered.
      if (turn && !turn.finished) failTurn(turn, brainError('brain_failed', 'The Claude Code process ended unexpectedly.'));
    };
    child.on('error', gone);
    child.on('close', gone);
    return p;
  }

  async function* reply({ state, history = [], text, frame, signal }) {
    if (closed) throw brainError('brain_failed', 'brain is closed');
    if (signal?.aborted) throw brainError('aborted', 'reply aborted');
    if (turn) throw brainError('brain_failed', 'a reply is already in progress');

    const timeoutMs = Number(env.LLM_TIMEOUT_MS) || DEFAULT_TIMEOUT_MS;
    const t = { queue: [], error: null, wake: null, proc: null, finished: false };
    turn = t;
    let completed = false;
    let timer = null;
    const onAbort = () => failTurn(t, brainError('aborted', 'reply aborted'));
    signal?.addEventListener('abort', onAbort, { once: true });
    const arm = () => {
      clearTimeout(timer);
      timer = setTimeout(() => failTurn(t, brainError('brain_timeout', 'Claude Code took too long to answer.')), timeoutMs);
    };

    try {
      const p = proc || start();
      t.proc = p;
      const replay = p.fresh ? historyText(history, name) : '';
      p.fresh = false;
      const content = userContent({ state, text: replay + text, frame, profile });
      p.child.stdin.write(JSON.stringify({ type: 'user', message: { role: 'user', content } }) + '\n');
      arm();
      for (;;) {
        while (!t.error && !t.queue.length) await new Promise((r) => { t.wake = r; });
        if (t.error) throw t.error; // abort, timeout and crash win over anything buffered
        const item = t.queue.shift();
        if (item.done) { completed = true; return; }
        arm(); // the timeout is idle time: it restarts on every delta
        yield item.delta;
      }
    } catch (err) {
      failTurn(t, err.code ? err : brainError('brain_failed', 'Claude Code could not be started.'));
      throw t.error;
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      // Stopping early (break, return()) leaves the CLI mid-reply: kill it so the next turn starts clean.
      if (!completed) failTurn(t, brainError('aborted', 'reply ended early'));
      if (turn === t) turn = null;
      if (frame && !keep) renew(t.proc);
    }
  }

  // Start a process now, unless one is waiting or the brain is closed. It is sent nothing until a reply uses it.
  function prestart() {
    if (closed || proc) return;
    try { start(); } catch { /* the next reply starts one */ }
  }

  // This process has seen a picture: stop it, and start the next one now so it is ready for the next turn.
  function renew(p) {
    kill(p);
    prestart();
  }

  function close() {
    closed = true;
    if (turn) failTurn(turn, brainError('aborted', 'brain closed'));
    kill();
    if (cwd) fs.rmSync(cwd, { recursive: true, force: true });
    cwd = null;
  }

  prestart(); // ready for the greeting, or for whatever this brain is asked first
  return { reply, close };
}
