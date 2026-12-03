// The spoken sentence (the server plan, part 4): the Goals clip's voice says the person's own sentence and date.
//   POST /api/say/ready    -> 204: the voice is started if it was not (it takes a few seconds), with no words
//   POST /api/say { text } -> 200, the sound (audio/wav)
//     401 signed out · 403 another site · 400 words it will not say · 429 say_limit (their day's worth)
//     503 not_configured (no voice engine on this computer) or busy · 502 voice_failed
// Made on this computer (server/voice/speaker.mjs), sent, and forgotten: nothing said is kept or logged. A day's count
// per person is held in memory only; a try counts from the moment the worker is given the words. One person has two
// said at a time at most (the clip's two pauses), and a place is theirs until the worker is done with it.
import { sayable } from './speaker.mjs';

const BODY_LIMIT = 4_000;
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

export function createVoiceRoutes({ HttpError, readJson, send, limit, requireUser, requireOrigin, speaker, perDay = 60, now = Date.now }) {
  const used = new Map();   // user id -> { day, n }
  const saying = new Map();   // user id -> how many are being said for them now (the clip asks for two)
  const MOST_AT_ONCE = 2;
  const today = () => new Date(now()).toISOString().slice(0, 10);
  const countOf = (id) => { const row = used.get(id); return row && row.day === today() ? row.n : 0; };
  const count = (id, by) => { const n = Math.max(0, countOf(id) + by); if (n) used.set(id, { day: today(), n }); else used.delete(id); };
  // yesterday's counts are let go, so the table is never more than a day's people
  const sweep = setInterval(() => { for (const [id, row] of used) if (row.day !== today()) used.delete(id); }, 60 * 60 * 1000);
  sweep.unref?.();

  async function sound(req, res, user, body) {
    if (!speaker) throw new HttpError(503, 'not_configured', 'The voice is not set up on this server.');
    const text = isObject(body) ? sayable(body.text) : null;
    if (text === null) throw new HttpError(400, 'bad_request', 'That could not be said.');
    if (countOf(user.id) >= perDay) throw new HttpError(429, 'say_limit', 'That’s today’s spoken sentences used up.');
    if ((saying.get(user.id) || 0) >= MOST_AT_ONCE) throw new HttpError(503, 'busy', 'The voice is busy. Try again in a moment.');
    count(user.id, 1);
    saying.set(user.id, (saying.get(user.id) || 0) + 1);
    const stop = new AbortController();
    const gone = () => { if (!res.writableEnded) stop.abort(); };   // they left before it was said
    res.once('close', gone);
    if (res.destroyed || res.socket?.destroyed) stop.abort();   // they had gone before we listened (the request itself reads as destroyed once its body is read)
    // their place (one of two) is theirs until the worker is really done with their words, even if they have left
    const release = () => { const left = (saying.get(user.id) || 1) - 1; if (left > 0) saying.set(user.id, left); else saying.delete(user.id); };
    try {
      return await speaker.say(text, { signal: stop.signal, onDone: release });
    } catch (error) {
      if (!error?.started) count(user.id, -1);   // the worker was never given the words: not one of their day's
      if (error?.code === 'busy') throw new HttpError(503, 'busy', 'The voice is busy. Try again in a moment.');
      throw new HttpError(502, 'voice_failed', 'The voice could not say that just now.');
    } finally {
      res.off('close', gone);
    }
  }

  // True when the path is ours (and it has been answered).
  async function route(req, res, pathname) {
    if (pathname !== '/api/say' && pathname !== '/api/say/ready') return false;
    const user = requireUser(req);
    if (req.method !== 'POST') { send(res, 405, { error: 'method_not_allowed' }); return true; }
    requireOrigin(req);
    limit(req, 'say', { daily: false });
    // the voice takes a few seconds to start: a page that is about to need it says so, with no words
    if (pathname === '/api/say/ready') { if (speaker) speaker.warm(); res.writeHead(204, { 'cache-control': 'no-store' }); res.end(); return true; }
    const wav = await sound(req, res, user, await readJson(req, BODY_LIMIT));
    res.writeHead(200, { 'content-type': 'audio/wav', 'content-length': wav.length, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
    res.end(wav);
    return true;
  }
  // whether a page should ask: there is a voice, and it has not just failed to start
  return { route, on: () => Boolean(speaker) && speaker.ok() };
}
