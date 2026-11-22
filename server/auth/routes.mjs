// Sign-up, sign-in, sign-out, password reset, "who am I", the sign-up questions and the legal texts.
// Nothing here logs an email, a password, a token or a profile value.
import { validateField } from '../profile/validate.mjs';
import { loadSchema, fieldOf } from '../profile/schema.mjs';
import { CONSENT_VERSIONS, legalText, noticeHash as hashOfNotice } from '../profile/legal.mjs';
import { isOwner } from '../profile/backend.mjs';
import crypto from 'node:crypto';
import { normalizeEmail, emailOk, passwordProblem, hashPassword, verifyPassword } from './password.mjs';
import { hashToken } from './tokens.mjs';
import { sessionCookie, clearCookie, sessionTokenOf, isHttps, sameSite } from './http.mjs';
import { createLinkedIn } from './linkedin.mjs';

const BODY_LIMIT = 20_000;
const REQUIRED_ANSWERS = ['first_name', 'age_band', 'start_option', 'situation', 'experience_level', 'world'];
const OPTIONAL_ANSWERS = ['pace_preference', 'accessibility_prefs', 'referral_source'];
const REQUIRED_CONSENTS = ['terms', 'privacy', 'ai'];
const UNDER_18 = '17 and under';
const MIN_SETUP_TOKEN = 24;
// Each reason a password is refused has its own words, so the person knows what to change.
const PASSWORD_MESSAGES = {
  too_short: 'Choose a password of at least 10 characters.',
  too_long: 'Choose a password of 200 characters or fewer.',
  too_common: 'That password is on a list of common passwords, so it is easy to guess. Choose a different one.',
  same_as_email: 'Choose a password that is not your email address.',
};
const BAD_LOGIN = "That email or password didn't work. If you've tried several times, wait 15 minutes and try again.";

// What the sign-up page asks: the sheet's stage-1 fields and the parts-work consent, with their
// labels and allowed values, so the page never retypes them.
const signupFields = () => [...loadSchema().fields.filter((f) => f.stage === 1), fieldOf('consent_parts_work')];

const digest = (text) => crypto.createHash('sha256').update(text, 'utf8').digest();

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isBlank = (v) => v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0);

// Thrown inside a route to answer with a status and a small JSON body.
class Refusal extends Error {
  constructor(status, body) {
    super(body.error);
    this.status = status;
    this.body = body;
  }
}
const badAnswer = (field, reason, message = 'Check this answer and try again.') => new Refusal(400, { error: 'bad_request', message, field, reason });

export function createAuthRoutes({
  store, sessions, loginGuard, ownerEmail, ownerSetupToken = '', HttpError, readJson, limit, requireAccess, publicHosts = [], send, visitor = () => '',
  signupsPerDay = 200, now = Date.now, legalFacts = {}, onSignedOut = () => {}, verifyPassword: verify = verifyPassword, hashPassword: makeHash = hashPassword,
  linkedin: linkedinSettings = null, // auth/linkedin.mjs linkedinSettings(env); null: sign-in with LinkedIn is off
  linkedinGuard, // failed LinkedIn exchanges per address: a guard of its own, never loginGuard
}) {
  const owner = normalizeEmail(ownerEmail);
  // The SHA-256 of the exact notice text this server is serving now: kept with each consent, so it
  // can be shown later which words the person agreed to.
  const noticeHash = (kind) => hashOfNotice(kind, legalFacts);

  // Password work is gated (auth/password.mjs). When the gate is full the answer is "try again":
  // nobody's password was checked, so nothing is counted against an account or an address.
  async function hashing(work) {
    try {
      return await work();
    } catch (error) {
      if (error?.code === 'busy') throw new HttpError(503, 'busy', 'The server is busy. Try again in a moment.');
      throw error;
    }
  }
  // A cap on new accounts per day (UTC), so a flood of sign-ups cannot fill the database.
  function daySignupsLeft() {
    const today = `${new Date(now()).toISOString().slice(0, 10)}T00:00:00.000Z`;
    return store.usersCreatedSince(today) < signupsPerDay;
  }

  // The owner's account can be made once, and only by someone who holds OWNER_SETUP_TOKEN from the
  // server's settings. With no token set (or a short one), it cannot be made at all.
  function mayBecomeOwner(given) {
    if (typeof ownerSetupToken !== 'string' || ownerSetupToken.length < MIN_SETUP_TOKEN) return false;
    if (typeof given !== 'string' || given.length > 512) return false;
    return crypto.timingSafeEqual(digest(given), digest(ownerSetupToken)) && !store.ownerExists();
  }

  const tokenOf = sessionTokenOf;
  function userOf(req) {
    return sessions.userFor(tokenOf(req));
  }
  function requireUser(req) {
    const user = userOf(req);
    if (!user) throw new HttpError(401, 'need_signin', 'Sign in to talk to Kim.');
    return user;
  }
  // Accounts only work on the site itself: a request that changes something must be sent by one of
  // this site's own pages. The other sites on the allowed list (ALLOWED_ORIGINS) cannot sign up, sign
  // in, or act for a signed-in person. Also used for the live call's socket, which is a GET.
  function requireOrigin(req) {
    if (!sameSite(req, { publicHosts })) throw new HttpError(403, 'bad_origin', 'That request did not come from this site.');
  }

  // What the page may know about the signed-in person.
  function publicUser(user) {
    const fields = store.getFields(user.id);
    return { id: user.id, firstName: fields.first_name?.value ?? '', ageBand: fields.age_band?.value ?? '', owner: isOwner(user, owner) };
  }
  // A new sign-in replaces the one this browser had: its old token stops working at once.
  function signIn(req, res, user, status, cookies = []) {
    sessions.end(tokenOf(req));
    const token = sessions.start(user.id);
    store.touchUser(user.id);
    const sid = sessionCookie(token, { secure: isHttps(req) });
    send(res, status, { user: publicUser(user) }, { 'set-cookie': cookies.length ? [...cookies, sid] : sid });
  }
  // The ways this account can sign in: what Your profile shows beside "connect LinkedIn".
  const signInWays = (user) => ({ password: store.passwordHashOf(user.id) !== null, linkedin: store.linkedinConnected(user.id) });
  // The same, for a sign-in that ends in a redirect (LinkedIn): the old token ends, a new one starts.
  function signInRedirect(req, res, user, location, cookies = []) {
    sessions.end(tokenOf(req));
    const token = sessions.start(user.id);
    store.touchUser(user.id);
    res.writeHead(302, { location, 'cache-control': 'no-store', 'set-cookie': [...cookies, sessionCookie(token, { secure: isHttps(req) })] });
    res.end();
  }
  const linkedin = linkedinSettings ? createLinkedIn({ settings: linkedinSettings, store, ownerEmail: owner, signIn: signInRedirect, limit, requireAccess, guard: linkedinGuard, visitor, HttpError, now }) : null;
  async function body(req) {
    const data = await readJson(req, BODY_LIMIT);
    if (!isObject(data)) throw new HttpError(400, 'bad_request', 'Send the answers as one JSON object.');
    return data;
  }

  // Every answer checked, in the order the form asks them. Throws on the first one that is wrong.
  // viaLinkedIn: the email is the verified one LinkedIn gave (a sign-up waiting for this browser);
  // there is no password, and nothing the page sends can change the email.
  function checkSignup(data, viaLinkedIn = null) {
    const email = viaLinkedIn ? viaLinkedIn.email : normalizeEmail(data.email);
    if (viaLinkedIn && (data.email !== undefined || data.password !== undefined)) throw badAnswer('email', 'not_allowed_value', 'Sign up with LinkedIn, or with an email and password, not both.');
    if (!emailOk(email)) throw badAnswer('email', 'not_allowed_value', 'That email address does not look right.');
    const weak = viaLinkedIn ? null : passwordProblem(data.password, email);
    if (weak) throw badAnswer('password', weak, PASSWORD_MESSAGES[weak] ?? 'Choose a different password.');

    const answers = {};
    for (const name of [...REQUIRED_ANSWERS, ...OPTIONAL_ANSWERS]) {
      if (isBlank(data[name])) {
        if (REQUIRED_ANSWERS.includes(name)) throw badAnswer(name, 'required');
        continue;
      }
      const result = validateField(name, data[name]);
      if (!result.ok) throw badAnswer(name, result.reason);
      answers[name] = result.value;
    }

    const consents = isObject(data.consents) ? data.consents : {};
    for (const kind of REQUIRED_CONSENTS) {
      if (consents[kind] !== true) throw badAnswer(`consent_${kind}`, 'required', 'You need to agree to this to use C-Quest.');
    }
    const partsWork = validateField('consent_parts_work', consents.parts_work);
    if (!partsWork.ok) throw badAnswer('consent_parts_work', isBlank(consents.parts_work) ? 'required' : partsWork.reason);
    const versions = isObject(data.versions) ? data.versions : {};
    if (versions.terms !== CONSENT_VERSIONS.terms || versions.privacy !== CONSENT_VERSIONS.privacy) {
      throw new Refusal(409, { error: 'consent_outdated', message: 'The terms have changed. Load the page again and read the new ones.' });
    }

    let guardian = null;
    if (answers.age_band === UNDER_18) {
      const given = isObject(data.guardian) ? data.guardian : {};
      const checked = given.agreed === true && typeof given.name === 'string' ? validateField('guardian_consent', { value: 'Yes', name: given.name }) : { ok: false };
      if (!checked.ok) throw new Refusal(400, { error: 'need_guardian', message: 'A parent or guardian needs to give their name and agree.', field: 'guardian_consent' });
      guardian = { name: checked.value.name };
    }
    return { email, password: viaLinkedIn ? null : data.password, answers, partsWork: partsWork.value, guardian };
  }

  async function signup(req, res) {
    const data = await body(req);
    let viaLinkedIn = null;
    if (data.linkedinPending !== undefined) {
      viaLinkedIn = linkedin?.pendingFor(req, data.linkedinPending) ?? null;
      if (!viaLinkedIn) throw badAnswer('linkedinPending', 'expired', 'That LinkedIn sign-up is no longer waiting. Start again from Sign in with LinkedIn.');
    }
    const { email, password, answers, partsWork, guardian } = checkSignup(data, viaLinkedIn);
    limit(req, 'signup', { daily: false }); // counted once the answers are good: from here on it costs a hash and a row
    const taken = () => new Refusal(409, { error: 'email_taken', message: 'There is already an account for that email. Sign in instead.' });
    if (store.userByEmail(email)) throw taken();
    // The owner's email without the setup token gets the answer a taken email gets: nothing more.
    const asOwner = email === owner;
    if (asOwner && (viaLinkedIn || !mayBecomeOwner(data.setup_token))) throw taken(); // never through LinkedIn
    // The owner, holding the setup token, is never counted out by other people's sign-ups.
    if (!asOwner && !daySignupsLeft()) throw new HttpError(429, 'rate_limited', 'No more accounts can be made today. Try again tomorrow.');
    // A LinkedIn sign-up has no password: that account signs in with LinkedIn until a reset link sets one.
    const passwordHash = viaLinkedIn ? null : await hashing(() => makeHash(password));
    let user;
    try {
      user = store.transaction(() => {
        if (asOwner && store.ownerExists()) throw new Error('email_taken');
        const made = store.createUser({ email, passwordHash, role: asOwner ? 'owner' : 'user', linkedinSubHash: viaLinkedIn?.subHash ?? null });
        for (const [name, value] of Object.entries(answers)) store.setField(made.id, name, value, { source: 'form' });
        store.setConsent(made.id, { kind: 'terms', value: 'Yes', version: CONSENT_VERSIONS.terms, textSha256: noticeHash('terms') });
        store.setConsent(made.id, { kind: 'privacy', value: 'Yes', version: CONSENT_VERSIONS.privacy, textSha256: noticeHash('privacy') });
        store.setConsent(made.id, { kind: 'ai', value: 'Yes', version: CONSENT_VERSIONS.privacy, textSha256: noticeHash('privacy') }); // what AI replies mean is said in the privacy notice
        store.setConsent(made.id, { kind: 'parts_work', value: partsWork });
        if (guardian) store.setConsent(made.id, { kind: 'guardian', value: 'Yes', detail: guardian });
        return made;
      });
    } catch (error) {
      if (error?.message === 'email_taken') throw taken();
      throw error;
    }
    if (viaLinkedIn) linkedin.usePending(data.linkedinPending); // once only
    signIn(req, res, user, 201, viaLinkedIn ? [linkedin.clearPending(req)] : []);
  }

  async function login(req, res) {
    limit(req, 'login', { daily: false });
    const data = await body(req);
    const email = normalizeEmail(data.email);
    const ip = visitor(req);
    // Only the address is ever told to wait. Nothing below says whether an account exists or is locked.
    if (loginGuard.blocked(ip)) throw new HttpError(429, 'rate_limited', 'Too many tries. Wait 15 minutes, then try again.');
    const user = email ? store.userByEmail(email) : null;
    // One check of the same cost and one answer, whether the email is unknown, the password is wrong,
    // or the account is locked (five wrong passwords lock it; then even the right one is refused).
    const right = await hashing(() => verify(data.password, user ? store.passwordHashOf(user.id) : null));
    const locked = Boolean(user) && store.loginLock(user.id, Date.now()) !== null;
    if (!user || !right || locked) {
      loginGuard.fail(ip);
      if (user && !locked) store.recordLoginFailure(user.id, Date.now());
      throw new HttpError(401, 'bad_login', BAD_LOGIN);
    }
    store.clearLoginFailures(user.id);
    signIn(req, res, user, 200);
  }

  // Signing out also ends what that person has open (their live call): onSignedOut(userId, why).
  function logout(req, res) {
    const leaving = userOf(req);
    sessions.end(tokenOf(req));
    if (leaving) onSignedOut(leaving.id, 'signed_out');
    send(res, 200, { ok: true }, { 'set-cookie': clearCookie({ secure: isHttps(req) }) });
  }

  // The one-time link the owner hands over (made in the admin page) sets a new password.
  async function reset(req, res) {
    limit(req, 'login', { daily: false });
    const data = await body(req);
    const badToken = () => new Refusal(400, { error: 'bad_token', message: 'That reset link is not valid any more. Ask for a new one.' });
    if (typeof data.token !== 'string' || data.token.length === 0 || data.token.length > 128) throw badToken();
    const hash = hashToken(data.token);
    const row = store.tokenByHash(hash);
    if (!row || row.kind !== 'reset' || !(Date.parse(row.expiresAt) > Date.now())) throw badToken();
    const user = store.userById(row.userId);
    if (!user) throw badToken();
    const weak = passwordProblem(data.password, user.email);
    if (weak) throw badAnswer('password', weak, PASSWORD_MESSAGES[weak] ?? 'Choose a different password.');
    const passwordHash = await hashing(() => makeHash(data.password));
    store.transaction(() => {
      store.setPassword(user.id, passwordHash);
      store.deleteTokensOf(user.id); // the link itself, and every sign-in made with the old password
      store.clearLoginFailures(user.id);
    });
    onSignedOut(user.id, 'signed_out'); // every sign-in made with the old password has ended
    signIn(req, res, user, 200);
  }

  function me(req, res) {
    const user = requireUser(req);
    const consents = Object.fromEntries(Object.entries(store.consentsOf(user.id)).map(([kind, c]) => [kind, { value: c.value, version: c.version, at: c.at }]));
    send(res, 200, { user: publicUser(user), consents, signIn: signInWays(user) });
  }

  // LinkedIn stops signing in to this account. Refused when the account has no password: that would
  // leave no way in. Works whether or not sign-in with LinkedIn is switched on.
  function linkedinDisconnect(req, res) {
    const user = requireUser(req);
    if (store.passwordHashOf(user.id) === null) throw new Refusal(409, { error: 'need_password', message: 'Set a password first, so you can still sign in. Ask for a reset link.' });
    store.clearLinkedinSub(user.id);
    send(res, 200, { ok: true, signIn: signInWays(user) });
  }

  const POSTS = { '/api/auth/signup': signup, '/api/auth/login': login, '/api/auth/logout': logout, '/api/auth/reset': reset };

  async function handle(req, res, pathname) {
    if (Object.hasOwn(POSTS, pathname)) {
      if (req.method !== 'POST') return send(res, 405, { error: 'method_not_allowed' });
      requireOrigin(req);
      if (pathname === '/api/auth/signup' || pathname === '/api/auth/login') requireAccess(req);
      return POSTS[pathname](req, res);
    }
    if (pathname === '/api/auth/linkedin/disconnect') {
      if (req.method !== 'POST') return send(res, 405, { error: 'method_not_allowed' });
      requireOrigin(req);
      limit(req, 'login', { daily: false });
      return linkedinDisconnect(req, res);
    }
    if (linkedin && pathname.startsWith('/api/auth/linkedin/')) {
      if (req.method !== 'GET') return send(res, 405, { error: 'method_not_allowed' });
      const query = new URL(req.url, 'http://localhost').searchParams;
      if (pathname === '/api/auth/linkedin/start') return linkedin.start(req, res, query);
      // Begun by a signed-in person from Your profile. The sign-in cookie is SameSite=Strict, so another site cannot begin it for them.
      if (pathname === '/api/auth/linkedin/connect') return linkedin.connect(req, res, query, requireUser(req));
      if (pathname === '/api/auth/linkedin/callback') return linkedin.callback(req, res, query);
      if (pathname === '/api/auth/linkedin/pending') {
        const waiting = linkedin.pendingFor(req, query.get('id'));
        return waiting ? send(res, 200, { email: waiting.email, firstName: waiting.firstName }) : send(res, 404, { error: 'not_found' });
      }
    }
    if (pathname.startsWith('/api/auth/')) return send(res, 404, { error: 'not_found' });
    if (req.method !== 'GET') return send(res, 405, { error: 'method_not_allowed' });
    if (pathname === '/api/me') return me(req, res);
    if (pathname === '/api/schema/stage1') return send(res, 200, { fields: signupFields() });
    const text = legalText(pathname.slice('/api/legal/'.length), legalFacts);
    return text ? send(res, 200, text) : send(res, 404, { error: 'not_found' });
  }

  // True when the path is one of ours (and it has been answered); false for every other path.
  async function route(req, res, pathname) {
    if (pathname !== '/api/me' && pathname !== '/api/schema/stage1' && !pathname.startsWith('/api/auth/') && !pathname.startsWith('/api/legal/')) return false;
    try {
      await handle(req, res, pathname);
    } catch (error) {
      if (!(error instanceof Refusal)) throw error;
      send(res, error.status, error.body);
    }
    return true;
  }

  return { route, userOf, requireUser, requireOrigin, linkedin: Boolean(linkedin) };
}
