// The browser reaches the avatar service only through these handlers, so its token stays on the server.
// Only video sessions this process created can be offered to or claimed by a socket. Each remembers its avatar, so the
// socket that claims it can be held to the same persona.
import { withPublicCandidate } from './turn.mjs';
import { AvatarError } from './avatar.mjs';
import { isPersona } from './brain.mjs';

const SESSION_TTL_MS = 60 * 1000; // a video session must be claimed by a socket within this long
const HEALTH_TTL_MS = 10_000;
const LIST_TTL_MS = 10_000; // how long the avatar service's list of avatars is trusted
const AVATAR_ID = /^[a-z0-9][a-z0-9_-]{0,63}$/; // the avatar service's own id rule
const BUSY_MESSAGE = 'Kim is with someone right now. Try again in a few minutes.';
const AUTH_MESSAGE = "Kim's video service refused the server's key.";
const AUTH_LOG = '[live] the avatar service rejected AVATAR_API_TOKEN. If the containers were started by an earlier --live run, restart them or set AVATAR_API_TOKEN in server/.env.';

// defaultAvatar: the persona of a session asked for with no avatar, when the service does not say which it used.
export function createProxy({ avatar, iceServersEnv, relay, publicAddress, HttpError, requireAccess, limit, readJson, sessionTtlMs = SESSION_TTL_MS, log = console.error, defaultAvatar = 'kim' }) {
  const sessions = new Map(); // id -> { claimed, timer, avatar }
  let health = { at: 0, value: false };
  let listing = { at: 0, value: null };

  function iceServers(upstream) {
    try {
      const own = JSON.parse(iceServersEnv || 'null');
      if (Array.isArray(own) && own.length) return own;
    } catch { /* fall back to what the avatar service says */ }
    return Array.isArray(upstream) ? upstream : [];
  }

  function remember(id, avatarId) {
    const timer = setTimeout(() => {
      const entry = sessions.get(id);
      if (entry && !entry.claimed) {
        sessions.delete(id);
        avatar.close(id).catch(() => {});
      }
    }, sessionTtlMs);
    timer.unref();
    sessions.set(id, { claimed: false, timer, avatar: avatarId });
  }

  // The avatar a video session was made for (undefined for one this process did not make).
  function avatarOf(id) {
    return sessions.get(id)?.avatar;
  }

  // The avatar service's avatars, cached for a few seconds; an error is the caller's to handle.
  async function listed() {
    if (!listing.value || Date.now() - listing.at > LIST_TTL_MS) listing = { at: Date.now(), value: await avatar.listAvatars() };
    return listing.value;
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

  function failure(err, { creating = false } = {}) {
    if (!(err instanceof AvatarError)) throw err;
    if (err.status === 401 || err.status === 403) {
      log(AUTH_LOG); // the owner's problem, not the visitor's: never ask the visitor for an access code
      throw new HttpError(502, 'avatar_auth', AUTH_MESSAGE);
    }
    if (creating && (err.code === 'too_many_sessions' || err.code === 'busy')) throw new HttpError(409, 'busy', BUSY_MESSAGE);
    throw new HttpError(err.status >= 400 ? err.status : 502, err.code, err.message);
  }

  // The page ends a call before its socket claimed the session: close it now, not at the TTL.
  function forget(id) {
    const entry = sessions.get(id);
    if (!entry || entry.claimed) throw new HttpError(404, 'not_found', 'That video session is not known.');
    clearTimeout(entry.timer);
    sessions.delete(id);
    avatar.close(id).catch(() => {});
    return { closed: true };
  }

  function sessionId(raw) {
    try { return decodeURIComponent(raw); } catch { throw new HttpError(404, 'not_found'); }
  }

  async function route(req, pathname) {
    requireAccess(req);
    limit(req, 'live');
    if (req.method === 'DELETE') {
      const raw = /^\/avatar\/sessions\/([^/]+)$/.exec(pathname)?.[1];
      if (!raw) throw new HttpError(404, 'not_found');
      return forget(sessionId(raw));
    }
    if (pathname === '/avatar/sessions') {
      const body = await readJson(req, 2000);
      const want = body && typeof body === 'object' && !Array.isArray(body) ? body.avatar : undefined;
      if (want !== undefined) {   // a chosen avatar must be a guide with rules here, and one the service has
        if (typeof want !== 'string' || !AVATAR_ID.test(want) || !isPersona(want)) throw new HttpError(400, 'bad_request', 'That avatar is not known.');
        let list;
        try { list = await listed(); } catch (err) { failure(err); }
        if (!list.some((a) => a.id === want)) throw new HttpError(400, 'bad_request', 'That avatar is not known.');
      }
      let made;
      try { made = await avatar.createSession(want); } catch (err) { failure(err, { creating: true }); }
      if (typeof made.session_id !== 'string' || !made.session_id) throw new HttpError(502, 'bad_response', 'The video service sent an unreadable response.');
      remember(made.session_id, want ?? (typeof made.avatar === 'string' && AVATAR_ID.test(made.avatar) ? made.avatar : defaultAvatar));
      // a relay's addresses for this call, when there is a relay and it answers (server/live/turn.mjs)
      let relayed = null;
      if (relay) { try { relayed = await relay(); } catch { relayed = null; } }
      return { session_id: made.session_id, ice_servers: Array.isArray(relayed) && relayed.length ? relayed : iceServers(made.ice_servers) };
    }
    const raw = /^\/avatar\/sessions\/([^/]+)\/offer$/.exec(pathname)?.[1];
    if (!raw) throw new HttpError(404, 'not_found');
    const id = sessionId(raw);
    if (!sessions.has(id)) throw new HttpError(404, 'not_found', 'That video session is not known.');
    const body = await readJson(req, 100_000);
    if (body.type !== 'offer' || typeof body.sdp !== 'string' || !body.sdp) throw new HttpError(400, 'bad_request', 'The offer needs a type and an sdp.');
    let answer;
    try { answer = await avatar.offer(id, body.sdp); } catch (err) { failure(err); }
    // through a relay she is heard only from an address the browser has been told of: this computer's, as the world
    // sees it, is added to her answer (server/live/turn.mjs)
    let mine = null;
    if (publicAddress) { try { mine = await publicAddress(); } catch { mine = null; } }
    return { type: answer.type, sdp: mine ? withPublicCandidate(answer.sdp, mine) : answer.sdp };
  }

  async function healthy() {
    if (Date.now() - health.at > HEALTH_TTL_MS) health = { at: Date.now(), value: await avatar.health() };
    return health.value;
  }

  // For the page: the avatars the service has (none when it cannot be asked), as { id, name, image }.
  async function avatars() {
    try {
      return (await listed()).map((a) => ({ id: a.id, name: typeof a.name === 'string' ? a.name : a.id, image: typeof a.image === 'string' ? a.image : '' }));
    } catch {
      return [];
    }
  }

  return { route, claimSession, releaseSession, healthy, avatarOf, avatars };
}
