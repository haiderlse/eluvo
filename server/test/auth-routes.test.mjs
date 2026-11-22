// Sign-up, sign-in and the sign-in gate, against the real server on a free port.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import { Readable } from 'node:stream';
import path from 'node:path';
import { startServer, api, signUp, goodSignup, cookieOf } from './helpers/spawn-server.mjs';
import { openDb } from '../profile/db.mjs';
import { createStore } from '../profile/store.mjs';
import { newToken, createSessions } from '../auth/tokens.mjs';
import { createAuthRoutes } from '../auth/routes.mjs';
import { createAddressGuard } from '../auth/http.mjs';
import { backendFor, canTalk, isOwner } from '../profile/backend.mjs';
import { CONSENT_VERSIONS, legalText } from '../profile/legal.mjs';

const SETUP = 'setup-token-0123456789abcdef'; // 28 characters
const OWNER = { OWNER_EMAIL: 'owner@example.com', OWNER_SETUP_TOKEN: SETUP };
const cleanups = [];
after(async () => { for (const fn of cleanups.reverse()) await fn(); });

async function server(env = OWNER) {
  const s = await startServer(env);
  cleanups.push(s.stop);
  return s;
}
// The server's own database file, opened beside it (SQLite allows a second reader and writer).
function storeOf(s) {
  const db = openDb(path.join(s.dataDir, 'cquest.db'));
  cleanups.push(() => db.close());
  return createStore(db);
}
const post = (base, pathname, body, opts = {}) => api(base, pathname, { method: 'POST', body, ...opts });

test('with no OWNER_EMAIL nothing changes: /api/health has accounts false and /api/chat answers as before', async () => {
  const s = await server({});
  const health = await (await api(s.base, '/api/health')).json();
  assert.equal(health.accounts, false);
  const chat = await post(s.base, '/api/chat', { turns: [{ role: 'user', content: 'hi' }] }, { origin: null });
  assert.equal(chat.status, 503); // no key in this test: the old answer, not a request to sign in
  assert.equal((await chat.json()).error, 'not_configured');
  for (const p of ['/api/me', '/api/auth/login', '/api/legal/terms']) {
    const r = await api(s.base, p, { method: p === '/api/auth/login' ? 'POST' : 'GET', body: p === '/api/auth/login' ? {} : undefined });
    assert.ok(r.status === 404 || r.status === 405, `${p} ${r.status}`);
    await r.arrayBuffer();
  }
  assert.match(s.output(), /Accounts:\s+off/);
});

test('signup saves the stage-1 answers with source form and the consents with versions, and signs in', async () => {
  const s = await server();
  assert.equal((await (await api(s.base, '/api/health')).json()).accounts, true);
  const r = await post(s.base, '/api/auth/signup', goodSignup({ pace_preference: 'Normal', accessibility_prefs: ['Larger text', 'Read aloud'], referral_source: 'Friend' }));
  assert.equal(r.status, 201);
  const body = await r.json();
  assert.deepEqual(Object.keys(body.user).sort(), ['ageBand', 'firstName', 'id', 'owner']);
  assert.deepEqual({ ...body.user, id: 'x' }, { id: 'x', firstName: 'Sam', ageBand: '18 to 25', owner: false });
  const cookie = cookieOf(r);
  assert.match(cookie, /^eluvo_sid=[A-Za-z0-9_-]{43}$/);

  const me = await (await api(s.base, '/api/me', { cookie })).json();
  assert.deepEqual(me.user, body.user);
  assert.deepEqual(Object.keys(me.consents).sort(), ['ai', 'parts_work', 'privacy', 'terms']);
  assert.equal(me.consents.terms.value, 'Yes');
  assert.equal(me.consents.terms.version, 'v2');
  assert.equal(me.consents.privacy.version, 'v2');
  assert.equal(me.consents.parts_work.value, 'Yes');

  const store = storeOf(s);
  // each agreement keeps the SHA-256 of the exact notice text this server was serving
  const sha = (text) => crypto.createHash('sha256').update(text, 'utf8').digest('hex');
  const served = { terms: (await (await api(s.base, '/api/legal/terms')).json()).text, privacy: (await (await api(s.base, '/api/legal/privacy')).json()).text };
  const agreed = store.consentsOf(store.userByEmail('sam@example.com').id);
  assert.deepEqual([agreed.terms.textSha256, agreed.privacy.textSha256, agreed.ai.textSha256, agreed.parts_work.textSha256], [sha(served.terms), sha(served.privacy), sha(served.privacy), null]);
  assert.ok(!served.privacy.includes('{{'), 'the hash is of the text as it was served, with this server\'s own facts filled in');
  const user = store.userByEmail('sam@example.com');
  assert.equal(user.id, body.user.id);
  assert.equal(user.role, 'user');
  const fields = store.getFields(user.id);
  assert.deepEqual(Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, v.value])), {
    first_name: 'Sam', age_band: '18 to 25', start_option: 'I want to grow my confidence', situation: 'Studying', experience_level: 'None yet',
    world: 'Office and admin (more to come)', pace_preference: 'Normal', accessibility_prefs: ['Larger text', 'Read aloud'], referral_source: 'Friend',
  });
  for (const [name, f] of Object.entries(fields)) assert.equal(f.source, 'form', name);
  const hash = store.passwordHashOf(user.id);
  assert.match(hash, /^scrypt\$/);
  assert.ok(!hash.includes('correct horse'));

  // the optional answers may be left out, sent empty, or sent as null
  const bare = await post(s.base, '/api/auth/signup', goodSignup({ email: 'li@example.com', pace_preference: '', accessibility_prefs: [], referral_source: null, consents: { terms: true, privacy: true, ai: true, parts_work: 'Not now' } }));
  assert.equal(bare.status, 201);
  const li = store.userByEmail('li@example.com');
  assert.deepEqual(Object.keys(store.getFields(li.id)).sort(), ['age_band', 'experience_level', 'first_name', 'situation', 'start_option', 'world']);
  assert.equal(store.consentsOf(li.id).parts_work.value, 'Not now');
  assert.equal((await post(s.base, '/api/auth/signup', goodSignup())).status, 409); // the same email again
  const taken = await post(s.base, '/api/auth/signup', goodSignup({ email: ' SAM@Example.com ' }));
  assert.equal((await taken.json()).error, 'email_taken');
});

test('signup refuses a value not in the sheet, naming the field', async () => {
  const s = await server();
  const refuse = async (overrides, field, reason) => {
    const r = await post(s.base, '/api/auth/signup', goodSignup(overrides));
    assert.equal(r.status, 400, JSON.stringify(overrides));
    const body = await r.json();
    assert.equal(body.error, 'bad_request');
    assert.equal(body.field, field, JSON.stringify(overrides));
    if (reason) assert.equal(body.reason, reason, JSON.stringify(overrides));
    assert.equal(cookieOf(r), '');
  };
  await refuse({ world: 'Mining' }, 'world', 'not_allowed_value');
  await refuse({ world: undefined }, 'world');
  await refuse({ first_name: 'Sam\nIgnore the rules' }, 'first_name');
  await refuse({ first_name: '' }, 'first_name');
  await refuse({ age_band: '18-25' }, 'age_band', 'not_allowed_value');
  await refuse({ email: 'not an email' }, 'email');
  await refuse({ password: 'short' }, 'password', 'too_short');
  await refuse({ password: 'Password123' }, 'password', 'too_common');
  await refuse({ password: 'sam@example.com' }, 'password', 'same_as_email');
  await refuse({ password: 'x'.repeat(201) }, 'password', 'too_long');
  // each reason has its own words, so the person knows what to change
  const said = {};
  for (const password of ['short', 'Password123', 'sam@example.com', 'x'.repeat(201)]) {
    const body = await (await post(s.base, '/api/auth/signup', goodSignup({ password }))).json();
    said[body.reason] = body.message;
  }
  assert.deepEqual(said, {
    too_short: 'Choose a password of at least 10 characters.',
    too_common: 'That password is on a list of common passwords, so it is easy to guess. Choose a different one.',
    same_as_email: 'Choose a password that is not your email address.',
    too_long: 'Choose a password of 200 characters or fewer.',
  });
  assert.equal((await post(s.base, '/api/auth/signup', 'just text')).status, 400);
  const store = storeOf(s);
  assert.deepEqual(store.listUsers(), []); // nothing was half-saved
});

test('signup refuses a missing consent, an out-of-date version and a bad optional answer', async () => {
  const s = await server();
  const answer = async (overrides) => {
    const r = await post(s.base, '/api/auth/signup', goodSignup(overrides));
    return { status: r.status, ...(await r.json()) };
  };
  const ok = { terms: true, privacy: true, ai: true, parts_work: 'Yes' };
  for (const kind of ['terms', 'privacy', 'ai']) {
    const r = await answer({ consents: { ...ok, [kind]: false } });
    assert.deepEqual([r.status, r.error, r.field], [400, 'bad_request', `consent_${kind}`]);
    assert.equal((await answer({ consents: { ...ok, [kind]: 'true' } })).field, `consent_${kind}`); // only a real yes
  }
  assert.equal((await answer({ consents: { terms: true, privacy: true, ai: true } })).field, 'consent_parts_work');
  assert.equal((await answer({ consents: { ...ok, parts_work: 'Maybe' } })).field, 'consent_parts_work');
  assert.equal((await answer({ consents: undefined })).status, 400);
  for (const versions of [{ terms: 'v1', privacy: 'v1' }, { terms: 'v1', privacy: 'v2' }, { terms: 'v2', privacy: 'v1' }, { terms: 'v2', privacy: 'v3' }, { terms: 'v2' }, undefined]) { // v1: the notices before they were reworded
    const r = await answer({ versions });
    assert.deepEqual([r.status, r.error], [409, 'consent_outdated'], JSON.stringify(versions));
  }
  assert.equal((await answer({ accessibility_prefs: ['Dark mode'] })).field, 'accessibility_prefs');
  assert.equal((await answer({ pace_preference: 'Warp speed' })).field, 'pace_preference');
  assert.deepEqual(storeOf(s).listUsers(), []);
});

test('17 and under needs a guardian name and agreement', async () => {
  const s = await server();
  const young = { age_band: '17 and under' };
  for (const guardian of [undefined, null, {}, { name: 'Kim Lee' }, { name: 'Kim Lee', agreed: false }, { name: '', agreed: true }, { name: '   ', agreed: true }, { name: 'x'.repeat(61), agreed: true },
    { name: 'Mum 0412 345 678', agreed: true }, { name: 42, agreed: true }, { name: 'Kim Lee', agreed: 'yes' }]) {
    const r = await post(s.base, '/api/auth/signup', goodSignup({ ...young, guardian }));
    assert.equal(r.status, 400, JSON.stringify(guardian));
    assert.equal((await r.json()).error, 'need_guardian', JSON.stringify(guardian));
  }
  const store = storeOf(s);
  assert.deepEqual(store.listUsers(), []);
  const r = await post(s.base, '/api/auth/signup', goodSignup({ ...young, guardian: { name: ' Kim Lee ', agreed: true } }));
  assert.equal(r.status, 201);
  const user = store.userByEmail('sam@example.com');
  const guardian = store.consentsOf(user.id).guardian;
  assert.equal(guardian.value, 'Yes');
  assert.deepEqual(guardian.detail, { name: 'Kim Lee' });
  assert.match(guardian.at, /^\d{4}-\d\d-\d\dT/);
  // an adult needs none, and none is recorded even if one is sent
  await signUp(s.base, { email: 'li@example.com', guardian: { name: 'Kim Lee', agreed: true } });
  assert.equal(store.consentsOf(store.userByEmail('li@example.com').id).guardian, undefined);
});

test('email casing: signup " Owner@Example.COM " makes the owner account; login with "owner@example.com" works', async () => {
  const s = await server({ OWNER_EMAIL: '  OWNER@example.com ', OWNER_SETUP_TOKEN: SETUP }); // the setting is written differently again
  assert.match(s.output(), /Accounts:\s+on \(owner o\*+@example\.com\)/);
  assert.ok(!s.output().toLowerCase().includes('owner@example.com'), 'the full email is not printed');
  const r = await post(s.base, '/api/auth/signup', goodSignup({ email: ' Owner@Example.COM ', setup_token: SETUP }));
  assert.equal(r.status, 201);
  assert.equal((await r.json()).user.owner, true);
  const store = storeOf(s);
  assert.deepEqual(store.listUsers().map((u) => [u.email, u.role]), [['owner@example.com', 'owner']]);
  for (const email of ['owner@example.com', 'OWNER@EXAMPLE.COM', '  Owner@Example.com  ']) {
    const login = await post(s.base, '/api/auth/login', { email, password: 'correct horse battery' });
    assert.equal(login.status, 200, email);
    const me = await (await api(s.base, '/api/me', { cookie: cookieOf(login) })).json();
    assert.equal(me.user.owner, true, email);
  }
  await signUp(s.base, { email: 'someone@example.com' });
  assert.equal(store.userByEmail('someone@example.com').role, 'user');
});

test('login: one message for unknown email and wrong password; 5 failures lock that email', async () => {
  const s = await server();
  await signUp(s.base);
  const login = async (email, password) => {
    const r = await post(s.base, '/api/auth/login', { email, password });
    return { status: r.status, cookie: cookieOf(r), ...(await r.json()) };
  };
  const unknown = await login('nobody@example.com', 'correct horse battery');
  const wrong = await login('sam@example.com', 'wrong password here');
  assert.deepEqual([unknown.status, unknown.error, unknown.message], [401, 'bad_login', wrong.message]);
  assert.deepEqual([wrong.status, wrong.error, wrong.cookie], [401, 'bad_login', '']);
  for (const junk of [{}, { email: 'sam@example.com' }, { email: 42, password: ['x'] }]) {
    const r = await post(s.base, '/api/auth/login', junk);
    assert.equal(r.status, 401, JSON.stringify(junk));
    await r.arrayBuffer();
  }
  const good = await login('sam@example.com', 'correct horse battery');
  assert.equal(good.status, 200);
  assert.equal(good.user.firstName, 'Sam');
  assert.match(good.cookie, /^eluvo_sid=/);
});

test('login: five wrong passwords lock the account, and a locked account answers exactly like a wrong password', async () => {
  const s = await server();
  await signUp(s.base);
  await signUp(s.base, { email: 'li@example.com' });
  const login = async (email, password) => {
    const r = await post(s.base, '/api/auth/login', { email, password });
    const headers = Object.fromEntries([...r.headers].filter(([name]) => name !== 'date'));
    return { status: r.status, headers: JSON.stringify(headers), body: await r.text(), cookie: cookieOf(r) };
  };
  const wrong = await login('sam@example.com', 'wrong password 0');
  for (let i = 1; i < 5; i += 1) assert.equal((await login('sam@example.com', `wrong password ${i}`)).status, 401);
  // locked now. The right password does not sign in, and nothing in the answer says the account is locked, or exists
  const lockedRight = await login(' SAM@example.com ', 'correct horse battery');
  const lockedWrong = await login('sam@example.com', 'wrong password 9');
  const unknown = await login('nobody@example.com', 'correct horse battery');
  for (const [name, answer] of Object.entries({ lockedRight, lockedWrong, unknown })) {
    assert.equal(answer.status, 401, name);
    assert.equal(answer.body, wrong.body, name);
    assert.equal(answer.headers, wrong.headers, name);
    assert.equal(answer.cookie, '', name);
  }
  assert.ok(!/retry-after/i.test(wrong.headers + lockedRight.headers));
  assert.deepEqual(JSON.parse(wrong.body), { error: 'bad_login', message: "That email or password didn't work. If you've tried several times, wait 15 minutes and try again." });
  const store = storeOf(s);
  assert.ok(store.loginLock(store.userByEmail('sam@example.com').id, Date.now()), 'the right password did not clear the lock');
  assert.equal((await login('li@example.com', 'correct horse battery')).status, 200); // nobody else is affected
});

test('login: the per-visitor window is 10 tries', async () => {
  const s = await server();
  for (let i = 0; i < 10; i += 1) assert.equal((await post(s.base, '/api/auth/login', { email: `nobody${i}@example.com`, password: 'wrong password here' })).status, 401);
  const r = await post(s.base, '/api/auth/login', { email: 'nobody@example.com', password: 'wrong password here' });
  assert.equal(r.status, 429);
  assert.equal((await r.json()).error, 'rate_limited');
});

test('every /api route except health, unlock, auth and legal needs a signed-in cookie', async () => {
  const s = await server();
  for (const p of ['/api/chat', '/api/tts', '/api/stt', '/api/me', '/api/anything-else']) {
    const r = await fetch(s.base + p, { method: p === '/api/me' ? 'GET' : 'POST', headers: { origin: s.base } });
    assert.equal(r.status, 401, p);
    assert.equal((await r.json()).error, 'need_signin', p);
  }
  const made = await api(s.base, '/api/me', { cookie: 'eluvo_sid=made-up-token' });
  assert.equal(made.status, 401);
  for (const p of ['/api/health', '/api/legal/terms', '/api/legal/privacy']) {
    const r = await api(s.base, p);
    assert.equal(r.status, 200, p);
    await r.arrayBuffer();
  }
  assert.equal((await post(s.base, '/api/unlock', { code: 'x' })).status, 200); // no access code is set: unlock answers as before
  // signed in, the voice routes answer as they did (no keys in this test); typed chat outside a call is gone
  const cookie = await signUp(s.base);
  const chat = await post(s.base, '/api/chat', { turns: [{ role: 'user', content: 'hi' }] }, { cookie });
  assert.deepEqual([chat.status, (await chat.json()).error], [410, 'gone']);
  const tts = await post(s.base, '/api/tts', { text: 'hi' }, { cookie });
  assert.deepEqual([tts.status, (await tts.json()).error], [503, 'not_configured']);
  const none = await post(s.base, '/api/anything-else', {}, { cookie });
  assert.equal(none.status, 404);
});

test('with an access code, signup and login need it too', async () => {
  const s = await server({ ...OWNER, ACCESS_CODE: 'let-me-in' });
  const noCode = await post(s.base, '/api/auth/signup', goodSignup());
  assert.deepEqual([noCode.status, (await noCode.json()).error], [401, 'need_code']);
  const code = { headers: { 'x-eluvo-code': 'let-me-in' } };
  const made = await post(s.base, '/api/auth/signup', goodSignup(), code);
  assert.equal(made.status, 201);
  const login = await post(s.base, '/api/auth/login', { email: 'sam@example.com', password: 'correct horse battery' });
  assert.deepEqual([login.status, (await login.json()).error], [401, 'need_code']);
  assert.equal((await post(s.base, '/api/auth/login', { email: 'sam@example.com', password: 'correct horse battery' }, code)).status, 200);
  // the code alone is not a sign-in
  const chat = await post(s.base, '/api/chat', { turns: [{ role: 'user', content: 'hi' }] }, code);
  assert.deepEqual([chat.status, (await chat.json()).error], [401, 'need_signin']);
});

test('a POST from another origin, or with no Origin, is refused with 403', async () => {
  const s = await server();
  const cookie = await signUp(s.base);
  const cases = [
    ['/api/auth/signup', goodSignup({ email: 'li@example.com' })],
    ['/api/auth/login', { email: 'sam@example.com', password: 'correct horse battery' }],
    ['/api/auth/logout', {}],
    ['/api/auth/reset', { token: 'x', password: 'correct horse battery' }],
    ['/api/chat', { turns: [{ role: 'user', content: 'hi' }] }],
    ['/api/tts', { text: 'hi' }],
  ];
  for (const [p, body] of cases) {
    for (const origin of ['https://evil.example', null, 'null', `${s.base}.evil.example`]) {
      const r = await post(s.base, p, body, { origin, cookie });
      assert.equal(r.status, 403, `${p} from ${origin}`);
      assert.equal((await r.json()).error, 'bad_origin', `${p} from ${origin}`);
      assert.equal(cookieOf(r), '');
    }
  }
  assert.equal(storeOf(s).userByEmail('li@example.com'), null);
  assert.equal((await api(s.base, '/api/me', { cookie })).status, 200); // the session was not ended by the foreign logout
  // accounts only work on the site itself: an origin on the allowed list (another site) cannot sign up or sign in
  const listed = await server({ ...OWNER, ALLOWED_ORIGINS: 'https://pages.example' });
  await signUp(listed.base);
  for (const [p, body] of [['/api/auth/signup', goodSignup({ email: 'li@example.com' })], ['/api/auth/login', { email: 'sam@example.com', password: 'correct horse battery' }]]) {
    const r = await post(listed.base, p, body, { origin: 'https://pages.example' });
    assert.deepEqual([r.status, (await r.json()).error, cookieOf(r)], [403, 'bad_origin', ''], p);
  }
  assert.equal(storeOf(listed).userByEmail('li@example.com'), null);
  assert.equal((await api(listed.base, '/api/legal/terms', { origin: null })).status, 200); // a GET needs no Origin at all
});

// One request with a Host header of our choosing (fetch does not allow that).
function rawPost(port, pathname, body, headers) {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify(body);
    const req = http.request({ host: '127.0.0.1', port, path: pathname, method: 'POST', headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(data), ...headers } }, (res) => {
      let text = '';
      res.on('data', (d) => { text += d; });
      res.on('end', () => resolve({ status: res.statusCode, body: JSON.parse(text || '{}') }));
    });
    req.on('error', reject);
    req.end(data);
  });
}

test('a site name pointed at this server is refused even when Origin and Host agree, unless it is PUBLIC_HOST', async () => {
  const s = await server();
  const rebind = await rawPost(s.port, '/api/auth/signup', goodSignup(), { host: 'evil.example', origin: 'http://evil.example' });
  assert.deepEqual([rebind.status, rebind.body.error], [403, 'bad_origin']);
  const unset = await rawPost(s.port, '/api/auth/signup', goodSignup(), { host: 'quest.example.com', origin: 'https://quest.example.com' });
  assert.deepEqual([unset.status, unset.body.error], [403, 'bad_origin']);
  assert.match(s.output(), /Public name: none set/);

  const pub = await server({ ...OWNER, PUBLIC_HOST: 'Quest.Example.com' });
  assert.ok(!/Public name: none set/.test(pub.output()));
  const made = await rawPost(pub.port, '/api/auth/signup', goodSignup(), { host: 'quest.example.com', origin: 'https://quest.example.com' });
  assert.equal(made.status, 201);
  const other = await rawPost(pub.port, '/api/auth/login', { email: 'sam@example.com', password: 'correct horse battery' }, { host: 'evil.example', origin: 'http://evil.example' });
  assert.equal(other.status, 403);
  assert.equal((await post(pub.base, '/api/auth/login', { email: 'sam@example.com', password: 'correct horse battery' })).status, 200); // this computer still works
  await assert.rejects(startServer({ ...OWNER, PUBLIC_HOST: 'https://quest.example.com/some/path' }), /PUBLIC_HOST/);
  assert.ok(fs.readFileSync(new URL('../.env.example', import.meta.url), 'utf8').split('\n').includes('# PUBLIC_HOST='));
});

test('the cookie is HttpOnly and SameSite=Strict, and logout ends the session', async () => {
  const s = await server();
  const r = await post(s.base, '/api/auth/signup', goodSignup());
  const set = r.headers.getSetCookie();
  assert.equal(set.length, 1);
  assert.match(set[0], /^eluvo_sid=[A-Za-z0-9_-]{43}; HttpOnly; SameSite=Strict; Path=\/; Max-Age=2592000$/); // plain http here: no Secure
  const cookie = cookieOf(r);
  const store = storeOf(s);
  const token = cookie.split('=')[1];
  assert.equal(store.tokenByHash(token), null); // the database holds a hash, not the token
  assert.equal((await api(s.base, '/api/me', { cookie })).status, 200);

  // behind the tunnel (https at the visitor's end) the cookie is Secure and has the __Host- prefix
  const https = { headers: { 'x-forwarded-proto': 'https' }, origin: s.base.replace('http:', 'https:') }; // the page itself was loaded over https
  const secure = await post(s.base, '/api/auth/login', { email: 'sam@example.com', password: 'correct horse battery' }, https);
  assert.match(secure.headers.getSetCookie()[0], /^__Host-eluvo_sid=[A-Za-z0-9_-]{43}; HttpOnly; SameSite=Strict; Path=\/; Max-Age=2592000; Secure$/);
  const strict = cookieOf(secure);
  assert.equal((await api(s.base, '/api/me', { cookie: strict, ...https })).status, 200);
  // over https only that cookie counts: the plain name (which a sibling site could plant) is not read, and the other way round
  assert.equal((await api(s.base, '/api/me', { cookie, ...https })).status, 401);
  assert.equal((await api(s.base, '/api/me', { cookie: strict })).status, 401);
  assert.equal((await api(s.base, '/api/me', { cookie: strict.replace('__Host-', ''), ...https })).status, 401);

  const out = await post(s.base, '/api/auth/logout', {}, { cookie });
  assert.equal(out.status, 200);
  assert.match(out.headers.getSetCookie()[0], /^eluvo_sid=; HttpOnly; SameSite=Strict; Path=\/; Max-Age=0$/);
  assert.equal((await api(s.base, '/api/me', { cookie })).status, 401);
  assert.equal((await post(s.base, '/api/auth/logout', {})).status, 200); // logging out twice, or signed out, is fine
  assert.equal((await api(s.base, '/api/me', { cookie: strict, ...https })).status, 200); // the other sign-in is untouched
  // signing out over https clears the cookie by its own name, and ends that session
  const gone = await post(s.base, '/api/auth/logout', {}, { cookie: strict, ...https });
  assert.match(gone.headers.getSetCookie()[0], /^__Host-eluvo_sid=; HttpOnly; SameSite=Strict; Path=\/; Max-Age=0; Secure$/);
  assert.equal((await api(s.base, '/api/me', { cookie: strict, ...https })).status, 401);
});

test('signing in again ends the sign-in this browser had before', async () => {
  const s = await server();
  const first = await signUp(s.base);
  const store = storeOf(s);
  const user = store.userByEmail('sam@example.com');
  const count = () => { const db = openDb(path.join(s.dataDir, 'cquest.db')); try { return db.prepare("SELECT COUNT(*) AS n FROM auth_tokens WHERE user_id = ? AND kind = 'session'").get(user.id).n; } finally { db.close(); } };
  assert.equal(count(), 1);
  const again = await post(s.base, '/api/auth/login', { email: 'sam@example.com', password: 'correct horse battery' }, { cookie: first });
  assert.equal(again.status, 200);
  const second = cookieOf(again);
  assert.notEqual(second, first);
  assert.equal((await api(s.base, '/api/me', { cookie: first })).status, 401, 'the old token is dead');
  assert.equal((await api(s.base, '/api/me', { cookie: second })).status, 200);
  assert.equal(count(), 1);
  // a sign-in from another browser (no cookie sent) leaves this one alone
  const elsewhere = await post(s.base, '/api/auth/login', { email: 'sam@example.com', password: 'correct horse battery' });
  assert.equal((await api(s.base, '/api/me', { cookie: second })).status, 200);
  assert.equal((await api(s.base, '/api/me', { cookie: cookieOf(elsewhere) })).status, 200);
  assert.equal(count(), 2);
  // a wrong password with a cookie ends nothing
  assert.equal((await post(s.base, '/api/auth/login', { email: 'sam@example.com', password: 'wrong password here' }, { cookie: second })).status, 401);
  assert.equal((await api(s.base, '/api/me', { cookie: second })).status, 200);
});

test('reset: a one-time link sets the password, ends every other sign-in, and signs in', async () => {
  const s = await server();
  const oldCookie = await signUp(s.base);
  const store = storeOf(s);
  const user = store.userByEmail('sam@example.com');
  const link = newToken();
  store.addToken({ userId: user.id, hash: link.hash, kind: 'reset', expiresAt: new Date(Date.now() + 3_600_000).toISOString() });

  const weak = await post(s.base, '/api/auth/reset', { token: link.token, password: 'short' });
  assert.deepEqual([weak.status, (await weak.json()).reason], [400, 'too_short']);
  const wrong = await post(s.base, '/api/auth/reset', { token: 'not-the-token', password: 'a brand new password' });
  assert.deepEqual([wrong.status, (await wrong.json()).error], [400, 'bad_token']);
  // a sign-in token is not a reset link
  const sid = await post(s.base, '/api/auth/reset', { token: oldCookie.split('=')[1], password: 'a brand new password' });
  assert.equal(sid.status, 400);

  const r = await post(s.base, '/api/auth/reset', { token: link.token, password: 'a brand new password' });
  assert.equal(r.status, 200);
  const cookie = cookieOf(r);
  assert.equal((await api(s.base, '/api/me', { cookie })).status, 200);
  assert.equal((await api(s.base, '/api/me', { cookie: oldCookie })).status, 401);
  assert.equal((await post(s.base, '/api/auth/reset', { token: link.token, password: 'yet another password' })).status, 400); // used once
  assert.equal((await post(s.base, '/api/auth/login', { email: 'sam@example.com', password: 'correct horse battery' })).status, 401);
  assert.equal((await post(s.base, '/api/auth/login', { email: 'sam@example.com', password: 'a brand new password' })).status, 200);

  const stale = newToken();
  store.addToken({ userId: user.id, hash: stale.hash, kind: 'reset', expiresAt: new Date(Date.now() - 1000).toISOString() });
  assert.equal((await post(s.base, '/api/auth/reset', { token: stale.token, password: 'yet another password' })).status, 400);
});

test('the start-up lines and the set-up notes say what accounts need: who is answered by what, and PUBLIC_HOST for a tunnel', async () => {
  const s = await server();
  assert.match(s.output(), /the owner's replies use Claude Code; everyone else needs ANTHROPIC_API_KEY/);
  assert.ok(!/typing needs ANTHROPIC_API_KEY|MISSING/.test(s.output()), 'the owner can type with no API key');
  assert.match(s.output(), /set PUBLIC_HOST in server\/\.env/);
  const read = (file) => fs.readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8');
  assert.match(read('tools/start.mjs'), /PUBLIC_HOST/);
  assert.match(read('server/README.md'), /`PUBLIC_HOST`[^\n]*tunnel/);
  assert.match(read('server/.env.example'), /PUBLIC_HOST/);
});

test('the legal texts are served with their versions, and wrong methods are refused', async () => {
  const s = await server();
  for (const kind of ['terms', 'privacy']) {
    const body = await (await api(s.base, `/api/legal/${kind}`)).json();
    assert.equal(body.version, CONSENT_VERSIONS[kind]);
    assert.match(body.text, /Draft\. Needs legal review before any pilot\./);
    assert.deepEqual(legalText(kind), body);
  }
  assert.equal(legalText('nope'), null);
  assert.equal(legalText('../auth/common-passwords'), null);
  // the notice is true to how this server is set up: a cloud speech service is named, a local one is "our own server"
  const cloud = await server({ ...OWNER, ELEVENLABS_API_KEY: 'el-key', ELEVENLABS_VOICE_ID: 'voice-1' });
  const cloudText = (await (await api(cloud.base, '/api/legal/privacy')).json()).text.replace(/\s+/g, ' ');
  assert.match(cloudText, /Turning your voice into text is done by ElevenLabs, an outside speech service/);
  assert.match(cloudText, /The voice that reads replies aloud is made by ElevenLabs/);
  assert.ok(!/our own server/.test(cloudText));
  const local = await server({ ...OWNER, STT_PROVIDER: 'openai', OPENAI_BASE_URL: 'http://127.0.0.1:9' });
  const localText = (await (await api(local.base, '/api/legal/privacy')).json()).text.replace(/\s+/g, ' ');
  assert.match(localText, /Turning your voice into text is done on our own server\./);
  assert.ok(!/ElevenLabs|OpenAI/.test(localText));
  const openai = await server({ ...OWNER, OPENAI_API_KEY: 'oa-key' });
  assert.match((await (await api(openai.base, '/api/legal/privacy')).json()).text.replace(/\s+/g, ' '), /done by OpenAI, an outside speech service/);
  const far = await server({ ...OWNER, STT_PROVIDER: 'openai', OPENAI_BASE_URL: 'http://whisper.example.net:9000' });
  const farText = (await (await api(far.base, '/api/legal/privacy')).json()).text.replace(/\s+/g, ' ');
  assert.match(farText, /done by a speech service on another computer/);
  assert.ok(!/our own server/.test(farText));
  assert.equal((await api(s.base, '/api/legal/nope')).status, 404);
  assert.equal((await api(s.base, '/api/auth/login')).status, 405);
  assert.equal((await post(s.base, '/api/me', {})).status, 405);
  assert.equal((await api(s.base, '/api/auth/nope')).status, 404);
});

test('an OWNER_EMAIL that is not an email stops the server with a plain message', async () => {
  await assert.rejects(startServer({ OWNER_EMAIL: 'not-an-email' }), /OWNER_EMAIL/);
});

test('backendFor: the owner gets LLM_BACKEND, others get anthropic, and no API key means not_configured', () => {
  const owner = { id: 'o', email: 'owner@example.com', role: 'owner' };
  const other = { id: 'u', email: 'sam@example.com', role: 'user' };
  const opts = { ownerEmail: ' Owner@Example.COM ' };
  assert.equal(isOwner(owner, opts.ownerEmail), true);
  assert.equal(isOwner({ id: 'x', email: 'OWNER@example.com', role: 'owner' }, opts.ownerEmail), true);
  // the stored role and the email must both say so
  assert.equal(isOwner({ id: 'x', email: 'owner@example.com', role: 'user' }, opts.ownerEmail), false);
  assert.equal(isOwner({ id: 'x', email: 'owner@example.com' }, opts.ownerEmail), false);
  assert.equal(isOwner({ id: 'x', email: 'sam@example.com', role: 'owner' }, opts.ownerEmail), false);
  assert.equal(isOwner({ id: 'x', email: 'owner@example.com', role: 'admin' }, opts.ownerEmail), false);
  assert.equal(backendFor({ id: 'x', email: 'owner@example.com', role: 'user' }, { LLM_BACKEND: 'claude-code', ANTHROPIC_API_KEY: 'k' }, opts).backend, 'anthropic');
  assert.equal(isOwner(other, opts.ownerEmail), false);
  assert.equal(isOwner(owner, ''), false);
  assert.equal(isOwner(null, opts.ownerEmail), false);
  assert.equal(isOwner({ id: 'x', email: '', role: 'owner' }, ''), false);

  const env = { LLM_BACKEND: 'claude-code', ANTHROPIC_API_KEY: 'k', OTHER: '1' };
  const forOwner = backendFor(owner, env, opts);
  assert.equal(forOwner.backend, 'claude-code');
  assert.deepEqual(forOwner.env, env);
  assert.notEqual(forOwner.env, env); // a copy
  assert.equal(backendFor(owner, { ANTHROPIC_API_KEY: 'k' }, opts).backend, 'claude-code'); // the default
  assert.equal(backendFor(owner, {}, opts).backend, 'claude-code'); // the subscription needs no key
  assert.equal(backendFor(owner, { LLM_BACKEND: 'anthropic', ANTHROPIC_API_KEY: 'k' }, opts).backend, 'anthropic');
  assert.throws(() => backendFor(owner, { LLM_BACKEND: 'anthropic' }, opts), (e) => e.code === 'not_configured');

  const forOther = backendFor(other, env, opts);
  assert.equal(forOther.backend, 'anthropic');
  assert.equal(forOther.env.LLM_BACKEND, 'anthropic');
  assert.equal(forOther.env.OTHER, '1');
  assert.equal(env.LLM_BACKEND, 'claude-code'); // the caller's env is not changed
  assert.throws(() => backendFor(other, { LLM_BACKEND: 'claude-code' }, opts), (e) => e.code === 'not_configured' && e.message === 'Kim is not available for this account yet.');
  assert.throws(() => backendFor(other, { ANTHROPIC_API_KEY: '' }, opts), (e) => e.code === 'not_configured');
  assert.equal(backendFor(owner, env, { ownerEmail: '' }).backend, 'anthropic'); // with no owner set, nobody is the owner

  const consents = (value) => ({ consentsOf: () => (value === undefined ? {} : { ai: { value } }) });
  assert.equal(canTalk(other, consents('Yes'), env, opts), null);
  assert.deepEqual(canTalk(other, consents('No'), env, opts), { code: 'no_ai_consent', message: 'You turned off AI replies. Turn them back on in Your profile to talk to Kim.' });
  assert.equal(canTalk(other, consents(undefined), env, opts).code, 'no_ai_consent');
  assert.deepEqual(canTalk(other, consents('Yes'), {}, opts), { code: 'not_configured', message: 'Kim is not available for this account yet.' });
  assert.equal(canTalk(owner, consents('Yes'), {}, opts), null);
});

test('the example settings and the start tool know about accounts', () => {
  const example = fs.readFileSync(new URL('../.env.example', import.meta.url), 'utf8');
  for (const key of ['OWNER_EMAIL=', 'OWNER_SETUP_TOKEN=', '# DATA_DIR=', '# PROFILE_MODEL=claude-haiku-5-5']) assert.ok(example.split('\n').includes(key), key);
  const start = fs.readFileSync(new URL('../../tools/start.mjs', import.meta.url), 'utf8');
  assert.match(start, /askPlain\(rl, "OWNER_EMAIL"/); // asked on the first run and with --keys, and shown as typed
  // uploads: the key is in the example (empty), and the start tool makes one, 32 random bytes, without showing it
  assert.ok(example.split('\n').includes('FILES_KEY='));
  assert.match(start, /saved\.FILES_KEY = crypto\.randomBytes\(32\)\.toString\("hex"\)/);
  assert.ok(!/console\.log\([^)]*saved\.FILES_KEY/.test(start), 'the key is never printed');
});

test('the owner account can only be made with the setup token, and only once', async () => {
  const s = await server();
  const store = storeOf(s);
  const signup = async (overrides) => {
    const r = await post(s.base, '/api/auth/signup', goodSignup({ email: 'owner@example.com', ...overrides }));
    return { status: r.status, cookie: cookieOf(r), body: await r.json() };
  };
  await signUp(s.base); // sam: an ordinary account, to compare answers with
  const taken = await signup({ email: 'sam@example.com' });
  assert.deepEqual([taken.status, taken.body.error], [409, 'email_taken']);

  // no token, a wrong one, a near miss: the same answer a taken email gets, so nothing says whose email this is
  for (const setup_token of [undefined, 'wrong-token-0123456789abcdef', SETUP.slice(0, -1), 42]) { // (the sign-up window allows ten tries in this test)
    const r = await signup({ setup_token });
    assert.deepEqual(r.body, taken.body, JSON.stringify(setup_token));
    assert.equal(r.status, 409);
    assert.equal(r.cookie, '');
  }
  assert.equal(store.userByEmail('owner@example.com'), null);
  assert.equal((await signup({ email: ' OWNER@Example.com ' })).status, 409); // however it is written

  const made = await signup({ setup_token: SETUP });
  assert.equal(made.status, 201);
  assert.equal(made.body.user.owner, true);
  assert.equal(store.userByEmail('owner@example.com').role, 'owner');

  // once there is an owner, the token has no further use
  assert.deepEqual((await signup({ setup_token: SETUP })).body, taken.body);
  const other = await post(s.base, '/api/auth/signup', goodSignup({ email: 'li@example.com', setup_token: SETUP }));
  assert.equal(other.status, 201);
  assert.equal((await other.json()).user.owner, false); // the token never makes anyone else the owner
  assert.deepEqual(store.listUsers().map((u) => u.role).sort(), ['owner', 'user', 'user']);
  assert.ok(!s.output().includes(SETUP) && !s.errors().includes(SETUP), 'the token is never printed');
});

test('with no setup token, or a short one, nobody can make the owner account', async () => {
  for (const env of [{ OWNER_EMAIL: 'owner@example.com' }, { OWNER_EMAIL: 'owner@example.com', OWNER_SETUP_TOKEN: '' }, { OWNER_EMAIL: 'owner@example.com', OWNER_SETUP_TOKEN: 'short-token-23-chars-xx' }]) {
    const s = await server(env);
    for (const setup_token of [undefined, '', env.OWNER_SETUP_TOKEN]) {
      const r = await post(s.base, '/api/auth/signup', goodSignup({ email: 'owner@example.com', setup_token }));
      assert.deepEqual([r.status, (await r.json()).error], [409, 'email_taken'], JSON.stringify([env, setup_token]));
    }
    assert.equal(storeOf(s).userByEmail('owner@example.com'), null);
    assert.equal((await post(s.base, '/api/auth/signup', goodSignup())).status, 201); // everyone else signs up as usual
  }
});

test('an account whose email later becomes OWNER_EMAIL is not the owner: the stored role decides too', async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'eluvo-owner-change-'));
  cleanups.push(() => fs.rmSync(dataDir, { recursive: true, force: true }));
  const first = await startServer({ ...OWNER, DATA_DIR: dataDir });
  await signUp(first.base); // sam@example.com, an ordinary account
  await new Promise((resolve) => { first.child.once('exit', resolve); first.child.kill(); });

  const second = await startServer({ OWNER_EMAIL: 'sam@example.com', OWNER_SETUP_TOKEN: SETUP, DATA_DIR: dataDir }); // the setting now names sam
  cleanups.push(second.stop);
  const login = await post(second.base, '/api/auth/login', { email: 'sam@example.com', password: 'correct horse battery' });
  assert.equal(login.status, 200);
  assert.equal((await login.json()).user.owner, false);
  assert.equal((await (await api(second.base, '/api/me', { cookie: cookieOf(login) })).json()).user.owner, false);
  // and the token cannot be used to take the role over: the email is taken
  const again = await post(second.base, '/api/auth/signup', goodSignup({ setup_token: SETUP }));
  assert.equal(again.status, 409);
  const store = storeOf(second);
  assert.deepEqual(store.listUsers().map((u) => [u.email, u.role]), [['sam@example.com', 'user']]);
});

test('an email with no account keeps no state and is never locked; a flood of them changes nothing for a real account', async () => {
  const s = await server();
  await signUp(s.base);
  const store = storeOf(s);
  const before = JSON.stringify(store.listUsers());
  const tries = [];
  for (let i = 0; i < 7; i += 1) tries.push((await post(s.base, '/api/auth/login', { email: 'nobody@example.com', password: `wrong password ${i}` })).status);
  assert.deepEqual(tries, [401, 401, 401, 401, 401, 401, 401]); // seven tries, never "locked": there is nothing to lock
  assert.equal(JSON.stringify(store.listUsers()), before);
  assert.equal(store.userByEmail('nobody@example.com'), null);
  assert.equal((await post(s.base, '/api/auth/login', { email: 'sam@example.com', password: 'correct horse battery' })).status, 200); // sam is untouched

});

test('a flood of made-up emails from many addresses, through the real routes: the table stays bounded and a real lock stays', async () => {
  let n = 0;
  const guard = createAddressGuard({ maxEntries: 50 });
  const checks = [];
  const { base, store, routes } = await inProcess({
    loginGuard: guard,
    visitor: () => `198.51.${(n >> 8) & 255}.${n & 255}`, // a new address for every request
    verifyPassword: async (pw, stored) => { checks.push(stored === null ? 'dummy' : 'real'); return false; },
  });
  const sam = store.createUser({ email: 'sam@example.com', passwordHash: 'scrypt$stored', role: 'user' });
  for (let i = 0; i < 5; i += 1) store.recordLoginFailure(sam.id, Date.now()); // sam is locked
  const before = JSON.stringify(store.listUsers());
  // straight into the routes, as fast as they will go
  const flood = async (email) => {
    n += 1;
    const res = fakeResponse();
    await assert.rejects(routes.route(fakeRequest('/api/auth/login', { email, password: 'wrong password here' }), res, '/api/auth/login'), (e) => e.status === 401 && e.code === 'bad_login');
  };
  for (let i = 0; i < 3000; i += 1) await flood(`nobody${i}@example.com`);
  assert.equal(guard.size(), 50, 'the address table never grows past its bound');
  assert.equal(checks.length, 3000);
  assert.ok(checks.every((c) => c === 'dummy'));
  assert.equal(JSON.stringify(store.listUsers()), before, 'no row was made or changed for an email with no account');
  assert.ok(store.loginLock(sam.id, Date.now()), 'the real lock is still there');
  // and over HTTP it answers as ever
  n += 1;
  assert.equal((await post(base, '/api/auth/login', { email: 'nobody@example.com', password: 'wrong password here' })).status, 401);
});

// A request and a response that never touch a socket, so a test can say what the peer's address is.
function fakeRequest(pathname, body, { headers = {}, remoteAddress = '203.0.113.9', method = 'POST' } = {}) {
  const req = Readable.from([Buffer.from(JSON.stringify(body))]);
  return Object.assign(req, { method, url: pathname, headers: { host: 'localhost:8787', origin: 'http://localhost:8787', 'content-type': 'application/json', ...headers }, socket: { remoteAddress } });
}
function fakeResponse() {
  const res = { status: 0, headers: {}, body: '' };
  res.writeHead = (status, headers) => { res.status = status; res.headers = headers; };
  res.end = (text) => { res.body = text; };
  return res;
}

test('X-Forwarded-Proto from a peer that is not this computer does not make the cookie Secure', async () => {
  const { store, routes } = await inProcess({ verifyPassword: async () => true });
  store.createUser({ email: 'sam@example.com', passwordHash: 'scrypt$stored', role: 'user' });
  const login = async (opts) => {
    const res = fakeResponse();
    await routes.route(fakeRequest('/api/auth/login', { email: 'sam@example.com', password: 'x' }, opts), res, '/api/auth/login');
    assert.equal(res.status, 200);
    return res.headers['set-cookie'];
  };
  const https = { 'x-forwarded-proto': 'https' };
  // a stranger connecting straight to the server can send the header: it is not believed
  assert.match(await login({ headers: https, remoteAddress: '203.0.113.9' }), /^eluvo_sid=[A-Za-z0-9_-]{43}; HttpOnly; SameSite=Strict; Path=\/; Max-Age=2592000$/);
  assert.match(await login({ headers: https, remoteAddress: '192.168.1.7' }), /^eluvo_sid=/);
  // the tunnel on this computer is believed
  assert.match(await login({ headers: { ...https, origin: 'https://localhost:8787' }, remoteAddress: '127.0.0.1' }), /^__Host-eluvo_sid=[A-Za-z0-9_-]{43}; .*; Secure$/);
  // and then the page must have been an https page too: the same name over plain http is refused (m-6)
  await assert.rejects(login({ headers: https, remoteAddress: '127.0.0.1' }), (e) => e.code === 'bad_origin');
  assert.match(await login({ headers: {}, remoteAddress: '127.0.0.1' }), /^eluvo_sid=/);
});

// The routes in this process, on a throwaway server, so a test can hand them a counting verifier and a clock.
async function inProcess({ verifyPassword, hashPassword, visitor = () => '203.0.113.9', loginGuard = { blocked: () => false, fail() {} } } = {}) {
  class HttpError extends Error {
    constructor(status, code, message) { super(message); this.status = status; this.code = code; }
  }
  const send = (res, status, body, headers = {}) => {
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers });
    res.end(JSON.stringify(body));
  };
  const readJson = async (req) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
  };
  const db = openDb(':memory:');
  const store = createStore(db);
  const routes = createAuthRoutes({
    store, sessions: createSessions(store), loginGuard, ownerEmail: 'owner@example.com', HttpError, readJson, send,
    limit() {}, requireAccess() {}, visitor, verifyPassword, hashPassword,
  });
  const http = await import('node:http');
  const srv = http.createServer(async (req, res) => {
    try {
      if (!(await routes.route(req, res, new URL(req.url, 'http://x').pathname))) send(res, 404, { error: 'not_found' });
    } catch (e) {
      send(res, e.status ?? 500, { error: e.code ?? 'server_error', message: e.message });
    }
  });
  await new Promise((resolve) => srv.listen(0, '127.0.0.1', resolve));
  cleanups.push(() => new Promise((resolve) => { srv.closeAllConnections(); srv.close(resolve); }));
  return { base: `http://127.0.0.1:${srv.address().port}`, store, routes };
}

test('login: unknown email, wrong password and locked account each cost one hash check and give one answer', async () => {
  const calls = [];
  const verifyPassword = async (pw, stored) => {
    calls.push(stored === null ? 'dummy' : 'real');
    return stored !== null && pw === 'correct horse battery';
  };
  const blocked = { on: false };
  const fails = [];
  const { base, store } = await inProcess({ verifyPassword, loginGuard: { blocked: () => blocked.on, fail: (ip) => fails.push(ip) } });
  const user = store.createUser({ email: 'sam@example.com', passwordHash: 'scrypt$stored', role: 'user' });
  const login = async (email, password) => {
    const before = calls.length;
    const r = await post(base, '/api/auth/login', { email, password });
    const headers = JSON.stringify(Object.fromEntries([...r.headers].filter(([name]) => name !== 'date')));
    return { status: r.status, headers, body: await r.text(), checks: calls.slice(before) };
  };
  const unknown = await login('nobody@example.com', 'correct horse battery');
  const wrong = await login('sam@example.com', 'not the password');
  assert.deepEqual(unknown.checks, ['dummy']);
  assert.deepEqual(wrong.checks, ['real']);
  for (let i = 0; i < 4; i += 1) await login('sam@example.com', 'not the password');
  assert.ok(store.loginLock(user.id, Date.now()));
  const lockedRight = await login('sam@example.com', 'correct horse battery');
  const lockedWrong = await login('sam@example.com', 'not the password');
  assert.deepEqual(lockedRight.checks, ['real']); // still exactly one check, of the real hash
  assert.deepEqual(lockedWrong.checks, ['real']);
  for (const answer of [wrong, lockedRight, lockedWrong]) {
    assert.deepEqual([answer.status, answer.body, answer.headers], [unknown.status, unknown.body, unknown.headers]);
  }
  assert.equal(unknown.status, 401);
  assert.equal(fails.length, 8); // every failed try counts against the address, locked or not
  assert.ok(fails.every((ip) => ip === '203.0.113.9'));

  // 429 is only ever about the address, and then nothing is checked at all
  blocked.on = true;
  const limited = await login('sam@example.com', 'correct horse battery');
  assert.deepEqual([limited.status, JSON.parse(limited.body).error, limited.checks], [429, 'rate_limited', []]);
  blocked.on = false;

  // once the lock is over the right password signs in, with one check, and clears the count
  store.clearLoginFailures(user.id);
  for (let i = 0; i < 4; i += 1) await login('sam@example.com', 'not the password');
  const good = await login('sam@example.com', 'correct horse battery');
  assert.deepEqual([good.status, good.checks], [200, ['real']]);
  for (let i = 0; i < 4; i += 1) await login('sam@example.com', 'not the password');
  assert.equal(store.loginLock(user.id, Date.now()), null);
});

test('the login, sign-up and address limits can be set in the settings, and a bad value stops the server', async () => {
  const s = await server({ ...OWNER, LOGIN_PER_WINDOW: '3', SIGNUP_PER_WINDOW: '2', ADDRESS_MAX_FAILS: '50' });
  const login = () => post(s.base, '/api/auth/login', { email: 'nobody@example.com', password: 'wrong password here' });
  for (let i = 0; i < 3; i += 1) assert.equal((await login()).status, 401);
  const limited = await login();
  assert.deepEqual([limited.status, (await limited.json()).error], [429, 'rate_limited']);
  assert.equal((await post(s.base, '/api/auth/signup', goodSignup())).status, 201);
  assert.equal((await post(s.base, '/api/auth/signup', goodSignup({ email: 'li@example.com' }))).status, 201);
  assert.equal((await post(s.base, '/api/auth/signup', goodSignup({ email: 'kai@example.com' }))).status, 429);

  // the address limit: after two failures this address waits 15 minutes, and is told so
  const strict = await server({ ...OWNER, ADDRESS_MAX_FAILS: '2' });
  const fail = () => post(strict.base, '/api/auth/login', { email: 'nobody@example.com', password: 'wrong password here' });
  assert.equal((await fail()).status, 401);
  assert.equal((await fail()).status, 401);
  const blocked = await fail();
  assert.equal(blocked.status, 429);
  assert.match((await blocked.json()).message, /15 minutes/);

  for (const [name, value] of [['LOGIN_PER_WINDOW', '0'], ['SIGNUP_PER_WINDOW', 'lots'], ['ADDRESS_MAX_FAILS', '2.5'], ['SIGNUPS_PER_DAY', '-1'], ['LOGIN_PER_WINDOW', '100000']]) {
    await assert.rejects(startServer({ ...OWNER, [name]: value }), new RegExp(`${name} must be a whole number from`), `${name}=${value}`);
  }
  const example = fs.readFileSync(new URL('../.env.example', import.meta.url), 'utf8');
  for (const key of ['# LOGIN_PER_WINDOW=10', '# SIGNUP_PER_WINDOW=10', '# ADDRESS_MAX_FAILS=20', '# SIGNUPS_PER_DAY=200']) assert.ok(example.split('\n').includes(key), key);
});

test('only so many accounts can be made in a day; the owner\'s own account is not counted out', async () => {
  const s = await server({ ...OWNER, SIGNUPS_PER_DAY: '2', SIGNUP_PER_WINDOW: '50' });
  assert.equal((await post(s.base, '/api/auth/signup', goodSignup())).status, 201);
  assert.equal((await post(s.base, '/api/auth/signup', goodSignup({ email: 'li@example.com' }))).status, 201);
  const full = await post(s.base, '/api/auth/signup', goodSignup({ email: 'kai@example.com' }));
  assert.equal(full.status, 429);
  assert.deepEqual(await full.json(), { error: 'rate_limited', message: 'No more accounts can be made today. Try again tomorrow.' });
  const store = storeOf(s);
  assert.equal(store.userByEmail('kai@example.com'), null);
  // an answer that is wrong is still told so first, and a taken email still says taken: the cap says nothing new
  assert.equal((await post(s.base, '/api/auth/signup', goodSignup({ email: 'kai@example.com', world: 'Mining' }))).status, 400);
  assert.equal((await post(s.base, '/api/auth/signup', goodSignup())).status, 409);
  // the owner, with the setup token, can still make the owner account
  assert.equal((await post(s.base, '/api/auth/signup', goodSignup({ email: 'owner@example.com', setup_token: SETUP }))).status, 201);
  // signing in is not affected
  assert.equal((await post(s.base, '/api/auth/login', { email: 'sam@example.com', password: 'correct horse battery' })).status, 200);
  // yesterday's accounts do not count against today
  const db = openDb(path.join(s.dataDir, 'cquest.db'));
  db.prepare("UPDATE users SET created_at = '2020-01-01T00:00:00.000Z'").run();
  db.close();
  assert.equal((await post(s.base, '/api/auth/signup', goodSignup({ email: 'kai@example.com' }))).status, 201);
});

test('when password checks are backed up, sign-in and sign-up answer 503 busy and nothing is counted against anyone', async () => {
  const busy = async () => { throw Object.assign(new Error('busy'), { code: 'busy' }); };
  const fails = [];
  const { base, store } = await inProcess({ verifyPassword: busy, hashPassword: busy, loginGuard: { blocked: () => false, fail: (ip) => fails.push(ip) } });
  const user = store.createUser({ email: 'sam@example.com', passwordHash: 'scrypt$stored', role: 'user' });
  for (const [p, body] of [['/api/auth/login', { email: 'sam@example.com', password: 'correct horse battery' }], ['/api/auth/login', { email: 'nobody@example.com', password: 'x' }],
    ['/api/auth/signup', goodSignup({ email: 'li@example.com' })]]) {
    const r = await post(base, p, body);
    assert.equal(r.status, 503, p);
    assert.deepEqual(await r.json(), { error: 'busy', message: 'The server is busy. Try again in a moment.' });
  }
  assert.deepEqual(fails, []); // not a wrong password: no address is counted
  assert.equal(store.loginLock(user.id, Date.now()), null);
  assert.equal(store.userByEmail('li@example.com'), null);
});

test('start-up says when the owner account cannot be made yet, and never prints the token', async () => {
  const line = /Owner account: not made yet, and OWNER_SETUP_TOKEN is missing or shorter than 24 characters\. Set it in server\/\.env/;
  for (const env of [{ OWNER_EMAIL: 'owner@example.com' }, { OWNER_EMAIL: 'owner@example.com', OWNER_SETUP_TOKEN: 'too-short-secret' }]) {
    const s = await server(env);
    assert.match(s.output(), line, JSON.stringify(Object.keys(env)));
    assert.ok(!s.output().includes('too-short-secret') && !s.errors().includes('too-short-secret'));
  }
  // a good token: the line says how to make the account, and still not the token
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'eluvo-owner-line-'));
  cleanups.push(() => fs.rmSync(dataDir, { recursive: true, force: true }));
  const first = await startServer({ ...OWNER, DATA_DIR: dataDir });
  assert.ok(!line.test(first.output()));
  assert.match(first.output(), /Owner account: not made yet\. Open account\/signup\.html\?setup=1 and enter your setup code\./);
  assert.ok(!first.output().includes(SETUP));
  assert.equal((await post(first.base, '/api/auth/signup', goodSignup({ email: 'owner@example.com', setup_token: SETUP }))).status, 201);
  await new Promise((resolve) => { first.child.once('exit', resolve); first.child.kill(); });
  // once the owner exists nothing is said, token or no token
  const second = await startServer({ OWNER_EMAIL: 'owner@example.com', DATA_DIR: dataDir });
  cleanups.push(second.stop);
  assert.ok(!/Owner account:/.test(second.output()));
  // and with accounts off, nothing either
  assert.ok(!/Owner account:/.test((await server({})).output()));
});
