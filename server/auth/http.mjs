// Request guards for accounts: the sign-in cookie, the same-site check, and the per-address login limit.
import { hostIsLocal } from '../live/access.mjs';

const COOKIE = 'eluvo_sid';
const MAX_AGE_S = 30 * 24 * 60 * 60;
const MINUTE_MS = 60 * 1000;
const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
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
// Over https the cookie carries the __Host- prefix: a browser only accepts that name from this exact
// host, over https, with Path=/ and no Domain, so another site on a sibling name cannot plant one.
const cookieName = (secure) => (secure ? `__Host-${COOKIE}` : COOKIE);

export function sessionCookie(token, { secure } = {}) {
  return `${cookieName(secure)}=${token}; ${attributes(MAX_AGE_S, secure)}`;
}

export function clearCookie({ secure } = {}) {
  return `${cookieName(secure)}=; ${attributes(0, secure)}`;
}

// True over TLS, or when a proxy on this machine (the tunnel) says the visitor came over https.
export function isHttps(req) {
  if (req?.socket?.encrypted) return true;
  return LOOPBACK.has(req?.socket?.remoteAddress) && req?.headers?.['x-forwarded-proto'] === 'https';
}

// The sign-in token a request carries: over https only the __Host- cookie is read, otherwise only
// the plain one. undefined when there is none.
export function sessionTokenOf(req) {
  return parseCookies(req?.headers?.cookie)[cookieName(isHttps(req))];
}

// The names this site is reached by, from PUBLIC_HOST: "quest.example.com", or several with commas.
// A scheme and one trailing slash are dropped ("https://quest.example.com/"); anything else that is
// not a plain host name (with an optional port) throws, so a typing mistake is seen at start-up.
const HOST_NAME = /^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?(?::\d{1,5})?$/;
export function parsePublicHosts(text) {
  const hosts = [];
  for (const part of String(text ?? '').split(',')) {
    const raw = part.trim().toLowerCase();
    if (raw === '') continue;
    const host = raw.replace(/^https?:\/\//, '').replace(/\/$/, '');
    if (!HOST_NAME.test(host)) throw new Error('PUBLIC_HOST must be the site\'s name, such as quest.example.com (several names: separate them with commas).');
    if (!hosts.includes(host)) hosts.push(host);
  }
  return hosts;
}

// True when the browser says the request was sent by a page of this site: the Origin's host is the
// request's Host, AND that name is this computer (localhost) or a configured public name. Origin and
// Host agreeing is not enough on its own: another site's name pointed at this server (DNS rebinding)
// sends its own name in both. A request that came over https (isHttps) must also come from an https
// page. Any method; a missing Origin is refused.
export function sameSite(req, { publicHosts = [] } = {}) {
  const origin = req?.headers?.origin;
  if (typeof origin !== 'string' || !URL.canParse(origin)) return false;
  const url = new URL(origin);
  if (url.origin === 'null') return false;
  const host = req.headers.host;
  if (typeof host !== 'string' || host === '' || url.host !== host.toLowerCase()) return false;
  if (isHttps(req) && url.protocol !== 'https:') return false; // the same name over plain http is another origin
  return hostIsLocal(host) || (publicHosts ?? []).includes(url.host);
}

// For requests that change something: the browser must say which site sent it, and that site must
// be this one (sameSite) or one of the listed origins.
export function originOk(req, allowedOrigins = [], opts = {}) {
  if (SAFE_METHODS.has(String(req?.method ?? '').toUpperCase())) return true;
  if (sameSite(req, opts)) return true;
  const origin = req?.headers?.origin;
  if (typeof origin !== 'string' || !URL.canParse(origin)) return false;
  const url = new URL(origin);
  if (url.origin === 'null') return false;
  return (allowedOrigins ?? []).some((allowed) => typeof allowed === 'string' && allowed.replace(/\/+$/, '').toLowerCase() === url.origin);
}

// The key failed logins are counted under for one address: an IPv4 address as it is (also when
// written as IPv6, "::ffff:1.2.3.4" or "::ffff:cb00:7109", or with a port), and an IPv6 address
// by its /48, since one visitor can hold a whole /48 (65,536 /64s) and walk through it. Text that is not an address is still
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
  return `${groups.slice(0, 3).map((g) => g.toString(16)).join(':')}::/48`;
}

// One address may only fail so many logins in the window, whatever emails it tries. This is the
// only thing that slows a flood down; the lock on an account lives with the account, in the
// database (store.recordLoginFailure). The table is hard-bounded: when it is over its bound the
// least recently used address goes, in one step, and it is never walked.
export function createAddressGuard({ maxFails = 20, windowMs = 15 * MINUTE_MS, maxEntries = MAX_GUARDED_IPS, now = Date.now } = {}) {
  const addresses = new Map(); // address group -> failure times inside the window; least recently used first

  const recent = (key, t) => (addresses.get(key) ?? []).filter((at) => at > t - windowMs);

  function blocked(ip) {
    const key = ipGroup(ip);
    return key !== '' && recent(key, now()).length >= maxFails;
  }

  function fail(ip) {
    const key = ipGroup(ip);
    if (key === '') return;
    const t = now();
    const times = recent(key, t);
    if (times.length >= maxFails) return; // already blocked: it adds nothing, and the block is not extended
    addresses.delete(key); // delete, then set: the map's order follows recent use
    addresses.set(key, [...times, t]);
    if (addresses.size > maxEntries) addresses.delete(addresses.keys().next().value);
  }

  return { blocked, fail, size: () => addresses.size };
}
