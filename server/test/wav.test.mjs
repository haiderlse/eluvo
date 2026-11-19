import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inspectWav } from '../live/wav.mjs';

function wav({ seconds = 1, rate = 16000, channels = 1, bits = 16, format = 1, byteRate, blockAlign, dataSize, bytes } = {}) {
  const align = blockAlign ?? (channels * bits) / 8;
  const n = bytes ?? Math.round(seconds * rate * align);
  const b = Buffer.alloc(44 + n);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n, 4); b.write('WAVE', 8);
  b.write('fmt ', 12); b.writeUInt32LE(16, 16); b.writeUInt16LE(format, 20); b.writeUInt16LE(channels, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(byteRate ?? rate * align, 28); b.writeUInt16LE(align, 32); b.writeUInt16LE(bits, 34);
  b.write('data', 36); b.writeUInt32LE(dataSize ?? n, 40);
  return b;
}

test('a valid 1 s file passes with its real duration', () => {
  const r = inspectWav(wav());
  assert.equal(r.ok, true);
  assert.equal(r.seconds, 1);
});
test('30 s passes, 31 s is too_long', () => {
  assert.equal(inspectWav(wav({ seconds: 30 })).ok, true);
  assert.deepEqual(inspectWav(wav({ seconds: 31 })), { ok: false, code: 'too_long' });
});
test('a forged byteRate is rejected', () => {
  assert.deepEqual(inspectWav(wav({ seconds: 31, byteRate: 16000 * 2 * 100 })), { ok: false, code: 'bad_audio' });
});
test('44.1 kHz stereo is rejected', () => {
  assert.deepEqual(inspectWav(wav({ rate: 44100, channels: 2 })), { ok: false, code: 'bad_audio' });
});
test('non-PCM and non-16-bit are rejected', () => {
  assert.equal(inspectWav(wav({ format: 3 })).ok, false);
  assert.equal(inspectWav(wav({ bits: 8 })).ok, false);
});
test('a truncated file, a non-RIFF file and clips under 0.2 s are rejected', () => {
  assert.equal(inspectWav(wav().subarray(0, 30)).ok, false);
  assert.equal(inspectWav(Buffer.from('definitely not a riff file, just some bytes here')).ok, false);
  assert.equal(inspectWav(Buffer.alloc(0)).ok, false);
  assert.equal(inspectWav(wav({ seconds: 0.1 })).ok, false);
});
test('a data size larger than the bytes present uses the bytes present', () => {
  const r = inspectWav(wav({ bytes: 32000, dataSize: 0xffffffff }));
  assert.equal(r.ok, true);
  assert.equal(r.seconds, 1);
  assert.equal(inspectWav(wav({ bytes: 3200, dataSize: 4_000_000 })).code, 'bad_audio'); // only 0.1 s really there
});
