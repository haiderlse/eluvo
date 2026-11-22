// When summaries run. One at a time, in a line: an ended session is summarised once; a failure is
// tried again later, a bounded number of times, with longer and longer waits; a restart ends what
// was left open and picks up everything still waiting. Any other model job (a CV) can share the
// line through run(). Every database step here is one small statement: nothing is held open while
// the model works. The only log line has a code and a count, never content.

const BACKOFF_MS = [60_000, 300_000, 1_800_000];
const codeOf = (error) => (typeof error?.code === 'string' && /^[a-z_]{1,40}$/.test(error.code) ? error.code : 'error');

export function createSummaryWorker({ store, summarizer, now = Date.now, setTimer = setTimeout, backoffMs = BACKOFF_MS, maxAttempts = 3, idleMs = 30 * 60_000, log = console.error }) {
  const line = []; // jobs waiting: { id } for a summary, { fn, resolve, reject } for other work
  const known = new Set(); // session ids waiting in the line, running, or waiting for their next try
  let running = false;
  let waiters = [];

  function settle() {
    if (running || line.length) return;
    const all = waiters;
    waiters = [];
    for (const resolve of all) resolve();
  }

  async function summarise(id) {
    try {
      const session = store.sessionById(id);
      if (!session || session.endedAt === null || session.summaryStatus === 'done') return known.delete(id);
      if (session.summaryStatus === 'failed' && session.attempts >= maxAttempts) return known.delete(id);
      await summarizer.summarizeSession(id);
      store.markSummary(id, 'done');
      return known.delete(id);
    } catch (error) {
      try {
        if (error?.message === 'no_user') { // the account went meanwhile: done, quietly, never retried
          store.markSummary(id, 'done');
          return known.delete(id);
        }
        if (error?.code === 'not_configured') return known.delete(id); // no model for this person yet: it waits, uncounted
        store.markSummary(id, 'failed', { error: codeOf(error) });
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
    while (line.length) {
      const job = line.shift();
      if (job.fn) {
        try {
          job.resolve(await job.fn());
        } catch (error) {
          job.reject(error);
        }
      } else await summarise(job.id);
    }
    running = false;
    settle();
  }

  function enqueue(id) {
    if (typeof id !== 'string' || known.has(id)) return;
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
    for (const id of store.summaryQueue()) enqueue(id);
  }

  return {
    enqueue,
    sessionEnded,
    sessionStarting: (userId) => { queueFor(userId); },
    sweepAtStartup,
    // Other model work on the same line, one job at a time. Resolves with what fn gives.
    run: (fn) => new Promise((resolve, reject) => { line.push({ fn, resolve, reject }); pump(); }),
    // Resolves when nothing is waiting or running (a try booked for later does not count).
    idle: () => new Promise((resolve) => { waiters.push(resolve); settle(); }),
  };
}
