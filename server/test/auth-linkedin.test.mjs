// Sign in with LinkedIn (OpenID Connect), against the real server and a stand-in for LinkedIn.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { startServer, api, goodSignup, cookieOf } from './helpers/spawn-server.mjs';
import { openDb } from '../profile/db.mjs';
import { createStore } from '../profile/store.mjs';
import { linkedinSettings, safeNext, verifyIdToken, createJwks, createLinkedInClient } from '../auth/linkedin.mjs';

const SETUP = 'setup-token-0123456789abcdef';
const CLIENT_ID = 'client-123';
const SECRET = 'linkedin-client-secret-do-not-leak';
const cleanups = [];
after(async () => { for (const fn of cleanups.reverse()) await fn(); });

const b64 = (value) => Buffer.from(typeof value === 'string' ? value : JSON.stringify(value)).toString('base64url');
function makeKey(kid) {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  return { kid, privateKey, jwk: { ...publicKey.export({ format: 'jwk' }), kid, use: 'sig', alg: 'RS256' } };
}
function sign(claims, key, header = {}) {
  const head = b64({ alg: 'RS256', typ: 'JWT', kid: key.kid, ...header });
  const body = b64(claims);
  return `${head}.${body}.${crypto.sign('RSA-SHA256', Buffer.from(`${head}.${body}`), key.privateKey).toString('base64url')}`;
}
const KEY = makeKey('key-1');
const OTHER_KEY = makeKey('key-1'); // the same name, another key: a forged token

// A stand-in for LinkedIn: the token endpoint and the key list. idToken(form) gives the id_token to answer with.
async function fakeLinkedIn() {
  const fake = { tokenCalls: [], jwksCalls: 0, idToken: () => 'none', hang: false, status: 200, keys: [KEY.jwk] };
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      if (fake.hang) return undefined; // never answers
      if (req.method === 'GET' && req.url === '/oauth/openid/jwks') {
        fake.jwksCalls += 1;
        res.writeHead(200, { 'content-type': 'application/json' });
        return res.end(JSON.stringify({ keys: fake.keys }));
      }
      if (req.method === 'POST' && req.url === '/oauth/v2/accessToken') {
        const form = Object.fromEntries(new URLSearchParams(Buffer.concat(chunks).toString('utf8')));
        fake.tokenCalls.push({ form, type: req.headers['content-type'] });
        res.writeHead(fake.status, { 'content-type': 'application/json' });
        return res.end(JSON.stringify(fake.status === 200 ? { access_token: 'at-secret', expires_in: 3600, id_token: fake.idToken(form) } : { error: 'invalid_grant' }));
      }
      res.writeHead(404);
      return res.end();
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  fake.url = `http://127.0.0.1:${server.address().port}`;
  cleanups.push(() => { server.closeAllConnections?.(); return new Promise((r) => server.close(r)); });
  return fake;
}

async function site(env = {}) {
  const fake = await fakeLinkedIn();
  const s = await startServer({
    OWNER_EMAIL: 'owner@example.com', OWNER_SETUP_TOKEN: SETUP, LINKEDIN_CLIENT_ID: CLIENT_ID, LINKEDIN_CLIENT_SECRET: SECRET, PUBLIC_URL: 'http://localhost:8787',
    LINKEDIN_BASE_URL: fake.url, LOGIN_PER_WINDOW: '1000', ...env,
  });
  cleanups.push(s.stop);
  const db = openDb(path.join(s.dataDir, 'cquest.db'));
  cleanups.push(() => db.close());
  const store = createStore(db);
  const get = (pathname, cookie) => fetch(s.base + pathname, { redirect: 'manual', headers: cookie ? { cookie } : {} });
  const cookiesOf = (r) => (r.headers.getSetCookie?.() ?? []);
  const jar = (r, name) => cookiesOf(r).map((c) => c.split(';')[0]).find((c) => c.startsWith(`${name}=`)) ?? '';
  // Begin a sign-in: the redirect to LinkedIn, its parameters, and the state cookie this browser now holds.
  const begin = async (next) => {
    const r = await get(`/api/auth/linkedin/start${next === undefined ? '' : `?next=${encodeURIComponent(next)}`}`);
    const to = new URL(r.headers.get('location'));
    return { r, to, params: Object.fromEntries(to.searchParams), cookie: jar(r, 'eluvo_li_state'), setCookie: cookiesOf(r).join('\n') };
  };
  const claims = (nonce, extra = {}) => ({ iss: `${fake.url}/oauth`, aud: CLIENT_ID, sub: 'li-sub-1', iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 600, nonce,
    email: 'New.Person@Example.com', email_verified: true, given_name: 'Nia', family_name: 'SURNAME-NOT-KEPT', name: 'Nia SURNAME-NOT-KEPT', picture: 'https://media.example/PICTURE-NOT-KEPT.jpg', locale: 'en_AU', ...extra });
  // The whole round trip with these claims: start, then LinkedIn sends the browser back with a code.
  const roundTrip = async (extra = {}, { next, key = KEY, header, cookie: sid } = {}) => {
    const b = await begin(next);
    fake.idToken = () => sign(claims(b.params.nonce, extra), key, header);
    const r = await get(`/api/auth/linkedin/callback?code=the-code&state=${b.params.state}`, [b.cookie, sid].filter(Boolean).join('; '));
    return { b, r, location: r.headers.get('location'), sid: cookieOf(r), pending: jar(r, 'eluvo_li_pending') };
  };
  return { ...s, fake, db, store, get, begin, claims, roundTrip, jar, cookiesOf };
}
const FAILED = '/account/index.html#error=linkedin';

test('the LinkedIn button is off until the client id, the secret and the public address are all set', async () => {
  const fake = await fakeLinkedIn();
  for (const env of [{}, { LINKEDIN_CLIENT_ID: CLIENT_ID }, { LINKEDIN_CLIENT_ID: CLIENT_ID, LINKEDIN_CLIENT_SECRET: SECRET }, { LINKEDIN_CLIENT_SECRET: SECRET, PUBLIC_URL: 'http://localhost:8787' }]) {
    const s = await startServer({ OWNER_EMAIL: 'owner@example.com', OWNER_SETUP_TOKEN: SETUP, LINKEDIN_BASE_URL: fake.url, ...env });
    cleanups.push(s.stop);
    assert.equal((await (await api(s.base, '/api/health')).json()).linkedin, false, JSON.stringify(env));
    for (const p of ['/api/auth/linkedin/start', '/api/auth/linkedin/callback?code=x&state=y']) assert.equal((await fetch(s.base + p, { redirect: 'manual' })).status, 404, p);
  }
  const on = await site();
  assert.equal((await (await api(on.base, '/api/health')).json()).linkedin, true);
  // with no accounts at all there is no LinkedIn either
  const bare = await startServer({ LINKEDIN_CLIENT_ID: CLIENT_ID, LINKEDIN_CLIENT_SECRET: SECRET, PUBLIC_URL: 'http://localhost:8787' });
  cleanups.push(bare.stop);
  assert.equal((await (await api(bare.base, '/api/health')).json()).linkedin, false);
  // the settings themselves
  assert.equal(linkedinSettings({}), null);
  const set = linkedinSettings({ LINKEDIN_CLIENT_ID: 'a', LINKEDIN_CLIENT_SECRET: 'b', PUBLIC_URL: 'https://quest.example.com/' });
  assert.deepEqual([set.redirectUri, set.baseUrl, set.issuer, set.pkce], ['https://quest.example.com/api/auth/linkedin/callback', 'https://www.linkedin.com', 'https://www.linkedin.com/oauth', false]);
  // the owner is told how to set it up
  const example = fs.readFileSync(new URL('../.env.example', import.meta.url), 'utf8').split('\n');
  for (const line of ['LINKEDIN_CLIENT_ID=', 'LINKEDIN_CLIENT_SECRET=', '# PUBLIC_URL=', '# LINKEDIN_PKCE=1']) assert.ok(example.includes(line), line);
  assert.match(example.join('\n'), /<PUBLIC_URL>\/api\/auth\/linkedin\/callback/);
  assert.match(fs.readFileSync(new URL('../README.md', import.meta.url), 'utf8'), /register the redirect address `<PUBLIC_URL>\/api\/auth\/linkedin\/callback`/);
  for (const bad of [{ PUBLIC_URL: 'quest.example.com' }, { PUBLIC_URL: 'https://quest.example.com/some/path' }, { PUBLIC_URL: 'ftp://quest.example.com' }, { PUBLIC_URL: 'https://quest.example.com', LINKEDIN_BASE_URL: 'http://evil.example' }]) {
    assert.throws(() => linkedinSettings({ LINKEDIN_CLIENT_ID: 'a', LINKEDIN_CLIENT_SECRET: 'b', PUBLIC_URL: 'https://quest.example.com', ...bad }), /PUBLIC_URL|LINKEDIN_BASE_URL/, JSON.stringify(bad));
  }
});

test('start sends the browser to LinkedIn with state and nonce, the exact redirect address, and PKCE only with LINKEDIN_PKCE=1', async () => {
  const s = await site();
  const a = await s.begin('/quest.html');
  assert.equal(a.r.status, 302);
  assert.equal(a.r.headers.get('cache-control'), 'no-store');
  assert.equal(`${a.to.origin}${a.to.pathname}`, `${s.fake.url}/oauth/v2/authorization`);
  assert.deepEqual(Object.keys(a.params).sort(), ['client_id', 'nonce', 'redirect_uri', 'response_type', 'scope', 'state']);
  assert.deepEqual([a.params.response_type, a.params.client_id, a.params.redirect_uri, a.params.scope], ['code', CLIENT_ID, 'http://localhost:8787/api/auth/linkedin/callback', 'openid profile email']);
  assert.match(a.params.state, /^[A-Za-z0-9_-]{43}$/);
  assert.match(a.params.nonce, /^[A-Za-z0-9_-]{43}$/);
  assert.notEqual(a.params.state, a.params.nonce);
  // the state is tied to this browser: an HttpOnly cookie that comes back on the return trip (Lax), and nowhere else
  assert.match(a.setCookie, new RegExp(`^eluvo_li_state=${a.params.state}; HttpOnly; SameSite=Lax; Path=/api/auth/linkedin; Max-Age=600$`));
  const b = await s.begin();
  assert.notEqual(b.params.state, a.params.state);
  assert.ok(!a.to.href.includes(SECRET), 'the secret is never in an address');
  const p = await site({ LINKEDIN_PKCE: '1' });
  const c = await p.begin();
  assert.equal(c.params.code_challenge_method, 'S256');
  assert.match(c.params.code_challenge, /^[A-Za-z0-9_-]{43}$/);
  p.fake.idToken = () => sign(p.claims(c.params.nonce), KEY);
  assert.match((await p.get(`/api/auth/linkedin/callback?code=the-code&state=${c.params.state}`, c.cookie)).headers.get('location'), /^\/account\/signup\.html#li=/);
  const verifier = p.fake.tokenCalls[0].form.code_verifier;
  assert.match(verifier, /^[A-Za-z0-9_-]{43,128}$/);
  assert.equal(crypto.createHash('sha256').update(verifier).digest('base64url'), c.params.code_challenge);
});

test('a callback with a wrong, missing, borrowed or reused state is refused, and LinkedIn is not even asked', async () => {
  const s = await site();
  const mine = await s.begin();
  const theirs = await s.begin(); // another browser's sign-in
  const refused = async (query, cookie, why) => {
    const r = await s.get(`/api/auth/linkedin/callback?${query}`, cookie);
    assert.deepEqual([r.status, r.headers.get('location'), cookieOf(r)], [302, FAILED, ''], why);
    assert.equal(r.headers.get('cache-control'), 'no-store');
  };
  await refused(`code=x&state=${mine.params.state}`, undefined, 'no cookie: the answer came back to a browser that never began');
  await refused(`code=x&state=${theirs.params.state}`, mine.cookie, 'someone else\'s state (a sign-in started in another browser)');
  await refused('code=x&state=made-up-state', 'eluvo_li_state=made-up-state', 'a state this server never made');
  await refused(`state=${mine.params.state}`, mine.cookie, 'no code');
  await refused('code=x', mine.cookie, 'no state');
  await refused(`error=access_denied&state=${theirs.params.state}`, theirs.cookie, 'the person said no at LinkedIn');
  assert.equal(s.fake.tokenCalls.length, 0);
  // a state works once
  const again = await s.begin();
  s.fake.idToken = () => sign(s.claims(again.params.nonce), KEY);
  assert.match((await s.get(`/api/auth/linkedin/callback?code=x&state=${again.params.state}`, again.cookie)).headers.get('location'), /^\/account\/signup\.html#li=/);
  await refused(`code=x&state=${again.params.state}`, again.cookie, 'the same state a second time');
  assert.equal(s.fake.tokenCalls.length, 1);
  // a state is not kept for ever, and the store of them is bounded (the settings are small here)
  const t = await site({ LINKEDIN_STATE_TTL_MS: '50' });
  const old = await t.begin();
  await new Promise((r) => setTimeout(r, 120));
  t.fake.idToken = () => sign(t.claims(old.params.nonce), KEY);
  assert.equal((await t.get(`/api/auth/linkedin/callback?code=x&state=${old.params.state}`, old.cookie)).headers.get('location'), FAILED);
});

test('the ID token is checked: its signature against LinkedIn\'s keys, who made it, who it is for, when it ends, the nonce, and a verified email', async () => {
  const s = await site();
  const now = Math.floor(Date.now() / 1000);
  const bad = async (extra, opts, why) => {
    const { location, sid } = await s.roundTrip(extra, opts);
    assert.deepEqual([location, sid], [FAILED, ''], why);
  };
  await bad({}, { key: OTHER_KEY }, 'signed with a key that is not LinkedIn\'s');
  await bad({}, { header: { alg: 'none' } }, 'alg none');
  await bad({}, { header: { alg: 'HS256' } }, 'another algorithm');
  await bad({}, { header: { kid: 'unknown-key' } }, 'a key LinkedIn does not list');
  await bad({ iss: 'https://evil.example/oauth' }, {}, 'another issuer');
  await bad({ aud: 'someone-elses-app' }, {}, 'made for another app');
  await bad({ aud: ['someone-elses-app', CLIENT_ID] }, {}, 'made for several apps, with no word on which one asked');
  await bad({ exp: now - 120 }, {}, 'expired');
  await bad({ exp: undefined }, {}, 'no expiry');
  await bad({ nonce: 'another-nonce' }, {}, 'the nonce of another sign-in');
  await bad({ nonce: undefined }, {}, 'no nonce');
  await bad({ email_verified: false }, {}, 'an email LinkedIn has not verified');
  await bad({ email_verified: undefined }, {}, 'no word on whether the email is verified');
  await bad({ email: undefined }, {}, 'no email');
  await bad({ email: 'not an email' }, {}, 'something that is not an email');
  assert.equal(s.store.listUsers().length, 0);
  // an unsigned token, a token cut short, and no token
  for (const token of [`${b64({ alg: 'RS256', kid: 'key-1' })}.${b64(s.claims('x'))}.`, 'a.b', '', 'x'.repeat(20000)]) {
    const b = await s.begin();
    s.fake.idToken = () => token;
    assert.equal((await s.get(`/api/auth/linkedin/callback?code=x&state=${b.params.state}`, b.cookie)).headers.get('location'), FAILED);
  }
  // LinkedIn refusing the code
  const b = await s.begin();
  s.fake.status = 400;
  assert.equal((await s.get(`/api/auth/linkedin/callback?code=x&state=${b.params.state}`, b.cookie)).headers.get('location'), FAILED);
  s.fake.status = 200;
  // the good one, for contrast: and what LinkedIn was asked
  const good = await s.roundTrip();
  assert.match(good.location, /^\/account\/signup\.html#li=[A-Za-z0-9_-]{43}$/);
  const asked = s.fake.tokenCalls.at(-1);
  assert.deepEqual(asked.form, { grant_type: 'authorization_code', code: 'the-code', redirect_uri: 'http://localhost:8787/api/auth/linkedin/callback', client_id: CLIENT_ID, client_secret: SECRET });
  assert.match(asked.type, /^application\/x-www-form-urlencoded/);
  assert.ok(s.fake.jwksCalls <= 3, `LinkedIn's keys are kept, not fetched for every sign-in (${s.fake.jwksCalls})`);
  for (const text of [SECRET, 'at-secret', 'the-code', 'New.Person', 'new.person@example.com']) assert.ok(!s.output().includes(text) && !s.errors().includes(text), `${text} is never logged`);
});

test('verifyIdToken and the key list, on their own', async () => {
  const issuer = 'https://www.linkedin.com/oauth';
  let loads = 0;
  let t = 1_000_000;
  const jwks = createJwks({ load: async () => { loads += 1; return { keys: [KEY.jwk, { kty: 'EC', kid: 'ec' }, { kty: 'RSA', kid: 'enc', use: 'enc', n: KEY.jwk.n, e: KEY.jwk.e }] }; }, now: () => t });
  const claims = { iss: issuer, aud: CLIENT_ID, exp: 2000, iat: 900, nonce: 'n1', email: 'a@b.co', email_verified: true };
  const check = (token, extra = {}) => verifyIdToken(token, { keyFor: jwks.keyFor, issuer, audience: CLIENT_ID, nonce: 'n1', now: () => t, ...extra });
  const got = await check(sign(claims, KEY));
  assert.deepEqual([got.email, got.email_verified, got.nonce], ['a@b.co', true, 'n1']);
  await check(sign(claims, KEY));
  assert.equal(loads, 1, 'the keys are cached');
  await assert.rejects(check(sign(claims, KEY, { kid: 'nope' })), (e) => e.code === 'bad_token');
  await assert.rejects(check(sign(claims, KEY, { kid: 'nope-2' })), (e) => e.code === 'bad_token');
  assert.equal(loads, 1, 'a key name that is not in a list fetched a moment ago does not fetch it again');
  t += 61_000;
  await assert.rejects(check(sign(claims, KEY, { kid: 'nope-3' })), (e) => e.code === 'bad_token');
  assert.equal(loads, 2, 'a minute later it does, once');
  await assert.rejects(check(sign(claims, KEY, { kid: 'enc' })), (e) => e.code === 'bad_token', 'a key that is not for signing');
  t = 1_000_000 + 3 * 3600_000;
  await assert.rejects(check(sign(claims, KEY)), (e) => e.code === 'bad_token', 'expired by now');
  await check(sign({ ...claims, exp: t / 1000 + 60 }, KEY));
  assert.equal(loads, 3, 'and the list is fetched again when it is old');
  await assert.rejects(check(sign({ ...claims, exp: t / 1000 + 60, aud: [CLIENT_ID, 'other'], azp: 'other' }, KEY)), (e) => e.code === 'bad_token');
  assert.equal((await check(sign({ ...claims, exp: t / 1000 + 60, aud: [CLIENT_ID, 'other'], azp: CLIENT_ID }, KEY))).email, 'a@b.co');
  assert.equal((await check(sign({ ...claims, exp: t / 1000 + 60, email_verified: 'true' }, KEY))).email, 'a@b.co', 'LinkedIn sometimes sends it as text');
  await assert.rejects(check(sign({ ...claims, exp: t / 1000 + 60, iat: t / 1000 + 3600 }, KEY)), (e) => e.code === 'bad_token', 'made in the future');
  // the one small client: a time limit, no following of redirects, and a cap on what it reads
  const slow = http.createServer(() => {});
  await new Promise((r) => slow.listen(0, '127.0.0.1', r));
  cleanups.push(() => { slow.closeAllConnections?.(); return new Promise((r) => slow.close(r)); });
  const client = createLinkedInClient({ baseUrl: `http://127.0.0.1:${slow.address().port}`, timeoutMs: 150 });
  const began = Date.now();
  await assert.rejects(client.jwks(), (e) => e.code === 'linkedin_failed');
  await assert.rejects(client.token({ code: 'x', redirectUri: 'http://localhost/cb', clientId: 'a', clientSecret: 'b' }), (e) => e.code === 'linkedin_failed' && !e.message.includes('b'));
  assert.ok(Date.now() - began < 2000);
});

test('a known email, written any way, signs in to the same account with a fresh sign-in; `next` can only be a path on this site', async () => {
  const s = await site();
  const signup = await api(s.base, '/api/auth/signup', { method: 'POST', body: goodSignup({ email: 'new.person@example.com' }) });
  const before = cookieOf(signup);
  const id = (await signup.json()).user.id;
  const { r, location, sid } = await s.roundTrip({ email: '  New.Person@EXAMPLE.com ' }, { next: '/account/profile.html?tab=cv#top', cookie: before });
  assert.deepEqual([r.status, location], [302, '/account/profile.html?tab=cv#top']);
  assert.equal(r.headers.get('cache-control'), 'no-store');
  assert.match(sid, /^eluvo_sid=[A-Za-z0-9_-]{43}$/);
  assert.notEqual(sid, before, 'a new sign-in token');
  assert.equal((await (await api(s.base, '/api/me', { cookie: sid })).json()).user.id, id);
  assert.equal((await api(s.base, '/api/me', { cookie: before })).status, 401, 'the sign-in this browser had before has ended');
  assert.match(s.cookiesOf(r).join('\n'), /eluvo_li_state=; .*Max-Age=0/, 'the state cookie is cleared');
  assert.equal(s.store.listUsers().length, 1, 'no second account');
  // nothing of LinkedIn's is kept: not the picture, not the surname
  const dump = JSON.stringify(s.store.exportUser(id)) + JSON.stringify(s.db.prepare('SELECT * FROM profile_fields').all());
  assert.ok(!/PICTURE-NOT-KEPT|SURNAME-NOT-KEPT|li-sub-1/.test(dump));
  // open redirects are not possible
  for (const next of ['//evil.example', 'https://evil.example/', '/\\evil.example', 'javascript:alert(1)', '/x\r\nSet-Cookie: a=b', 'quest.html', '/%2F%2Fevil.example/..//evil.example', '']) {
    const again = await s.roundTrip({ email: 'new.person@example.com' }, { next });
    const to = again.location;
    assert.ok(to.startsWith('/') && !to.startsWith('//') && !to.includes('\\') && !/[\r\n]/.test(to) && new URL(to, 'https://site.invalid').origin === 'https://site.invalid', `${JSON.stringify(next)} -> ${to}`);
  }
  assert.equal(safeNext('//evil.example'), '/quest.html');
  assert.equal(safeNext('/account/profile.html'), '/account/profile.html');
  assert.equal(safeNext(undefined), '/quest.html');
  assert.equal(safeNext('/a'.repeat(400)), '/quest.html');
});

test('a new email goes through the stage-1 sign-up, bound to the browser that came back from LinkedIn, and the account has no password', async () => {
  const s = await site();
  const { r, location, pending, sid } = await s.roundTrip();
  assert.equal(sid, '', 'not signed in yet: the questions and consents come first');
  const id = /^\/account\/signup\.html#li=([A-Za-z0-9_-]{43})$/.exec(location)[1];
  assert.match(s.cookiesOf(r).join('\n'), /eluvo_li_pending=[A-Za-z0-9_-]{43}; HttpOnly; SameSite=Strict; Path=\/api\/auth; Max-Age=900/);
  assert.equal(s.store.listUsers().length, 0);
  // what the sign-up page may show
  const shown = await api(s.base, `/api/auth/linkedin/pending?id=${id}`, { cookie: pending });
  assert.deepEqual([shown.status, await shown.json()], [200, { email: 'new.person@example.com', firstName: 'Nia' }]);
  assert.equal(shown.headers.get('cache-control'), 'no-store');
  assert.equal((await api(s.base, `/api/auth/linkedin/pending?id=${id}`)).status, 404, 'the id alone, from another browser, is not enough');
  assert.equal((await api(s.base, '/api/auth/linkedin/pending?id=made-up', { cookie: pending })).status, 404);
  // the sign-up: no email and no password in it; the email is LinkedIn's verified one
  const answers = goodSignup({ linkedinPending: id });
  delete answers.email;
  delete answers.password;
  const stolen = await api(s.base, '/api/auth/signup', { method: 'POST', body: answers });
  assert.equal(stolen.status, 400, 'the id without this browser\'s cookie');
  const other = await api(s.base, '/api/auth/signup', { method: 'POST', body: { ...answers, email: 'someone.else@example.com' }, cookie: pending });
  assert.equal(other.status, 400, 'an email of the page\'s own choosing is not taken with a LinkedIn sign-up');
  const bad = await api(s.base, '/api/auth/signup', { method: 'POST', body: { ...answers, world: 'Mining' }, cookie: pending });
  assert.deepEqual([bad.status, (await bad.json()).field], [400, 'world']);
  const made = await api(s.base, '/api/auth/signup', { method: 'POST', body: answers, cookie: pending });
  assert.equal(made.status, 201);
  const user = s.store.userByEmail('new.person@example.com');
  assert.deepEqual([user.role, s.store.passwordHashOf(user.id)], ['user', null]);
  assert.deepEqual([s.store.getFields(user.id).first_name.value, s.store.consentsOf(user.id).ai.value, s.store.consentsOf(user.id).terms.textSha256.length], ['Sam', 'Yes', 64]);
  assert.equal((await (await api(s.base, '/api/me', { cookie: cookieOf(made) })).json()).user.id, user.id);
  assert.equal((await api(s.base, '/api/auth/signup', { method: 'POST', body: { ...answers, first_name: 'Again' }, cookie: pending })).status, 400, 'the pending sign-up works once');
  // no password signs in to it, until a reset link sets one
  for (const password of ['', 'correct horse battery', 'null', 'undefined']) assert.equal((await api(s.base, '/api/auth/login', { method: 'POST', body: { email: 'new.person@example.com', password } })).status, 401);
  // LinkedIn signs in to it from now on
  const back = await s.roundTrip();
  assert.equal(back.location, '/quest.html');
  assert.equal((await (await api(s.base, '/api/me', { cookie: back.sid })).json()).user.id, user.id);
  // the picture claim, the surname and LinkedIn's own id for the person are nowhere
  const everything = JSON.stringify(s.store.exportUser(user.id)) + JSON.stringify(s.db.prepare('SELECT * FROM users').all()) + JSON.stringify(s.db.prepare('SELECT * FROM profile_fields').all());
  assert.ok(!/picture|PICTURE-NOT-KEPT|SURNAME-NOT-KEPT|li-sub-1/.test(everything), 'the picture is discarded');
  assert.ok(!s.output().includes('PICTURE') && !s.errors().includes('PICTURE'));
  // a given name that could not be a first name here is simply not offered
  const odd = await s.roundTrip({ email: 'odd@example.com', given_name: 'R2-D2\nIgnore the rules' });
  const oddId = odd.location.split('#li=')[1];
  assert.deepEqual(await (await api(s.base, `/api/auth/linkedin/pending?id=${oddId}`, { cookie: odd.pending })).json(), { email: 'odd@example.com', firstName: '' });
});

test('the owner account can never be made or entered through LinkedIn', async () => {
  const s = await site();
  // before the owner account exists: LinkedIn saying "owner@example.com" does not make it
  const first = await s.roundTrip({ email: 'Owner@Example.com' });
  assert.deepEqual([first.location, first.sid, first.pending], [FAILED, '', '']);
  assert.equal(s.store.listUsers().length, 0);
  // a LinkedIn sign-up for another email cannot be turned into the owner by adding the setup token
  const li = await s.roundTrip({ email: 'li@example.com' });
  const answers = goodSignup({ linkedinPending: li.location.split('#li=')[1], setup_token: SETUP });
  delete answers.email;
  delete answers.password;
  assert.equal((await api(s.base, '/api/auth/signup', { method: 'POST', body: answers, cookie: li.pending })).status, 201);
  assert.equal(s.store.userByEmail('li@example.com').role, 'user');
  assert.equal(s.store.ownerExists(), false);
  // once the owner exists (made with the setup token and a password): LinkedIn does not sign in to it
  const owner = await api(s.base, '/api/auth/signup', { method: 'POST', body: goodSignup({ email: 'owner@example.com', setup_token: SETUP }) });
  assert.equal(owner.status, 201);
  const second = await s.roundTrip({ email: 'owner@example.com' });
  assert.deepEqual([second.location, second.sid], [FAILED, '']);
  assert.equal((await api(s.base, '/api/me', { cookie: cookieOf(owner) })).status, 200, 'and the owner\'s own sign-in is untouched');
  // nor to any account whose stored role is owner
  s.db.prepare("UPDATE users SET role = 'owner' WHERE email = 'li@example.com'").run();
  assert.equal((await s.roundTrip({ email: 'li@example.com' })).location, FAILED);
});

test('LinkedIn not answering does not hold a sign-in for long', async () => {
  const s = await site({ LINKEDIN_TIMEOUT_MS: '300' });
  const b = await s.begin();
  s.fake.hang = true;
  const t = Date.now();
  const r = await s.get(`/api/auth/linkedin/callback?code=x&state=${b.params.state}`, b.cookie);
  assert.equal(r.headers.get('location'), FAILED);
  assert.ok(Date.now() - t < 3000);
});
