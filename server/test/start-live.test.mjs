// Start-up for Live Ali: the health wait, the --live decisions (with fakes, no Docker), and the access-code rule.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { waitForParts } from '../../tools/live/wait.mjs';
import { bringUpLive } from '../../tools/live/up.mjs';

const SERVER = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'server.mjs');
const cleanups = [];
after(async () => { for (const c of cleanups.reverse()) await c(); });

function stub(status) {
  // a stand-in avatar service too: asked for its avatars, it has Kim (a call needs her: see /api/health)
  const s = http.createServer((req, res) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(status === 200 ? '{"avatars":[{"id":"kim","name":"Kim"}]}' : ''); });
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
  const composeEnv = [];
  return {
    lines, calls, composeEnv,
    deps: {
      run: (cmd, args, opts) => { calls.push([cmd, ...args].join(' ')); if (args.includes('up')) composeEnv.push(opts?.env); return { status: 0 }; },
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
  assert.equal(f.deps.env.OPENAI_BASE_URL, 'http://127.0.0.1:8002');
  assert.equal(f.deps.env.AVATAR_BASE_URL, 'http://127.0.0.1:4040');
  assert.equal(f.deps.env.AVATAR_NAME, 'kim');
  assert.equal(f.deps.env.LLM_BACKEND, 'claude-code');
  assert.equal(f.deps.env.WHISPER_MODEL, 'Systran/faster-whisper-small.en'); // the model the compose file loads
  assert.ok(f.calls.some((c) => c.startsWith('docker compose -f') && c.endsWith('up -d')));
  assert.ok(f.lines.some((l) => l.includes("Kim's face (Live): ready")));
});

test('bringUpLive: waits for Whisper on 8002 by default', async () => {
  let seen;
  const f = fakes({ waitForParts: async (parts) => { seen = parts; return Object.fromEntries(Object.keys(parts).map((k) => [k, true])); } });
  await bringUpLive(f.deps);
  assert.equal(seen.whisper, 'http://127.0.0.1:8002/health');
});

test('bringUpLive: WHISPER_PORT (env, then saved) moves both the readiness URL and the OPENAI_BASE_URL default', async () => {
  for (const where of ['env', 'saved']) {
    let seen;
    const f = fakes({ waitForParts: async (parts) => { seen = parts; return Object.fromEntries(Object.keys(parts).map((k) => [k, true])); } });
    if (where === 'env') f.deps.env.WHISPER_PORT = '9100'; else f.deps.saved = { WHISPER_PORT: '9100' };
    await bringUpLive(f.deps);
    assert.equal(seen.whisper, 'http://127.0.0.1:9100/health', where);
    assert.equal(f.deps.env.OPENAI_BASE_URL, 'http://127.0.0.1:9100', where);
  }
  const g = fakes({ env: { WHISPER_PORT: '9100', OPENAI_BASE_URL: 'http://example.test:1' } });
  await bringUpLive(g.deps);
  assert.equal(g.deps.env.OPENAI_BASE_URL, 'http://example.test:1'); // an owner's value is never overwritten
});

test('bringUpLive: one part not ready means no LIVE and the message names it', async () => {
  const f = fakes({ waitForParts: async () => ({ kokoro: true, whisper: true, avatar: false }) });
  const r = await bringUpLive(f.deps);
  assert.equal(r.live, false);
  assert.notEqual(f.deps.env.LIVE, '1');
  assert.ok(f.lines.join('\n').includes('avatar'));
});

test('bringUpLive: docker missing means no LIVE and nothing is started', async () => {
  const f = fakes({ run: (cmd, args) => { f.calls.push([cmd, ...args].join(' ')); return cmd === 'docker' && args[0] === '--version' ? { status: 127 } : { status: 0 }; } });
  const r = await bringUpLive(f.deps);
  assert.equal(r.live, false);
  assert.notEqual(f.deps.env.LIVE, '1');
  assert.ok(f.lines.join('\n').toLowerCase().includes('docker'));
  assert.deepEqual(f.calls, ['docker --version']); // the full command is recorded, so this check can fail
  assert.ok(!f.calls.some((c) => c.includes('compose')));
});

test('bringUpLive: the plugin form (docker compose) is used when it works', async () => {
  const f = fakes();
  await bringUpLive(f.deps);
  assert.ok(f.calls.includes('docker compose version'));
  assert.ok(!f.calls.some((c) => c.startsWith('docker-compose')));
  assert.ok(f.calls.some((c) => c === 'docker compose -f live/docker-compose.live.yml up -d'));
});

test('bringUpLive: only docker-compose installed means docker-compose is used, and named in the hint', async () => {
  const f = fakes({ run: (cmd, args, opts) => {
    f.calls.push([cmd, ...args].join(' '));
    if (cmd === 'docker' && args[0] === 'compose') return { status: 1 };
    if (args.includes('up')) { return { status: cmd === 'docker-compose' ? 1 : 0 }; }
    return { status: 0 };
  } });
  const r = await bringUpLive(f.deps);
  assert.ok(f.calls.includes('docker-compose version'));
  assert.ok(f.calls.includes('docker-compose -f live/docker-compose.live.yml up -d'));
  assert.ok(!f.calls.includes('docker compose -f live/docker-compose.live.yml up -d'));
  assert.equal(r.live, false); // the fake's up fails, so the hint is shown
  assert.ok(f.lines.join('\n').includes('docker-compose -f live/docker-compose.live.yml up -d'));
});

test('bringUpLive: no Compose at all means no LIVE, a plain message, and no up', async () => {
  const f = fakes({ run: (cmd, args) => { f.calls.push([cmd, ...args].join(' ')); return args[0] === 'version' || args[1] === 'version' ? { status: 1 } : { status: 0 }; } });
  const r = await bringUpLive(f.deps);
  assert.equal(r.live, false);
  assert.notEqual(f.deps.env.LIVE, '1');
  assert.ok(f.lines.join('\n').includes('Docker Compose is not installed. Install the Docker Compose plugin, or the docker-compose program.'));
  assert.ok(!f.calls.some((c) => c.includes(' up')));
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
  assert.ok(!f.calls.some((c) => c.includes('fetch-turn')));
});

test('bringUpLive: a missing end-of-turn model is fetched, and a failed fetch still starts Live', async () => {
  const f = fakes({
    exists: (p) => !p.includes(`${path.sep}turn${path.sep}`),
    run: (cmd, args) => { f.calls.push([cmd, ...args].join(' ')); return { status: args.some((a) => String(a).includes('fetch-turn')) ? 1 : 0 }; },
  });
  const r = await bringUpLive(f.deps);
  assert.ok(f.calls.some((c) => c.includes('fetch-turn.mjs')));
  assert.ok(!f.calls.some((c) => c.includes('fetch-vad')));
  assert.equal(r.live, true);
  assert.equal(f.deps.env.LIVE, '1');
  assert.ok(f.lines.join('\n').includes('node tools/live/fetch-turn.mjs'));
});

test('bringUpLive: values the owner set in the environment or server/.env are never overwritten', async () => {
  const f = fakes({ env: { LLM_BACKEND: 'anthropic', AVATAR_NAME: 'kim', WHISPER_MODEL: 'mine' } });
  await bringUpLive({ ...f.deps, saved: { AVATAR_BASE_URL: 'http://10.0.0.5:4040' } });
  assert.equal(f.deps.env.WHISPER_MODEL, 'mine');
  assert.equal(f.deps.env.LLM_BACKEND, 'anthropic');
  assert.equal(f.deps.env.AVATAR_NAME, 'kim');
  assert.equal(f.deps.env.AVATAR_BASE_URL, undefined);
  assert.equal(f.deps.env.STT_PROVIDER, 'openai');
});

test('bringUpLive: the measured AVATAR_EMO_MAP is the default, and one the owner set is kept', async () => {
  const f = fakes();
  await bringUpLive(f.deps);
  assert.equal(f.deps.env.AVATAR_EMO_MAP, 'neutral:4,warm:7,happy:7,concerned:4,surprised:3');
  const own = fakes({ env: { AVATAR_EMO_MAP: 'neutral:2' } });
  await bringUpLive(own.deps);
  assert.equal(own.deps.env.AVATAR_EMO_MAP, 'neutral:2');
  const saved = fakes();
  await bringUpLive({ ...saved.deps, saved: { AVATAR_EMO_MAP: 'neutral:5' } });
  assert.equal(saved.deps.env.AVATAR_EMO_MAP, undefined); // the server reads the owner's value from server/.env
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
  assert.equal(health.liveWhy, 'need_code', 'the page says a code is needed, not that calls are switched off');
  await new Promise((r) => setTimeout(r, 50));
  assert.ok(out.includes('Live needs an access code when other computers can reach this server. Set ACCESS_CODE in server/.env.'));
});

// 2026-11-24: this test used '[]' as its relay list. A JSON list is the Node server's own form and no longer reaches
// the avatar service (the next test), so the example is now a plain address, the form the service reads.
test('bringUpLive: a token saved in server/.env reaches the compose environment', async () => {
  const f = fakes();
  await bringUpLive({ ...f.deps, saved: { AVATAR_API_TOKEN: 'from-env-file', AVATAR_ICE_SERVERS: 'stun:stun.example.test:3478' } });
  assert.equal(f.composeEnv.length, 1);
  assert.equal(f.composeEnv[0].AVATAR_API_TOKEN, 'from-env-file');
  assert.equal(f.composeEnv[0].AVATAR_ICE_SERVERS, 'stun:stun.example.test:3478');
});

// Measured 2026-11-24 inside the avatar container: handed the JSON form, it fails every video session with
// "malformed uri: invalid scheme". The JSON form is the one live/README.md tells the owner to put in server/.env for
// a relay with a password, so starting with --live then left Kim with no face.
test('bringUpLive: a JSON relay list is the server\'s own, so the avatar service gets none of it', async () => {
  const json = '[{"urls":["turn:relay.example.test:3478"],"username":"u","credential":"p"}]';
  const saved = fakes();
  await bringUpLive({ ...saved.deps, saved: { AVATAR_ICE_SERVERS: json } });
  assert.equal(saved.composeEnv[0].AVATAR_ICE_SERVERS, '');
  assert.equal(saved.deps.env.AVATAR_ICE_SERVERS, undefined); // the server still reads the owner's list from server/.env

  const own = fakes({ env: { AVATAR_ICE_SERVERS: ' ' + json } });
  await bringUpLive(own.deps);
  assert.equal(own.composeEnv[0].AVATAR_ICE_SERVERS, '');
  assert.equal(own.deps.env.AVATAR_ICE_SERVERS, ' ' + json); // and the server's own copy is left as it was

  const plain = fakes({ env: { AVATAR_ICE_SERVERS: 'stun:a.example.test:3478,stun:b.example.test:3478' } });
  await bringUpLive(plain.deps);
  assert.equal(plain.composeEnv[0].AVATAR_ICE_SERVERS, 'stun:a.example.test:3478,stun:b.example.test:3478');

  const none = fakes();
  await bringUpLive(none.deps);
  assert.equal(none.composeEnv[0].AVATAR_ICE_SERVERS, ''); // the same as the compose file's own default
});

test('bringUpLive: with no token anywhere one is generated, shared with the server, and never printed', async () => {
  const f = fakes();
  await bringUpLive(f.deps);
  const token = f.composeEnv[0].AVATAR_API_TOKEN;
  assert.match(token, /^[0-9a-f]{48}$/);
  assert.equal(f.deps.env.AVATAR_API_TOKEN, token);
  assert.ok(!f.lines.join('\n').includes(token));
});

test('bringUpLive: a token already in the environment is not replaced', async () => {
  const f = fakes({ env: { AVATAR_API_TOKEN: 'mine' } });
  await bringUpLive(f.deps);
  assert.equal(f.composeEnv[0].AVATAR_API_TOKEN, 'mine');
  assert.equal(f.deps.env.AVATAR_API_TOKEN, 'mine');
});

// ---- the server's rules about Live and the access code ----
async function boot(env) {
  const avatarUrl = (await stub(200)).replace('/health', '');
  const child = spawn(process.execPath, [SERVER], {
    env: { PATH: process.env.PATH, ELUVO_NO_ENV_FILE: '1', PORT: '0', LIVE: '1', AVATAR_BASE_URL: avatarUrl, ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  cleanups.push(() => new Promise((r) => { if (child.exitCode !== null) return r(); child.once('exit', r); child.kill('SIGKILL'); }));
  child.stderr.resume();
  let out = '';
  const port = await new Promise((resolve, reject) => {
    child.stdout.on('data', (d) => { out += d; const m = /localhost:(\d+)\//.exec(out); if (m) resolve(Number(m[1])); });
    child.once('exit', (c) => reject(new Error('server exited early: ' + c)));
  });
  bootOutput = () => out;
  return port;
}
let bootOutput = () => '';
const health = async (port, headers = {}) => (await (await fetch(`http://127.0.0.1:${port}/api/health`, { headers })).json()).live;
const postSession = (port, headers = {}) => fetch(`http://127.0.0.1:${port}/avatar/sessions`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: '{}' });

test('server: an empty HOST (the default) refuses Live without a code', async () => {
  const port = await boot({ HOST: '', ACCESS_CODE: '' });
  assert.equal(await health(port), false);
});

test('server: HOST=127.0.0.1 keeps Live on for local requests', async () => {
  const port = await boot({ HOST: '127.0.0.1', ACCESS_CODE: '' });
  assert.equal(await health(port), true);
});

test('server: without a code, Live answers only this computer itself', async () => {
  const port = await boot({ HOST: '127.0.0.1', ACCESS_CODE: '' });
  const plain = await postSession(port);
  assert.notEqual(plain.status, 401); // reaches the avatar stand-in (which is not a real avatar, so it may still fail later)
  const proxied = await postSession(port, { 'x-forwarded-for': '8.8.8.8' });
  assert.equal(proxied.status, 401);
  const body = await proxied.json();
  assert.equal(body.error, 'need_code');
  assert.equal(body.message, 'Live needs an access code when other computers can reach this server.');
  assert.equal(await health(port, { 'x-forwarded-for': '8.8.8.8' }), false);
  const why = await (await fetch(`http://127.0.0.1:${port}/api/health`, { headers: { 'x-forwarded-for': '8.8.8.8' } })).json();
  assert.equal(why.liveWhy, 'need_code');
  assert.equal(why.avatars, undefined);
  assert.equal(await health(port), true);
  for (const h of [{ 'cf-connecting-ip': '8.8.8.8' }, { forwarded: 'for=8.8.8.8' }]) {
    const r = await postSession(port, h);
    assert.equal(r.status, 401, JSON.stringify(h));
    assert.equal((await r.json()).error, 'need_code');
  }
});

test('server: with Live on Claude Code and no API key, the start-up lines do not say Kim cannot reply', async () => {
  await boot({ HOST: '127.0.0.1', ACCESS_CODE: '', LLM_BACKEND: 'claude-code' });
  await new Promise((r) => setTimeout(r, 50));
  const out = bootOutput();
  assert.ok(!out.includes('MISSING'), out);
  assert.match(out, /typing needs ANTHROPIC_API_KEY/);
  assert.match(out, /Kim's face +\(Live\): +on \(liveBrain: claude-code\)/);
  assert.ok(!/\bAli\b/.test(out), 'the start-up lines name Kim');
});

test('server: with Live on the Anthropic API and no key, the brain line still says the key is missing', async () => {
  await boot({ HOST: '127.0.0.1', ACCESS_CODE: '', LLM_BACKEND: 'anthropic' });
  await new Promise((r) => setTimeout(r, 50));
  const out = bootOutput();
  assert.match(out, /MISSING: set ANTHROPIC_API_KEY/);
  assert.match(out, /liveBrain: anthropic/);
});

function upgrade(port, headers) {
  return new Promise((resolve, reject) => {
    const sock = net.connect(port, '127.0.0.1', () => {
      const h = { Host: `127.0.0.1:${port}`, Connection: 'Upgrade', Upgrade: 'websocket', 'Sec-WebSocket-Version': '13', 'Sec-WebSocket-Key': 'dGhlIHNhbXBsZSBub25jZQ==', ...headers };
      sock.write(`GET /api/live HTTP/1.1\r\n${Object.entries(h).map(([k, v]) => `${k}: ${v}`).join('\r\n')}\r\n\r\n`);
    });
    let data = '';
    sock.on('data', (d) => { data += d; if (data.includes('\r\n')) { resolve(data.split('\r\n')[0]); sock.destroy(); } });
    sock.on('error', reject);
  });
}

test('server: the live socket upgrade is rejected with 401 when it came through a proxy and there is no code', async () => {
  const port = await boot({ HOST: '127.0.0.1', ACCESS_CODE: '' });
  assert.match(await upgrade(port, { 'cf-connecting-ip': '1.2.3.4' }), /401/);
  assert.match(await upgrade(port, {}), /101/);
});

// DNS rebinding: a page on another site whose name points at 127.0.0.1 sends its own Host header.
const rawPost = (port, host, path = '/avatar/sessions') => new Promise((resolve, reject) => {
  const req = http.request({ host: '127.0.0.1', port, path, method: 'POST', headers: { host, 'content-type': 'application/json' } }, (res) => {
    let body = '';
    res.on('data', (d) => { body += d; });
    res.on('end', () => resolve({ status: res.statusCode, body }));
  });
  req.on('error', reject);
  req.end('{}');
});

test('server: without a code, the live socket and avatar routes need a local Host name', async () => {
  const port = await boot({ HOST: '127.0.0.1', ACCESS_CODE: '' });
  for (const host of ['evil.example', `evil.example:${port}`, `127.0.0.1.evil.example:${port}`]) {
    assert.match(await upgrade(port, { Host: host }), /401/, host);
    const r = await rawPost(port, host);
    assert.equal(r.status, 401, host);
    assert.equal(JSON.parse(r.body).error, 'need_code');
  }
  for (const host of [`localhost:${port}`, `127.0.0.1:${port}`, `[::1]:${port}`]) {
    assert.match(await upgrade(port, { Host: host }), /101/, host);
    assert.notEqual((await rawPost(port, host)).status, 401, host);
  }
});

test('server: with a code set, the Host name is not checked', async () => {
  const port = await boot({ HOST: '127.0.0.1', ACCESS_CODE: 'sesame' });
  assert.match(await upgrade(port, { Host: 'tunnel.example' }), /101/);
});

// ---------- a hearing check that really listens (23 Nov: Whisper answered its health address and failed every call) ----------
const heardLine = (f) => f.lines.find((l) => /Whisper \(her hearing\)/.test(l) && /test sentence/.test(l));

test('bringUpLive: with Whisper writing down the test sentence, it says so and restarts nothing', async () => {
  const asked = [];
  const f = fakes({ hearing: async (o) => { asked.push(o); return { ok: true }; }, voice: async () => ({ ok: true }) });
  const r = await bringUpLive(f.deps);
  assert.deepEqual(r, { live: true });
  assert.equal(asked.length, 1);
  assert.equal(asked[0].baseUrl, 'http://127.0.0.1:8002');
  assert.equal(asked[0].model, 'Systran/faster-whisper-small.en');
  assert.ok(!f.calls.some((c) => / restart /.test(c)), f.calls.join('\n'));
  assert.match(heardLine(f), /wrote down a test sentence/);
});

test('bringUpLive: Whisper answers but cannot transcribe: its container is restarted once, checked again, and Live goes on', async () => {
  let n = 0;
  const f = fakes({ hearing: async () => (++n === 1 ? { ok: false, why: 'http', status: 500 } : { ok: true }), voice: async () => ({ ok: true }) });
  const r = await bringUpLive(f.deps);
  assert.deepEqual(r, { live: true });
  assert.equal(n, 2);
  assert.equal(f.calls.filter((c) => /live\/docker-compose\.live\.yml restart whisper$/.test(c)).length, 1, f.calls.join('\n'));
  assert.ok(f.lines.some((l) => /Restarting/.test(l)));
  assert.match(f.lines.join('\n'), /wrote down a test sentence/);
});

test('bringUpLive: still deaf after the restart: it says so plainly, says typing still works, and Live stays on', async () => {
  const f = fakes({ hearing: async () => ({ ok: false, why: 'http', status: 500 }), voice: async () => ({ ok: true }) });
  const r = await bringUpLive(f.deps);
  assert.deepEqual(r, { live: true });
  assert.equal(f.deps.env.LIVE, '1');
  const all = f.lines.join('\n');
  assert.match(all, /Kim cannot hear right now/);
  assert.match(all, /type/);
  assert.match(all, /logs whisper/);
  assert.equal(f.calls.filter((c) => / restart whisper$/.test(c)).length, 1);   // once, not in a loop
});

test('bringUpLive: Kokoro answers but cannot speak: restarted once; still silent means Live is off, with the reason', async () => {
  let n = 0;
  const back = fakes({ hearing: async () => ({ ok: true }), voice: async () => (++n === 1 ? { ok: false, why: 'http', status: 500 } : { ok: true }) });
  assert.deepEqual(await bringUpLive(back.deps), { live: true });
  assert.equal(back.calls.filter((c) => / restart kokoro$/.test(c)).length, 1);
  const f = fakes({ hearing: async () => ({ ok: true }), voice: async () => ({ ok: false, why: 'no_sound' }) });
  const r = await bringUpLive(f.deps);
  assert.equal(r.live, false);
  assert.match(r.why, /Kokoro \(her voice\)/);
  assert.equal(f.deps.env.LIVE, '0');
});

test('bringUpLive: hearing set to somewhere else (another Whisper address, or ElevenLabs) is not checked here', async () => {
  for (const saved of [{ OPENAI_BASE_URL: 'http://10.0.0.9:9000' }, { STT_PROVIDER: 'elevenlabs' }]) {
    let asked = 0;
    const f = fakes({ hearing: async () => { asked++; return { ok: false, why: 'http' }; }, voice: async () => ({ ok: true }) });
    assert.deepEqual(await bringUpLive({ ...f.deps, saved }), { live: true });
    assert.equal(asked, 0, JSON.stringify(saved));
  }
});

test('bringUpLive: the hearing check uses the model the server will use, and a trailing slash on the address still counts as this Whisper', async () => {
  const asked = [];
  const f = fakes({ hearing: async (o) => { asked.push(o); return { ok: true }; }, voice: async () => ({ ok: true }) });
  await bringUpLive({ ...f.deps, saved: { OPENAI_BASE_URL: 'http://127.0.0.1:8002/', OPENAI_STT_MODEL: 'mine' } });
  assert.deepEqual(asked, [{ baseUrl: 'http://127.0.0.1:8002', model: 'mine' }]);
  assert.ok(f.lines.some((l) => /checking that it really writes down speech/.test(l)));
});
