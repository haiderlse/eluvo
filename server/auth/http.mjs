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

// The key failed logins are counted under for one address: an IPv4 address as it is (also when
// written as IPv6, "::ffff:1.2.3.4"), and an IPv6 address by its /64, since one visitor usually
// holds a whole /64. '' for anything that is not an address. Pass the address the server trusts
// (the socket's peer, or what its trusted-proxy rule gives), never a header the visitor chose.
const IPV4 = /^(?:\d{1,3}\.){3}\d{1,3}$/;
const HEXTETS = /^[0-9a-f]{1,4}(?::[0-9a-f]{1,4})*$/;
export function ipGroup(ip) {
  if (typeof ip !== 'string' || ip.length > 64) return '';
  const text = ip.trim().toLowerCase().replace(/%.*$/, '');
  const mapped = /^::ffff:(.+)$/.exec(text);
  const v4 = mapped ? mapped[1] : text;
  if (IPV4.test(v4)) return v4.split('.').every((n) => Number(n) <= 255) ? v4.split('.').map(Number).join('.') : '';
  const halves = text.split('::');
  if (halves.length > 2) return '';
  const [head, tail] = halves.map((half) => (half === '' ? [] : half.split(':')));
  if (![head, tail ?? []].every((part) => part.length === 0 || HEXTETS.test(part.join(':')))) return '';
  const given = head.length + (tail?.length ?? 0);
  if (tail === undefined ? given !== 8 : given > 7) return '';
  const all = tail === undefined ? head : [...head, ...Array(8 - given).fill('0'), ...tail];
  return `${all.slice(0, 4).map((h) => parseInt(h, 16).toString(16)).join(':')}::/64`;
}

// Too many wrong passwords for one email locks that email for a while, wherever the tries come from.
// One address may also only fail so many times in the window, whatever emails it tries.
//
// Both tables are bounded, and keeping them so never means walking them on each call:
// - A locked email is never dropped. To make room, locks that are over go first, then the least
//   recently failed email that is not locked.
// - If the table is full of locked emails, a new email is not tracked: it is held back only by the
//   limit on its address. An email the guard does not know is never refused for that reason alone.
// - The address table drops its least recently used entry when it is over its bound.
export function createLoginGuard({
  maxFails = 5, windowMs = 15 * MINUTE_MS, lockMs = 15 * MINUTE_MS, now = Date.now,
  maxEntries = MAX_GUARDED_EMAILS, maxFailsPerIp = 20, maxIps = MAX_GUARDED_IPS,
} = {}) {
  const open = new Map(); // email -> failure times; not locked; least recently failed first
  const locked = new Map(); // email -> the time its lock ends
  const addresses = new Map(); // address group -> failure times; least recently used first
  let nextLockEnd = Infinity; // no lock ends before this
  let walked = 0; // entries looked at while making room (for tests: it must stay small)

  const recent = (times, t) => times.filter((at) => at > t - windowMs);

  function dropEndedLocks(t) {
    if (t < nextLockEnd) return;
    nextLockEnd = Infinity;
    for (const [email, until] of locked) {
      walked += 1;
      if (until <= t) locked.delete(email);
      else nextLockEnd = Math.min(nextLockEnd, until);
    }
  }
  // Room for one more email, or false when every entry is an active lock.
  function makeRoom(t) {
    if (open.size + locked.size < maxEntries) return true;
    dropEndedLocks(t);
    if (open.size + locked.size < maxEntries) return true;
    if (open.size === 0) return false;
    open.delete(open.keys().next().value);
    return true;
  }

  function ipBlocked(key, t) {
    const times = addresses.get(key);
    return Boolean(times) && recent(times, t).length >= maxFailsPerIp;
  }
  function countIp(key, t) {
    const times = [...recent(addresses.get(key) ?? [], t), t];
    addresses.delete(key); // delete, then set: the map's order follows recent use
    addresses.set(key, times);
    if (addresses.size > maxIps) addresses.delete(addresses.keys().next().value);
  }

  function check(email, { ip } = {}) {
    const t = now();
    const address = ipGroup(ip);
    if (address && ipBlocked(address, t)) return 'locked';
    return locked.get(normalizeEmail(email)) > t ? 'locked' : 'ok';
  }

  function fail(email, { ip } = {}) {
    const t = now();
    const address = ipGroup(ip);
    if (address) {
      if (ipBlocked(address, t)) return; // already refused: it adds nothing more
      countIp(address, t);
    }
    const key = normalizeEmail(email);
    if (!key) return;
    if (locked.has(key)) {
      if (locked.get(key) > t) return;
      locked.delete(key);
    }
    if (!open.has(key) && !makeRoom(t)) return;
    const fails = [...recent(open.get(key) ?? [], t), t];
    open.delete(key);
    if (fails.length < maxFails) {
      open.set(key, fails);
      return;
    }
    locked.set(key, t + lockMs);
    nextLockEnd = Math.min(nextLockEnd, t + lockMs);
  }

  function succeed(email) {
    const key = normalizeEmail(email);
    open.delete(key);
    locked.delete(key);
  }

  return { check, fail, succeed, size: () => open.size + locked.size, ips: () => addresses.size, work: () => walked };
}
