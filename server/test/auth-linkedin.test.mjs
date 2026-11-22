// Sign in with LinkedIn (OpenID Connect), against the real server and a stand-in for LinkedIn.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { startServer, api, goodSignup, cookieOf } from './helpers/spawn-server.mjs';
import { openDb } from '../profile/db.mjs';
import { createStore } from '../profile/store.mjs';
import { linkedinSettings, safeNext, verifyIdToken, createJwks, createLinkedInClient, createHeld, checkPublicUrl } from '../auth/linkedin.mjs';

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
    LINKEDIN_BASE_URL: fake.url, LOGIN_PER_WINDOW: '1000', ADDRESS_MAX_FAILS: '10000', ...env,
  });
  cleanups.push(s.stop);
  const db = openDb(path.join(s.dataDir, 'cquest.db'));
  cleanups.push(() => db.close());
  const store = createStore(db);
  const get = (pathname, cookie) => fetch(s.base + pathname, { redirect: 'manual', headers: cookie ? { cookie } : {} });
  const cookiesOf = (r) => (r.headers.getSetCookie?.() ?? []);
  const jar = (r, name) => cookiesOf(r).map((c) => c.split(';')[0]).find((c) => c.startsWith(`${name}=`)) ?? '';
  // Begin a sign-in: the redirect to LinkedIn, its parameters, and the state cookie this browser now holds.
  const begin = async (next, headers = {}) => {
    const r = await fetch(`${s.base}/api/auth/linkedin/start${next === undefined ? '' : `?next=${encodeURIComponent(next)}`}`, { redirect: 'manual', headers });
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
  // An account made through LinkedIn: the round trip, then the sign-up questions. { user, sid }
  const liAccount = async (extra = {}) => {
    const trip = await roundTrip(extra);
    const answers = goodSignup({ linkedinPending: trip.location.split('#li=')[1] });
    delete answers.email;
    delete answers.password;
    const made = await api(s.base, '/api/auth/signup', { method: 'POST', body: answers, cookie: trip.pending });
    if (made.status !== 201) throw new Error(`LinkedIn sign-up failed: ${made.status} ${await made.text()}`);
    return { user: (await made.json()).user, sid: cookieOf(made), made };
  };
  // Connect LinkedIn to the signed-in account `sid`: begin, then LinkedIn sends the browser back (with no sign-in cookie).
  const connect = async (sid, extra = {}) => {
    const r0 = await get('/api/auth/linkedin/connect', sid);
    const to = new URL(r0.headers.get('location'), s.base);
    const b = { r: r0, to, params: Object.fromEntries(to.searchParams), cookie: jar(r0, 'eluvo_li_state') };
    fake.idToken = () => sign(claims(b.params.nonce, extra), KEY);
    const r = await get(`/api/auth/linkedin/callback?code=the-code&state=${b.params.state}`, b.cookie);
    return { b, r, location: r.headers.get('location'), sid: cookieOf(r) };
  };
  return { ...s, fake, db, store, get, begin, claims, roundTrip, liAccount, connect, jar, cookiesOf };
}
const FAILED = '/account/index.html#error=linkedin';
const HAS_ACCOUNT = '/account/index.html#error=linkedin_has_account';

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
  const claims = { iss: issuer, aud: CLIENT_ID, exp: 2000, iat: 900, nonce: 'n1', email: 'a@example.com', email_verified: true };
  const check = (token, extra = {}) => verifyIdToken(token, { keyFor: jwks.keyFor, issuer, audience: CLIENT_ID, nonce: 'n1', now: () => t, ...extra });
  const got = await check(sign(claims, KEY));
  assert.deepEqual([got.email, got.email_verified, got.nonce], ['a@example.com', true, 'n1']);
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
  assert.equal((await check(sign({ ...claims, exp: t / 1000 + 60, aud: [CLIENT_ID, 'other'], azp: CLIENT_ID }, KEY))).email, 'a@example.com');
  assert.equal((await check(sign({ ...claims, exp: t / 1000 + 60, email_verified: 'true' }, KEY))).email, 'a@example.com', 'LinkedIn sometimes sends it as text');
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

test('an account that has the email is never signed in to by its email: with a password or without, LinkedIn is told to sign in and connect', async () => {
  const s = await site();
  const signup = await api(s.base, '/api/auth/signup', { method: 'POST', body: goodSignup({ email: 'new.person@example.com' }) });
  const before = cookieOf(signup);
  const id = (await signup.json()).user.id;
  // an attacker's LinkedIn account that carries the victim's (verified) email does not get the victim's account
  const { r, location, sid, pending } = await s.roundTrip({ email: '  New.Person@EXAMPLE.com ', sub: 'attacker-sub' }, { next: '/account/profile.html' });
  assert.deepEqual([r.status, location, sid, pending], [302, HAS_ACCOUNT, '', '']);
  assert.equal(r.headers.get('cache-control'), 'no-store');
  assert.match(s.cookiesOf(r).join('\n'), /eluvo_li_state=; .*Max-Age=0/, 'the state cookie is cleared');
  assert.equal((await api(s.base, '/api/me', { cookie: before })).status, 200, 'the sign-in that browser had is untouched');
  assert.equal(s.store.listUsers().length, 1, 'no second account');
  assert.equal(s.db.prepare('SELECT linkedin_sub_hash AS h FROM users WHERE id = ?').get(id).h, null, 'and nothing was connected');
  // the same for an account that has no password (made through LinkedIn by someone else's LinkedIn id)
  const li = await s.liAccount({ email: 'li@example.com', sub: 'li-sub-A' });
  const other = await s.roundTrip({ email: 'li@example.com', sub: 'li-sub-B' });
  assert.deepEqual([other.location, other.sid, other.pending], [HAS_ACCOUNT, '', '']);
  assert.equal((await api(s.base, '/api/me', { cookie: li.sid })).status, 200);
  assert.equal(s.store.listUsers().length, 2);
});

test('an account made through LinkedIn is found by the hash of LinkedIn\'s id alone: it signs in after its email changes there; `next` can only be a path on this site', async () => {
  const s = await site();
  const made = await s.liAccount({ email: 'first@example.com', sub: 'li-sub-7' });
  const row = s.db.prepare('SELECT email, linkedin_sub_hash AS h, password_hash AS p FROM users WHERE id = ?').get(made.user.id);
  assert.deepEqual([row.email, row.h, row.p], ['first@example.com', crypto.createHash('sha256').update('li-sub-7').digest('hex'), null], 'only the hash of the id is kept');
  // the email changed at LinkedIn (and is not even verified yet): the same account, by the id
  for (const extra of [{ email: 'changed@example.com' }, { email: 'changed@example.com', email_verified: false }, { email: undefined }]) {
    const back = await s.roundTrip({ sub: 'li-sub-7', ...extra }, { next: '/account/profile.html?tab=cv#top', cookie: made.sid });
    assert.deepEqual([back.r.status, back.location], [302, '/account/profile.html?tab=cv#top'], JSON.stringify(extra));
    assert.match(back.sid, /^eluvo_sid=[A-Za-z0-9_-]{43}$/);
    assert.equal((await (await api(s.base, '/api/me', { cookie: back.sid })).json()).user.id, made.user.id);
  }
  assert.equal((await api(s.base, '/api/me', { cookie: made.sid })).status, 401, 'the sign-in this browser had before has ended');
  assert.deepEqual(s.store.listUsers().map((u) => u.email), ['first@example.com'], 'no second account, and the account keeps its own email');
  // another LinkedIn id with a new email is a new person: the sign-up questions
  const stranger = await s.roundTrip({ sub: 'li-sub-8', email: 'changed@example.com' });
  assert.match(stranger.location, /^\/account\/signup\.html#li=/);
  // a token with no id at all is refused
  assert.equal((await s.roundTrip({ sub: undefined, email: 'nobody@example.com' })).location, FAILED);
  assert.equal((await s.roundTrip({ sub: '', email: 'nobody@example.com' })).location, FAILED);
  // nothing of LinkedIn's is kept: not the picture, not the surname, not the id itself
  const dump = JSON.stringify(s.store.exportUser(made.user.id)) + JSON.stringify(s.db.prepare('SELECT * FROM users').all()) + JSON.stringify(s.db.prepare('SELECT * FROM profile_fields').all());
  assert.ok(!/PICTURE-NOT-KEPT|SURNAME-NOT-KEPT|li-sub-7/.test(dump));
  assert.ok(!JSON.stringify(s.store.exportUser(made.user.id)).includes(row.h), 'the hash is not part of the download');
  // open redirects are not possible
  for (const next of ['//evil.example', 'https://evil.example/', '/\\evil.example', 'javascript:alert(1)', '/x\r\nSet-Cookie: a=b', 'quest.html', '/%2F%2Fevil.example/..//evil.example', '']) {
    const again = await s.roundTrip({ sub: 'li-sub-7' }, { next });
    const to = again.location;
    assert.ok(to.startsWith('/') && !to.startsWith('//') && !to.includes('\\') && !/[\r\n]/.test(to) && new URL(to, 'https://site.invalid').origin === 'https://site.invalid', `${JSON.stringify(next)} -> ${to}`);
  }
  assert.equal(safeNext('//evil.example'), '/quest.html');
  assert.equal(safeNext('/account/profile.html'), '/account/profile.html');
  assert.equal(safeNext(undefined), '/quest.html');
  assert.equal(safeNext('/a'.repeat(400)), '/quest.html');
});

test('connect: a signed-in person with a password ties LinkedIn to their account, only when LinkedIn\'s verified email is the account\'s; disconnect needs a password', async () => {
  const s = await site();
  const signup = await api(s.base, '/api/auth/signup', { method: 'POST', body: goodSignup({ email: 'pat@example.com' }) });
  const sid = cookieOf(signup);
  const id = (await signup.json()).user.id;
  const hashOf = () => s.db.prepare('SELECT linkedin_sub_hash AS h FROM users WHERE id = ?').get(id).h;
  assert.deepEqual((await (await api(s.base, '/api/me', { cookie: sid })).json()).signIn, { password: true, linkedin: false });
  // only for a signed-in person
  assert.equal((await s.get('/api/auth/linkedin/connect')).status, 401);
  assert.equal(s.fake.tokenCalls.length, 0);
  // LinkedIn says another email: nothing is connected
  const wrong = await s.connect(sid, { email: 'someone.else@example.com', sub: 'li-sub-9' });
  assert.deepEqual([wrong.r.status, wrong.location, wrong.sid, hashOf()], [302, '/account/profile.html#error=linkedin_email', '', null]);
  const unverified = await s.connect(sid, { email: 'pat@example.com', email_verified: false, sub: 'li-sub-9' });
  assert.deepEqual([unverified.location, hashOf()], ['/account/profile.html#error=linkedin_email', null]);
  // the same email: connected. The way back from LinkedIn carries no sign-in cookie (it is SameSite=Strict), and needs none.
  const ok = await s.connect(sid, { email: ' Pat@Example.com', sub: 'li-sub-9' });
  assert.equal(`${ok.b.to.origin}${ok.b.to.pathname}`, `${s.fake.url}/oauth/v2/authorization`);
  assert.deepEqual([ok.r.status, ok.location, ok.sid], [302, '/account/profile.html#linkedin=connected', ''], 'connected, and no new sign-in is made by it');
  assert.equal(hashOf(), crypto.createHash('sha256').update('li-sub-9').digest('hex'));
  assert.deepEqual((await (await api(s.base, '/api/me', { cookie: sid })).json()).signIn, { password: true, linkedin: true });
  // from now on LinkedIn signs in to it
  const back = await s.roundTrip({ sub: 'li-sub-9', email: 'pat@example.com' });
  assert.equal(back.location, '/quest.html');
  assert.equal((await (await api(s.base, '/api/me', { cookie: back.sid })).json()).user.id, id);
  // a connect that was begun cannot be finished as a sign-in by someone else's state, and works once
  assert.equal((await s.get(`/api/auth/linkedin/callback?code=x&state=${ok.b.params.state}`, ok.b.cookie)).headers.get('location'), '/account/index.html#error=linkedin');
  // disconnect: this site's own page, a signed-in person
  assert.equal((await api(s.base, '/api/auth/linkedin/disconnect', { method: 'POST' })).status, 401);
  assert.equal((await api(s.base, '/api/auth/linkedin/disconnect', { method: 'POST', cookie: back.sid, origin: 'https://evil.example' })).status, 403);
  assert.equal((await api(s.base, '/api/auth/linkedin/disconnect', { cookie: back.sid })).status, 405);
  assert.ok(hashOf());
  const off = await api(s.base, '/api/auth/linkedin/disconnect', { method: 'POST', cookie: back.sid });
  assert.deepEqual([off.status, await off.json(), hashOf()], [200, { ok: true, signIn: { password: true, linkedin: false } }, null]);
  assert.equal((await s.roundTrip({ sub: 'li-sub-9', email: 'pat@example.com' })).location, HAS_ACCOUNT, 'LinkedIn no longer signs in to it');
  // an account with no password cannot disconnect: it would have no way in
  const li = await s.liAccount({ email: 'li@example.com', sub: 'li-sub-A' });
  const stuck = await api(s.base, '/api/auth/linkedin/disconnect', { method: 'POST', cookie: li.sid });
  assert.deepEqual([stuck.status, (await stuck.json()).error], [409, 'need_password']);
  assert.ok(s.db.prepare('SELECT linkedin_sub_hash AS h FROM users WHERE id = ?').get(li.user.id).h);
  assert.equal((await s.roundTrip({ sub: 'li-sub-A' })).location, '/quest.html');
});

test('a LinkedIn id that another account already holds cannot be connected to a second one', async () => {
  const s = await site();
  const first = await s.liAccount({ email: 'first@example.com', sub: 'li-shared' });
  const signup = await api(s.base, '/api/auth/signup', { method: 'POST', body: goodSignup({ email: 'second@example.com' }) });
  const second = (await signup.json()).user.id;
  const tried = await s.connect(cookieOf(signup), { email: 'second@example.com', sub: 'li-shared' });
  assert.equal(tried.location, '/account/profile.html#error=linkedin_in_use');
  const rows = Object.fromEntries(s.db.prepare('SELECT id, linkedin_sub_hash AS h FROM users').all().map((r) => [r.id, r.h]));
  assert.equal(rows[second], null);
  assert.equal(rows[first.user.id], crypto.createHash('sha256').update('li-shared').digest('hex'));
  // the database itself holds the line: one account per LinkedIn id
  assert.throws(() => s.store.setLinkedinSub(second, rows[first.user.id]), /sub_taken/);
  const back = await s.roundTrip({ sub: 'li-shared', email: 'second@example.com' });
  assert.equal((await (await api(s.base, '/api/me', { cookie: back.sid })).json()).user.id, first.user.id, 'the id still signs in to the account that had it');
});

test('LinkedIn sign-in needs the access code like a password sign-in, and stops for an address with too many failed exchanges', async () => {
  const s = await site({ ACCESS_CODE: 'pilot-code-123', ADDRESS_MAX_FAILS: '3' });
  // a plain link, with no code: back to the sign-in page, and LinkedIn is never reached
  const plain = await s.get('/api/auth/linkedin/start');
  assert.deepEqual([plain.status, plain.headers.get('location'), s.cookiesOf(plain).length], [302, '/account/index.html#error=need_code', 0]);
  // the page asks with the code, and is given the address to go to
  const none = await fetch(`${s.base}/api/auth/linkedin/start?json=1`);
  assert.deepEqual([none.status, (await none.json()).error], [401, 'need_code']);
  const wrong = await fetch(`${s.base}/api/auth/linkedin/start?json=1`, { headers: { 'x-eluvo-code': 'not-the-code' } });
  assert.deepEqual([wrong.status, s.cookiesOf(wrong).length], [401, 0]);
  await wrong.arrayBuffer();
  const ok = await fetch(`${s.base}/api/auth/linkedin/start?json=1&next=${encodeURIComponent('/quest.html')}`, { headers: { 'x-eluvo-code': 'pilot-code-123' } });
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get('cache-control'), 'no-store');
  const to = new URL((await ok.json()).url);
  assert.equal(`${to.origin}${to.pathname}`, `${s.fake.url}/oauth/v2/authorization`);
  const stateCookie = s.jar(ok, 'eluvo_li_state');
  assert.equal(stateCookie, `eluvo_li_state=${to.searchParams.get('state')}`);
  s.fake.idToken = () => sign(s.claims(to.searchParams.get('nonce')), KEY);
  const back = await s.get(`/api/auth/linkedin/callback?code=c&state=${to.searchParams.get('state')}`, stateCookie);
  assert.match(back.headers.get('location'), /^\/account\/signup\.html#li=/, 'a sign-in that began with the code goes through');
  // the sign-up it leads to needs the code as well
  const answers = goodSignup({ linkedinPending: back.headers.get('location').split('#li=')[1] });
  delete answers.email;
  delete answers.password;
  assert.equal((await api(s.base, '/api/auth/signup', { method: 'POST', body: answers, cookie: s.jar(back, 'eluvo_li_pending') })).status, 401);
  assert.equal((await api(s.base, '/api/auth/signup', { method: 'POST', body: answers, cookie: s.jar(back, 'eluvo_li_pending'), headers: { 'x-eluvo-code': 'pilot-code-123' } })).status, 201);
  // failed sign-ins are counted against the address, like wrong passwords: after three, LinkedIn sign-in stops for it
  for (let i = 0; i < 3; i += 1) {
    const b = await s.begin(undefined, { 'x-eluvo-code': 'pilot-code-123' });
    s.fake.idToken = () => sign(s.claims('not-the-nonce'), KEY);
    assert.equal((await s.get(`/api/auth/linkedin/callback?code=c&state=${b.params.state}`, b.cookie)).headers.get('location'), FAILED);
  }
  const calls = s.fake.tokenCalls.length;
  const blocked = await fetch(`${s.base}/api/auth/linkedin/start?json=1`, { headers: { 'x-eluvo-code': 'pilot-code-123' } });
  assert.deepEqual([blocked.status, (await blocked.json()).error], [429, 'rate_limited']);
  const nav = await fetch(`${s.base}/api/auth/linkedin/start`, { redirect: 'manual', headers: { 'x-eluvo-code': 'pilot-code-123' } });
  assert.equal(nav.headers.get('location'), '/account/index.html#error=rate_limited');
  assert.equal(s.fake.tokenCalls.length, calls);
});

test('a callback with a bad state counts against nobody: another site cannot use it to lock an address out of signing in', async () => {
  const s = await site({ ADDRESS_MAX_FAILS: '3' });
  const signup = await api(s.base, '/api/auth/signup', { method: 'POST', body: goodSignup({ email: 'pat@example.com' }) });
  assert.equal(signup.status, 201);
  const real = await s.begin();
  // what any page on any site can make a visitor's browser do: 50 callbacks with a made-up, missing or borrowed state
  for (let i = 0; i < 50; i += 1) {
    const state = i % 3 === 0 ? '' : i % 3 === 1 ? crypto.randomBytes(32).toString('base64url') : real.params.state; // the last: a real state, without this browser's cookie
    const r = await s.get(`/api/auth/linkedin/callback?code=x&state=${state}`, i % 2 ? `eluvo_li_state=${crypto.randomBytes(32).toString('base64url')}` : '');
    assert.equal(r.headers.get('location'), FAILED);
  }
  assert.equal(s.fake.tokenCalls.length, 0);
  // password sign-in from that same address still works, first time
  const login = await api(s.base, '/api/auth/login', { method: 'POST', body: { email: 'pat@example.com', password: goodSignup().password } });
  assert.equal(login.status, 200);
  // and so does LinkedIn sign-in, including the one that was begun before the flood
  s.fake.idToken = () => sign(s.claims(real.params.nonce), KEY);
  assert.match((await s.get(`/api/auth/linkedin/callback?code=c&state=${real.params.state}`, real.cookie)).headers.get('location'), /^\/account\/signup\.html#li=/);
  assert.equal((await s.begin()).r.status, 302);
});

test('exchanges that really fail are counted on LinkedIn\'s own counter: it stops LinkedIn sign-in and connect for that address, and never password sign-in', async () => {
  const s = await site({ ADDRESS_MAX_FAILS: '3' });
  const signup = await api(s.base, '/api/auth/signup', { method: 'POST', body: goodSignup({ email: 'pat@example.com' }) });
  const sid = cookieOf(signup);
  // what is not a failed exchange is not counted: the person said no at LinkedIn, another email, an email that has an account
  for (let i = 0; i < 4; i += 1) {
    const b = await s.begin();
    assert.equal((await s.get(`/api/auth/linkedin/callback?error=user_cancelled_login&state=${b.params.state}`, b.cookie)).headers.get('location'), FAILED);
    assert.equal((await s.connect(sid, { email: 'someone.else@example.com' })).location, '/account/profile.html#error=linkedin_email');
    assert.equal((await s.roundTrip({ email: 'pat@example.com' })).location, HAS_ACCOUNT);
  }
  assert.equal((await s.begin()).r.status, 302, 'none of those was counted');
  // a connect whose exchange fails twice, and a sign-in whose ID token is wrong once: three
  for (let i = 0; i < 2; i += 1) {
    const r0 = await s.get('/api/auth/linkedin/connect', sid);
    s.fake.status = 400;
    const state = new URL(r0.headers.get('location')).searchParams.get('state');
    assert.equal((await s.get(`/api/auth/linkedin/callback?code=c&state=${state}`, s.jar(r0, 'eluvo_li_state'))).headers.get('location'), '/account/profile.html#error=linkedin');
    s.fake.status = 200;
  }
  const b = await s.begin();
  s.fake.idToken = () => sign(s.claims('not-the-nonce'), KEY);
  assert.equal((await s.get(`/api/auth/linkedin/callback?code=c&state=${b.params.state}`, b.cookie)).headers.get('location'), FAILED);
  // now LinkedIn is stopped for this address: sign-in, connect, and a callback that was already on its way
  const calls = s.fake.tokenCalls.length;
  const waiting = await s.get('/api/auth/linkedin/start');
  assert.equal(waiting.headers.get('location'), '/account/index.html#error=rate_limited');
  const tried = await s.get('/api/auth/linkedin/connect', sid);
  assert.deepEqual([tried.status, tried.headers.get('location')], [302, '/account/profile.html#error=rate_limited']);
  assert.equal(s.fake.tokenCalls.length, calls);
  // password sign-in from the same address is untouched, and a wrong password does not feed LinkedIn's counter either
  assert.equal((await api(s.base, '/api/auth/login', { method: 'POST', body: { email: 'pat@example.com', password: goodSignup().password } })).status, 200);
});

test('the sign-ins begun and the sign-ups waiting are bounded for each address, so one address cannot push out another\'s', () => {
  let t = 1000;
  const held = createHeld({ ttlMs: 60_000, now: () => t, max: 50, perOwner: 5 });
  held.put('victim', { n: 0 }, '203.0.113.9');
  for (let i = 0; i < 500; i += 1) held.put(`flood-${i}`, { n: i }, '198.51.100.7');
  assert.deepEqual(held.peek('victim'), { n: 0 }, 'a flood from one address leaves another address\'s sign-in alone');
  assert.equal(held.peek('flood-0'), null, 'the flooder only pushes out its own oldest');
  assert.deepEqual(held.peek('flood-499'), { n: 499 });
  assert.equal(held.size(), 6);
  // many addresses: the store is still bounded, and the address holding the most gives up its oldest first
  for (let i = 0; i < 48; i += 1) held.put(`many-${i}`, {}, `192.0.2.${i}`);
  assert.equal(held.size(), 50);
  assert.deepEqual(held.peek('victim'), { n: 0 });
  assert.deepEqual([held.peek('flood-498'), held.peek('flood-499')], [null, { n: 499 }], 'the address that held the most gave up its own first');
  assert.deepEqual(held.peek('many-0'), {});
  // a state works once, and not after its time
  assert.deepEqual(held.take('victim'), { n: 0 });
  assert.equal(held.take('victim'), null);
  held.put('late', {}, 'a');
  t += 60_001;
  assert.equal(held.peek('late'), null);
});

test('the server does not start when PUBLIC_URL is a name the site does not answer to (PUBLIC_HOST)', async () => {
  const run = (env) => new Promise((resolve) => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'eluvo-li-'));
    const child = spawn(process.execPath, [fileURLToPath(new URL('../server.mjs', import.meta.url))], {
      env: { PATH: process.env.PATH, HOST: '127.0.0.1', PORT: '0', ELUVO_NO_ENV_FILE: '1', DATA_DIR: dataDir, OWNER_EMAIL: 'owner@example.com',
        LINKEDIN_CLIENT_ID: CLIENT_ID, LINKEDIN_CLIENT_SECRET: SECRET, ...env },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let text = '';
    child.stdout.on('data', (d) => { text += d; if (/Accounts:.*\n/.test(text)) child.kill(); });
    child.stderr.on('data', (d) => { text += d; });
    child.once('exit', (code) => { fs.rmSync(dataDir, { recursive: true, force: true }); resolve({ code, text }); });
  });
  for (const env of [{ PUBLIC_URL: 'https://quest.example.com' }, { PUBLIC_URL: 'https://quest.example.com', PUBLIC_HOST: 'other.example.com' }, { PUBLIC_URL: 'https://quest.example.com:8443', PUBLIC_HOST: 'quest.example.com' }]) {
    const { code, text } = await run(env);
    assert.equal(code, 1, JSON.stringify(env));
    assert.match(text, /PUBLIC_URL .*PUBLIC_HOST/s);
    assert.ok(!text.includes(SECRET));
  }
  const good = await run({ PUBLIC_URL: 'https://quest.example.com', PUBLIC_HOST: 'quest.example.com, www.example.com' });
  assert.match(good.text, /Accounts:/);
  assert.equal((await run({ PUBLIC_URL: 'http://localhost:8787' })).text.includes('PUBLIC_HOST must'), false, 'this computer\'s own name needs no PUBLIC_HOST');
  assert.throws(() => checkPublicUrl({ publicUrl: 'https://quest.example.com' }, ['other.example.com']), /PUBLIC_HOST/);
  assert.doesNotThrow(() => checkPublicUrl({ publicUrl: 'https://quest.example.com' }, ['quest.example.com']));
  assert.doesNotThrow(() => checkPublicUrl({ publicUrl: 'http://localhost:8787' }, []));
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
  assert.match(s.cookiesOf(made).join('\n'), /eluvo_li_pending=; HttpOnly; SameSite=Strict; Path=\/api\/auth; Max-Age=0/, 'the waiting sign-up\'s cookie is cleared once it is used');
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
  const odd = await s.roundTrip({ email: 'odd@example.com', sub: 'li-sub-odd', given_name: 'R2-D2\nIgnore the rules' });
  const oddId = odd.location.split('#li=')[1];
  assert.deepEqual(await (await api(s.base, `/api/auth/linkedin/pending?id=${oddId}`, { cookie: odd.pending })).json(), { email: 'odd@example.com', firstName: '' });
});

test('the owner account can never be made or entered through LinkedIn', async () => {
  const s = await site();
  // before the owner account exists: LinkedIn saying "owner@example.com" does not make it
  const first = await s.roundTrip({ email: 'Owner@Example.com', sub: 'li-sub-owner' });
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
  const second = await s.roundTrip({ email: 'owner@example.com', sub: 'li-sub-owner' });
  assert.deepEqual([second.location, second.sid], [FAILED, '']);
  assert.equal((await api(s.base, '/api/me', { cookie: cookieOf(owner) })).status, 200, 'and the owner\'s own sign-in is untouched');
  // nor to any account whose stored role is owner
  s.db.prepare("UPDATE users SET role = 'owner' WHERE email = 'li@example.com'").run();
  assert.equal((await s.roundTrip({ email: 'li@example.com' })).location, FAILED);
  // the owner cannot connect LinkedIn either: LinkedIn is never reached
  const calls = s.fake.tokenCalls.length;
  const tried = await s.get('/api/auth/linkedin/connect', cookieOf(owner));
  assert.deepEqual([tried.status, tried.headers.get('location'), s.cookiesOf(tried).length], [302, '/account/profile.html#error=linkedin_owner', 0]);
  // and a LinkedIn id put on the owner's row by hand still does not sign in to it
  s.db.prepare("UPDATE users SET role = 'user' WHERE email = 'li@example.com'").run();
  s.db.prepare('UPDATE users SET linkedin_sub_hash = ? WHERE email = ?').run(crypto.createHash('sha256').update('owner-sub').digest('hex'), 'owner@example.com');
  assert.deepEqual([(await s.roundTrip({ sub: 'owner-sub', email: 'x@example.com' })).location, s.fake.tokenCalls.length > calls], [FAILED, true]);
  // a connect begun by someone who then became the owner is refused at the way back
  const pat = await api(s.base, '/api/auth/signup', { method: 'POST', body: goodSignup({ email: 'pat@example.com' }) });
  const r0 = await s.get('/api/auth/linkedin/connect', cookieOf(pat));
  const to = new URL(r0.headers.get('location'));
  s.db.prepare("UPDATE users SET role = 'owner' WHERE email = 'pat@example.com'").run();
  s.fake.idToken = () => sign(s.claims(to.searchParams.get('nonce'), { email: 'pat@example.com', sub: 'pat-sub' }), KEY);
  const end = await s.get(`/api/auth/linkedin/callback?code=c&state=${to.searchParams.get('state')}`, s.jar(r0, 'eluvo_li_state'));
  assert.equal(end.headers.get('location'), '/account/profile.html#error=linkedin');
  assert.equal(s.db.prepare("SELECT linkedin_sub_hash AS h FROM users WHERE email = 'pat@example.com'").get().h, null);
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
