// Who a request is from, and the access-code check, as pure helpers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clientKey, hostIsLocal, codeMatches, createCodeGate } from '../live/access.mjs';

test('clientKey: a non-loopback peer is keyed by its own address, whatever headers it sends', () => {
  assert.equal(clientKey('203.0.113.5', {}), '203.0.113.5');
  assert.equal(clientKey('203.0.113.5', { 'x-forwarded-for': '1.1.1.1' }), '203.0.113.5');
  assert.equal(clientKey('203.0.113.5', { 'cf-connecting-ip': '1.1.1.1' }), '203.0.113.5');
});

test('clientKey: a loopback peer with no forwarding header is keyed by its address', () => {
  assert.equal(clientKey('127.0.0.1', {}), '127.0.0.1');
  assert.equal(clientKey('::1', { forwarded: 'for=9.9.9.9' }), '::1');
});

test('clientKey: behind a local proxy, by default only the last x-forwarded-for entry is used', () => {
  assert.equal(clientKey('127.0.0.1', { 'cf-connecting-ip': '1.1.1.1', 'x-forwarded-for': '2.2.2.2' }), '2.2.2.2');
  assert.equal(clientKey('127.0.0.1', { 'cf-connecting-ip': '1.1.1.1', 'x-forwarded-for': '2.2.2.2' }, 'xff'), '2.2.2.2');
  assert.equal(clientKey('::ffff:127.0.0.1', { 'x-forwarded-for': '6.6.6.6, 7.7.7.7 , 8.8.8.8' }), '8.8.8.8');
  assert.equal(clientKey('::1', { 'cf-connecting-ip': '1.1.1.1' }), '::1'); // cf-connecting-ip is ignored unless told to trust it
});

test('clientKey: with TRUST_PROXY=cloudflare, cf-connecting-ip wins, else the last x-forwarded-for entry', () => {
  assert.equal(clientKey('127.0.0.1', { 'cf-connecting-ip': ' 1.1.1.1 ', 'x-forwarded-for': '2.2.2.2' }, 'cloudflare'), '1.1.1.1');
  assert.equal(clientKey('127.0.0.1', { 'x-forwarded-for': '3.3.3.3, 4.4.4.4' }, 'cloudflare'), '4.4.4.4');
  assert.equal(clientKey('127.0.0.1', {}, 'cloudflare'), '127.0.0.1');
  assert.equal(clientKey('203.0.113.5', { 'cf-connecting-ip': '1.1.1.1' }, 'cloudflare'), '203.0.113.5');
});

test('clientKey: a missing address gives an empty key', () => {
  assert.equal(clientKey(undefined, {}), '');
  assert.equal(clientKey(undefined, undefined), '');
});

test('hostIsLocal accepts only localhost, 127.0.0.1 and [::1], with or without a port', () => {
  for (const h of ['localhost', 'localhost:8787', '127.0.0.1', '127.0.0.1:1', '[::1]', '[::1]:8787', 'LOCALHOST:80']) assert.equal(hostIsLocal(h), true, h);
  for (const h of ['evil.example', 'evil.example:8787', 'localhost.evil.example', '127.0.0.2', '', undefined, '::1', 'a b']) assert.equal(hostIsLocal(h), false, String(h));
});

test('codeMatches compares in constant time and accepts only the exact code', () => {
  assert.equal(codeMatches('sesame', 'sesame'), true);
  assert.equal(codeMatches('sesam', 'sesame'), false);
  assert.equal(codeMatches('sesame!', 'sesame'), false);
  assert.equal(codeMatches('', 'sesame'), false);
  assert.equal(codeMatches(undefined, 'sesame'), false);
  assert.equal(codeMatches(123, 'sesame'), false);
  assert.equal(codeMatches(['sesame'], 'sesame'), false);
});

// ---------- the one access-code check ----------
function gate({ cap = 30, perKey = 10, windowMs = 1000 } = {}) {
  let clock = 0;
  const g = createCodeGate({ accessCode: 'sesame', cap, perKey, windowMs, now: () => clock });
  return { g, tick: (ms) => { clock += ms; } };
}

test('code gate: no code configured allows anything', () => {
  const g = createCodeGate({ accessCode: '' });
  assert.equal(g.check('k', undefined), 'ok');
  assert.equal(g.check('k', 'x'), 'ok');
});

test('code gate: empty or absent codes say none and never count', () => {
  const { g } = gate({ cap: 1, perKey: 1 });
  for (let i = 0; i < 50; i++) for (const c of [undefined, '', null, 5]) assert.equal(g.check('k' + i, c), 'none');
  assert.equal(g.check('k', 'sesame'), 'ok');
  assert.equal(g.failures(), 0);
});

test('code gate: a correct code is not counted', () => {
  const { g } = gate({ cap: 2, perKey: 2 });
  for (let i = 0; i < 20; i++) assert.equal(g.check('k', 'sesame'), 'ok');
  assert.equal(g.failures(), 0);
});

test('code gate: the per-key window refuses before comparing', () => {
  const { g } = gate({ perKey: 3 });
  for (let i = 0; i < 3; i++) assert.equal(g.check('a', 'wrong'), 'wrong');
  assert.equal(g.check('a', 'sesame'), 'limited');
  assert.equal(g.check('b', 'sesame'), 'ok');
});

test('code gate: the process-wide cap refuses everyone, right code included, until the window slides', () => {
  const { g, tick } = gate({ cap: 30, windowMs: 1000 });
  for (let i = 0; i < 30; i++) assert.equal(g.check('k' + i, 'wrong'), 'wrong');
  assert.equal(g.check('k30', 'wrong'), 'limited');
  assert.equal(g.check('fresh', 'sesame'), 'limited');
  assert.equal(g.check('fresh', ''), 'none');
  assert.equal(g.failures(), 30);
  tick(1001);
  assert.equal(g.check('fresh', 'sesame'), 'ok');
  assert.equal(g.check('k0', 'wrong'), 'wrong');
});
