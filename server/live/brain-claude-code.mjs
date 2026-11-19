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
  ];
}

export function createClaudeCodeBrain(env, { spawn = nodeSpawn } = {}) {
  let proc = null; // { child, fresh }
  let cwd = null; // one empty scratch directory, reused across respawns, removed on close()
  let turn = null; // the reply in flight: { push(item) }
  let closed = false;

  function kill() {
    const p = proc;
    proc = null;
    if (p) p.child.kill('SIGKILL');
  }

  function handleLine(p, line) {
    if (proc !== p || !turn || !line.trim()) return; // ignore a process we already killed
    let ev;
    try { ev = JSON.parse(line); } catch { return; }
    if (ev.type === 'stream_event' && ev.event?.type === 'content_block_delta' && ev.event.delta?.type === 'text_delta') {
      turn.push({ delta: ev.event.delta.text });
    } else if (ev.type === 'result') {
      turn.push(ev.is_error ? { error: brainError('brain_failed', 'Claude Code reported an error.') } : { done: true });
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
      if (turn) turn.push({ error: brainError('brain_failed', 'The Claude Code process ended unexpectedly.') });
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
    const queue = [];
    let wake = null;
    const push = (item) => { queue.push(item); wake?.(); wake = null; };
    const myTurn = { push };
    turn = myTurn;
    const onAbort = () => push({ error: brainError('aborted', 'reply aborted') });
    signal?.addEventListener('abort', onAbort, { once: true });
    let timer = null;
    const arm = () => {
      clearTimeout(timer);
      timer = setTimeout(() => push({ error: brainError('brain_timeout', 'Claude Code took too long to answer.') }), timeoutMs);
    };

    try {
      const p = proc || start();
      const replay = p.fresh ? historyText(history) : '';
      p.fresh = false;
      const content = userContent({ state, text: replay + text, frame });
      p.child.stdin.write(JSON.stringify({ type: 'user', message: { role: 'user', content } }) + '\n');
      arm();
      for (;;) {
        while (!queue.length) await new Promise((r) => { wake = r; });
        const item = queue.shift();
        if (item.error) throw item.error;
        if (item.done) return;
        arm(); // the timeout is idle time: it restarts on every delta
        yield item.delta;
      }
    } catch (err) {
      kill(); // any failure, abort or timeout leaves the process in an unknown state
      throw err.code ? err : brainError('brain_failed', 'Claude Code could not be started.');
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      if (turn === myTurn) turn = null;
    }
  }

  function close() {
    closed = true;
    kill();
    if (cwd) fs.rmSync(cwd, { recursive: true, force: true });
    cwd = null;
  }

  return { reply, close };
}
