// The check that Kim can really hear (live/hearing.mjs): Whisper must write down a spoken test sentence, not only
// answer its health address. Fakes only: no Whisper, no Kokoro.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { CLIP, heard, checkHearing, checkVoice, createHearingWatch } from '../live/hearing.mjs';

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

test('the test clip is in the repo, small, and an MP3', () => {
  const b = fs.readFileSync(CLIP);
  assert.ok(b.length > 2000 && b.length < 100_000, String(b.length));
  assert.ok(b.subarray(0, 3).toString('latin1') === 'ID3' || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0), 'an MP3 header');
});

test('heard: any of the sentence\'s words counts, as words or as digits; other text and nothing do not', () => {
  for (const t of ['Testing one, two, three.', 'testing 1 2 3', 'Three.', 'One']) assert.equal(heard(t), true, t);
  for (const t of ['', ' ', 'Thank you.', 'someone', undefined, null, 7]) assert.equal(heard(t), false, String(t));
});

test('checkHearing: sends the clip to the transcription address with the model and no voice filter, and is ok when words come back', async () => {
  const seen = [];
  const r = await checkHearing({ baseUrl: 'http://w', model: 'm1', clip: Buffer.from('abc'), fetch: async (url, opts) => { seen.push([url, opts]); return json({ text: 'Testing one, two, three.' }); } });
  assert.deepEqual(r, { ok: true });
  assert.equal(seen[0][0], 'http://w/v1/audio/transcriptions');
  assert.equal(seen[0][1].method, 'POST');
  assert.equal(seen[0][1].body.get('model'), 'm1');
  assert.equal(seen[0][1].body.get('vad_filter'), 'false');
  assert.equal(seen[0][1].body.get('file').size, 3);
});

test('checkHearing: an error status, no words, an answer that is not JSON, and no answer are each a plain "no", never a throw', async () => {
  const run = (f) => checkHearing({ baseUrl: 'http://w', model: 'm', clip: Buffer.from('a'), fetch: f });
  assert.deepEqual(await run(async () => json({ error: 'float16' }, 500)), { ok: false, why: 'http', status: 500 });   // 23 Nov: the card was gone
  assert.deepEqual(await run(async () => json({ text: '' })), { ok: false, why: 'no_words' });
  assert.deepEqual(await run(async () => json({ text: 'Thank you.' })), { ok: false, why: 'no_words' });
  assert.deepEqual(await run(async () => new Response('<html>', { status: 200 })), { ok: false, why: 'no_words' });
  assert.deepEqual(await run(async () => { throw new Error('ECONNREFUSED'); }), { ok: false, why: 'unreachable' });
});

test('checkVoice: Kokoro must send back sound for a word; an error or an empty answer is a "no"', async () => {
  const seen = [];
  const ok = await checkVoice({ baseUrl: 'http://k', fetch: async (url, opts) => { seen.push([url, JSON.parse(opts.body)]); return new Response(new Uint8Array(4000)); } });
  assert.deepEqual(ok, { ok: true });
  assert.equal(seen[0][0], 'http://k/v1/audio/speech');
  assert.equal(seen[0][1].model, 'kokoro');
  assert.ok(seen[0][1].input.length > 0 && seen[0][1].voice.length > 0);
  assert.deepEqual(await checkVoice({ baseUrl: 'http://k', fetch: async () => new Response('', { status: 500 }) }), { ok: false, why: 'http', status: 500 });
  assert.deepEqual(await checkVoice({ baseUrl: 'http://k', fetch: async () => new Response(new Uint8Array(10)) }), { ok: false, why: 'no_sound' });
  assert.deepEqual(await checkVoice({ baseUrl: 'http://k', fetch: async () => { throw new Error('x'); } }), { ok: false, why: 'unreachable' });
});

const tick = () => new Promise((r) => setImmediate(r));

test('the watch: nothing known at first; a check runs in the background, and its result is kept', async () => {
  let n = 0;
  const w = createHearingWatch({ check: async () => { n++; return { ok: true }; }, now: () => 1000 });
  assert.equal(w.state().ok, null);
  assert.equal(w.kick(), true);     // returns at once
  assert.equal(w.state().ok, null);
  await tick(); await tick();
  assert.equal(w.state().ok, true);
  assert.equal(n, 1);
});

test('the watch: at most one check a minute, never two at once, and never while a call is on', async () => {
  let t = 1000, n = 0, busy = false, release;
  const w = createHearingWatch({ check: () => { n++; return new Promise((r) => { release = r; }); }, busy: () => busy, now: () => t });
  assert.equal(w.kick(), true);
  assert.equal(w.kick(), false);    // one is running
  await tick(); release({ ok: false, why: 'http', status: 500 }); await tick(); await tick();
  assert.deepEqual([w.state().ok, w.state().why], [false, 'http']);
  t += 59_000; assert.equal(w.kick(), false);   // too soon
  t += 2_000; busy = true; assert.equal(w.kick(), false);   // a call is on: the card is hers
  busy = false; assert.equal(w.kick(), true);
  await tick();   // the check starts just after kick() returns
  assert.equal(n, 2);
  release({ ok: true }); await tick(); await tick();
  assert.equal(w.state().ok, true);
});

test('the watch: a check that throws is a "no", and the next one still runs', async () => {
  let t = 1000;
  const w = createHearingWatch({ check: async () => { throw new Error('x'); }, now: () => t });
  w.kick(); await tick(); await tick();
  assert.equal(w.state().ok, false);
  t += 61_000; assert.equal(w.kick(), true);
});

test('the watch: a "no" from before a call is forgotten once a call is on, so health does not repeat it for the whole call', async () => {
  let t = 1000, busy = false;
  const w = createHearingWatch({ check: async () => ({ ok: false, why: 'http', status: 500 }), busy: () => busy, now: () => t });
  w.kick(); await tick(); await tick();
  assert.equal(w.state().ok, false);
  busy = true; t += 5_000;
  assert.equal(w.kick(), false);
  assert.equal(w.state().ok, null);   // not known any more
  busy = false;
  assert.equal(w.kick(), true);       // and checked again as soon as the call is over
});

test('checkHearing: a missing test clip is its own reason, not blamed on Whisper', async () => {
  const fsMod = await import('node:fs');
  const real = fsMod.default.readFileSync;
  fsMod.default.readFileSync = () => { throw new Error('ENOENT'); };
  try {
    assert.deepEqual(await checkHearing({ baseUrl: 'http://w', model: 'm', fetch: async () => { throw new Error('should not be asked'); } }), { ok: false, why: 'no_clip' });
  } finally {
    fsMod.default.readFileSync = real;
  }
});
