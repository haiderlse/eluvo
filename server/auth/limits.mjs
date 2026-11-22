// Limits the owner can set in server/.env, and the gate that keeps password hashing from taking
// the whole machine.

// A whole number from the settings, inside its bounds. An empty or missing setting gives the
// default; anything else that is not such a number throws, so a typing mistake is seen at start-up.
export function readLimit(env, name, { def, min, max }) {
  const raw = String(env?.[name] ?? '').trim();
  if (raw === '') return def;
  const n = /^\d{1,9}$/.test(raw) ? Number(raw) : NaN;
  if (!(n >= min && n <= max)) throw new Error(`${name} must be a whole number from ${min} to ${max}.`);
  return n;
}

// At most `max` jobs run at once and at most `queue` wait their turn. One more than that is refused
// at once with an error whose code is 'busy': under a flood, the answer is "try again", not a queue
// that grows without end.
export function createWorkGate({ max = 4, queue = 32 } = {}) {
  let running = 0;
  const waiting = [];

  function next() {
    if (running >= max || waiting.length === 0) return;
    running += 1;
    const { job, resolve, reject } = waiting.shift();
    // The place is given up before the caller hears the result, so the count is never one behind.
    const done = (settle) => (value) => {
      running -= 1;
      next();
      settle(value);
    };
    Promise.resolve().then(job).then(done(resolve), done(reject));
  }

  function run(job) {
    if (running >= max && waiting.length >= queue) return Promise.reject(Object.assign(new Error('busy'), { code: 'busy' }));
    return new Promise((resolve, reject) => {
      waiting.push({ job, resolve, reject });
      next();
    });
  }

  // full: one more would be refused.
  return { run, running: () => running, waiting: () => waiting.length, full: () => running >= max && waiting.length >= queue };
}
