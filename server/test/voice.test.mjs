// The spoken sentence (the server plan, part 4): POST /api/say { text } -> the sound of those words in the clips'
// voice, made on this computer by a worker that is started when first needed. For a signed-in person; one at a time;
// nothing kept or logged.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer, api, goodSignup, cookieOf } from './helpers/spawn-server.mjs';
import { createSpeaker, sayable } from '../voice/speaker.mjs';

const FAKE = fileURLToPath(new URL('./fakes/fake-voice.mjs', import.meta.url));
const cleanups = [];
after(async () => { for (const fn of cleanups.reverse()) await fn(); });
const tmp = () => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'voice-test-')); cleanups.push(() => fs.rmSync(dir, { recursive: true, force: true })); return dir; };
function speaker(mode = '', more = {}) {
  const log = path.join(tmp(), 'log');
  const s = createSpeaker({ python: process.execPath, script: FAKE, args: ['bf_emma', '0.9'], env: { PATH: process.env.PATH, VOICE_FAKE_MODE: mode, VOICE_FAKE_LOG: log }, ...more });
  cleanups.push(() => s.stop());
  return Object.assign(s, { log: () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n') : []) });
}
const code = (promise) => promise.then(() => 'answered', (e) => e.code);

test('sayable: a short line of ordinary words, and nothing else', () => {
  assert.equal(sayable('To help customers in a busy cafe, so that I can pay my own way.'), 'To help customers in a busy cafe, so that I can pay my own way.');
  assert.equal(sayable('  by around\n4 March 2027 '), 'by around 4 March 2027');
  assert.equal(sayable('x'.repeat(301)), null);
  assert.equal(sayable('   '), null);
  assert.equal(sayable(12), null);
  assert.equal(sayable('a\u0000b'), 'a b');
  assert.equal(sayable('<b>hi</b> {x}'), 'hi x', 'marks no voice says are left out');
  assert.equal(sayable('…!?'), null, 'nothing to say');
});

test('the speaker: started when first asked, kept for the next one, asked one at a time', async () => {
  const s = speaker();
  assert.deepEqual(s.log(), [], 'not started until it is needed');
  const [a, b] = await Promise.all([s.say('one'), s.say('two')]);
  assert.deepEqual([a.toString(), b.toString()], ['RIFF:one', 'RIFF:two']);
  assert.equal((await s.say('three')).toString(), 'RIFF:three');
  assert.deepEqual(s.log(), ['start bf_emma 0.9', 'say one', 'say two', 'say three']);
});

test('the speaker: one that takes too long, dies or says it cannot is an error for that one, and the next starts it again', async () => {
  const hang = speaker('hang', { timeoutMs: 150 });
  assert.equal(await code(hang.say('one')), 'voice_timeout');
  assert.equal(await code(hang.say('two')), 'voice_timeout');
  assert.equal(hang.log().filter((l) => l.startsWith('start')).length, 2, 'the stuck one was stopped and another started');
  const die = speaker('die');
  assert.equal(await code(die.say('one')), 'voice_failed');
  const bad = speaker('error');
  assert.equal(await code(bad.say('one')), 'voice_failed');
  assert.equal(await code(bad.say('two')), 'voice_failed');
  assert.equal(bad.log().filter((l) => l.startsWith('start')).length, 1, 'one it could not say is not a reason to start again');
  assert.equal(await code(speaker('never-ready', { startMs: 150 }).say('one')), 'voice_timeout');
  assert.equal(await code(createSpeaker({ python: '/nonexistent/python', script: FAKE }).say('one')), 'voice_failed');
});

test('the speaker: more than a few waiting are told it is busy; left idle it stops, and starts again when asked', async () => {
  const s = speaker('slow', { queue: 2, idleMs: 120 });
  const all = await Promise.all([s.say('1'), s.say('2'), s.say('3'), s.say('4')].map(code));
  assert.deepEqual(all, ['answered', 'answered', 'answered', 'busy']);
  await new Promise((r) => setTimeout(r, 300));
  assert.equal((await s.say('5')).toString(), 'RIFF:5');
  assert.equal(s.log().filter((l) => l.startsWith('start')).length, 2);
});

test('the speaker: someone who left before their turn is not spoken for', async () => {
  const s = speaker('slow');
  const gone = new AbortController();
  const first = s.say('first'), second = s.say('second', { signal: gone.signal });
  gone.abort();
  assert.equal(await code(second), 'aborted');
  assert.equal((await first).toString(), 'RIFF:first');
  assert.equal((await s.say('third')).toString(), 'RIFF:third');
  assert.ok(!s.log().includes('say second'));
});

// ---------- the route ----------
async function server(env = {}) {
  const log = path.join(tmp(), 'log');
  const s = await startServer({ OWNER_EMAIL: 'owner@example.com', VOICE_PYTHON: process.execPath, VOICE_SCRIPT: FAKE, VOICE_FAKE_LOG: log, ...env });
  cleanups.push(s.stop);
  const join = async (email) => { const r = await api(s.base, '/api/auth/signup', { method: 'POST', body: goodSignup({ email }) }); assert.equal(r.status, 201); await r.arrayBuffer(); return cookieOf(r); };
  const say = (cookie, body, more = {}) => api(s.base, '/api/say', { method: 'POST', body, cookie, ...more });
  const health = async (cookie) => (await (await api(s.base, '/api/health', { cookie })).json());
  return { s, join, say, health, log: () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8') : '') };
}

test('a signed-in person gets their sentence as sound; signed out, or from another site, nothing is made', async () => {
  const { s, join, say, health, log } = await server();
  assert.equal((await say('', { text: 'To help people.' })).status, 401);
  assert.equal((await health('')).say, false);
  const sam = await join('sam@example.com');
  assert.equal((await health(sam)).say, true);
  assert.equal((await say(sam, { text: 'To help people.' }, { origin: 'https://elsewhere.example' })).status, 403);
  assert.equal(log(), '', 'the worker was never started');
  const r = await say(sam, { text: 'To help people in a busy cafe.' });
  assert.equal(r.status, 200);
  assert.deepEqual([r.headers.get('content-type'), r.headers.get('cache-control'), r.headers.get('x-content-type-options')], ['audio/wav', 'no-store', 'nosniff']);
  assert.equal(Buffer.from(await r.arrayBuffer()).toString(), 'RIFF:To help people in a busy cafe.');
  assert.match(log(), /^start bf_emma 0\.9\n/, 'the clips’ voice and speed');
  // what was said is nowhere in what the server printed
  assert.ok(!(s.output() + s.errors()).includes('busy cafe'));
});

test('what is refused: words too long or not words, another method, and too many in a day', async () => {
  const { join, say, s } = await server({ SAY_PER_DAY: '2' });
  const sam = await join('sam@example.com');
  for (const body of [{ text: 'x'.repeat(301) }, { text: '' }, { text: 5 }, {}, []]) assert.equal((await say(sam, body)).status, 400);
  assert.equal((await api(s.base, '/api/say', { cookie: sam })).status, 405);
  assert.equal((await say(sam, { text: 'one' })).status, 200);
  assert.equal((await say(sam, { text: 'two' })).status, 200);
  const third = await say(sam, { text: 'three' });
  assert.deepEqual([third.status, (await third.json()).error], [429, 'say_limit']);
});

test('one person has two said at a time (the clip’s two pauses) and no more, so nobody holds the whole queue', async () => {
  const { join, say } = await server({ VOICE_FAKE_MODE: 'slow' });
  const sam = await join('sam@example.com'), kit = await join('kit@example.com');
  const all = await Promise.all([say(sam, { text: 'one' }), say(sam, { text: 'two' }), say(sam, { text: 'three' }), say(kit, { text: 'four' })]);
  assert.deepEqual(all.slice(0, 3).map((r) => r.status).sort(), [200, 200, 503]);
  assert.equal(all[3].status, 200);
});

test('with no voice engine set up, the page is told not to ask, and asking says so', async () => {
  const s = await startServer({ OWNER_EMAIL: 'owner@example.com', VOICE_PYTHON: '', HOME: tmp() });
  cleanups.push(s.stop);
  const r = await api(s.base, '/api/auth/signup', { method: 'POST', body: goodSignup() });
  const sam = cookieOf(r);
  await r.arrayBuffer();
  assert.equal((await (await api(s.base, '/api/health', { cookie: sam })).json()).say, false);
  const out = await api(s.base, '/api/say', { method: 'POST', body: { text: 'hello' }, cookie: sam });
  assert.deepEqual([out.status, (await out.json()).error], [503, 'not_configured']);
});

test('the voice failed: the page is told, and the try is not counted', async () => {
  const { join, say } = await server({ VOICE_FAKE_MODE: 'error', SAY_PER_DAY: '1' });
  const sam = await join('sam@example.com');
  for (let i = 0; i < 2; i += 1) { const r = await say(sam, { text: 'one' }); assert.deepEqual([r.status, (await r.json()).error], [502, 'voice_failed']); }
});
