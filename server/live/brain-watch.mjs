// One try at a reply from the brain, with a limit on every wait for its next piece of text.
// The brain is the only part of a call that needs the internet, and on a poor line it can simply go quiet. Its own
// limit is 20 s for the whole reply; a person hears that as dead air. Here each wait (for the first text, and for
// every next one) is limited to waitMs: past it the try is aborted and the caller gets brain_timeout, so it can try
// once more or have Kim say that she lost her thread (live/session.mjs). 8 s is above every first text measured on
// the owner's line (0.7 to 1.0 s) with room for a slow moment, and well under the brain's own 20 s.
export const BRAIN_WAIT_MS = 8000;

const LATE = Symbol('late');

// brain.reply(args) -> an async iterable of text. signal: the turn's own abort, passed on to the brain; a try that
// timed out leaves that signal alone, so a second try is not born aborted. Throws the brain's own error as it is.
export async function* watchedReply(brain, args, { signal, waitMs = BRAIN_WAIT_MS } = {}) {
  const own = new AbortController();
  const pass = () => own.abort();
  if (signal?.aborted) own.abort();
  else signal?.addEventListener('abort', pass, { once: true });
  const it = brain.reply({ ...args, signal: own.signal })[Symbol.asyncIterator]();
  let ended = false;
  try {
    for (;;) {
      let timer;
      const limit = new Promise((resolve) => { timer = setTimeout(() => resolve(LATE), waitMs); });
      const next = it.next();
      next.catch(() => {}); // if the limit wins, this try's later error has nobody waiting for it
      let got;
      try {
        got = await Promise.race([next, limit]);
      } finally {
        clearTimeout(timer);
      }
      if (got === LATE) throw Object.assign(new Error('The brain went quiet.'), { code: 'brain_timeout' });
      if (got.done) { ended = true; return; }
      yield got.value; // the time the caller spends on it is the caller's, not the brain's
    }
  } catch (e) {
    ended = ended || e?.code !== 'brain_timeout'; // the brain's own error: its reply is already over
    throw e;
  } finally {
    signal?.removeEventListener('abort', pass);
    if (!ended) {
      own.abort(); // a timeout, or the caller stopped early: tell the brain, and do not wait for it
      Promise.resolve(it.return?.()).catch(() => {});
    }
  }
}
