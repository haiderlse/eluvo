// Request guards for accounts: the sign-in cookie, the same-site check, and the login lockout.
import crypto from 'node:crypto';
import { normalizeEmail } from './password.mjs';

const COOKIE = 'eluvo_sid';
const MAX_AGE_S = 30 * 24 * 60 * 60;
const MINUTE_MS = 60 * 1000;
const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const MAX_GUARDED_EMAILS = 10_000;
const MAX_GUARDED_IPS = 10_000;
const OVERFLOW_BUCKETS = 65_536;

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
// written as IPv6, "::ffff:1.2.3.4" or "::ffff:cb00:7109", or with a port), and an IPv6 address
// by its /64, since one visitor usually holds a whole /64. Text that is not an address is still
// counted, under 'raw:' and the text itself. '' only for nothing at all. Pass the address the server
// trusts (the socket's peer, or what its trusted-proxy rule gives), never a header the visitor chose.
const IPV4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;
const HEXTET = /^[0-9a-f]{1,4}$/;
const RAW_MAX = 64;

function ipv4(text) {
  const m = IPV4.exec(text);
  if (!m) return null;
  const parts = m.slice(1).map(Number);
  return parts.every((n) => n <= 255) ? parts.join('.') : null;
}
// The eight groups of an IPv6 address as numbers, or null.
function ipv6Groups(text) {
  let rest = text;
  const tail4 = /^(.*:)(\d{1,3}(?:\.\d{1,3}){3})$/.exec(rest); // "::ffff:1.2.3.4"
  if (tail4) {
    const v4 = ipv4(tail4[2]);
    if (!v4) return null;
    const [a, b, c, d] = v4.split('.').map(Number);
    rest = `${tail4[1]}${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`;
  }
  const halves = rest.split('::');
  if (halves.length > 2) return null;
  const [head, tail] = halves.map((half) => (half === '' ? [] : half.split(':')));
  const given = [...head, ...(tail ?? [])];
  if (!given.every((g) => HEXTET.test(g))) return null;
  if (tail === undefined ? given.length !== 8 : given.length > 7) return null;
  const all = tail === undefined ? head : [...head, ...Array(8 - given.length).fill('0'), ...tail];
  return all.map((g) => parseInt(g, 16));
}
export function ipGroup(ip) {
  if (typeof ip !== 'string') return '';
  const raw = ip.trim().toLowerCase();
  if (raw === '') return '';
  const fallback = `raw:${raw.slice(0, RAW_MAX)}`;
  if (raw.length > RAW_MAX) return fallback;
  let text = raw.replace(/%[^\]]*/, ''); // an IPv6 zone ("%eth0")
  const bracketed = /^\[([^\]]+)\](?::\d{1,5})?$/.exec(text); // "[2001:db8::1]:443"
  if (bracketed) text = bracketed[1];
  else if (/^[\d.]+:\d{1,5}$/.test(text)) text = text.slice(0, text.lastIndexOf(':')); // "1.2.3.4:5678"
  const v4 = ipv4(text);
  if (v4) return v4;
  const groups = ipv6Groups(text);
  if (!groups) return fallback;
  const mapped = groups.slice(0, 5).every((g) => g === 0) && groups[5] === 0xffff; // an IPv4 address inside IPv6
  if (mapped) return `${groups[6] >> 8}.${groups[6] & 255}.${groups[7] >> 8}.${groups[7] & 255}`;
  return `${groups.slice(0, 4).map((g) => g.toString(16)).join(':')}::/64`;
}

// Too many wrong passwords for one email locks that email for a while, wherever the tries come from.
// One address may also only fail so many times in the window, whatever emails it tries.
//
// Everything here is bounded in memory, and none of it is walked on each call:
// - The email table holds exact counts. An entry is only ever dropped when it no longer matters:
//   its lock is over, or its last failure is outside the window. A locked email, or one with a
//   failure inside the window, is never dropped, so walking other emails through the table cannot
//   reset a count.
// - When there is no room for an email, its failures are counted in a fixed table of buckets, by a
//   hash of the email that is salted per process. Such an email is still locked after maxFails
//   failures in a window (emails that share a bucket share the count, so it can lock sooner, never
//   later). The guard never stops counting, and never answers 'locked' for everyone at once.
// - The address table drops its least recently used entry when it is over its bound.
export function createLoginGuard({
  maxFails = 5, windowMs = 15 * MINUTE_MS, lockMs = 15 * MINUTE_MS, now = Date.now,
  maxEntries = MAX_GUARDED_EMAILS, maxFailsPerIp = 20, maxIps = MAX_GUARDED_IPS, buckets = OVERFLOW_BUCKETS,
} = {}) {
  const open = new Map(); // email -> failure times; not locked; least recently failed first
  const locked = new Map(); // email -> the time its lock ends
  const addresses = new Map(); // address group -> failure times; least recently used first
  const overflowCount = new Uint32Array(buckets); // failures of emails there was no room for
  const overflowStart = new Float64Array(buckets).fill(-Infinity); // when each bucket's window began
  const salt = crypto.randomBytes(16);
  let nextLockEnd = Infinity; // no lock ends before this
  let walked = 0; // entries looked at while making room (for tests: it must stay small)

  const recent = (times, t) => times.filter((at) => at > t - windowMs);
  const bucketOf = (key) => crypto.createHash('sha256').update(salt).update(key).digest().readUInt32BE(0) % buckets;
  const overflowFails = (key, t) => {
    const b = bucketOf(key);
    return t - overflowStart[b] < windowMs ? overflowCount[b] : 0;
  };
  function countOverflow(key, t) {
    const b = bucketOf(key);
    if (!(t - overflowStart[b] < windowMs)) {
      overflowStart[b] = t;
      overflowCount[b] = 0;
    }
    if (overflowCount[b] < 0xffffffff) overflowCount[b] += 1;
  }

  function dropEndedLocks(t) {
    if (t < nextLockEnd) return;
    nextLockEnd = Infinity;
    for (const [email, until] of locked) {
      walked += 1;
      if (until <= t) locked.delete(email);
      else nextLockEnd = Math.min(nextLockEnd, until);
    }
  }
  // Room for one more email, or false. Only entries that no longer matter are dropped for it.
  function makeRoom(t) {
    if (open.size + locked.size < maxEntries) return true;
    dropEndedLocks(t);
    if (open.size + locked.size < maxEntries) return true;
    const oldest = open.entries().next().value; // the least recently failed: the only one that can have aged out
    if (!oldest || oldest[1].at(-1) > t - windowMs) return false;
    open.delete(oldest[0]);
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
    const key = normalizeEmail(email);
    if (!key) return 'ok';
    if (locked.has(key)) return locked.get(key) > t ? 'locked' : 'ok';
    if (open.has(key)) return 'ok';
    return overflowFails(key, t) >= maxFails ? 'locked' : 'ok';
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
    if (!open.has(key) && !makeRoom(t)) {
      countOverflow(key, t);
      return;
    }
    const fails = [...recent(open.get(key) ?? [], t), t];
    open.delete(key);
    // Failures counted while there was no room for this email still count.
    if (fails.length + overflowFails(key, t) < maxFails) {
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
