// Request guards for accounts: the sign-in cookie, the same-site check, and the login lockout.
import { normalizeEmail } from './password.mjs';

const COOKIE = 'eluvo_sid';
const MAX_AGE_S = 30 * 24 * 60 * 60;
const MINUTE_MS = 60 * 1000;
const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const MAX_GUARDED_EMAILS = 10_000;
const MAX_GUARDED_IPS = 10_000;

// The Cookie header as a map. The first value of a name wins; a name with no value is skipped.
export function parseCookies(header) {
  const jar = Object.create(null);
  if (typeof header !== 'string') return jar;
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq < 1) continue;
    const name = part.slice(0, eq).trim();
    if (!name || name in jar) continue;
    const raw = part.slice(eq + 1).trim().replace(/^"(.*)"$/, '$1');
    try {
      jar[name] = decodeURIComponent(raw);
    } catch {
      jar[name] = raw;
    }
  }
  return jar;
}

const attributes = (maxAge, secure) => `HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}${secure ? '; Secure' : ''}`;

export function sessionCookie(token, { secure } = {}) {
  return `${COOKIE}=${token}; ${attributes(MAX_AGE_S, secure)}`;
}

export function clearCookie({ secure } = {}) {
  return `${COOKIE}=; ${attributes(0, secure)}`;
}

// True over TLS, or when a proxy on this machine (the tunnel) says the visitor came over https.
export function isHttps(req) {
  if (req?.socket?.encrypted) return true;
  return LOOPBACK.has(req?.socket?.remoteAddress) && req?.headers?.['x-forwarded-proto'] === 'https';
}

// For requests that change something: the browser must say which site sent it, and that site must
// be this one (the Origin's host is the request's Host) or one of the listed origins.
export function originOk(req, allowedOrigins = []) {
  if (SAFE_METHODS.has(String(req?.method ?? '').toUpperCase())) return true;
  const origin = req?.headers?.origin;
  if (typeof origin !== 'string' || !URL.canParse(origin)) return false;
  const url = new URL(origin);
  if (url.origin === 'null') return false;
  const host = req.headers.host;
  if (typeof host === 'string' && host !== '' && url.host === host.toLowerCase()) return true;
  return (allowedOrigins ?? []).some((allowed) => typeof allowed === 'string' && allowed.replace(/\/+$/, '').toLowerCase() === url.origin);
}

// Too many wrong passwords for one email locks that email for a while, wherever the tries come from.
// One address (ip) may also only fail so many times in the window, whatever emails it tries, so it
// cannot fill the table. Both tables are bounded. A locked email, or one with a recent failure, is
// never dropped to make room: while the table is full, an email it has not seen is refused instead.
export function createLoginGuard({
  maxFails = 5, windowMs = 15 * MINUTE_MS, lockMs = 15 * MINUTE_MS, now = Date.now,
  maxEntries = MAX_GUARDED_EMAILS, maxFailsPerIp = 20, maxIps = MAX_GUARDED_IPS,
} = {}) {
  const entries = new Map(); // email -> { fails: number[], lockedUntil: number }, least recently used first
  const addresses = new Map(); // ip -> number[] (failure times), least recently used first

  const recent = (times, t) => times.filter((at) => at > t - windowMs);
  const ipKey = (ip) => (typeof ip === 'string' ? ip.trim() : '');

  // Forget entries that no longer matter: the lock is over and no failure is inside the window.
  // Returns the earliest time at which one of the entries left could be forgotten.
  function prune(t) {
    let earliest = Infinity;
    for (const [email, entry] of entries) {
      const until = Math.max(entry.lockedUntil, (entry.fails.at(-1) ?? -Infinity) + windowMs);
      if (until <= t) entries.delete(email);
      else earliest = Math.min(earliest, until);
    }
    return earliest;
  }
  // True when there is room for an email the table does not hold yet. A full table is only walked
  // again once one of its entries can have aged out, so a flood costs little.
  let nextPruneAt = 0;
  function hasRoom(t) {
    if (entries.size < maxEntries) return true;
    if (t < nextPruneAt) return false;
    nextPruneAt = prune(t);
    return entries.size < maxEntries;
  }

  function ipBlocked(key, t) {
    const times = addresses.get(key);
    return Boolean(times) && recent(times, t).length >= maxFailsPerIp;
  }
  function countIp(key, t) {
    const times = [...recent(addresses.get(key) ?? [], t), t];
    addresses.delete(key); // delete, then set: the map's order follows recent use
    addresses.set(key, times);
    if (addresses.size <= maxIps) return;
    for (const [other, list] of addresses) if (recent(list, t).length === 0) addresses.delete(other);
    // Still too many: forget the least recently used. This table only slows a flood down; the
    // email table above is the one that must never lose a lock.
    for (const other of addresses.keys()) {
      if (addresses.size <= maxIps) break;
      addresses.delete(other);
    }
  }

  function check(email, { ip } = {}) {
    const t = now();
    const address = ipKey(ip);
    if (address && ipBlocked(address, t)) return 'locked';
    const key = normalizeEmail(email);
    if (!key) return 'ok';
    const entry = entries.get(key);
    if (entry) return entry.lockedUntil > t ? 'locked' : 'ok';
    return hasRoom(t) ? 'ok' : 'locked';
  }

  function fail(email, { ip } = {}) {
    const t = now();
    const address = ipKey(ip);
    if (address) {
      if (ipBlocked(address, t)) return; // already refused: it adds nothing more
      countIp(address, t);
    }
    const key = normalizeEmail(email);
    if (!key) return;
    const entry = entries.get(key);
    if (!entry && !hasRoom(t)) return;
    const fails = [...recent(entry?.fails ?? [], t), t];
    entries.delete(key);
    entries.set(key, fails.length >= maxFails ? { fails: [], lockedUntil: t + lockMs } : { fails, lockedUntil: entry?.lockedUntil ?? 0 });
  }

  function succeed(email) {
    entries.delete(normalizeEmail(email));
  }

  return { check, fail, succeed, size: () => entries.size, ips: () => addresses.size };
}
