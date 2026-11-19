import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { floatTo16kWav, scaleSize } = createRequire(import.meta.url)('../../live-media.js');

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
test('scaleSize keeps the aspect ratio and never scales up', () => {
  assert.deepEqual(scaleSize(1280, 720), { w: 768, h: 432 });
  assert.deepEqual(scaleSize(640, 480), { w: 640, h: 480 });
  assert.deepEqual(scaleSize(720, 1280), { w: 432, h: 768 });
  assert.deepEqual(scaleSize(1000, 1000, 500), { w: 500, h: 500 });
});
