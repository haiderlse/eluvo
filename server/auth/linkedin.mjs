// Sign in with LinkedIn (OpenID Connect, the authorisation-code flow).
//   - state and nonce are made here for each sign-in and tied to the browser that began it: the
//     state is also in an HttpOnly cookie, and a callback must bring both. A state works once.
//   - PKCE is sent only with LINKEDIN_PKCE=1 (LinkedIn does not document it for this flow); without
//     it the protections are state, nonce, the client secret and the exact redirect address.
//   - The ID token is verified: RS256 signature against LinkedIn's published keys (cached), issuer,
//     audience, expiry, nonce. Only an email LinkedIn says is verified is used.
//   - The picture, the surname and LinkedIn's own id for the person are never read or kept.
//   - The owner account can never be made or entered this way.
//   - Every request to LinkedIn goes through the one small client below, with a time limit.
// Nothing here logs an email, a code, a token or the secret.
import crypto from 'node:crypto';
import { normalizeEmail, emailOk } from './password.mjs';
import { parseCookies, isHttps } from './http.mjs';
import { validateField } from '../profile/validate.mjs';

const HOME = '/quest.html';
const FAILED = '/account/index.html#error=linkedin';
const SIGNUP = '/account/signup.html#li=';
const STATE_COOKIE = 'eluvo_li_state';
const PENDING_COOKIE = 'eluvo_li_pending';
const STATE_TTL_MS = 10 * 60 * 1000;
const PENDING_TTL_MS = 15 * 60 * 1000;
const MAX_HELD = 1000; // sign-ins begun, and sign-ups waiting, at once; the oldest goes first
const TIMEOUT_MS = 8000;
const MAX_REPLY_BYTES = 100_000;
const MAX_TOKEN_CHARS = 8000;
const JWKS_TTL_MS = 60 * 60 * 1000;
const JWKS_REFETCH_MS = 60 * 1000;
const CLOCK_SKEW_S = 60;
const RANDOM = /^[A-Za-z0-9_-]{43}$/;

const fail = (code) => Object.assign(new Error(code), { code });
const random = () => crypto.randomBytes(32).toString('base64url');
const sameText = (a, b) => typeof a === 'string' && typeof b === 'string' && a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
const isLoopback = (hostname) => hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]';

// The settings, or null when sign-in with LinkedIn is off (any of the three main ones missing).
// Throws, with words for the owner, when one is there but wrong.
export function linkedinSettings(env) {
  const clientId = String(env?.LINKEDIN_CLIENT_ID ?? '').trim();
  const clientSecret = String(env?.LINKEDIN_CLIENT_SECRET ?? '').trim();
  const publicUrl = String(env?.PUBLIC_URL ?? '').trim();
  if (!clientId || !clientSecret || !publicUrl) return null;
  const site = URL.canParse(publicUrl) ? new URL(publicUrl) : null;
  if (!site || (site.protocol !== 'https:' && !(site.protocol === 'http:' && isLoopback(site.hostname))) || site.pathname !== '/' || site.search || site.hash || site.username) {
    throw new Error('PUBLIC_URL must be the address of this site and nothing more, such as https://quest.example.com (http only for localhost).');
  }
  const base = String(env.LINKEDIN_BASE_URL ?? '').trim() || 'https://www.linkedin.com';
  const at = URL.canParse(base) ? new URL(base) : null;
  if (!at || (at.protocol !== 'https:' && !(at.protocol === 'http:' && isLoopback(at.hostname))) || at.pathname !== '/' || at.search || at.hash) {
    throw new Error('LINKEDIN_BASE_URL must be https (leave it out to use LinkedIn itself).');
  }
  const ms = (name, def) => (/^\d{1,7}$/.test(String(env[name] ?? '')) && Number(env[name]) > 0 ? Number(env[name]) : def);
  return {
    clientId, clientSecret, publicUrl: site.origin, redirectUri: `${site.origin}/api/auth/linkedin/callback`, baseUrl: at.origin, issuer: `${at.origin}/oauth`,
    pkce: env.LINKEDIN_PKCE === '1', timeoutMs: ms('LINKEDIN_TIMEOUT_MS', TIMEOUT_MS), stateTtlMs: ms('LINKEDIN_STATE_TTL_MS', STATE_TTL_MS),
  };
}

// Where to go after signing in: only a path on this site. Anything else gives the quest page.
// (The same rule as the page's own account.js nextUrl.)
export function safeNext(next) {
  if (typeof next !== 'string' || next.length < 2 || next.length > 300) return HOME;
  if (next[0] !== '/' || next[1] === '/' || /[\\\u0000-\u001f\u007f]/.test(next)) return HOME;
  try {
    const base = 'https://site.invalid';
    const url = new URL(next, base);
    if (url.origin !== base) return HOME;
    const clean = url.pathname + url.search + url.hash;
    return clean.length < 2 || clean[1] === '/' || /[\\\u0000-\u001f\u007f]/.test(clean) ? HOME : clean;
  } catch {
    return HOME;
  }
}

// The one client that talks to LinkedIn: a time limit, no redirects followed, a cap on what is read,
// and errors that carry a code only (never the secret, the code or the reply).
export function createLinkedInClient({ baseUrl, fetch: doFetch = globalThis.fetch, timeoutMs = TIMEOUT_MS }) {
  async function ask(pathname, init) {
    let text;
    try {
      const reply = await doFetch(`${baseUrl}${pathname}`, { ...init, redirect: 'error', signal: AbortSignal.timeout(timeoutMs) });
      if (!reply.ok) throw fail('linkedin_failed');
      if (Number(reply.headers.get('content-length')) > MAX_REPLY_BYTES) throw fail('linkedin_failed');
      text = await reply.text();
    } catch {
      throw fail('linkedin_failed');
    }
    if (text.length > MAX_REPLY_BYTES) throw fail('linkedin_failed');
    try {
      const data = JSON.parse(text);
      if (data === null || typeof data !== 'object' || Array.isArray(data)) throw fail('linkedin_failed');
      return data;
    } catch {
      throw fail('linkedin_failed');
    }
  }
  return {
    // The code is exchanged for the ID token, straight from LinkedIn. Gives back the token text.
    async token({ code, redirectUri, clientId, clientSecret, codeVerifier }) {
      const form = new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: redirectUri, client_id: clientId, client_secret: clientSecret });
      if (codeVerifier) form.set('code_verifier', codeVerifier);
      const data = await ask('/oauth/v2/accessToken', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' }, body: form.toString() });
      if (typeof data.id_token !== 'string' || data.id_token.length > MAX_TOKEN_CHARS) throw fail('linkedin_failed');
      return data.id_token;
    },
    jwks: () => ask('/oauth/openid/jwks', { method: 'GET', headers: { accept: 'application/json' } }),
  };
}

// LinkedIn's signing keys, kept for an hour. A key name that is not in the list fetches it again,
// but at most once a minute, so made-up names cannot be used to hammer LinkedIn.
export function createJwks({ load, now = Date.now, ttlMs = JWKS_TTL_MS, refetchMs = JWKS_REFETCH_MS }) {
  let keys = new Map();
  let loadedAt = -Infinity;
  let loading = null;
  async function refresh() {
    loading ??= (async () => {
      try {
        const data = await load();
        const next = new Map();
        for (const jwk of Array.isArray(data?.keys) ? data.keys.slice(0, 20) : []) {
          if (jwk?.kty !== 'RSA' || typeof jwk.kid !== 'string' || (jwk.use !== undefined && jwk.use !== 'sig') || (jwk.alg !== undefined && jwk.alg !== 'RS256')) continue;
          try {
            next.set(jwk.kid, crypto.createPublicKey({ key: { kty: 'RSA', n: jwk.n, e: jwk.e }, format: 'jwk' }));
          } catch {
            // not a key
          }
        }
        keys = next;
      } finally {
        loadedAt = now();
        loading = null;
      }
    })();
    return loading;
  }
  return {
    async keyFor(kid) {
      const age = now() - loadedAt;
      if (age > ttlMs || (!keys.has(kid) && age > refetchMs)) await refresh();
      return keys.get(kid) ?? null;
    },
  };
}

const part = (text) => JSON.parse(Buffer.from(text, 'base64url').toString('utf8'));

// The claims of an ID token, once everything about it has been checked. Throws bad_token otherwise.
export async function verifyIdToken(token, { keyFor, issuer, audience, nonce, now = Date.now }) {
  const bad = () => fail('bad_token');
  if (typeof token !== 'string' || token.length > MAX_TOKEN_CHARS) throw bad();
  const pieces = token.split('.');
  if (pieces.length !== 3 || pieces.some((p) => !/^[A-Za-z0-9_-]+$/.test(p))) throw bad();
  let header;
  let claims;
  try {
    header = part(pieces[0]);
    claims = part(pieces[1]);
  } catch {
    throw bad();
  }
  if (header?.alg !== 'RS256' || typeof header.kid !== 'string' || header.kid.length > 200 || claims === null || typeof claims !== 'object') throw bad();
  let key;
  try {
    key = await keyFor(header.kid);
  } catch {
    throw bad();
  }
  if (!key || !crypto.verify('RSA-SHA256', Buffer.from(`${pieces[0]}.${pieces[1]}`), key, Buffer.from(pieces[2], 'base64url'))) throw bad();
  const seconds = now() / 1000;
  if (claims.iss !== issuer) throw bad();
  const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!audiences.includes(audience) || (audiences.length > 1 && claims.azp !== audience)) throw bad();
  if (typeof claims.exp !== 'number' || !(claims.exp > seconds - CLOCK_SKEW_S)) throw bad();
  if (claims.iat !== undefined && (typeof claims.iat !== 'number' || claims.iat > seconds + CLOCK_SKEW_S)) throw bad();
  if (!sameText(claims.nonce, nonce)) throw bad();
  return claims;
}

// A small store with a time limit and a bound: the oldest goes when it is full.
function held(ttlMs, now) {
  const map = new Map();
  return {
    put(key, value) {
      map.set(key, { value, until: now() + ttlMs });
      if (map.size > MAX_HELD) map.delete(map.keys().next().value);
    },
    peek(key) {
      const entry = typeof key === 'string' ? map.get(key) : undefined;
      if (!entry) return null;
      if (entry.until <= now()) {
        map.delete(key);
        return null;
      }
      return entry.value;
    },
    take(key) {
      const value = this.peek(key);
      if (value !== null) map.delete(key);
      return value;
    },
  };
}

// { start, callback, pending, pendingFor, clearPending }
//   signIn(req, res, user, location): ends the sign-in this browser had, starts a new one, and sends
//   the browser on (auth/routes.mjs). ownerEmail: the account that can never come this way.
export function createLinkedIn({ settings, store, ownerEmail, signIn, limit, client = createLinkedInClient(settings), now = Date.now }) {
  const owner = normalizeEmail(ownerEmail);
  const states = held(settings.stateTtlMs, now);
  const pendings = held(PENDING_TTL_MS, now);
  const jwks = createJwks({ load: () => client.jwks(), now });

  // Over https the cookies carry the __Secure- prefix and the Secure flag.
  const named = (req, name) => (isHttps(req) ? `__Secure-${name}` : name);
  const cookie = (req, name, value, { sameSite, path, maxAge }) => `${named(req, name)}=${value}; HttpOnly; SameSite=${sameSite}; Path=${path}; Max-Age=${maxAge}${isHttps(req) ? '; Secure' : ''}`;
  const stateCookie = (req, value, maxAge) => cookie(req, STATE_COOKIE, value, { sameSite: 'Lax', path: '/api/auth/linkedin', maxAge }); // Lax: the way back from LinkedIn is a cross-site navigation
  const pendingCookie = (req, value, maxAge) => cookie(req, PENDING_COOKIE, value, { sameSite: 'Strict', path: '/api/auth', maxAge });
  const redirect = (res, location, cookies = []) => {
    res.writeHead(302, { location, 'cache-control': 'no-store', ...(cookies.length ? { 'set-cookie': cookies } : {}) });
    res.end();
  };

  function start(req, res, query) {
    limit(req, 'login', { daily: false });
    const state = random();
    const nonce = random();
    const verifier = settings.pkce ? random() : null;
    states.put(state, { nonce, verifier, next: safeNext(query.get('next')) });
    const to = new URL(`${settings.baseUrl}/oauth/v2/authorization`);
    to.search = new URLSearchParams({
      response_type: 'code', client_id: settings.clientId, redirect_uri: settings.redirectUri, scope: 'openid profile email', state, nonce,
      ...(verifier ? { code_challenge: crypto.createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256' } : {}),
    }).toString();
    redirect(res, to.href, [stateCookie(req, state, Math.floor(settings.stateTtlMs / 1000))]);
  }

  async function callback(req, res, query) {
    limit(req, 'login', { daily: false });
    const done = [stateCookie(req, '', 0)]; // whatever happens, the state cookie has been used
    const failed = () => redirect(res, FAILED, done);
    const state = query.get('state');
    const mine = parseCookies(req.headers.cookie)[named(req, STATE_COOKIE)];
    // The state must be the one this browser was given, and one this server made and has not used.
    if (!RANDOM.test(state ?? '') || !sameText(state, mine)) return failed();
    const begun = states.take(state);
    const code = query.get('code');
    if (!begun || query.get('error') || typeof code !== 'string' || code === '' || code.length > 2000) return failed();
    let claims;
    try {
      const token = await client.token({ code, redirectUri: settings.redirectUri, clientId: settings.clientId, clientSecret: settings.clientSecret, codeVerifier: begun.verifier });
      claims = await verifyIdToken(token, { keyFor: jwks.keyFor, issuer: settings.issuer, audience: settings.clientId, nonce: begun.nonce, now });
    } catch {
      return failed();
    }
    // Only these three claims are ever read. The picture, the surname and LinkedIn's id for the person are not.
    const { email: claimed, email_verified: verified, given_name: given } = claims;
    const email = normalizeEmail(claimed);
    if ((verified !== true && verified !== 'true') || !emailOk(email)) return failed();
    if (email === owner) return failed(); // the owner account is never made or entered through LinkedIn
    const user = store.userByEmail(email);
    if (user) {
      if (user.role === 'owner') return failed();
      return signIn(req, res, user, begun.next, done);
    }
    // A new person: the sign-up questions and consents come first. The email waits here, tied to this browser.
    const first = typeof given === 'string' ? validateField('first_name', given) : { ok: false };
    const id = random();
    const secret = random();
    pendings.put(id, { email, firstName: first.ok ? first.value : '', secret });
    return redirect(res, `${SIGNUP}${id}`, [...done, pendingCookie(req, secret, PENDING_TTL_MS / 1000)]);
  }

  // The sign-up that is waiting under this id, for this browser; null for anyone else.
  function pendingFor(req, id) {
    const entry = RANDOM.test(id ?? '') ? pendings.peek(id) : null;
    return entry && sameText(parseCookies(req.headers.cookie)[named(req, PENDING_COOKIE)], entry.secret) ? { email: entry.email, firstName: entry.firstName } : null;
  }
  const usePending = (id) => { pendings.take(id); };
  const clearPending = (req) => pendingCookie(req, '', 0);

  return { start, callback, pendingFor, usePending, clearPending };
}
