// A video relay for Kim's calls (7 December 2026): a caller whose network cannot reach this computer directly was sent
// back to the start with nothing said. With a Cloudflare TURN key in server/.env, each call is given short-lived relay
// addresses, made by Cloudflare's own endpoint; without one, or when that fails, a call is set up as it was.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTurn } from '../live/turn.mjs';
import { createProxy } from '../live/proxy.mjs';

class HttpError extends Error { constructor(status, code, message) { super(message || code); this.status = status; this.code = code; } }

const GOOD = { iceServers: [{ urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.cloudflare.com:53'] }, { urls: ['turn:turn.cloudflare.com:3478?transport=udp', 'turn:turn.cloudflare.com:53?transport=udp', 'turns:turn.cloudflare.com:443?transport=tcp'], username: 'u1', credential: 'p1' }] };
const answering = (status, body, calls = []) => async (url, init) => { calls.push({ url, init }); return { status, ok: status >= 200 && status < 300, json: async () => body }; };

test('no key, no relay', () => {
  assert.equal(createTurn({ keyId: '', token: 'x', fetch: answering(201, GOOD) }), null);
  assert.equal(createTurn({ keyId: 'k', token: '', fetch: answering(201, GOOD) }), null);
});

test('it asks Cloudflare for addresses that last one call and a little more, and hands on only what a browser can use', async () => {
  const calls = [];
  const turn = createTurn({ keyId: 'key1', token: 'secret', fetch: answering(201, GOOD, calls) });
  assert.deepEqual(await turn(), [{ urls: ['stun:stun.cloudflare.com:3478'] }, { urls: ['turn:turn.cloudflare.com:3478?transport=udp', 'turns:turn.cloudflare.com:443?transport=tcp'], username: 'u1', credential: 'p1' }], 'port 53 is left out: browsers refuse it');
  assert.equal(calls[0].url, 'https://rtc.live.cloudflare.com/v1/turn/keys/key1/credentials/generate-ice-servers');
  assert.deepEqual([calls[0].init.method, calls[0].init.headers.authorization, JSON.parse(calls[0].init.body)], ['POST', 'Bearer secret', { ttl: 2100 }]);
});

test('a refusal, a broken answer or no answer gives nothing, and one line for the owner that holds no secret', async () => {
  const logs = [];
  const log = (...a) => logs.push(a.join(' '));
  assert.equal(await createTurn({ keyId: 'k', token: 'secret', log, fetch: answering(401, { error: 'no' }) })(), null);
  assert.equal(await createTurn({ keyId: 'k', token: 'secret', log, fetch: answering(201, { iceServers: 'x' }) })(), null);
  assert.equal(await createTurn({ keyId: 'k', token: 'secret', log, fetch: answering(201, { iceServers: [{ urls: ['http://evil'], username: 'u', credential: 'p' }] }) })(), null);
  assert.equal(await createTurn({ keyId: 'k', token: 'secret', log, fetch: async () => { throw new Error('down secret'); } })(), null);
  assert.equal(logs.length, 4);
  assert.ok(logs.every((l) => !l.includes('secret')));
});

function rig(relay) {
  const avatar = { async createSession() { return { session_id: 's1', ice_servers: ['stun:own:3478'] }; }, async close() {}, async offer() { return { type: 'answer', sdp: 'x' }; } };
  return createProxy({ avatar, relay, HttpError, requireAccess: () => {}, limit: () => {}, readJson: async () => ({}), log: () => {} });
}

test('a new video session carries the relay’s addresses when there are any, and its own when there are not', async () => {
  const relayed = [{ urls: ['turn:turn.cloudflare.com:3478?transport=udp'], username: 'u', credential: 'p' }];
  assert.deepEqual((await rig(async () => relayed).route({ method: 'POST', headers: {} }, '/avatar/sessions')).ice_servers, relayed);
  assert.deepEqual((await rig(async () => null).route({ method: 'POST', headers: {} }, '/avatar/sessions')).ice_servers, ['stun:own:3478']);
  assert.deepEqual((await rig(async () => { throw new Error('x'); }).route({ method: 'POST', headers: {} }, '/avatar/sessions')).ice_servers, ['stun:own:3478']);
  assert.deepEqual((await rig(undefined).route({ method: 'POST', headers: {} }, '/avatar/sessions')).ice_servers, ['stun:own:3478']);
});
