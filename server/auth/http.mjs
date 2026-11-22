// Request guards for accounts: the sign-in cookie, the same-site check, and the login lockout.
import { normalizeEmail } from './password.mjs';

const COOKIE = 'eluvo_sid';
const MAX_AGE_S = 30 * 24 * 60 * 60;
const MINUTE_MS = 60 * 1000;
const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const MAX_GUARDED_EMAILS = 10_000;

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
export function createLoginGuard({ maxFails = 5, windowMs = 15 * MINUTE_MS, lockMs = 15 * MINUTE_MS, now = Date.now } = {}) {
  const entries = new Map(); // email -> { fails: number[], lockedUntil: number }

  function prune() {
    const t = now();
    for (const [email, entry] of entries) {
      if (entry.lockedUntil <= t && entry.fails.every((at) => at <= t - windowMs)) entries.delete(email);
    }
    // Still too many (a flood of made-up emails): forget the oldest.
    for (const email of entries.keys()) {
      if (entries.size <= MAX_GUARDED_EMAILS) break;
      entries.delete(email);
    }
  }

  function check(email) {
    const entry = entries.get(normalizeEmail(email));
    return entry && entry.lockedUntil > now() ? 'locked' : 'ok';
  }

  function fail(email) {
    const key = normalizeEmail(email);
    if (!key) return;
    const t = now();
    const entry = entries.get(key) ?? { fails: [], lockedUntil: 0 };
    const fails = [...entry.fails.filter((at) => at > t - windowMs), t];
    entries.set(key, fails.length >= maxFails ? { fails: [], lockedUntil: t + lockMs } : { fails, lockedUntil: entry.lockedUntil });
    if (entries.size > MAX_GUARDED_EMAILS) prune();
  }

  function succeed(email) {
    entries.delete(normalizeEmail(email));
  }

  return { check, fail, succeed, size: () => entries.size };
}
