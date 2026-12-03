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

// Found by the security review of the commit that added this (2026-12-04): someone who left while their words were
// being said freed the voice at once, though the worker was still busy with them; and their place was free to take.
test('the speaker: someone who leaves while their words are being said is told at once, but the voice is theirs until the worker is done', async () => {
  const s = speaker('slow');
  const gone = new AbortController(), done = [];
  const first = s.say('first', { signal: gone.signal, onDone: () => done.push('first') });
  await new Promise((r) => setTimeout(r, 120));   // the worker has it
  gone.abort();
  const error = await first.then(() => null, (e) => e);
  assert.deepEqual([error.code, error.started], ['aborted', true]);
  assert.deepEqual(done, [], 'their place is not given up yet');
  const second = s.say('second', { onDone: () => done.push('second') });
  await new Promise((r) => setTimeout(r, 100));
  assert.ok(!s.log().includes('say second'), 'the next waits for the worker');
  assert.equal((await second).toString(), 'RIFF:second');
  assert.deepEqual(done, ['first', 'second']);
});

test('the speaker: an error says whether the worker was ever given the words', async () => {
  const started = (promise) => promise.then(() => null, (e) => [e.code, e.started]);
  const s = speaker('slow', { queue: 1 });
  const before = new AbortController(), done = [];
  const a = s.say('a'), b = s.say('b', { signal: before.signal, onDone: () => done.push('b') }), c = s.say('c', { onDone: () => done.push('c') });
  before.abort();
  assert.deepEqual(await started(c), ['busy', false]);
  assert.deepEqual(await started(b), ['aborted', false]);
  assert.deepEqual(done.sort(), ['b', 'c'], 'told at once: they were never in the worker');
  await a;
  assert.deepEqual(await started(speaker('error').say('x')), ['voice_failed', true]);
  assert.deepEqual(await started(speaker('hang', { timeoutMs: 100 }).say('x')), ['voice_timeout', true]);
  assert.deepEqual(await started(speaker('never-ready', { startMs: 100 }).say('x')), ['voice_timeout', false]);
});

test('the speaker: asked to get ready, it starts the worker with no words; the first words then find it started; unused, it stops', async () => {
  const s = speaker('', { idleMs: 150 });
  s.warm();
  s.warm();
  await new Promise((r) => setTimeout(r, 80));
  assert.deepEqual(s.log(), ['start bf_emma 0.9']);
  assert.equal((await s.say('one')).toString(), 'RIFF:one');
  assert.deepEqual(s.log(), ['start bf_emma 0.9', 'say one']);
  await new Promise((r) => setTimeout(r, 300));
  s.warm();
  await new Promise((r) => setTimeout(r, 80));
  assert.equal(s.log().filter((l) => l.startsWith('start')).length, 2, 'it had stopped, and was started again');
  await new Promise((r) => setTimeout(r, 300));
  assert.equal((await s.say('two')).toString(), 'RIFF:two');
  assert.equal(s.log().filter((l) => l.startsWith('start')).length, 3, 'made ready and never used, it stopped by itself');
  assert.doesNotThrow(() => createSpeaker({ python: '/nonexistent/python', script: FAKE }).warm());
});

// Found in review (2026-12-04).
test('the speaker: a line of the worker’s own among the answers is passed over; a run of output with no end is a failure at once, not after the wait', async () => {
  assert.equal((await speaker('noise').say('one')).toString(), 'RIFF:one');
  const flood = speaker('flood', { timeoutMs: 5000 });
  const began = Date.now();
  const error = await flood.say('one').then(() => null, (e) => e);
  assert.deepEqual([error.code, error.started], ['voice_failed', true]);
  assert.ok(Date.now() - began < 2000, 'told at once');
});

test('the speaker: a worker that cannot be started is not started over and over: after three tries it is left alone for a while, and says so', async () => {
  const s = speaker('never-ready', { startMs: 80, restMs: 400 });
  assert.equal(s.ok(), true);
  for (let i = 0; i < 3; i += 1) assert.equal(await code(s.say('x')), 'voice_timeout');
  assert.equal(s.ok(), false);
  const error = await s.say('x').then(() => null, (e) => e);
  assert.deepEqual([error.code, error.started], ['voice_failed', false]);
  s.warm();
  assert.equal(s.log().filter((l) => l.startsWith('start')).length, 3, 'not started again, by words or by a warm-up');
  await new Promise((r) => setTimeout(r, 450));
  assert.equal(s.ok(), true, 'after the rest it may be tried again');
  // one that starts and answers is never counted against
  const good = speaker();
  for (let i = 0; i < 5; i += 1) await good.say('x');
  assert.equal(good.ok(), true);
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

test('getting the voice ready: for a signed-in person on this site, with no words; it starts the worker and says nothing', async () => {
  const { s, join, log } = await server();
  const ready = (cookie, more = {}) => api(s.base, '/api/say/ready', { method: 'POST', cookie, ...more });
  assert.equal((await ready('')).status, 401);
  const sam = await join('sam@example.com');
  assert.equal((await ready(sam, { origin: 'https://elsewhere.example' })).status, 403);
  assert.equal(log(), '');
  assert.equal((await ready(sam)).status, 204);
  await new Promise((r) => setTimeout(r, 200));
  assert.equal(log(), 'start bf_emma 0.9\n');
  assert.equal((await api(s.base, '/api/say/ready', { cookie: sam })).status, 405);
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

test('a voice that cannot be started: after a few tries the page is told not to ask', async () => {
  const { join, say, health } = await server({ VOICE_FAKE_MODE: 'die-at-start' });
  const sam = await join('sam@example.com');
  assert.equal((await health(sam)).say, true);
  for (let i = 0; i < 3; i += 1) assert.equal((await say(sam, { text: 'one' })).status, 502);
  assert.equal((await health(sam)).say, false);
});

test('the voice failed: the page is told; the worker was given the words, so the try is one of their day’s', async () => {
  const { join, say } = await server({ VOICE_FAKE_MODE: 'error', SAY_PER_DAY: '1' });
  const sam = await join('sam@example.com');
  const r = await say(sam, { text: 'one' });
  assert.deepEqual([r.status, (await r.json()).error], [502, 'voice_failed']);
  assert.equal((await say(sam, { text: 'two' })).status, 429);
});
