import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { createAvatar, parseEmoMap, AvatarError, parseSpeedMap, scaleSpeedMap, readAvatarsFile } from '../live/avatar.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createStats, stats } from '../live/stats.mjs';
import { startFakeAvatar } from './fakes/fake-avatar.mjs';

const servers = [];
async function fake(opts) {
  const f = await startFakeAvatar(opts);
  servers.push(f);
  return f;
}
after(async () => {
  for (const s of servers) await s.close();
});

test('say sends Bearer token and {text, emo}', async () => {
  const f = await fake();
  const av = createAvatar({ baseUrl: f.url, token: 'tok123', name: 'kim' });
  const out = await av.say('s1', 'hello there', 3);
  assert.equal(out.utterance_id, 'u1');
  const call = f.calls.find((c) => c.path === '/v1/sessions/s1/say');
  assert.equal(call.method, 'POST');
  assert.equal(call.auth, 'Bearer tok123');
  assert.deepEqual(call.body, { text: 'hello there', emo: 3 });
});

test('say sends speed when given, and omits it when not', async () => {
  const f = await fake();
  const av = createAvatar({ baseUrl: f.url, token: 't', name: 'kim' });
  await av.say('s1', 'quick one', 4, { speed: 1.08 });
  await av.say('s1', 'plain one', 4);
  await av.say('s1', 'empty opts', 4, {});
  const bodies = f.calls.filter((c) => c.path === '/v1/sessions/s1/say').map((c) => c.body);
  assert.deepEqual(bodies, [
    { text: 'quick one', emo: 4, speed: 1.08 },
    { text: 'plain one', emo: 4 },
    { text: 'empty opts', emo: 4 },
  ]);
});

test('no Authorization header when token is empty', async () => {
  const f = await fake();
  const av = createAvatar({ baseUrl: f.url, token: '', name: 'kim' });
  await av.stop('s1');
  assert.equal(f.calls.at(-1).auth, undefined);
});

test('createSession, offer, state, close and stop hit the right endpoints', async () => {
  const f = await fake();
  const av = createAvatar({ baseUrl: f.url, token: 't', name: 'kim' });
  const s = await av.createSession();
  assert.equal(s.session_id, 's1');
  assert.ok(Array.isArray(s.ice_servers));
  assert.deepEqual(f.calls.at(-1).body, { avatar: 'kim' });
  const ans = await av.offer('s1', 'v=0 offer');
  assert.equal(ans.type, 'answer');
  assert.deepEqual(f.calls.at(-1).body, { type: 'offer', sdp: 'v=0 offer' });
  await av.state('s1', 'listening');
  assert.deepEqual(f.calls.at(-1).body, { state: 'listening' });
  await av.stop('s1');
  await av.close('s1');
  assert.equal(f.calls.at(-1).method, 'DELETE');
  assert.equal(f.calls.at(-1).path, '/v1/sessions/s1');
});

test('health is true on 200, false on 503 and never throws', async () => {
  const f = await fake();
  const av = createAvatar({ baseUrl: f.url, token: '', name: 'kim' });
  assert.equal(await av.health(), true);
  f.setReady(false);
  assert.equal(await av.health(), false);
  const dead = createAvatar({ baseUrl: await deadUrl(), token: '', name: 'kim' });
  assert.equal(await dead.health(), false);
});

test('409 busy maps to AvatarError code busy', async () => {
  const f = await fake({ busy: true });
  const av = createAvatar({ baseUrl: f.url, token: '', name: 'kim' });
  await assert.rejects(av.say('s1', 'hi', 4), (e) => {
    assert.ok(e instanceof AvatarError);
    assert.equal(e.code, 'busy');
    assert.equal(e.status, 409);
    return true;
  });
});

test('429 on session create maps to too_many_sessions', async () => {
  const f = await fake({ sessionBusy: true });
  const av = createAvatar({ baseUrl: f.url, token: '', name: 'kim' });
  await assert.rejects(av.createSession(), (e) => e.code === 'too_many_sessions' && e.status === 429);
});

async function deadUrl() {
  const srv = net.createServer();
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const { port } = srv.address();
  await new Promise((r) => srv.close(r));
  return `http://127.0.0.1:${port}`;
}

test('connection refused maps to unreachable', async () => {
  const av = createAvatar({ baseUrl: await deadUrl(), token: '', name: 'kim' });
  await assert.rejects(av.say('s1', 'hi', 4), (e) => {
    assert.ok(e instanceof AvatarError);
    assert.equal(e.code, 'unreachable');
    assert.equal(e.status, 0);
    return true;
  });
});

test('parseEmoMap defaults and parses', () => {
  assert.deepEqual(parseEmoMap(''), { neutral: 4, warm: 4, happy: 4, concerned: 4, surprised: 4 });
  assert.deepEqual(parseEmoMap('neutral:4,warm:3'), {
    neutral: 4, warm: 3, happy: 4, concerned: 4, surprised: 4,
  });
  assert.equal(parseEmoMap('happy:7, bogus:2, warm:x').happy, 7);
  assert.equal(parseEmoMap(undefined).warm, 4);
});

test('stats summary computes p50 and p95 per stage from marks', () => {
  const s = createStats();
  for (let i = 1; i <= 20; i++) {
    const t0 = 1000 * i;
    s.mark(`t${i}`, 'vad_end', t0);
    s.mark(`t${i}`, 'ws_in', t0 + i);
    s.mark(`t${i}`, 'first_token', t0 + 10 * i);
  }
  const r = s.summary();
  assert.equal(r.count, 20);
  assert.equal(r.p50.ws_in, 10);
  assert.equal(r.p95.ws_in, 19);
  assert.equal(r.p50.first_token, 100);
  assert.equal(r.p95.first_token, 190);
  assert.equal(r.p50.vad_end, undefined);
});

test('stats falls back to earliest mark, keeps 50 turns, stores no text', () => {
  const s = createStats();
  s.mark('a', 'ws_in', 500);
  s.mark('a', 'stt_done', 800);
  assert.equal(s.summary().p50.stt_done, 300);
  for (let i = 0; i < 60; i++) s.mark(`x${i}`, 'vad_end', i);
  assert.equal(s.summary().count, 50);
  assert.equal(typeof stats.mark, 'function');
  assert.deepEqual(createStats().summary(), { count: 0, p50: {}, p95: {}, noReply: {}, bargeIns: 0, bargeEmpty: 0, bargeEcho: 0, turnOverVoice: { empty: 0, words: 0 }, nudges: 0, missed: 0, rescued: 0, sorry: {} });
});

test('2xx with an unparseable body is bad_response for createSession, offer and say', async () => {
  const f = await fake({ badBody: true });
  const av = createAvatar({ baseUrl: f.url, token: '', name: 'kim' });
  for (const fn of [() => av.createSession(), () => av.offer('s1', 'x'), () => av.say('s1', 'hi', 4)]) {
    await assert.rejects(fn(), (e) => e instanceof AvatarError && e.code === 'bad_response' && e.status >= 200 && e.status < 300);
  }
  await av.stop('s1');
  await av.state('s1', 'idle');
  await av.close('s1');
});

test('a stalled body read is unreachable', async () => {
  const f = await fake({ stallBody: true });
  const av = createAvatar({ baseUrl: f.url, token: '', name: 'kim', timeouts: { default: 100, offer: 100 } });
  await assert.rejects(av.say('s1', 'hi', 4), (e) => e.code === 'unreachable' && e.status === 0);
  await assert.rejects(av.offer('s1', 'x'), (e) => e.code === 'unreachable' && e.status === 0);
  await av.stop('s1');
});

test('health sends no Authorization header', async () => {
  const f = await fake();
  const av = createAvatar({ baseUrl: f.url, token: 'secret', name: 'kim' });
  assert.equal(await av.health(), true);
  const h = f.calls.find((c) => c.path === '/health');
  assert.equal(h.auth, undefined);
});

test('baseUrl is required and a trailing slash is stripped', async () => {
  assert.throws(() => createAvatar({ baseUrl: '', token: '', name: 'a' }), /baseUrl/);
  assert.throws(() => createAvatar({ token: '', name: 'a' }), /baseUrl/);
  const f = await fake();
  const av = createAvatar({ baseUrl: `${f.url}/`, token: '', name: 'kim' });
  await av.createSession();
  assert.equal(f.calls.at(-1).path, '/v1/sessions');
});

test('parseEmoMap accepts only whole numbers 0 to 7; anything else keeps the default 4', () => {
  const m = parseEmoMap('neutral:0,warm:7,happy:8,concerned:-1,surprised:2.5');
  assert.deepEqual(m, { neutral: 0, warm: 7, happy: 4, concerned: 4, surprised: 4 });
  for (const bad of ['1e0', '0x3', ' ', 'Infinity', '3a', '+3', '03', '']) assert.equal(parseEmoMap('warm:' + bad).warm, 4, bad);
});

test('stats turnLine gives stage timings in ms from the end of speech, and no text', () => {
  const s = createStats();
  s.mark('a', 'vad_end', 1000);
  s.mark('a', 'ws_in', 1100);
  s.mark('a', 'stt_done', 1310);
  s.mark('a', 'first_token', 2450);
  s.mark('a', 'first_sentence', 2900);
  s.mark('a', 'utterance_start', 3300);
  assert.equal(s.turnLine('a'), '[live] turn stt=310 first_token=1450 first_sentence=1900 first_word=2300');
  s.mark('b', 'ws_in', 500);
  s.mark('b', 'stt_done', 800);
  assert.equal(s.turnLine('b'), '[live] turn stt=300');
  assert.equal(s.turnLine('nope'), null);
});

// ---------- Kim's pace: the mood speeds, scaled by her own speed over the base they were tuned at (1.08) ----------
test("scaleSpeedMap keeps the base speeds exactly at 1.08, and scales Kim's by 1.05 / 1.08", () => {
  const base = parseSpeedMap('');
  assert.deepEqual(scaleSpeedMap(base, 1.08), base);
  const k = scaleSpeedMap(base, 1.05);
  assert.deepEqual(k, { neutral: 1.05, warm: 1.05, happy: 1.089, concerned: 0.992, surprised: 1.089 });
  for (const bad of [undefined, null, 'x', 0, -1, NaN, 5]) assert.deepEqual(scaleSpeedMap(base, bad), base, String(bad));
  assert.deepEqual(base, parseSpeedMap(''), 'the map passed in is not changed');
});

test('readAvatarsFile reads each avatar\'s image and speed from live/avatars.json, and is empty when it cannot', () => {
  const real = readAvatarsFile(new URL('../../live/avatars.json', import.meta.url));
  assert.deepEqual(Object.keys(real), ['kim'], 'Kim is the only avatar');
  assert.deepEqual(real.kim, { image: 'kim.png', speed: 1.05 });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'avatars-file-'));
  try {
    const f = path.join(dir, 'a.json');
    fs.writeFileSync(f, JSON.stringify({ ok: { image: 'ok.png', speed: 1.1 }, odd: { image: '../x.png', speed: 'fast' }, 'Bad Id': { image: 'b.png' }, n: 3 }));
    assert.deepEqual(readAvatarsFile(f), { ok: { image: 'ok.png', speed: 1.1 }, odd: { image: '', speed: undefined } });
    fs.writeFileSync(f, 'not json');
    assert.deepEqual(readAvatarsFile(f), {});
    assert.deepEqual(readAvatarsFile(path.join(dir, 'none.json')), {});
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
