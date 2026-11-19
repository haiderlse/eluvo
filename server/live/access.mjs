// Who a request comes from, and whether it may use Live. Pure helpers, shared by the HTTP routes and the socket.
import crypto from 'node:crypto';

// The socket's own peer address decides.
export function isLocal(remoteAddress) {
  return remoteAddress === '127.0.0.1' || remoteAddress === '::1' || remoteAddress === '::ffff:127.0.0.1';
}

// Behind a reverse proxy or tunnel every request arrives from loopback but carries one of these headers,
// so a request with any of them is treated as remote.
const PROXY_HEADERS = ['x-forwarded-for', 'cf-connecting-ip', 'forwarded'];
export function isLocalRequest(req) {
  return isLocal(req?.socket?.remoteAddress) && !PROXY_HEADERS.some((h) => req.headers?.[h] !== undefined);
}

// The key a visitor is counted under for rate limits. A forwarding header is trusted only from a loopback
// peer (the tunnel or proxy on this computer), and then only the address the nearest proxy appended (the last
// x-forwarded-for entry, which the visitor cannot choose). Cloudflare's own header is used only when the owner
// says the proxy is a Cloudflare Tunnel (TRUST_PROXY=cloudflare): another proxy would pass a visitor's own
// cf-connecting-ip straight through.
export function clientKey(remoteAddress, headers = {}, trustProxy = 'xff') {
  const own = String(remoteAddress || '');
  if (!isLocal(own)) return own;
  const cf = headers?.['cf-connecting-ip'];
  if (trustProxy === 'cloudflare' && typeof cf === 'string' && cf.trim()) return cf.trim();
  const xff = headers?.['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) return xff.split(',').map((x) => x.trim()).filter(Boolean).pop() || own;
  return own;
}

// Without an access code, Live answers only pages served as this computer: a page on another site whose
// name was pointed at 127.0.0.1 (DNS rebinding) still sends its own name in Host.
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
export function hostIsLocal(host) {
  if (typeof host !== 'string' || !host || /[@/\\?#\s]/.test(host)) return false;
  try {
    return LOCAL_HOSTS.has(new URL('http://' + host).hostname.toLowerCase());
  } catch {
    return false;
  }
}

// Constant-time comparison of a code the visitor sent with the server's access code.
const digest = (s) => crypto.createHash('sha256').update(s, 'utf8').digest();
export function codeMatches(given, expected) {
  if (typeof given !== 'string' || typeof expected !== 'string' || !expected) return false;
  return crypto.timingSafeEqual(digest(given), digest(expected));
}

// The one access-code check, used by every route and the socket. check(key, supplied) gives:
//   'ok'      no code is set, or the code is right (never counted);
//   'none'    no code was sent (never counted: ordinary visitors ask for /api/health all the time);
//   'limited' this visitor's window or the process-wide cap is full: refused before comparing;
//   'wrong'   a wrong code, counted against this visitor and against everyone.
// The process-wide cap holds whatever address a guesser claims; while it is full, right codes wait too.
export function createCodeGate({ accessCode, perKey = 10, cap = 30, windowMs = 5 * 60 * 1000, now = Date.now }) {
  const perVisitor = new Map(); // key -> failure times
  let all = []; // every failure time, for the cap
  const fresh = (list, t) => list.filter((x) => t - x < windowMs);

  function check(key, supplied) {
    if (!accessCode) return 'ok';
    if (typeof supplied !== 'string' || !supplied) return 'none';
    const t = now();
    all = fresh(all, t);
    if (perVisitor.size > 1000) for (const [k, list] of perVisitor) if (!fresh(list, t).length) perVisitor.delete(k);
    const mine = fresh(perVisitor.get(key) || [], t);
    if (mine.length >= perKey || all.length >= cap) return 'limited';
    if (codeMatches(supplied, accessCode)) return 'ok';
    perVisitor.set(key, [...mine, t]);
    all = [...all, t];
    return 'wrong';
  }

  return { check, failures: () => fresh(all, now()).length };
}
