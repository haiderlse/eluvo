// When summaries run. One at a time, in a line: an ended session is summarised once; a failure is
// tried again later, a bounded number of times, with longer and longer waits; a restart ends what
// was left open and picks up everything still waiting. Reading an uploaded document (run()) waits
// on a second, bounded line that only moves when no summary is waiting: a summary is never queued
// behind an upload. Still one model job at a time in all. Every database step here is one small statement: nothing is held open while
// the model works. The only log line has a code and a count, never content.

const BACKOFF_MS = [60_000, 300_000]; // the wait after the first failed try, and after the second; the third is the last
const codeOf = (error) => (typeof error?.code === 'string' && /^[a-z_]{1,40}$/.test(error.code) ? error.code : 'error');

export function createSummaryWorker({ store, summarizer, now = Date.now, setTimer = setTimeout, backoffMs = BACKOFF_MS, maxAttempts = 3, idleMs = 30 * 60_000, maxDocuments = 20, log = console.error }) {
  const line = []; // summaries waiting: { id }
  const documents = []; // other model work waiting (an uploaded file): { fn, resolve, reject, key }; lower priority
  const holders = new Set(); // who has a document waiting or running: one each, so nobody can fill the line
  const known = new Set(); // session ids waiting in the line, running, or waiting for their next try
  let running = false;
  let waiters = [];

  function settle() {
    if (running || line.length || documents.length) return;
    const all = waiters;
    waiters = [];
    for (const resolve of all) resolve();
  }

  async function summarise(id) {
    let before = null; // the tries counted before this one, once this one has been counted
    try {
      const session = store.sessionById(id);
      if (!session || session.endedAt === null || session.summaryStatus === 'done') return known.delete(id);
      if (session.attempts >= maxAttempts) {
        // Every try is used up. One still marked pending never came back from its last try (the server
        // stopped under it each time): it is left failed, for the owner, and not tried again.
        if (session.summaryStatus !== 'failed') store.markSummary(id, 'failed', { error: 'interrupted', counted: true });
        return known.delete(id);
      }
      before = session.attempts;
      store.beginSummary(id); // counted before the model is asked: a summary that takes the server down is still bounded
      await summarizer.summarizeSession(id);
      store.markSummary(id, 'done');
      return known.delete(id);
    } catch (error) {
      try {
        if (error?.message === 'no_user') { // the account went meanwhile: done, quietly, never retried
          store.markSummary(id, 'done');
          return known.delete(id);
        }
        if (error?.code === 'not_configured') { // no model for this person yet: it waits, and the try is not counted
          if (before !== null) store.markSummary(id, 'pending', { attempts: before });
          return known.delete(id);
        }
        store.markSummary(id, 'failed', { error: codeOf(error), counted: before !== null });
        const attempts = store.sessionById(id)?.attempts ?? maxAttempts;
        log(`[profile] a summary failed: ${codeOf(error)} (try ${attempts} of ${maxAttempts})`);
        if (attempts >= maxAttempts) return known.delete(id); // left failed, for the owner
        const wait = backoffMs[Math.min(attempts, backoffMs.length) - 1] ?? backoffMs.at(-1) ?? 60_000;
        const timer = setTimer(() => { known.delete(id); enqueue(id); }, wait); // it keeps its place in `known` while it waits
        timer?.unref?.();
        return undefined;
      } catch {
        return known.delete(id); // the store itself failed: the next start picks it up
      }
    }
  }

  async function pump() {
    if (running) return;
    running = true;
    while (line.length || documents.length) {
      const job = line.length ? line.shift() : documents.shift(); // every summary first
      if (job.fn) {
        try {
          const result = await job.fn();
          holders.delete(job.key); // the place is given up before the caller hears
          job.resolve(result);
        } catch (error) {
          holders.delete(job.key);
          job.reject(error);
        }
      } else await summarise(job.id);
    }
    running = false;
    settle();
  }

  // force: the owner's "run again": it does not wait behind a try that is booked for later.
  function enqueue(id, { force = false } = {}) {
    if (typeof id !== 'string' || (known.has(id) && !force)) return;
    if (line.some((job) => job.id === id)) return; // already in the line
    known.add(id);
    line.push({ id });
    pump();
  }

  // The person's ended sessions that still need a summary. Never throws and never waits.
  function queueFor(userId) {
    try {
      for (const id of store.summaryQueueOf(userId)) enqueue(id);
    } catch {
      /* the next start, or the next session, picks them up */
    }
  }

  function sessionEnded(id) {
    enqueue(id);
    try {
      const session = store.sessionById(id);
      if (session) queueFor(session.userId); // also what a mode switch or an earlier wait left behind
    } catch {
      /* as above */
    }
  }

  // After a restart no socket is alive: every open live call is ended (also one whose saving failed
  // and could not be ended). An open typed chat is ended when it has been quiet for idleMs; a newer
  // one carries on. Then everything that still needs a summary is put in the line.
  function sweepAtStartup() {
    for (const session of store.openSessions({ channel: 'live' })) store.endSession(session.id, 'server_restart');
    for (const session of store.openSessions({ channel: 'text' })) {
      const last = Date.parse(store.lastTurnAt(session.id) ?? session.startedAt);
      if (now() - last >= idleMs) store.endSession(session.id, 'idle');
    }
    for (const id of store.summaryStranded()) store.markSummary(id, 'failed', { error: 'interrupted', counted: true });
    for (const id of store.summaryQueue()) enqueue(id);
  }

  // While the server runs: a live call that is still open in the database but whose person has no
  // live socket any more (its saving stopped without being able to end it) is ended as dropped and
  // summarised. alive(userId): whether that person has a live socket now. A call must be seen
  // without one on two sweeps in a row, so one that is just being closed is left to close itself.
  let suspects = new Set();
  function sweepLive(alive) {
    const seen = new Set();
    let ended = 0;
    for (const session of store.openSessions({ channel: 'live' })) {
      if (alive(session.userId)) continue;
      if (!suspects.has(session.id)) {
        seen.add(session.id);
        continue;
      }
      store.endSession(session.id, 'dropped');
      enqueue(session.id);
      ended += 1;
    }
    suspects = seen;
    return ended;
  }

  return {
    enqueue,
    sessionEnded,
    sessionStarting: (userId) => { queueFor(userId); },
    sweepAtStartup,
    sweepLive,
    // Other model work (reading an uploaded file), behind every summary, one job at a time. Resolves
    // with what fn gives. key: whose work it is (a user id). One person has at most one document
    // waiting or running: another is refused at once (code already_processing) and takes no place.
    // When maxDocuments are already waiting, anyone's is refused at once (code busy).
    run: (fn, { key } = {}) => new Promise((resolve, reject) => {
      if (key !== undefined && holders.has(key)) return reject(Object.assign(new Error('already_processing'), { code: 'already_processing' }));
      if (documents.length >= maxDocuments) return reject(Object.assign(new Error('busy'), { code: 'busy' }));
      if (key !== undefined) holders.add(key);
      documents.push({ fn, resolve, reject, key });
      return pump();
    }),
    // Whether this person has a document waiting or running.
    documentFor: (key) => holders.has(key),
    // Resolves when nothing is waiting or running (a try booked for later does not count).
    idle: () => new Promise((resolve) => { waiters.push(resolve); settle(); }),
  };
}
