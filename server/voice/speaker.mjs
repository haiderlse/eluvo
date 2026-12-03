// The voice that says a person's own sentence (the server plan, part 4): a worker (server/voice/say.py) that is started
// when first needed, kept while it is being used, and stopped when it has been idle. One line at a time; a few may
// wait their turn, and more than that are told it is busy. Nothing said is kept or logged. Errors carry a code only:
//   busy · aborted · voice_timeout (it took too long: the worker is stopped) · voice_failed (it could not, or it died)
import { spawn as nodeSpawn } from 'node:child_process';

const fail = (code) => Object.assign(new Error(code), { code });
const MOST_SOUND = 5_000_000;   // forty seconds of it is under two million bytes
const MOST_TEXT = 300;

// The words as they may be said: one short line of ordinary writing, or null. Marks no voice says are left out.
export function sayable(text) {
  if (typeof text !== 'string' || text.length > MOST_TEXT) return null;
  const clean = text.replace(/<[^>]*>/g, ' ').replace(/[\u0000-\u001F\u007F<>{}[\]\\|^`~*_#]/g, ' ').replace(/\s+/g, ' ').trim();
  return /[\p{L}\p{N}]/u.test(clean) ? clean : null;
}

export function createSpeaker({ python, script, args = [], env, cwd, spawn = nodeSpawn, timeoutMs = 30_000, startMs = 120_000, idleMs = 10 * 60_000, queue = 4 }) {
  let child = null, loaded = false, held = Buffer.alloc(0), current = null, idle = null, ids = 0;
  const waiting = [];

  function kill() {
    const c = child;
    child = null;
    loaded = false;
    if (c && c.exitCode === null && !c.signalCode) { try { c.kill('SIGKILL'); } catch { /* gone already */ } }
  }
  function finish(job, error, sound) {
    if (current !== job) return;
    current = null;
    clearTimeout(job.timer);
    job.signal?.removeEventListener('abort', job.onAbort);
    if (error) job.reject(error); else job.resolve(sound);
    if (waiting.length) next();
    else if (child) { idle = setTimeout(kill, idleMs); idle.unref?.(); }
  }
  // The worker has gone (it died, or could not be started): whoever was being answered is told.
  function down(mine) {
    if (child !== mine) return;
    child = null;
    loaded = false;
    if (current) finish(current, fail('voice_failed'));
  }
  function ask(job) {
    clearTimeout(job.timer);
    job.timer = setTimeout(() => { kill(); finish(job, fail('voice_timeout')); }, timeoutMs);
    try { child.stdin.write(JSON.stringify({ id: job.id, text: job.text }) + '\n'); } catch { down(child); }
  }
  // What the worker wrote: a line of JSON, and after a line that says so, that many bytes of sound.
  function read(mine) {
    for (;;) {
      if (child !== mine) return;
      const end = held.indexOf(10);
      if (end < 0) { if (held.length > 10_000) kill(); return; }
      let said = null;
      try { said = JSON.parse(held.subarray(0, end).toString('utf8')); } catch { said = null; }
      if (said === null || typeof said !== 'object') { held = held.subarray(end + 1); continue; }
      if (said.ready === true) { held = held.subarray(end + 1); loaded = true; if (current) ask(current); continue; }
      const bytes = Number.isInteger(said.bytes) ? said.bytes : 0;
      if (bytes < 0 || bytes > MOST_SOUND) { kill(); if (current) finish(current, fail('voice_failed')); return; }
      if (held.length < end + 1 + bytes) return;   // the sound is still coming
      const sound = Buffer.from(held.subarray(end + 1, end + 1 + bytes));
      held = held.subarray(end + 1 + bytes);
      if (!current || said.id !== current.id) continue;   // an answer for someone who has left
      if (typeof said.error === 'string' || !bytes) finish(current, fail('voice_failed')); else finish(current, null, sound);
    }
  }
  function start() {
    held = Buffer.alloc(0);
    const mine = spawn(python, [script, ...args], { cwd, env, stdio: ['pipe', 'pipe', 'ignore'] });
    child = mine;
    mine.on('error', () => down(mine));
    mine.on('exit', () => down(mine));
    mine.stdin.on('error', () => {});
    mine.stdout.on('data', (chunk) => { if (child !== mine) return; held = Buffer.concat([held, chunk]); read(mine); });
  }
  function next() {
    if (current || !waiting.length) return;
    const job = waiting.shift();
    current = job;
    clearTimeout(idle);
    if (child && loaded) { ask(job); return; }
    job.timer = setTimeout(() => { kill(); finish(job, fail('voice_timeout')); }, startMs);
    if (!child) { try { start(); } catch { child = null; finish(job, fail('voice_failed')); } }
  }

  // The sound of these words (a Buffer: a WAV file). signal: stop waiting when the person has gone.
  function say(text, { signal } = {}) {
    return new Promise((resolve, reject) => {
      if (signal?.aborted) return reject(fail('aborted'));
      if (waiting.length >= queue) return reject(fail('busy'));
      const job = { id: (ids += 1), text, resolve, reject, signal, timer: null };
      job.onAbort = () => {
        const at = waiting.indexOf(job);
        if (at >= 0) { waiting.splice(at, 1); reject(fail('aborted')); } else finish(job, fail('aborted'));
      };
      signal?.addEventListener('abort', job.onAbort, { once: true });
      waiting.push(job);
      next();
      return undefined;
    });
  }
  function stop() {
    clearTimeout(idle);
    for (const job of waiting.splice(0)) job.reject(fail('aborted'));
    const was = current;
    kill();
    if (was) finish(was, fail('aborted'));
  }
  return { say, stop };
}
