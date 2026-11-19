// Who a request is from, and the access-code check, as pure helpers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clientKey, hostIsLocal, codeMatches } from '../live/access.mjs';

test('clientKey: a non-loopback peer is keyed by its own address, whatever headers it sends', () => {
  assert.equal(clientKey('203.0.113.5', {}), '203.0.113.5');
  assert.equal(clientKey('203.0.113.5', { 'x-forwarded-for': '1.1.1.1' }), '203.0.113.5');
  assert.equal(clientKey('203.0.113.5', { 'cf-connecting-ip': '1.1.1.1' }), '203.0.113.5');
});

test('clientKey: a loopback peer with no forwarding header is keyed by its address', () => {
  assert.equal(clientKey('127.0.0.1', {}), '127.0.0.1');
  assert.equal(clientKey('::1', { forwarded: 'for=9.9.9.9' }), '::1');
});

test('clientKey: behind a local proxy, cf-connecting-ip wins, else the last x-forwarded-for entry', () => {
  assert.equal(clientKey('127.0.0.1', { 'cf-connecting-ip': ' 1.1.1.1 ', 'x-forwarded-for': '2.2.2.2' }), '1.1.1.1');
  assert.equal(clientKey('::ffff:127.0.0.1', { 'x-forwarded-for': '6.6.6.6, 7.7.7.7 , 8.8.8.8' }), '8.8.8.8');
  assert.equal(clientKey('::1', { 'x-forwarded-for': '5.5.5.5' }), '5.5.5.5');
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
