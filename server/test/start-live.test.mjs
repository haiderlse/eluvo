// Start-up for Live Ali: the health wait, the --live decisions (with fakes, no Docker), and the access-code rule.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { waitForParts } from '../../tools/live/wait.mjs';
import { bringUpLive } from '../../tools/live/up.mjs';

const SERVER = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'server.mjs');
const cleanups = [];
after(async () => { for (const c of cleanups.reverse()) await c(); });

function stub(status) {
  const s = http.createServer((req, res) => { res.writeHead(status); res.end(); });
  return new Promise((resolve) => s.listen(0, '127.0.0.1', () => {
    cleanups.push(() => new Promise((r) => { s.closeAllConnections?.(); s.close(r); }));
    resolve(`http://127.0.0.1:${s.address().port}/health`);
  }));
}

test('waitForParts: a healthy part is true, one answering 503 is false after the timeout', async () => {
  const parts = { kokoro: await stub(200), avatar: await stub(503) };
  const r = await waitForParts(parts, 300, { intervalMs: 50 });
  assert.deepEqual(r, { kokoro: true, avatar: false });
});

test('waitForParts: any answer below 500 counts as up, and it returns early when all are ready', async () => {
  const parts = { a: await stub(404), b: await stub(200) };
  const t = Date.now();
  assert.deepEqual(await waitForParts(parts, 5000, { intervalMs: 50 }), { a: true, b: true });
  assert.ok(Date.now() - t < 2000);
});

test('waitForParts: a part nobody listens on is false and nothing throws', async () => {
  assert.deepEqual(await waitForParts({ x: 'http://127.0.0.1:1/health' }, 200, { intervalMs: 50 }), { x: false });
});

function fakes(over = {}) {
  const lines = [];
  const calls = [];
  return {
    lines, calls,
    deps: {
      run: (cmd, args) => { calls.push([cmd, ...args].join(' ')); return { status: 0 }; },
      waitForParts: async (parts) => Object.fromEntries(Object.keys(parts).map((k) => [k, true])),
      exists: () => true,
      log: (l) => lines.push(l),
      env: {},
      ...over,
    },
  };
}

test('bringUpLive: all ready sets LIVE=1 and the env defaults', async () => {
  const f = fakes();
  const r = await bringUpLive(f.deps);
  assert.equal(r.live, true);
  assert.equal(f.deps.env.LIVE, '1');
  assert.equal(f.deps.env.STT_PROVIDER, 'openai');
  assert.equal(f.deps.env.OPENAI_BASE_URL, 'http://127.0.0.1:8001');
  assert.equal(f.deps.env.AVATAR_BASE_URL, 'http://127.0.0.1:4040');
  assert.equal(f.deps.env.AVATAR_NAME, 'ali');
  assert.equal(f.deps.env.LLM_BACKEND, 'claude-code');
  assert.ok(f.calls.some((c) => c.startsWith('docker compose -f') && c.endsWith('up -d')));
  assert.ok(f.lines.some((l) => l.includes("Ali's face (Live): ready")));
});

test('bringUpLive: one part not ready means no LIVE and the message names it', async () => {
  const f = fakes({ waitForParts: async () => ({ kokoro: true, whisper: true, avatar: false }) });
  const r = await bringUpLive(f.deps);
  assert.equal(r.live, false);
  assert.notEqual(f.deps.env.LIVE, '1');
  assert.ok(f.lines.join('\n').includes('avatar'));
});

test('bringUpLive: docker missing means no LIVE and nothing is started', async () => {
  const f = fakes({ run: (cmd, args) => { f.calls.push(cmd); return cmd === 'docker' && args[0] === '--version' ? { status: 127 } : { status: 0 }; } });
  const r = await bringUpLive(f.deps);
  assert.equal(r.live, false);
  assert.notEqual(f.deps.env.LIVE, '1');
  assert.ok(f.lines.join('\n').toLowerCase().includes('docker'));
  assert.ok(!f.calls.some((c) => c === 'docker compose'));
});

test('bringUpLive: a fetch-vad failure means no LIVE and docker is not touched', async () => {
  const f = fakes({
    exists: () => false,
    run: (cmd, args) => { f.calls.push([cmd, ...args].join(' ')); return args.some((a) => String(a).includes('fetch-vad')) ? { status: 1 } : { status: 0 }; },
  });
  const r = await bringUpLive(f.deps);
  assert.equal(r.live, false);
  assert.notEqual(f.deps.env.LIVE, '1');
  assert.ok(!f.calls.some((c) => c.includes('compose')));
  assert.match(f.lines.join('\n').toLowerCase(), /voice.detection/);
});

test('bringUpLive: fetch-vad runs only when vendor/vad is incomplete', async () => {
  const f = fakes();
  await bringUpLive(f.deps);
  assert.ok(!f.calls.some((c) => c.includes('fetch-vad')));
});

test('bringUpLive: values the owner set in the environment or server/.env are never overwritten', async () => {
  const f = fakes({ env: { LLM_BACKEND: 'anthropic', AVATAR_NAME: 'kim' } });
  await bringUpLive({ ...f.deps, saved: { AVATAR_BASE_URL: 'http://10.0.0.5:4040' } });
  assert.equal(f.deps.env.LLM_BACKEND, 'anthropic');
  assert.equal(f.deps.env.AVATAR_NAME, 'kim');
  assert.equal(f.deps.env.AVATAR_BASE_URL, undefined);
  assert.equal(f.deps.env.STT_PROVIDER, 'openai');
});

test('server: LIVE=1 on an open address with no ACCESS_CODE stays off', async () => {
  // a healthy stand-in avatar, so only the access-code rule can keep Live off
  const avatarUrl = (await stub(200)).replace('/health', '');
  const child = spawn(process.execPath, [SERVER], {
    env: { PATH: process.env.PATH, ELUVO_NO_ENV_FILE: '1', PORT: '0', HOST: '0.0.0.0', LIVE: '1', ACCESS_CODE: '', AVATAR_BASE_URL: avatarUrl },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  cleanups.push(() => new Promise((r) => { if (child.exitCode !== null) return r(); child.once('exit', r); child.kill('SIGKILL'); }));
  child.stderr.resume();
  let out = '';
  const port = await new Promise((resolve, reject) => {
    child.stdout.on('data', (d) => { out += d; const m = /localhost:(\d+)\//.exec(out); if (m) resolve(Number(m[1])); });
    child.once('exit', (c) => reject(new Error('server exited early: ' + c)));
  });
  const health = await (await fetch(`http://127.0.0.1:${port}/api/health`)).json();
  assert.equal(health.live, false);
  await new Promise((r) => setTimeout(r, 50));
  assert.ok(out.includes('Live needs an access code when other computers can reach this server. Set ACCESS_CODE in server/.env.'));
});
