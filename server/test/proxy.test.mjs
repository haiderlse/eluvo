// The /avatar/* proxy on its own, with a stand-in avatar client.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createProxy } from '../live/proxy.mjs';
import { AvatarError } from '../live/avatar.mjs';

class HttpError extends Error {
  constructor(status, code, message) { super(message || code); this.status = status; this.code = code; }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function rig({ createError, sessionTtlMs } = {}) {
  const closed = [];
  const logs = [];
  let n = 0;
  const avatar = {
    async createSession() { if (createError) throw createError; n += 1; return { session_id: 's' + n, ice_servers: [] }; },
    async close(id) { closed.push(id); },
    async offer() { return { type: 'answer', sdp: 'x' }; },
  };
  const proxy = createProxy({
    avatar, HttpError, requireAccess: () => {}, limit: () => {}, readJson: async () => ({}),
    sessionTtlMs, log: (...a) => logs.push(a.join(' ')),
  });
  const req = (method = 'POST') => ({ method, headers: {} });
  return { proxy, closed, logs, req };
}

test('an unclaimed video session is closed upstream after the TTL', async () => {
  const { proxy, closed, req } = rig({ sessionTtlMs: 40 });
  const { session_id: id } = await proxy.route(req(), '/avatar/sessions');
  assert.deepEqual(closed, []);
  await sleep(80);
  assert.deepEqual(closed, [id]);
  assert.equal(proxy.claimSession(id), false);
});

test('a claimed video session is not closed by the TTL', async () => {
  const { proxy, closed, req } = rig({ sessionTtlMs: 40 });
  const { session_id: id } = await proxy.route(req(), '/avatar/sessions');
  assert.equal(proxy.claimSession(id), true);
  await sleep(80);
  assert.deepEqual(closed, []);
  proxy.releaseSession(id);
});

test('the default TTL is 60 seconds', async () => {
  const realSetTimeout = globalThis.setTimeout;
  const delays = [];
  globalThis.setTimeout = (fn, ms, ...a) => { delays.push(ms); return realSetTimeout(fn, 0 * ms, ...a); };
  try {
    const { proxy, req } = rig();
    await proxy.route(req(), '/avatar/sessions');
  } finally {
    globalThis.setTimeout = realSetTimeout;
  }
  assert.ok(delays.includes(60_000));
});

test('DELETE closes an unclaimed session and rejects unknown and claimed ids', async () => {
  const { proxy, closed, req } = rig();
  const a = (await proxy.route(req(), '/avatar/sessions')).session_id;
  const b = (await proxy.route(req(), '/avatar/sessions')).session_id;
  assert.deepEqual(await proxy.route(req('DELETE'), `/avatar/sessions/${a}`), { closed: true });
  assert.deepEqual(closed, [a]);
  await assert.rejects(proxy.route(req('DELETE'), `/avatar/sessions/${a}`), { status: 404 });
  await assert.rejects(proxy.route(req('DELETE'), '/avatar/sessions/unknown'), { status: 404 });
  proxy.claimSession(b);
  await assert.rejects(proxy.route(req('DELETE'), `/avatar/sessions/${b}`), { status: 404 });
  assert.deepEqual(closed, [a]);
  proxy.releaseSession(b);
});

test('too_many_sessions and busy on create become 409 busy', async () => {
  for (const code of ['too_many_sessions', 'busy']) {
    const { proxy, req } = rig({ createError: new AvatarError(code, 'x', code === 'busy' ? 409 : 429) });
    await assert.rejects(proxy.route(req(), '/avatar/sessions'), {
      status: 409, code: 'busy', message: 'Kim is with someone right now. Try again in a few minutes.',
    });
  }
});

test('an upstream 401 or 403 becomes 502 avatar_auth with one server-side line', async () => {
  for (const status of [401, 403]) {
    const { proxy, req, logs } = rig({ createError: new AvatarError('unauthorized', 'no', status) });
    await assert.rejects(proxy.route(req(), '/avatar/sessions'), {
      status: 502, code: 'avatar_auth', message: "Kim's video service refused the server's key.",
    });
    assert.deepEqual(logs, ['[live] the avatar service rejected AVATAR_API_TOKEN. If the containers were started by an earlier --live run, restart them or set AVATAR_API_TOKEN in server/.env.']);
  }
});
