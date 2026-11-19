// Waits for Live's three parts to answer. waitForParts({ name: url }, timeoutMs) -> { name: true | false }.
// It asks all parts at once, stops early when every part is up, and never throws.
// "Up" means the part answered at all with a status below 500. The avatar's /health says 200 when it is ready,
// so a 503 from it means "still starting". Kokoro and Whisper may have no /health page and answer 404;
// a 404 still proves the service is running, so it counts as up.
export async function waitForParts(parts, timeoutMs, { intervalMs = 2000 } = {}) {
  const deadline = Date.now() + timeoutMs;
  const result = Object.fromEntries(Object.keys(parts).map((name) => [name, false]));
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));

  async function watch(name, url) {
    while (Date.now() < deadline) {
      try {
        const res = await fetch(url, { signal: AbortSignal.timeout(Math.min(3000, Math.max(100, deadline - Date.now()))) });
        res.body?.cancel().catch(() => {});
        if (res.status < 500) { result[name] = true; return; }
      } catch {
        // not answering yet
      }
      await pause(Math.min(intervalMs, Math.max(0, deadline - Date.now())));
    }
  }
  await Promise.all(Object.entries(parts).map(([name, url]) => watch(name, url)));
  return { ...result };
}
