// The voice that says a person's own sentence (the server plan, part 4): a worker (server/voice/say.py) that is started
// when first needed, kept while it is being used, and stopped when it has been idle. One line at a time; a few may
// wait their turn, and more than that are told it is busy. Nothing said is kept or logged. Errors carry a code only:
//   busy · aborted · voice_timeout (it took too long: the worker is stopped) · voice_failed (it could not, or it died)
import { spawn as nodeSpawn } from 'node:child_process';

// started: the worker was given the words (from then on they have used the voice, whatever came of it)
const fail = (code, started = false) => Object.assign(new Error(code), { code, started });
const MOST_SOUND = 5_000_000;   // forty seconds of it is under two million bytes
const MOST_TEXT = 300;

// The words as they may be said: one short line of ordinary writing, or null. Marks no voice says are left out.
export function sayable(text) {
  if (typeof text !== 'string' || text.length > MOST_TEXT) return null;
  const clean = text.replace(/<[^>]*>/g, ' ').replace(/[\u0000-\u001F\u007F<>{}[\]\\|^`~*_#]/g, ' ').replace(/\s+/g, ' ').trim();
  return /[\p{L}\p{N}]/u.test(clean) ? clean : null;
}

// A worker that will not start (the wrong program, the voice not installed) is tried three times in a row, then left
// alone for restMs: ok() is false meanwhile, and words are refused at once.
const MOST_BAD_STARTS = 3;

export function createSpeaker({ python, script, args = [], env, cwd, spawn = nodeSpawn, timeoutMs = 30_000, startMs = 120_000, idleMs = 10 * 60_000, queue = 4, restMs = 5 * 60_000, now = Date.now }) {
  let child = null, loaded = false, held = Buffer.alloc(0), current = null, idle = null, ids = 0;
  let badStarts = 0, restUntil = 0;
  const ok = () => now() >= restUntil;
  const badStart = () => { badStarts += 1; if (badStarts >= MOST_BAD_STARTS) { badStarts = 0; restUntil = now() + restMs; } };
  const waiting = [];

  function kill() {
    const c = child;
    child = null;
    loaded = false;
    if (c && c.exitCode === null && !c.signalCode) { try { c.kill('SIGKILL'); } catch { /* gone already */ } }
  }
  // The worker is done with this one (it answered, failed, or was stopped): the next may have it. Someone who left
  // while it was working was told then; their place in the speaker is given up only now.
  function finish(job, error, sound) {
    if (current !== job) return;
    current = null;
    clearTimeout(job.timer);
    job.signal?.removeEventListener('abort', job.onAbort);
    if (error) error.started = job.asked;
    if (!job.left) { if (error) job.reject(error); else job.resolve(sound); }
    job.onDone?.();
    if (waiting.length) next();
    else if (child) { idle = setTimeout(kill, idleMs); idle.unref?.(); }
  }
  // The worker has gone (it died, or could not be started): whoever was being answered is told.
  function down(mine) {
    if (child !== mine) return;
    if (!loaded) badStart();   // it went before it was ever ready
    child = null;
    loaded = false;
    if (current) finish(current, fail('voice_failed'));
  }
  function ask(job) {
    clearTimeout(job.timer);
    job.timer = setTimeout(() => { kill(); finish(job, fail('voice_timeout')); }, timeoutMs);
    job.asked = true;
    try { child.stdin.write(JSON.stringify({ id: job.id, text: job.text }) + '\n'); } catch { down(child); }
  }
  // What the worker wrote: a line of JSON, and after a line that says so, that many bytes of sound.
  function read(mine) {
    for (;;) {
      if (child !== mine) return;
      const end = held.indexOf(10);
      if (end < 0) { if (held.length > 10_000) { kill(); if (current) finish(current, fail('voice_failed')); } return; }
      let said = null;
      try { said = JSON.parse(held.subarray(0, end).toString('utf8')); } catch { said = null; }
      if (said === null || typeof said !== 'object') { held = held.subarray(end + 1); continue; }
      if (said.ready === true) { held = held.subarray(end + 1); loaded = true; badStarts = 0; if (current) ask(current); continue; }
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
    mine.on('close', () => down(mine));   // close, not exit: whatever it wrote last has been read by then
    mine.stdin.on('error', () => {});
    mine.stdout.on('data', (chunk) => { if (child !== mine) return; held = Buffer.concat([held, chunk]); read(mine); });
  }
  function next() {
    if (current || !waiting.length) return;
    const job = waiting.shift();
    current = job;
    clearTimeout(idle);
    if (child && loaded) { ask(job); return; }
    job.timer = setTimeout(() => { badStart(); kill(); finish(job, fail('voice_timeout')); }, startMs);
    if (!child) { try { start(); } catch { child = null; finish(job, fail('voice_failed')); } }
  }

  // The sound of these words (a Buffer: a WAV file). signal: stop waiting when the person has gone.
  //   onDone(): called once, when these words are no longer in the speaker at all (their turn is over, or never came)
  function say(text, { signal, onDone } = {}) {
    return new Promise((resolve, reject) => {
      if (signal?.aborted) { onDone?.(); return reject(fail('aborted')); }
      if (waiting.length >= queue) { onDone?.(); return reject(fail('busy')); }
      if (!ok() && !child) { onDone?.(); return reject(fail('voice_failed')); }
      const job = { id: (ids += 1), text, resolve, reject, signal, onDone, timer: null, asked: false, left: false };
      job.onAbort = () => {
        const at = waiting.indexOf(job);
        if (at >= 0) { waiting.splice(at, 1); onDone?.(); reject(fail('aborted')); return; }
        if (current !== job) return;
        // The worker has their words and cannot be interrupted: they are told now, and the voice stays taken until it
        // answers or runs out of time. One that was only waiting for the worker to start has used nothing: it goes.
        if (!job.asked) { finish(job, fail('aborted')); return; }
        job.left = true;
        reject(fail('aborted', true));
      };
      signal?.addEventListener('abort', job.onAbort, { once: true });
      waiting.push(job);
      next();
      return undefined;
    });
  }
  // Start the worker now, with nothing to say yet, so the first words do not wait for it. Unused, it stops as any idle one.
  function warm() {
    if (child || current || !ok()) return;
    try { start(); } catch { child = null; return; }
    clearTimeout(idle);
    idle = setTimeout(kill, idleMs);
    idle.unref?.();
  }
  function stop() {
    clearTimeout(idle);
    for (const job of waiting.splice(0)) { job.onDone?.(); job.reject(fail('aborted')); }
    const was = current;
    kill();
    if (was) finish(was, fail('aborted'));
  }
  return { say, warm, stop, ok };
}
