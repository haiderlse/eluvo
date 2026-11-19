// Integration tests for the live WebSocket, the avatar proxy and local Whisper.
// The real server runs as a child process with a controlled env, pointed at fakes.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';
import { startFakeAvatar } from './fakes/fake-avatar.mjs';
import { isLocal } from '../live/ws.mjs';

const SERVER = fileURLToPath(new URL('../server.mjs', import.meta.url));
const FAKE_CLAUDE = fileURLToPath(new URL('./fakes/fake-claude.mjs', import.meta.url));
const TOKEN = 'tok-secret-123';
const CODE = 'sesame';

const cleanups = [];
after(async () => {
  for (const fn of cleanups.reverse()) await fn();
});

// ---------- helpers ----------
async function startStubWhisper() {
  const seen = { auth: [], bodies: [] };
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      seen.auth.push(req.headers.authorization);
      seen.bodies.push(Buffer.concat(chunks).toString('latin1'));
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end('{"text":"hello there"}');
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  cleanups.push(() => { server.closeAllConnections?.(); return new Promise((r) => server.close(r)); });
  return { url: `http://127.0.0.1:${server.address().port}`, seen };
}

async function startServer(env = {}) {
  const child = spawn(process.execPath, [SERVER], {
    env: {
      PATH: process.env.PATH,
      HOST: '127.0.0.1',
      PORT: '0',
      ELUVO_NO_ENV_FILE: '1',
      ACCESS_CODE: CODE,
      CLAUDE_BIN: process.execPath,
      CLAUDE_ARGS_PREFIX: FAKE_CLAUDE,
      ...env,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stderr.resume();
  const port = await new Promise((resolve, reject) => {
    let out = '';
    child.stdout.on('data', (d) => {
      out += d;
      const m = /localhost:(\d+)\//.exec(out);
      if (m) resolve(Number(m[1]));
    });
    child.on('exit', (c) => reject(new Error('server exited early: ' + c)));
  });
  child.removeAllListeners('exit');
  cleanups.push(() => new Promise((r) => {
    if (child.exitCode !== null) return r();
    child.once('exit', r);
    child.kill('SIGKILL');
  }));
  return { port, http: `http://127.0.0.1:${port}`, ws: `ws://127.0.0.1:${port}/api/live` };
}

async function liveStack({ avatarOpts = {}, env = {}, whisper } = {}) {
  const avatar = await startFakeAvatar(avatarOpts);
  cleanups.push(() => avatar.close());
  const stub = whisper || (await startStubWhisper());
  const server = await startServer({
    LIVE: '1',
    AVATAR_BASE_URL: avatar.url,
    AVATAR_API_TOKEN: TOKEN,
    LLM_BACKEND: 'claude-code',
    STT_PROVIDER: 'openai',
    OPENAI_BASE_URL: stub.url,
    WHISPER_MODEL: 'small',
    ...env,
  });
  return { avatar, stub, server };
}

// A WebSocket client that queues every message and close event.
function connect(url, opts) {
  const ws = new WebSocket(url, opts);
  const q = { msgs: [], waiters: [], closed: null };
  const pump = () => {
    for (const w of [...q.waiters]) {
      const i = q.msgs.findIndex(w.pred);
      if (i >= 0) {
        q.waiters.splice(q.waiters.indexOf(w), 1);
        w.resolve(q.msgs.splice(i, 1)[0]);
      }
    }
  };
  ws.on('message', (d) => { q.msgs.push(JSON.parse(d.toString())); pump(); });
  const closed = new Promise((resolve) => ws.on('close', (code) => { q.closed = code; resolve(code); }));
  ws.on('error', () => {});
  cleanups.push(() => ws.terminate());
  const opened = new Promise((resolve, reject) => { ws.once('open', resolve); ws.once('error', reject); });
  opened.catch(() => {}); // a rejected upgrade is an expected outcome in some tests
  return {
    ws,
    opened,
    closed,
    send: (o) => ws.send(JSON.stringify(o)),
    sendRaw: (s) => ws.send(s),
    next: (pred = () => true, ms = 5000) => new Promise((resolve, reject) => {
      const w = { pred, resolve };
      q.waiters.push(w);
      pump();
      setTimeout(() => reject(new Error('timed out waiting for a message')), ms).unref();
    }),
    drain: () => q.msgs.splice(0),
  };
}
const ofType = (t) => (m) => m.type === t;

async function post(server, path, body, headers = {}) {
  const r = await fetch(server.http + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-eluvo-code': CODE, ...headers },
    body: JSON.stringify(body ?? {}),
  });
  const text = await r.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* not json */ }
  return { status: r.status, text, json, headers: r.headers };
}

async function openCall(server, { code = CODE } = {}) {
  const made = await post(server, '/avatar/sessions');
  assert.equal(made.status, 200);
  const sid = made.json.session_id;
  const offered = await post(server, `/avatar/sessions/${sid}/offer`, { type: 'offer', sdp: 'v=0 offer' });
  assert.equal(offered.status, 200);
  const c = connect(server.ws);
  await c.opened;
  c.send({ type: 'auth', code });
  await c.next(ofType('ready'));
  return { c, sid };
}

function makeWav(seconds, rate = 16000) {
  const data = Math.round(seconds * rate * 2);
  const b = Buffer.alloc(44 + data);
  b.write('RIFF', 0); b.writeUInt32LE(36 + data, 4); b.write('WAVE', 8);
  b.write('fmt ', 12); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34);
  b.write('data', 36); b.writeUInt32LE(data, 40);
  return b;
}
const FRAME = Buffer.from('jpeg-bytes').toString('base64');
const turnMsg = (extra = {}) => ({ type: 'turn', audio: makeWav(1).toString('base64'), frame: FRAME, state: { step: 'meet' }, history: [], ...extra });

// ---------- unit ----------
test('isLocal accepts only loopback addresses', () => {
  for (const a of ['127.0.0.1', '::1', '::ffff:127.0.0.1']) assert.equal(isLocal(a), true, a);
  for (const a of ['203.0.113.5', '', undefined, null, '10.0.0.2']) assert.equal(isLocal(a), false, String(a));
});

// ---------- integration ----------
test('health reports live true when avatar healthy', async () => {
  const { server } = await liveStack();
  const r = await fetch(server.http + '/api/health');
  assert.equal((await r.json()).live, true);
});

test('health reports live false and live routes are not found when LIVE is off', async () => {
  const server = await startServer({ STT_PROVIDER: 'openai', OPENAI_API_KEY: 'k' });
  const h = await (await fetch(server.http + '/api/health')).json();
  assert.equal(h.live, false);
  assert.equal(h.stt, true);
  assert.equal((await post(server, '/avatar/sessions')).status, 404);
  assert.equal((await fetch(server.http + '/api/live/stats')).status, 404);
  const ws = connect(server.ws);
  const res = await new Promise((resolve) => { ws.ws.on('unexpected-response', (_q, r) => resolve(r.statusCode)); ws.ws.on('error', () => {}); });
  assert.equal(res, 404);
});

test('socket without auth first is closed 4401', async () => {
  const { server } = await liveStack();
  const a = connect(server.ws);
  await a.opened;
  a.send({ type: 'start', avatarSessionId: 's1' });
  assert.equal(await a.closed, 4401);
  const b = connect(server.ws);
  await b.opened;
  b.send({ type: 'auth', code: 'wrong' });
  assert.equal(await b.closed, 4401);
});

test('with no ACCESS_CODE auth is still required but any code works', async () => {
  const { server } = await liveStack({ env: { ACCESS_CODE: '' } });
  const a = connect(server.ws);
  await a.opened;
  a.send({ type: 'hello' });
  assert.equal(await a.closed, 4401);
  const b = connect(server.ws);
  await b.opened;
  b.send({ type: 'auth', code: 'anything' });
  assert.equal((await b.next(ofType('ready'))).type, 'ready');
});

test('socket with wrong origin is rejected', async () => {
  const { server } = await liveStack();
  const bad = connect(server.ws, { origin: 'https://evil.example' });
  const status = await new Promise((resolve) => bad.ws.on('unexpected-response', (_q, r) => resolve(r.statusCode)));
  assert.equal(status, 403);
  const same = connect(server.ws, { origin: `http://127.0.0.1:${server.port}` });
  await same.opened;
  const listed = connect(server.ws, { origin: 'https://haiderlse.github.io' });
  await listed.opened;
});

test('full turn over socket yields transcript, reply_delta, story', async () => {
  const { server, avatar } = await liveStack();
  const { c, sid } = await openCall(server);
  c.send({ type: 'start', avatarSessionId: sid });
  c.send(turnMsg({ vadMs: 250 }));
  const t = await c.next(ofType('transcript'));
  assert.equal(t.text, 'hello there');
  const d = await c.next(ofType('reply_delta'));
  assert.match(d.text, /Hello there/);
  const s = await c.next(ofType('story'));
  assert.deepEqual(s.state, { step: 1 });
  await c.next((m) => m.type === 'state' && m.state === 'listening');
  assert.ok(avatar.calls.some((x) => x.path === `/v1/sessions/${sid}/say`));
  c.send({ type: 'spoke' });
  c.send({ type: 'speech_start' });
  c.send({ type: 'pause' });
  c.send({ type: 'interrupt' });
  await c.next((m) => m.type === 'state' && m.state === 'listening');
  const stats = await (await fetch(server.http + '/api/live/stats', { headers: { 'x-forwarded-for': '8.8.8.8' } })).json();
  assert.equal(stats.count, 1);
  assert.ok('ws_in' in stats.p50 && 'stt_done' in stats.p50);
});

test('start when avatar busy sends error busy', async () => {
  const { server } = await liveStack({ avatarOpts: { busy: true } });
  const { c, sid } = await openCall(server);
  c.send({ type: 'start', avatarSessionId: sid });
  c.send({ type: 'hello', state: {}, history: [], frame: FRAME });
  const e = await c.next(ofType('error'));
  assert.equal(e.code, 'busy');
});

test('second live socket gets busy', async () => {
  const { server } = await liveStack();
  const first = await openCall(server);
  first.c.send({ type: 'start', avatarSessionId: first.sid });
  const second = await openCall(server);
  second.c.send({ type: 'start', avatarSessionId: second.sid });
  const e = await second.c.next(ofType('error'));
  assert.deepEqual(e, { type: 'error', code: 'busy', message: 'Ali is with someone right now. Try again in a few minutes.' });
  await second.c.closed;
  first.c.send({ type: 'hello', state: {}, history: [], frame: FRAME });
  assert.deepEqual((await first.c.next(ofType('story'))).state, { step: 1 });
});

test('start rejects an avatar session this server did not create', async () => {
  const { server } = await liveStack();
  const { c, sid } = await openCall(server);
  c.send({ type: 'start', avatarSessionId: 'made-up' });
  assert.equal((await c.next(ofType('error'))).code, 'bad_session');
  c.send({ type: 'start', avatarSessionId: sid });
  c.send({ type: 'hello', state: {}, history: [], frame: FRAME });
  await c.next(ofType('story'));
});

test('malformed messages get bad_request and the socket stays open', async () => {
  const { server } = await liveStack();
  const { c, sid } = await openCall(server);
  c.send({ type: 'start', avatarSessionId: sid });
  for (const bad of ['not json', '[]', '{"type":"nope"}', '{"type":"turn","audio":5}', '{"type":"turn","audio":"!!!","frame":"x"}',
    '{"type":"turn","audio":"QUJD","frame":"QUJD","state":{},"history":"x"}', '{"type":"turn","audio":"QUJD","vadMs":"x"}']) {
    c.sendRaw(bad);
    assert.equal((await c.next(ofType('error'))).code, 'bad_request', bad);
  }
  c.send({ type: 'hello', state: {}, history: [], frame: FRAME });
  await c.next(ofType('story'));
});

test('a recording over 30 seconds gets too_long', async () => {
  const { server } = await liveStack();
  const { c, sid } = await openCall(server);
  c.send({ type: 'start', avatarSessionId: sid });
  c.send(turnMsg({ audio: makeWav(31).toString('base64') }));
  assert.equal((await c.next(ofType('error'))).code, 'too_long');
  c.send(turnMsg({ audio: makeWav(29).toString('base64') }));
  assert.equal((await c.next(ofType('transcript'))).text, 'hello there');
});

test('local whisper works with no OPENAI_API_KEY', async () => {
  const { server, stub } = await liveStack();
  const h = await (await fetch(server.http + '/api/health')).json();
  assert.equal(h.stt, true);
  const { c, sid } = await openCall(server);
  c.send({ type: 'start', avatarSessionId: sid });
  c.send(turnMsg());
  assert.equal((await c.next(ofType('transcript'))).text, 'hello there');
  assert.equal(stub.seen.auth.length, 1);
  assert.equal(stub.seen.auth[0], undefined);
  assert.match(stub.seen.bodies[0], /name="model"\r\n\r\nsmall\r\n/);
  // the HTTP route uses the same path
  const r = await fetch(server.http + '/api/stt', { method: 'POST', headers: { 'content-type': 'audio/wav', 'x-eluvo-code': CODE }, body: makeWav(1) });
  assert.deepEqual(await r.json(), { text: 'hello there' });
});

test('stats route ignores x-forwarded-for for a local caller', async () => {
  const { server } = await liveStack();
  const r = await fetch(server.http + '/api/live/stats', { headers: { 'x-forwarded-for': '8.8.8.8' } });
  assert.equal(r.status, 200);
  assert.deepEqual(Object.keys(await r.json()).sort(), ['count', 'p50', 'p95']);
});

test('avatar proxy never returns the avatar token', async () => {
  const { server, avatar } = await liveStack();
  const noCode = await post(server, '/avatar/sessions', {}, { 'x-eluvo-code': 'wrong' });
  assert.equal(noCode.status, 401);
  const made = await post(server, '/avatar/sessions');
  assert.deepEqual(Object.keys(made.json).sort(), ['ice_servers', 'session_id']);
  const offer = await post(server, `/avatar/sessions/${made.json.session_id}/offer`, { type: 'offer', sdp: 'v=0 offer' });
  assert.deepEqual(offer.json, { type: 'answer', sdp: 'v=0 answer' });
  const unknown = await post(server, '/avatar/sessions/other/offer', { type: 'offer', sdp: 'v=0' });
  assert.equal(unknown.status, 404);
  const badOffer = await post(server, `/avatar/sessions/${made.json.session_id}/offer`, { type: 'offer' });
  assert.equal(badOffer.status, 400);
  assert.ok(avatar.calls.some((c) => c.auth === `Bearer ${TOKEN}`), 'the server did send the token upstream');
  for (const r of [noCode, made, offer, unknown, badOffer]) {
    assert.ok(!r.text.includes(TOKEN));
    assert.ok(![...r.headers.values()].some((v) => v.includes(TOKEN)));
  }
});

test('avatar proxy relays an upstream failure in the server error shape without the token', async () => {
  const { server } = await liveStack({ avatarOpts: { sessionBusy: true } });
  const r = await post(server, '/avatar/sessions');
  assert.equal(r.status, 429);
  assert.equal(r.json.error, 'too_many_sessions');
  assert.equal(typeof r.json.message, 'string');
  assert.ok(!r.text.includes(TOKEN));
});
