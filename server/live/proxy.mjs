// The browser reaches the avatar service only through these handlers, so its token stays on the server.
// Only video sessions this process created can be offered to or claimed by a socket.
import { AvatarError } from './avatar.mjs';

const SESSION_TTL_MS = 10 * 60 * 1000; // a video session must be claimed by a socket within this long
const HEALTH_TTL_MS = 10_000;

export function createProxy({ avatar, iceServersEnv, HttpError, requireAccess, limit, readJson }) {
  const sessions = new Map(); // id -> { claimed, timer }
  let health = { at: 0, value: false };

  function iceServers(upstream) {
    try {
      const own = JSON.parse(iceServersEnv || 'null');
      if (Array.isArray(own) && own.length) return own;
    } catch { /* fall back to what the avatar service says */ }
    return Array.isArray(upstream) ? upstream : [];
  }

  function remember(id) {
    const timer = setTimeout(() => {
      const entry = sessions.get(id);
      if (entry && !entry.claimed) {
        sessions.delete(id);
        avatar.close(id).catch(() => {});
      }
    }, SESSION_TTL_MS);
    timer.unref();
    sessions.set(id, { claimed: false, timer });
  }

  function claimSession(id) {
    const entry = sessions.get(id);
    if (!entry || entry.claimed) return false;
    entry.claimed = true;
    clearTimeout(entry.timer);
    return true;
  }

  function releaseSession(id) {
    const entry = sessions.get(id);
    if (entry) clearTimeout(entry.timer);
    sessions.delete(id);
  }

  function failure(err) {
    if (err instanceof AvatarError) throw new HttpError(err.status >= 400 ? err.status : 502, err.code, err.message);
    throw err;
  }

  async function route(req, pathname) {
    requireAccess(req);
    limit(req, 'live');
    if (pathname === '/avatar/sessions') {
      let made;
      try { made = await avatar.createSession(); } catch (err) { failure(err); }
      if (typeof made.session_id !== 'string' || !made.session_id) throw new HttpError(502, 'bad_response', 'The video service sent an unreadable response.');
      remember(made.session_id);
      return { session_id: made.session_id, ice_servers: iceServers(made.ice_servers) };
    }
    const raw = /^\/avatar\/sessions\/([^/]+)\/offer$/.exec(pathname)?.[1];
    if (!raw) throw new HttpError(404, 'not_found');
    let id;
    try { id = decodeURIComponent(raw); } catch { throw new HttpError(404, 'not_found'); }
    if (!sessions.has(id)) throw new HttpError(404, 'not_found', 'That video session is not known.');
    const body = await readJson(req, 100_000);
    if (body.type !== 'offer' || typeof body.sdp !== 'string' || !body.sdp) throw new HttpError(400, 'bad_request', 'The offer needs a type and an sdp.');
    let answer;
    try { answer = await avatar.offer(id, body.sdp); } catch (err) { failure(err); }
    return { type: answer.type, sdp: answer.sdp };
  }

  async function healthy() {
    if (Date.now() - health.at > HEALTH_TTL_MS) health = { at: Date.now(), value: await avatar.health() };
    return health.value;
  }

  return { route, claimSession, releaseSession, healthy };
}
