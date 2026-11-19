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
// peer (the tunnel or proxy on this computer): Cloudflare's own header first, else the address the nearest
// proxy appended (the last x-forwarded-for entry, which the visitor cannot choose).
export function clientKey(remoteAddress, headers = {}) {
  const own = String(remoteAddress || '');
  if (!isLocal(own)) return own;
  const cf = headers?.['cf-connecting-ip'];
  if (typeof cf === 'string' && cf.trim()) return cf.trim();
  const xff = headers?.['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) return xff.split(',').map((s) => s.trim()).filter(Boolean).pop() || own;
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
