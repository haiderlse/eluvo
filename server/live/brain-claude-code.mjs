// Stage 1 brain: one long-lived headless Claude Code process on the owner's subscription.
// Nothing the person says or shows is logged or written by this file: stdin and stdout are
// only piped, stderr is drained and dropped, and the CLI runs with no session persistence.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn as nodeSpawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { userContent, historyText, brainError } from './brain-content.mjs';

const RULES_PATH = fileURLToPath(new URL('../rules.txt', import.meta.url));
const DEFAULT_TIMEOUT_MS = 20000;
const KILL_GRACE_MS = 500;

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

export function createClaudeCodeBrain(env, { spawn = nodeSpawn } = {}) {
  let proc = null; // { child, fresh }
  let cwd = null; // one empty scratch directory, reused across respawns, removed on close()
  let turn = null; // the reply in flight
  let closed = false;

  // Stop one specific process (default: the current one), gracefully: SIGTERM lets the CLI remove its
  // own session registry files; SIGKILL follows after KILL_GRACE_MS if it has not exited. We stop
  // reading its output at once (proc is cleared), so the caller never waits for it to die.
  function kill(p = proc) {
    if (!p) return;
    if (proc === p) proc = null;
    if (p.child.exitCode !== null || p.child.signalCode) return;
    p.child.kill('SIGTERM');
    const timer = setTimeout(() => p.child.kill('SIGKILL'), KILL_GRACE_MS);
    timer.unref();
    p.child.once('exit', () => clearTimeout(timer));
  }

  // End a turn at once: drop buffered deltas, kill its process, free the brain for the next reply.
  function failTurn(t, err) {
    if (t.error) return;
    t.error = err;
    t.queue.length = 0;
    if (turn === t) turn = null;
    kill(t.proc);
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
    cwd ??= fs.mkdtempSync(path.join(os.tmpdir(), 'live-ali-'));
    // Use the subscription login, not an API key that may be set for stage 2.
    const { ANTHROPIC_API_KEY, ...childEnv } = env;
    const child = spawn(env.CLAUDE_BIN || 'claude', buildArgs(env), { cwd, env: childEnv, stdio: ['pipe', 'pipe', 'pipe'] });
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
      const replay = p.fresh ? historyText(history) : '';
      p.fresh = false;
      const content = userContent({ state, text: replay + text, frame });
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
    }
  }

  function close() {
    closed = true;
    if (turn) failTurn(turn, brainError('aborted', 'brain closed'));
    kill();
    if (cwd) fs.rmSync(cwd, { recursive: true, force: true });
    cwd = null;
  }

  return { reply, close };
}
