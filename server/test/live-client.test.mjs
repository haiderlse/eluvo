import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { floatTo16kWav, scaleSize, normalizeIceServers, FRAME_MAX, FRAME_QUALITY } = createRequire(import.meta.url)('../../live-media.js');

test('floatTo16kWav writes a 44-byte RIFF/WAVE header for 16 kHz mono PCM16', () => {
  const n = 160;
  const w = floatTo16kWav(new Float32Array(n).fill(0.5));
  const dv = new DataView(w.buffer, w.byteOffset, w.byteLength);
  const tag = (o) => String.fromCharCode(w[o], w[o + 1], w[o + 2], w[o + 3]);
  assert.equal(w.length, 44 + 2 * n);
  assert.equal(tag(0), 'RIFF'); assert.equal(tag(8), 'WAVE'); assert.equal(tag(12), 'fmt '); assert.equal(tag(36), 'data');
  assert.equal(dv.getUint32(4, true), 36 + 2 * n);
  assert.equal(dv.getUint16(20, true), 1);       // PCM
  assert.equal(dv.getUint16(22, true), 1);       // mono
  assert.equal(dv.getUint32(24, true), 16000);   // sample rate
  assert.equal(dv.getUint32(28, true), 32000);   // byte rate
  assert.equal(dv.getUint16(32, true), 2);       // block align
  assert.equal(dv.getUint16(34, true), 16);      // bits
  assert.equal(dv.getUint32(40, true), 2 * n);   // data length
  assert.equal(dv.getInt16(44, true), 16384);
});
test('floatTo16kWav clamps to the 16-bit range', () => {
  const w = floatTo16kWav(new Float32Array([2, -2, 1, -1, 0]));
  const dv = new DataView(w.buffer, w.byteOffset, w.byteLength);
  assert.deepEqual([0, 1, 2, 3, 4].map((i) => dv.getInt16(44 + 2 * i, true)), [32767, -32768, 32767, -32768, 0]);
});
test('floatTo16kWav honours another rate argument', () => {
  const w = floatTo16kWav(new Float32Array(4), 8000);
  assert.equal(new DataView(w.buffer, w.byteOffset).getUint32(24, true), 8000);
});
test('the camera picture is at most 512 px wide at JPEG quality 0.6', () => {
  assert.equal(FRAME_MAX, 512);
  assert.equal(FRAME_QUALITY, 0.6);
});
test('scaleSize keeps the aspect ratio and never scales up', () => {
  assert.deepEqual(scaleSize(1280, 720), { w: 512, h: 288 });
  assert.deepEqual(scaleSize(1280, 720, 512), { w: 512, h: 288 });
  assert.deepEqual(scaleSize(400, 300), { w: 400, h: 300 });
  assert.deepEqual(scaleSize(720, 1280), { w: 288, h: 512 });
  assert.deepEqual(scaleSize(1000, 1000, 500), { w: 500, h: 500 });
});

// The avatar service sends ice_servers as plain strings (AVATAR_ICE_SERVERS split on commas); the browser's
// RTCPeerConnection needs RTCIceServer objects, and throws on a TURN server without a username and credential.
test('normalizeIceServers turns a plain stun: string into an RTCIceServer', () => {
  assert.deepEqual(normalizeIceServers(['stun:stun.example.org:3478']), [{ urls: 'stun:stun.example.org:3478' }]);
});
test('normalizeIceServers reads turn: credentials written as user:pass@host', () => {
  assert.deepEqual(normalizeIceServers(['turn:ali:s3cret@turn.example.org:3478?transport=udp']),
    [{ urls: 'turn:turn.example.org:3478?transport=udp', username: 'ali', credential: 's3cret' }]);
  assert.deepEqual(normalizeIceServers(['turns:a%40b:p%3Aw@turn.example.org:5349']),
    [{ urls: 'turns:turn.example.org:5349', username: 'a@b', credential: 'p:w' }]);
});
test('normalizeIceServers drops a turn: server without credentials (the browser would refuse the whole list)', () => {
  assert.deepEqual(normalizeIceServers(['turn:turn.example.org:3478', 'stun:s.example.org']), [{ urls: 'stun:s.example.org' }]);
  assert.deepEqual(normalizeIceServers([{ urls: 'turn:turn.example.org' }]), []);
});
test('normalizeIceServers passes RTCIceServer objects through', () => {
  const turn = { urls: ['turn:t.example.org:3478', 'turns:t.example.org:5349'], username: 'u', credential: 'p' };
  assert.deepEqual(normalizeIceServers([turn, { urls: 'stun:s.example.org' }]), [turn, { urls: 'stun:s.example.org' }]);
  assert.notEqual(normalizeIceServers([turn])[0], turn);   // a copy, not the caller's object
});
test('normalizeIceServers drops junk entries', () => {
  assert.deepEqual(normalizeIceServers([42, null, '', '   ', 'http://x.example.org', 'stun:', {}, { urls: 7 }, { urls: [] },
    { urls: ['stun:ok.example.org', 'ftp://no'] }, ['stun:s.example.org'], 'stun:good.example.org']),
  [{ urls: 'stun:good.example.org' }]);
});
test('normalizeIceServers gives [] for a missing or non-list value', () => {
  assert.deepEqual(normalizeIceServers(undefined), []);
  assert.deepEqual(normalizeIceServers(null), []);
  assert.deepEqual(normalizeIceServers('stun:s.example.org'), []);
  assert.deepEqual(normalizeIceServers([]), []);
});

// ---------- a sentence that goes on while Ali thinks: one turn with both clips ----------
const { joinClips, MAX_CLIP_S, JOIN_GAP_MS } = createRequire(import.meta.url)('../../live-media.js');

test('joinClips: the last turn\'s audio, about 200 ms of silence, then the new clip', () => {
  assert.equal(JOIN_GAP_MS, 200);
  const a = Float32Array.from([0.1, 0.2]), b = Float32Array.from([0.3]);
  const out = joinClips(a, b, 16000);
  assert.equal(out.length, 2 + 3200 + 1);
  assert.deepEqual(Array.from(out.subarray(0, 2)), [0.1, 0.2].map(Math.fround));
  assert.ok(out.subarray(2, 3202).every((v) => v === 0));
  assert.equal(out[3202], Math.fround(0.3));
});

test('joinClips: a merge that would pass the 30 s cap is not made (the new clip goes alone)', () => {
  assert.equal(MAX_CLIP_S, 30);
  const cap = 30 * 16000;
  const b = new Float32Array(16000);
  assert.equal(joinClips(new Float32Array(cap - 16000 - 3200), b, 16000).length, cap);   // exactly 30 s: kept
  assert.equal(joinClips(new Float32Array(cap - 16000 - 3199), b, 16000), null);
  assert.equal(joinClips(null, b, 16000), null);
});
