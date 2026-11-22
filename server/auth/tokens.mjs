// Sign-in tokens. The browser holds the token; the database holds only its SHA-256 hash, so a copy
// of the database does not sign anyone in.
import crypto from 'node:crypto';

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const MAX_TOKEN_CHARS = 128;

const hashOf = (token) => crypto.createHash('sha256').update(token).digest('hex');
// The form a token is stored and looked up in.
export const hashToken = hashOf;

export function newToken() {
  const token = crypto.randomBytes(32).toString('base64url');
  return { token, hash: hashOf(token) };
}

export function createSessions(store, { now = Date.now, ttlMs = 30 * DAY_MS } = {}) {
  const iso = (ms) => new Date(ms).toISOString();
  const usable = (token) => typeof token === 'string' && token.length > 0 && token.length <= MAX_TOKEN_CHARS;

  function start(userId) {
    const { token, hash } = newToken();
    store.addToken({ userId, hash, kind: 'session', expiresAt: iso(now() + ttlMs) });
    return token;
  }

  // The signed-in user for this token, or null. Idle for the whole lifetime: the token is deleted.
  function userFor(token) {
    if (!usable(token)) return null;
    const hash = hashOf(token);
    const row = store.tokenByHash(hash);
    if (!row || row.kind !== 'session') return null;
    const left = Date.parse(row.expiresAt) - now();
    if (!(left > 0)) {
      store.deleteToken(hash);
      return null;
    }
    // Each use pushes the expiry out, but the row is rewritten at most once an hour.
    if (left < ttlMs - HOUR_MS) store.extendToken(hash, iso(now() + ttlMs));
    return store.userById(row.userId);
  }

  function end(token) {
    if (usable(token)) store.deleteToken(hashOf(token));
  }

  return { start, userFor, end };
}
