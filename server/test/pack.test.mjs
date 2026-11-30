// How a file of the site is packed for the journey to the phone (server/pack.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { PACKED, encodingFor, packer } from '../pack.mjs';

test('the packing is chosen from what the browser says it takes: Brotli first, then gzip, else none', () => {
  const cases = [
    ['gzip, deflate, br', 'br'], ['br', 'br'], ['GZIP', 'gzip'], [' gzip ,deflate', 'gzip'],
    ['br;q=0, gzip', 'gzip'], ['br; q=0.000, gzip', 'gzip'], ['br;q=0.0, gzip;q=0', null], ['gzip;q=0.5', 'gzip'],
    // sending the file whole is always a right answer, so anything unusual gets that
    ['identity', null], ['deflate', null], ['*', null], ['x-gzip', null], ['', null], [undefined, null], [null, null],
  ];
  for (const [header, want] of cases) assert.equal(encodingFor(header), want, String(header));
});

test('what a packer makes unpacks to the same bytes, and is far smaller', async () => {
  const text = Buffer.from('Start the app and do the first part, Purpose. '.repeat(400));
  for (const [encoding, unpack] of [['br', zlib.brotliDecompressSync], ['gzip', zlib.gunzipSync]]) {
    const chunks = [];
    const stream = packer(encoding);
    stream.on('data', (c) => chunks.push(c));
    await new Promise((resolve, reject) => { stream.on('end', resolve); stream.on('error', reject); stream.end(text); });
    const packed = Buffer.concat(chunks);
    assert.ok(unpack(packed).equals(text), encoding + ': the same bytes come back');
    assert.ok(packed.length < text.length / 10, `${encoding}: ${packed.length} of ${text.length} bytes`);
  }
});

test('only text is packed: pictures, fonts and models are packed already', () => {
  for (const ext of ['.html', '.js', '.mjs', '.css', '.svg', '.webmanifest']) assert.ok(PACKED.has(ext), ext);
  for (const ext of ['.png', '.jpg', '.jpeg', '.webp', '.woff2', '.ico', '.onnx', '.wasm']) assert.ok(!PACKED.has(ext), ext);
});
