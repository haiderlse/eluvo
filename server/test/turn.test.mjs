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

// Measured on 7 December 2026: the relay alone did not connect a call. The relay passes on only what comes from an
// address the browser has been told of, and Kim's answer names this computer's addresses at home, not the one the
// world sees. With that address added to her answer, a browser allowed nothing but the relay connected and showed her.
import { createPublicAddress, withPublicCandidate } from '../live/turn.mjs';

test('this computer’s address as the world sees it: asked of Cloudflare, kept a while, never a private one', async () => {
  let asked = 0;
  const trace = (ip) => async (url) => { asked += 1; assert.equal(url, 'https://1.1.1.1/cdn-cgi/trace'); return { ok: true, text: async () => 'fl=1\nip=' + ip + '\nts=1\n' }; };
  const mine = createPublicAddress({ fetch: trace('203.0.113.7'), log: () => {} });
  assert.equal(await mine(), '203.0.113.7');
  assert.equal(await mine(), '203.0.113.7');
  assert.equal(asked, 1, 'asked once, then remembered');
  for (const bad of ['192.168.1.4', '10.0.0.2', '172.20.1.1', '127.0.0.1', '100.88.1.1', '2001:db8::1', 'nonsense', '999.1.1.1']) assert.equal(await createPublicAddress({ fetch: trace(bad), log: () => {} })(), null, bad);
  assert.equal(await createPublicAddress({ fetch: async () => { throw new Error('down'); }, log: () => {} })(), null);
});

test('the address is added to every part of her answer, and an answer is never spoiled', () => {
  const sdp = ['v=0', 'o=- 1 1 IN IP4 0.0.0.0', 'm=audio 9 UDP/TLS/RTP/SAVPF 111', 'a=candidate:1 1 udp 2130706431 192.168.1.4 40000 typ host', 'm=video 9 UDP/TLS/RTP/SAVPF 96', 'a=candidate:1 1 udp 2130706431 192.168.1.4 40001 typ host', ''].join('\r\n');
  const out = withPublicCandidate(sdp, '203.0.113.7');
  const added = out.split('\r\n').filter((l) => l.includes('203.0.113.7'));
  assert.equal(added.length, 2);
  assert.match(added[0], /^a=candidate:\d+ 1 udp \d+ 203\.0\.113\.7 \d{4,5} typ srflx raddr 0\.0\.0\.0 rport 0$/);
  assert.ok(!/ 9 typ/.test(added[0]), 'not the port a browser throws away');
  assert.ok(out.endsWith('\r\n'));
  assert.equal(out.split('\r\n').filter((l) => l.startsWith('m=')).length, 2);
  assert.equal(withPublicCandidate(sdp, null), sdp);
  assert.equal(withPublicCandidate(sdp, '203.0.113.7\r\na=evil'), sdp, 'only an address is ever written in');
  assert.equal(withPublicCandidate('nonsense', '203.0.113.7'), 'nonsense');
});

test('her answer carries the address only when there is a relay and the address is known', async () => {
  const sdp = 'v=0\r\nm=video 9 UDP/TLS/RTP/SAVPF 96\r\na=candidate:1 1 udp 1 192.168.1.4 40001 typ host\r\n';
  const make = (publicAddress) => {
    const avatar = { async createSession() { return { session_id: 's1', ice_servers: [] }; }, async close() {}, async offer() { return { type: 'answer', sdp }; } };
    return createProxy({ avatar, publicAddress, HttpError, requireAccess: () => {}, limit: () => {}, readJson: async () => ({ type: 'offer', sdp: 'x' }), log: () => {} });
  };
  const answer = async (p) => { await p.route({ method: 'POST', headers: {} }, '/avatar/sessions'); return (await p.route({ method: 'POST', headers: {} }, '/avatar/sessions/s1/offer')).sdp; };
  assert.ok((await answer(make(async () => '203.0.113.7'))).includes('203.0.113.7'));
  assert.equal(await answer(make(async () => null)), sdp);
  assert.equal(await answer(make(async () => { throw new Error('x'); })), sdp);
  assert.equal(await answer(make(undefined)), sdp);
});

// Found on the live site the same afternoon: the address is asked for again every ten minutes, and when that one
// asking failed the call was set up without it and did not connect. An address once known is kept until a new one is
// learnt, and a second place is asked when the first does not answer.
test('an address once known is given at once and never lost; asking again happens behind the call, at a second place too', async () => {
  let t = 0, mode = 'ok';
  const asked = [];
  const fetch = async (url) => { asked.push(url); if (mode === 'down' || (mode === 'first-down' && url.includes('1.1.1.1'))) throw new Error('down'); return { ok: true, text: async () => 'ip=203.0.113.7\n' }; };
  const mine = createPublicAddress({ fetch, now: () => t, log: () => {} });
  assert.equal(await mine(), '203.0.113.7');
  t += 11 * 60 * 1000; mode = 'down';
  assert.equal(await mine(), '203.0.113.7', 'the one it knew, without waiting');
  await mine.refreshing;
  assert.deepEqual(asked.slice(1), ['https://1.1.1.1/cdn-cgi/trace', 'https://1.0.0.1/cdn-cgi/trace'], 'both places were asked, behind the call');
  const before = asked.length;
  assert.equal(await mine(), '203.0.113.7');
  await mine.refreshing;
  assert.ok(asked.length > before, 'and it is asked for again at the next call');
  mode = 'first-down';
  const fresh = createPublicAddress({ fetch, now: () => t, log: () => {} });
  assert.equal(await fresh(), '203.0.113.7', 'the second place answers when the first does not');
});

test('watching: it is asked for at the start, and soon again after a failure', async () => {
  let down = true;
  const waits = [], real = globalThis.setTimeout;
  const mine = createPublicAddress({ fetch: async () => { if (down) throw new Error('down'); return { ok: true, text: async () => 'ip=203.0.113.9\n' }; }, retryMs: 5, keepMs: 60000, timeoutMs: 50, log: (m) => waits.push(m) });
  mine.watch();
  await mine.refreshing;
  assert.equal(waits.length, 1, 'the first asking failed, and said so once');
  down = false;
  await new Promise((r) => real(r, 40));
  await mine.refreshing;
  assert.equal(await mine(), '203.0.113.9', 'it was asked for again by itself');
});
