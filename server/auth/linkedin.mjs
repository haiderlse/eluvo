// Sign in with LinkedIn (OpenID Connect, the authorisation-code flow).
//   - state and nonce are made here for each sign-in and tied to the browser that began it: the
//     state is also in an HttpOnly cookie, and a callback must bring both. A state works once.
//   - PKCE is sent only with LINKEDIN_PKCE=1 (LinkedIn does not document it for this flow); without
//     it the protections are state, nonce, the client secret and the exact redirect address.
//   - The ID token is verified: RS256 signature against LinkedIn's published keys (cached), issuer,
//     audience, expiry, nonce. Only an email LinkedIn says is verified is used.
//   - An account is found by the SHA-256 of LinkedIn's own id for the person (`sub`), never by its
//     email. Only that hash is kept; the id itself, the picture and the surname are not.
//   - An email that already has an account here is never signed in to: the person signs in with
//     their password and connects LinkedIn from Your profile.
//   - The owner account can never be made, entered or connected this way.
//   - The access code holds here as for a password. Failed exchanges are limited per address on a
//     counter of LinkedIn's own; a callback with a bad state is refused and counts against nobody.
//   - Every request to LinkedIn goes through the one small client below, with a time limit.
// Nothing here logs an email, a code, a token or the secret.
import crypto from 'node:crypto';
import { normalizeEmail, emailOk } from './password.mjs';
import { parseCookies, isHttps, ipGroup, createAddressGuard } from './http.mjs';
import { validateField } from '../profile/validate.mjs';

const HOME = '/quest.html';
const SIGNIN = '/account/index.html';
const PROFILE = '/account/profile.html';
const SIGNUP = '/account/signup.html#li=';
const STATE_COOKIE = 'eluvo_li_state';
const PENDING_COOKIE = 'eluvo_li_pending';
const STATE_TTL_MS = 10 * 60 * 1000;
const PENDING_TTL_MS = 15 * 60 * 1000;
const MAX_HELD = 1000; // sign-ins begun, and sign-ups waiting, at once
const MAX_HELD_PER_ADDRESS = 20; // and from one address (see createHeld)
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

// The site's public address must be a name the site answers to: this computer's own name, or one of
// PUBLIC_HOST. Otherwise LinkedIn would send people back to an address where no page of this site
// can sign them in. Throws, with words for the owner.
export function checkPublicUrl(settings, publicHosts = []) {
  const site = new URL(settings.publicUrl);
  if (isLoopback(site.hostname) || (publicHosts ?? []).includes(site.host)) return;
  throw new Error(`PUBLIC_URL is ${site.origin}, but PUBLIC_HOST does not list ${site.host}. Sign in with LinkedIn sends people back to PUBLIC_URL, so add that name to PUBLIC_HOST (or correct PUBLIC_URL).`);
}

// A small store with a time limit and two bounds: each owner (an address) holds at most perOwner
// entries, and one more pushes out that owner's own oldest; the whole store holds at most max, and
// when it is full the owner holding the most gives up its oldest. So one address cannot push out
// what another address is in the middle of.
export function createHeld({ ttlMs, now = Date.now, max = MAX_HELD, perOwner = MAX_HELD_PER_ADDRESS }) {
  const map = new Map(); // key -> { value, until, owner }
  const owned = new Map(); // owner -> the keys it holds, oldest first
  function drop(key) {
    const entry = map.get(key);
    if (!entry) return;
    map.delete(key);
    const keys = owned.get(entry.owner);
    keys?.delete(key);
    if (keys?.size === 0) owned.delete(entry.owner);
  }
  const oldestOf = (owner) => owned.get(owner)?.values().next().value;
  return {
    put(key, value, owner = '') {
      drop(key);
      const t = now();
      for (const k of [...(owned.get(owner) ?? [])]) if (map.get(k).until <= t) drop(k); // this owner's own stale ones go first
      while ((owned.get(owner)?.size ?? 0) >= perOwner) drop(oldestOf(owner));
      if (map.size >= max) {
        let most = null;
        for (const [name, keys] of owned) if (most === null || keys.size > owned.get(most).size) most = name;
        drop(oldestOf(most));
      }
      map.set(key, { value, until: t + ttlMs, owner });
      if (!owned.has(owner)) owned.set(owner, new Set());
      owned.get(owner).add(key);
    },
    peek(key) {
      const entry = typeof key === 'string' ? map.get(key) : undefined;
      if (!entry) return null;
      if (entry.until <= now()) {
        drop(key);
        return null;
      }
      return entry.value;
    },
    take(key) {
      const value = this.peek(key);
      if (value !== null) drop(key);
      return value;
    },
    size: () => map.size,
  };
}

// { start, connect, callback, pendingFor, usePending, clearPending }
//   signIn(req, res, user, location, cookies): ends the sign-in this browser had, starts a new one,
//   and sends the browser on (auth/routes.mjs). ownerEmail: the account that can never come this way.
//   requireAccess(req): the site's access code, as for a password sign-in. guard: LinkedIn's own
//   per-address count of failed exchanges (auth/http.mjs createAddressGuard; bounded). It is never
//   the guard password sign-in uses, and nothing here touches that one: a callback can be caused by
//   any page on any site, so it must not be able to lock an address out of its password.
// An account is found by the hash of LinkedIn's id for the person (`sub`), and by nothing else. An
// email LinkedIn gives never opens an account that already exists: that person signs in with their
// password and connects LinkedIn from Your profile (connect, below).
export function createLinkedIn({ settings, store, ownerEmail, signIn, limit, requireAccess = () => {}, guard = createAddressGuard(), visitor = () => '', HttpError = Error, client = createLinkedInClient(settings), now = Date.now }) {
  const owner = normalizeEmail(ownerEmail);
  const states = createHeld({ ttlMs: settings.stateTtlMs, now });
  const pendings = createHeld({ ttlMs: PENDING_TTL_MS, now });
  const jwks = createJwks({ load: () => client.jwks(), now });
  const isOwner = (user) => user?.role === 'owner' || (owner !== '' && normalizeEmail(user?.email) === owner);
  const hashOfSub = (sub) => crypto.createHash('sha256').update(sub, 'utf8').digest('hex');

  // Over https the cookies carry the __Secure- prefix and the Secure flag.
  const named = (req, name) => (isHttps(req) ? `__Secure-${name}` : name);
  const cookie = (req, name, value, { sameSite, path, maxAge }) => `${named(req, name)}=${value}; HttpOnly; SameSite=${sameSite}; Path=${path}; Max-Age=${maxAge}${isHttps(req) ? '; Secure' : ''}`;
  const stateCookie = (req, value, maxAge) => cookie(req, STATE_COOKIE, value, { sameSite: 'Lax', path: '/api/auth/linkedin', maxAge }); // Lax: the way back from LinkedIn is a cross-site navigation
  const pendingCookie = (req, value, maxAge) => cookie(req, PENDING_COOKIE, value, { sameSite: 'Strict', path: '/api/auth', maxAge });
  const redirect = (res, location, cookies = []) => {
    res.writeHead(302, { location, 'cache-control': 'no-store', ...(cookies.length ? { 'set-cookie': cookies } : {}) });
    res.end();
  };

  // Sends the browser to LinkedIn. connectTo: the signed-in account this is being connected to (null: a sign-in).
  // With ?json=1 the address comes back as { url } instead of a redirect, so a page can ask with the
  // access code in its header (a plain link cannot carry one).
  function begin(req, res, query, connectTo) {
    limit(req, 'login', { daily: false });
    const json = query.get('json') === '1';
    const back = connectTo ? PROFILE : SIGNIN;
    if (guard.blocked(visitor(req))) {
      if (json) throw new HttpError(429, 'rate_limited', 'Too many tries. Wait 15 minutes, then try again.');
      return redirect(res, `${back}#error=rate_limited`);
    }
    if (!connectTo) { // a signed-in person is already past the access code
      try {
        requireAccess(req);
      } catch (error) {
        if (json || (error?.code !== 'need_code' && error?.code !== 'rate_limited')) throw error;
        return redirect(res, `${back}#error=${error.code}`);
      }
    }
    const state = random();
    const nonce = random();
    const verifier = settings.pkce ? random() : null;
    states.put(state, { nonce, verifier, next: safeNext(query.get('next')), connectTo }, ipGroup(visitor(req)));
    const to = new URL(`${settings.baseUrl}/oauth/v2/authorization`);
    to.search = new URLSearchParams({
      response_type: 'code', client_id: settings.clientId, redirect_uri: settings.redirectUri, scope: 'openid profile email', state, nonce,
      ...(verifier ? { code_challenge: crypto.createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256' } : {}),
    }).toString();
    const cookies = [stateCookie(req, state, Math.floor(settings.stateTtlMs / 1000))];
    if (!json) return redirect(res, to.href, cookies);
    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'set-cookie': cookies });
    return res.end(JSON.stringify({ url: to.href }));
  }
  const start = (req, res, query) => begin(req, res, query, null);
  // user: the signed-in person (the route checked). The owner account is never connected.
  function connect(req, res, query, user) {
    if (isOwner(user)) return redirect(res, `${PROFILE}#error=linkedin_owner`);
    return begin(req, res, query, user.id);
  }

  async function callback(req, res, query) {
    limit(req, 'login', { daily: false });
    const ip = visitor(req);
    const done = [stateCookie(req, '', 0)]; // whatever happens, the state cookie has been used
    const state = query.get('state');
    const mine = parseCookies(req.headers.cookie)[named(req, STATE_COOKIE)];
    // The state must be the one this browser was given, and one this server made and has not used.
    const begun = RANDOM.test(state ?? '') && sameText(state, mine) ? states.take(state) : null;
    const back = begun?.connectTo ? PROFILE : SIGNIN;
    const to = (hash) => redirect(res, `${back}#${hash}`, done);
    const failed = () => to('error=linkedin');
    // A state that is not this browser's own, or not ours, or used: refused, and nothing is counted.
    // Any site can send a visitor's browser here with a made-up state.
    if (!begun) return failed();
    if (guard.blocked(ip)) return to('error=rate_limited');
    const code = query.get('code');
    if (query.get('error') || typeof code !== 'string' || code === '' || code.length > 2000) return failed();
    let claims;
    try {
      const token = await client.token({ code, redirectUri: settings.redirectUri, clientId: settings.clientId, clientSecret: settings.clientSecret, codeVerifier: begun.verifier });
      claims = await verifyIdToken(token, { keyFor: jwks.keyFor, issuer: settings.issuer, audience: settings.clientId, nonce: begun.nonce, now });
    } catch {
      // Only this is counted: a sign-in this browser really began, whose code LinkedIn would not
      // exchange or whose ID token did not check out.
      guard.fail(ip);
      return failed();
    }
    // Only these four claims are ever read. LinkedIn's id for the person is hashed at once and only the
    // hash goes any further; the picture and the surname are never read.
    const { sub, email: claimed, email_verified: verified, given_name: given } = claims;
    if (typeof sub !== 'string' || sub === '' || sub.length > 255) return failed();
    const subHash = hashOfSub(sub);
    const email = normalizeEmail(claimed);
    const emailGood = (verified === true || verified === 'true') && emailOk(email);
    const holder = store.userByLinkedinSub(subHash);

    if (begun.connectTo) {
      // Connecting: the account that began it, and only when LinkedIn's verified email is that account's own.
      const user = store.userById(begun.connectTo);
      if (!user || isOwner(user)) return failed();
      if (!emailGood || email !== normalizeEmail(user.email)) return to('error=linkedin_email');
      if (holder && holder.id !== user.id) return to('error=linkedin_in_use');
      try {
        store.setLinkedinSub(user.id, subHash);
      } catch (error) {
        if (error?.message === 'sub_taken') return to('error=linkedin_in_use');
        if (error?.message === 'no_user') return failed();
        throw error;
      }
      return to('linkedin=connected');
    }

    if (holder) {
      if (isOwner(holder)) return failed(); // the owner account is never entered through LinkedIn
      return signIn(req, res, holder, begun.next, done);
    }
    if (!emailGood) return failed();
    if (email === owner) return failed(); // nor made through it
    // An account already has this email: LinkedIn does not open it, with a password or without.
    if (store.userByEmail(email)) return to('error=linkedin_has_account');
    // A new person: the sign-up questions and consents come first. The email waits here, tied to this browser.
    const first = typeof given === 'string' ? validateField('first_name', given) : { ok: false };
    const id = random();
    const secret = random();
    pendings.put(id, { email, firstName: first.ok ? first.value : '', secret, subHash }, ipGroup(ip));
    return redirect(res, `${SIGNUP}${id}`, [...done, pendingCookie(req, secret, PENDING_TTL_MS / 1000)]);
  }

  // The sign-up that is waiting under this id, for this browser; null for anyone else. subHash is
  // for the account that is made from it, never for a page.
  function pendingFor(req, id) {
    const entry = RANDOM.test(id ?? '') ? pendings.peek(id) : null;
    return entry && sameText(parseCookies(req.headers.cookie)[named(req, PENDING_COOKIE)], entry.secret) ? { email: entry.email, firstName: entry.firstName, subHash: entry.subHash } : null;
  }
  const usePending = (id) => { pendings.take(id); };
  const clearPending = (req) => pendingCookie(req, '', 0);

  return { start, connect, callback, pendingFor, usePending, clearPending };
}
