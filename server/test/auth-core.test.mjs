import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { normalizeEmail, emailOk, passwordProblem, hashPassword, verifyPassword } from '../auth/password.mjs';
import { newToken, createSessions } from '../auth/tokens.mjs';
import { parseCookies, sessionCookie, clearCookie, sessionTokenOf, sameSite, parsePublicHosts, isHttps, originOk, createAddressGuard, ipGroup } from '../auth/http.mjs';
import { readLimit, createWorkGate } from '../auth/limits.mjs';
import { openDb } from '../profile/db.mjs';
import { createStore } from '../profile/store.mjs';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

test('hashPassword and verifyPassword agree, and a wrong password fails', async () => {
  const stored = await hashPassword('correct horse battery');
  assert.match(stored, /^scrypt\$32768\$8\$1\$[A-Za-z0-9+/]{22}==\$[A-Za-z0-9+/]{86}==$/);
  const [, , , , salt, hash] = stored.split('$');
  assert.equal(Buffer.from(salt, 'base64').length, 16);
  assert.equal(Buffer.from(hash, 'base64').length, 64);
  assert.equal(await verifyPassword('correct horse battery', stored), true);
  assert.equal(await verifyPassword('correct horse batterz', stored), false);
  assert.equal(await verifyPassword('', stored), false);
  assert.notEqual(await hashPassword('correct horse battery'), stored); // a fresh salt each time
  assert.ok(!stored.includes('correct'));
  // anything that is not one of our hashes is simply a failed check, never a throw
  for (const junk of ['', 'plain-text', 'scrypt$32768$8$1$only-five', 'bcrypt$32768$8$1$AAAA$AAAA', 'scrypt$1073741824$8$1$AAAA$AAAA', 'scrypt$x$8$1$AAAA$AAAA', 42]) {
    assert.equal(await verifyPassword('correct horse battery', junk), false, String(junk));
  }
  assert.equal(await verifyPassword(undefined, stored), false);
});

test('verifyPassword with no stored hash still takes a scrypt\'s time and returns false', async () => {
  const stored = await hashPassword('correct horse battery');
  // Counted, not timed: the same one key derivation, with the same cost settings and key length,
  // whether there is a stored hash or not.
  const work = [];
  const kdf = async (pw, salt, keyLength, options) => {
    work.push({ salt: salt.length, keyLength, N: options.N, r: options.r, p: options.p });
    return Buffer.alloc(keyLength, 1);
  };
  assert.equal(await verifyPassword('wrong password!', stored, { kdf }), false);
  assert.equal(await verifyPassword('wrong password!', null, { kdf }), false);
  assert.equal(await verifyPassword('wrong password!', undefined, { kdf }), false);
  assert.equal(await verifyPassword('wrong password!', 'not a hash', { kdf }), false);
  assert.equal(work.length, 4);
  for (const call of work) assert.deepEqual(call, { salt: 16, keyLength: 64, N: 32768, r: 8, p: 1 });
  // and with the real scrypt the answers are the same
  assert.equal(await verifyPassword('wrong password!', null), false);
  assert.equal(await verifyPassword('correct horse battery', stored), true);
});

test('passwordProblem refuses short, common and same-as-email passwords', () => {
  assert.equal(passwordProblem('short', 'sam@example.com'), 'too_short');
  assert.equal(passwordProblem('123456789', 'sam@example.com'), 'too_short');
  assert.equal(passwordProblem('', 'sam@example.com'), 'too_short');
  assert.equal(passwordProblem(undefined, 'sam@example.com'), 'too_short');
  assert.equal(passwordProblem('1234567890', 'sam@example.com'), 'too_common');
  assert.equal(passwordProblem('Password123', 'sam@example.com'), 'too_common'); // compared lower-case
  assert.equal(passwordProblem('qwertyuiop', 'sam@example.com'), 'too_common');
  assert.equal(passwordProblem('sam@example.com', 'sam@example.com'), 'same_as_email');
  assert.equal(passwordProblem('SAM@Example.com', ' sam@example.COM '), 'same_as_email');
  assert.equal(passwordProblem('samantha.jones', 'samantha.jones@example.com'), 'same_as_email'); // the part before the @
  assert.equal(passwordProblem('correct horse battery', 'sam@example.com'), null);

  const list = fs.readFileSync(new URL('../auth/common-passwords.txt', import.meta.url), 'utf8').split('\n').filter(Boolean);
  assert.ok(list.length >= 180 && list.length <= 260, `${list.length} entries`);
  assert.equal(new Set(list).size, list.length);
  for (const pw of list) {
    assert.ok(pw.length >= 10 && pw === pw.toLowerCase() && pw === pw.trim(), pw);
    assert.equal(passwordProblem(pw, 'sam@example.com'), 'too_common', pw);
  }
});

function accounts() {
  let t = Date.parse('2026-11-20T00:00:00.000Z');
  const clock = { now: () => t, advance: (ms) => { t += ms; } };
  const db = openDb(':memory:');
  const store = createStore(db, { now: clock.now });
  const user = store.createUser({ email: 'sam@example.com', passwordHash: null, role: 'user' });
  return { db, store, clock, user, sessions: createSessions(store, { now: clock.now }) };
}

test('a session token is stored only as its hash, expires after 30 days idle, and ends on logout', () => {
  const made = newToken();
  assert.match(made.token, /^[A-Za-z0-9_-]{43}$/); // 32 random bytes, base64url
  assert.equal(made.hash, crypto.createHash('sha256').update(made.token).digest('hex'));
  assert.notEqual(newToken().token, made.token);

  const { db, store, clock, user, sessions } = accounts();
  const token = sessions.start(user.id);
  const rows = db.prepare('SELECT * FROM auth_tokens').all();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].kind, 'session');
  assert.equal(rows[0].hash, crypto.createHash('sha256').update(token).digest('hex'));
  assert.ok(!JSON.stringify(rows).includes(token));
  assert.equal(rows[0].expires_at, '2026-12-20T00:00:00.000Z');
  assert.deepEqual(sessions.userFor(token), user);

  // the expiry moves forward with use, but at most once an hour
  const expiry = () => db.prepare('SELECT expires_at FROM auth_tokens').get().expires_at;
  clock.advance(30 * MINUTE);
  sessions.userFor(token);
  assert.equal(expiry(), '2026-12-20T00:00:00.000Z');
  clock.advance(31 * MINUTE);
  sessions.userFor(token);
  assert.equal(expiry(), '2026-12-20T01:01:00.000Z');

  clock.advance(29 * DAY);
  assert.deepEqual(sessions.userFor(token), user); // still in use: still signed in
  clock.advance(30 * DAY + 1);
  assert.equal(sessions.userFor(token), null); // 30 days idle
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM auth_tokens').get().n, 0); // and the row is gone

  const second = sessions.start(user.id);
  assert.notEqual(second, token);
  sessions.end(second);
  assert.equal(sessions.userFor(second), null);
  sessions.end(second); // twice is fine
  sessions.end(undefined);

  for (const junk of [undefined, null, '', 'nope', 42, {}, 'x'.repeat(5000)]) assert.equal(sessions.userFor(junk), null);
  // a reset token is not a sign-in
  const reset = newToken();
  store.addToken({ userId: user.id, hash: reset.hash, kind: 'reset', expiresAt: '2027-01-01T00:00:00.000Z' });
  assert.equal(sessions.userFor(reset.token), null);
  assert.ok(store.tokenByHash(reset.hash)); // and is left alone
  // a deleted account's token stops working
  const third = sessions.start(user.id);
  store.deleteUser(user.id);
  assert.equal(sessions.userFor(third), null);
  assert.throws(() => sessions.start(user.id), /no_user/);
});

test('sessionCookie is HttpOnly, SameSite=Strict, and Secure only over https', () => {
  assert.equal(sessionCookie('tok', { secure: false }), 'eluvo_sid=tok; HttpOnly; SameSite=Strict; Path=/; Max-Age=2592000');
  // over https the cookie has the __Host- prefix: a browser only takes it from this exact host, with Secure and Path=/
  assert.equal(sessionCookie('tok', { secure: true }), '__Host-eluvo_sid=tok; HttpOnly; SameSite=Strict; Path=/; Max-Age=2592000; Secure');
  assert.equal(clearCookie({ secure: false }), 'eluvo_sid=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');
  assert.equal(clearCookie({ secure: true }), '__Host-eluvo_sid=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0; Secure');
  // which cookie a request is read from: the prefixed one over https, the plain one otherwise, never the other
  const from = (cookie, https) => sessionTokenOf({ socket: { encrypted: https, remoteAddress: '203.0.113.9' }, headers: { cookie } });
  assert.equal(from('eluvo_sid=plain; __Host-eluvo_sid=strict', true), 'strict');
  assert.equal(from('eluvo_sid=plain; __Host-eluvo_sid=strict', false), 'plain');
  assert.equal(from('eluvo_sid=planted-by-a-sibling-site', true), undefined);
  assert.equal(from('__Host-eluvo_sid=strict', false), undefined);
  assert.equal(from(undefined, true), undefined);
  assert.equal(sessionTokenOf({ socket: { remoteAddress: '127.0.0.1' }, headers: { cookie: '__Host-eluvo_sid=t', 'x-forwarded-proto': 'https' } }), 't'); // behind the tunnel

  assert.deepEqual({ ...parseCookies('eluvo_sid=abc; theme=dark;  x = 1 ; bad; =nokey; enc=a%20b; broken=%E0%A4%A') }, { eluvo_sid: 'abc', theme: 'dark', x: '1', enc: 'a b', broken: '%E0%A4%A' });
  assert.deepEqual({ ...parseCookies('a=1; a=2') }, { a: '1' }); // the first one wins
  assert.deepEqual({ ...parseCookies('q="quoted"') }, { q: 'quoted' });
  for (const none of [undefined, null, '', 42]) assert.deepEqual({ ...parseCookies(none) }, {});
  const jar = parseCookies('__proto__=x; constructor=y');
  assert.equal(Object.getPrototypeOf(jar), null);
  assert.equal(parseCookies('eluvo_sid=abc').toString, undefined);

  const req = (encrypted, remoteAddress, proto) => ({ socket: { encrypted, remoteAddress }, headers: proto ? { 'x-forwarded-proto': proto } : {} });
  assert.equal(isHttps(req(true, '203.0.113.9')), true);
  assert.equal(isHttps(req(false, '203.0.113.9')), false);
  assert.equal(isHttps(req(false, '127.0.0.1', 'https')), true); // behind the tunnel on this machine
  assert.equal(isHttps(req(false, '::1', 'https')), true);
  assert.equal(isHttps(req(false, '::ffff:127.0.0.1', 'https')), true);
  assert.equal(isHttps(req(false, '127.0.0.1', 'http')), false);
  assert.equal(isHttps(req(false, '127.0.0.1')), false);
  assert.equal(isHttps(req(false, '203.0.113.9', 'https')), false); // a stranger cannot claim it
  assert.equal(isHttps({ headers: {} }), false);
});

test('originOk refuses a missing or foreign Origin on POST and allows the page\'s own host', () => {
  const req = (method, origin, host = 'localhost:8787') => ({ method, headers: { host, ...(origin === undefined ? {} : { origin }) } });
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
    assert.equal(originOk(req(method, 'http://localhost:8787'), []), true, method);
    assert.equal(originOk(req(method, undefined), []), false, method);
    assert.equal(originOk(req(method, 'https://evil.example'), []), false, method);
  }
  assert.equal(originOk(req('POST', 'https://localhost:8787'), []), true); // same host behind TLS
  assert.equal(originOk(req('POST', 'http://localhost:9999'), []), false); // another port is another site
  assert.equal(originOk(req('POST', 'http://localhost:8787.evil.example'), []), false);
  assert.equal(originOk(req('POST', 'http://evil.example/localhost:8787'), []), false);
  assert.equal(originOk(req('POST', 'null'), []), false);
  assert.equal(originOk(req('POST', ''), []), false);
  assert.equal(originOk(req('POST', 'not a url'), []), false);
  assert.equal(originOk(req('POST', 'http://LOCALHOST:8787'), []), true);
  assert.equal(originOk(req('POST', 'https://quest.example.com'), ['https://quest.example.com']), true); // listed
  assert.equal(originOk(req('POST', 'https://quest.example.com'), ['https://quest.example.com/']), true);
  assert.equal(originOk(req('POST', 'https://quest.example.com.evil.example'), ['https://quest.example.com']), false);
  assert.equal(originOk(req('POST', 'http://quest.example.com'), ['https://quest.example.com']), false);
  assert.equal(originOk(req('POST', 'http://localhost:8787'), undefined), true);
  assert.equal(originOk({ method: 'POST', headers: { origin: 'http://localhost:8787' } }, []), false); // no Host to compare with
  // reads carry no Origin and change nothing
  for (const method of ['GET', 'HEAD', 'OPTIONS']) assert.equal(originOk(req(method, undefined), []), true, method);
  assert.equal(originOk(req('post', undefined), []), false);
});

test('normalizeEmail makes " Sam@Example.COM " and "sam@example.com" equal', () => {
  assert.equal(normalizeEmail(' Sam@Example.COM '), 'sam@example.com');
  assert.equal(normalizeEmail(' Sam@Example.COM '), normalizeEmail('sam@example.com'));
  assert.equal(normalizeEmail('\tOWNER@example.com\n'), 'owner@example.com');
  for (const none of [undefined, null, 42, {}]) assert.equal(normalizeEmail(none), '');

  for (const good of ['sam@example.com', 'sam.smith+jobs@mail.example.com.au', 'a@example.com']) assert.equal(emailOk(good), true, good);
  for (const bad of ['', 'sam', 'sam@', '@example.com', 'sam@example', 'a@b@example.com', 'sam @example.com', 'sam@exam ple.com', 'sam@.com', 'sam@example.', 'sam@example..com',
    `${'a'.repeat(250)}@example.com`, 'sam@example.com\nbcc: x@example.com', undefined, null, 42]) {
    assert.equal(emailOk(bad), false, String(bad));
  }
});

test('passwordProblem refuses a password of only spaces, and one over 200 characters', () => {
  assert.equal(passwordProblem(' '.repeat(12), 'sam@example.com'), 'too_short');
  assert.equal(passwordProblem('\t\n  　 \t\n  　 ', 'sam@example.com'), 'too_short');
  assert.equal(passwordProblem(`  ${'x'.repeat(9)}  `, 'sam@example.com'), null); // spaces around real characters still count
  assert.equal(passwordProblem('a1'.repeat(100), 'sam@example.com'), null); // exactly 200
  assert.equal(passwordProblem('a1'.repeat(100) + 'b', 'sam@example.com'), 'too_long');
  assert.equal(passwordProblem('x'.repeat(5_000_000), 'sam@example.com'), 'too_long');
});

test('addresses are grouped: IPv6 by its /48, and an IPv4 address written as IPv6 is that address', () => {
  assert.equal(ipGroup('203.0.113.9'), '203.0.113.9');
  assert.equal(ipGroup('::ffff:203.0.113.9'), '203.0.113.9');
  assert.equal(ipGroup('2001:db8:1:2:aaaa:bbbb:cccc:dddd'), '2001:db8:1::/48');
  assert.equal(ipGroup('2001:0DB8:0001:0002::1'), '2001:db8:1::/48');
  assert.equal(ipGroup('2001:db8::1'), '2001:db8:0::/48');
  assert.equal(ipGroup('::1'), '0:0:0::/48');
  assert.equal(ipGroup('fe80::1%eth0'), 'fe80:0:0::/48');
  // forms the same address can arrive in
  assert.equal(ipGroup('203.0.113.9:54321'), '203.0.113.9'); // host:port
  assert.equal(ipGroup('::ffff:cb00:7109'), '203.0.113.9'); // IPv4 written as IPv6, in hex
  assert.equal(ipGroup('0:0:0:0:0:ffff:cb00:7109'), '203.0.113.9');
  assert.equal(ipGroup('[::ffff:203.0.113.9]:443'), '203.0.113.9');
  assert.equal(ipGroup('[2001:db8:1:2::9]:443'), '2001:db8:1::/48');
  assert.equal(ipGroup('[2001:db8:1:2::9]'), '2001:db8:1::/48');
  assert.equal(ipGroup(' 203.000.113.009 '), '203.0.113.9');
  // an address that cannot be read is still counted, under its own text
  assert.equal(ipGroup('Not An Address'), 'raw:not an address');
  assert.equal(ipGroup('1.2.3'), 'raw:1.2.3');
  assert.equal(ipGroup('999.1.1.1'), 'raw:999.1.1.1');
  assert.equal(ipGroup('2001:db8:::1'), 'raw:2001:db8:::1');
  assert.equal(ipGroup('x'.repeat(5000)), `raw:${'x'.repeat(64)}`);
  for (const none of [undefined, null, 42, '', '  ', {}]) assert.equal(ipGroup(none), '', String(none));

  let t = 0;
  const guard = createAddressGuard({ now: () => t, maxFails: 3 });
  for (let i = 0; i < 3; i += 1) guard.fail(`2001:db8:1:${i + 1}::${i + 1}`); // one site's /48, three of its /64s
  assert.equal(guard.size(), 1);
  assert.equal(guard.blocked('2001:db8:1:ffff:ffff::9'), true);
  assert.equal(guard.blocked('2001:db8:2:1::1'), false); // the site next door
});

test('one address can only fail so many logins in the window, and nobody else is affected', () => {
  let t = 0;
  const guard = createAddressGuard({ now: () => t });
  const ip = '203.0.113.9';
  for (let i = 0; i < 19; i += 1) guard.fail(ip);
  assert.equal(guard.blocked(ip), false);
  guard.fail(ip);
  assert.equal(guard.blocked(ip), true); // 20 failures: this address is done for now
  assert.equal(guard.blocked('::ffff:203.0.113.9'), true); // the same address, written another way
  assert.equal(guard.blocked('203.0.113.10'), false);
  for (let i = 0; i < 5000; i += 1) guard.fail(ip); // more failures while blocked add nothing and do not extend it
  assert.equal(guard.size(), 1);
  t += 15 * MINUTE - 1;
  assert.equal(guard.blocked(ip), true);
  t += 1;
  assert.equal(guard.blocked(ip), false);

  // failures spread over more than the window do not add up
  const slow = createAddressGuard({ now: () => t, maxFails: 3, windowMs: 10 * MINUTE });
  for (let i = 0; i < 12; i += 1) {
    slow.fail(ip);
    t += 6 * MINUTE;
  }
  assert.equal(slow.blocked(ip), false);

  // an address that cannot be read is limited like any other; nothing at all is not counted
  const odd = createAddressGuard({ now: () => t, maxFails: 3 });
  for (let i = 0; i < 3; i += 1) odd.fail('unix:/tmp/sock');
  assert.equal(odd.blocked('UNIX:/tmp/sock '), true);
  assert.equal(odd.blocked('unix:/tmp/other'), false);
  for (const none of [undefined, null, 42, '', {}]) {
    for (let i = 0; i < 5; i += 1) odd.fail(none);
    assert.equal(odd.blocked(none), false);
  }
  assert.equal(odd.size(), 1);
});

test('the address table is bounded: the oldest entry goes first, and it is never walked', () => {
  let t = 0;
  const guard = createAddressGuard({ now: () => t, maxEntries: 50, maxFails: 2 });
  guard.fail('10.0.0.1');
  guard.fail('10.0.0.1'); // blocked
  guard.fail('10.0.0.2');
  for (let i = 0; i < 48; i += 1) guard.fail(`10.1.0.${i}`);
  assert.equal(guard.size(), 50);
  guard.fail('10.0.0.2'); // used again: now the newest (and blocked)
  guard.fail('10.2.0.1'); // one too many: the oldest goes
  assert.equal(guard.size(), 50);
  assert.equal(guard.blocked('10.0.0.1'), false, 'the oldest entry was dropped');
  assert.equal(guard.blocked('10.0.0.2'), true, 'a recently used one was kept');

  // a flood of addresses costs a fixed number of map operations each, whatever the size of the table:
  // counted, not timed. The table is never walked: the only iterator ever made is read once, to find
  // the oldest entry to drop.
  const flood = (maxEntries) => {
    const counts = { iterators: 0, steps: 0, walks: 0 };
    const real = {};
    for (const name of ['keys', 'values', 'entries', 'forEach', Symbol.iterator]) real[name] = Map.prototype[name];
    const g = createAddressGuard({ now: () => t, maxEntries });
    const addresses = Array.from({ length: 20_000 }, (_, i) => `198.${i >> 16}.${(i >> 8) & 255}.${i & 255}`);
    Map.prototype.keys = function keys() {
      counts.iterators += 1;
      const it = real.keys.call(this);
      return { next: () => { counts.steps += 1; return it.next(); }, [Symbol.iterator]() { return this; } };
    };
    for (const name of ['values', 'entries', 'forEach', Symbol.iterator]) {
      Map.prototype[name] = function walked(...args) { counts.walks += 1; return real[name].apply(this, args); };
    }
    try {
      for (const ip of addresses) g.fail(ip);
      for (const ip of addresses.slice(0, 100)) g.blocked(ip);
    } finally {
      for (const name of ['keys', 'values', 'entries', 'forEach', Symbol.iterator]) Map.prototype[name] = real[name];
    }
    assert.equal(g.size(), maxEntries);
    return counts;
  };
  const small = flood(10);
  const large = flood(10_000);
  assert.equal(small.walks, 0);
  assert.equal(large.walks, 0);
  assert.equal(small.iterators, 20_000 - 10); // one per entry dropped
  assert.equal(large.iterators, 20_000 - 10_000);
  assert.equal(small.steps, small.iterators); // each read exactly once: the oldest key, nothing more
  assert.equal(large.steps, large.iterators);
});

test('a limit from the settings must be a whole number inside its bounds; with none, the default', () => {
  const opts = { def: 10, min: 1, max: 1000 };
  assert.equal(readLimit({}, 'LOGIN_PER_WINDOW', opts), 10);
  assert.equal(readLimit({ LOGIN_PER_WINDOW: '' }, 'LOGIN_PER_WINDOW', opts), 10);
  assert.equal(readLimit({ LOGIN_PER_WINDOW: '  ' }, 'LOGIN_PER_WINDOW', opts), 10);
  assert.equal(readLimit({ LOGIN_PER_WINDOW: '25' }, 'LOGIN_PER_WINDOW', opts), 25);
  assert.equal(readLimit({ LOGIN_PER_WINDOW: ' 1 ' }, 'LOGIN_PER_WINDOW', opts), 1);
  assert.equal(readLimit({ LOGIN_PER_WINDOW: '1000' }, 'LOGIN_PER_WINDOW', opts), 1000);
  for (const bad of ['0', '1001', '-5', '2.5', '1e2', 'ten', '0x10', '10 20', 'Infinity', 'NaN', '99999999999999999999']) {
    assert.throws(() => readLimit({ LOGIN_PER_WINDOW: bad }, 'LOGIN_PER_WINDOW', opts), /^Error: LOGIN_PER_WINDOW must be a whole number from 1 to 1000\.$/, bad);
  }
});

test('only a few password checks run at once; the rest wait in a short queue, and past that are refused', async () => {
  const gate = createWorkGate({ max: 2, queue: 3 });
  const release = [];
  let running = 0;
  let most = 0;
  const job = () => gate.run(() => new Promise((resolve) => {
    running += 1;
    most = Math.max(most, running);
    release.push(() => { running -= 1; resolve('done'); });
  }));
  const jobs = [job(), job(), job(), job(), job()]; // two running, three waiting
  await Promise.resolve();
  assert.equal(running, 2);
  assert.deepEqual([gate.running(), gate.waiting()], [2, 3]);
  await assert.rejects(job(), (e) => e.code === 'busy'); // the queue is full: refused at once, nothing started
  assert.equal(release.length, 2);
  release.shift()();
  await jobs[0];
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(running, 2); // the next one in line took the place
  while (release.length) { release.shift()(); await new Promise((resolve) => setImmediate(resolve)); }
  assert.deepEqual(await Promise.all(jobs), ['done', 'done', 'done', 'done', 'done']);
  assert.equal(most, 2);
  assert.deepEqual([gate.running(), gate.waiting()], [0, 0]);
  // a job that fails gives its place up too
  await assert.rejects(gate.run(() => Promise.reject(new Error('boom'))), /boom/);
  await assert.rejects(gate.run(() => { throw new Error('sync boom'); }), /sync boom/);
  assert.equal(await gate.run(() => 'still works'), 'still works');
  assert.deepEqual([gate.running(), gate.waiting()], [0, 0]);
});

test('password hashing goes through the gate: 4 at a time, 32 waiting, then busy', async () => {
  const stored = await hashPassword('correct horse battery');
  const open = [];
  let running = 0;
  let most = 0;
  const kdf = (pw, salt, keyLength) => new Promise((resolve) => {
    running += 1;
    most = Math.max(most, running);
    open.push(() => { running -= 1; resolve(Buffer.alloc(keyLength, 1)); });
  });
  const checks = Array.from({ length: 36 }, () => verifyPassword('x', stored, { kdf }));
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(running, 4);
  await assert.rejects(verifyPassword('x', stored, { kdf }), (e) => e.code === 'busy');
  await assert.rejects(hashPassword('another password'), (e) => e.code === 'busy'); // one gate for both
  while (open.length) { open.shift()(); await new Promise((resolve) => setImmediate(resolve)); }
  assert.deepEqual(await Promise.all(checks), Array(36).fill(false));
  assert.equal(most, 4);
  assert.equal(await verifyPassword('correct horse battery', stored), true); // and it is free again
});

test('the same name in Origin and Host is only this site when the name is this computer or a configured public name', () => {
  const req = (method, origin, host) => ({ method, headers: { host, ...(origin === undefined ? {} : { origin }) } });
  // this computer, by any of its own names
  for (const host of ['localhost:8787', '127.0.0.1:8787', '[::1]:8787', 'localhost']) assert.equal(originOk(req('POST', `http://${host}`, host), []), true, host);
  // another site's name pointed at this server (DNS rebinding): Origin and Host agree, and it is still refused
  assert.equal(originOk(req('POST', 'http://evil.example:8787', 'evil.example:8787'), []), false);
  assert.equal(originOk(req('POST', 'https://quest.example.com', 'quest.example.com'), []), false);
  assert.equal(originOk(req('POST', 'http://192.168.1.20:8787', '192.168.1.20:8787'), []), false); // a LAN address is not "this computer" unless it is listed
  // the configured public name
  const pub = { publicHosts: ['quest.example.com'] };
  assert.equal(originOk(req('POST', 'https://quest.example.com', 'quest.example.com'), [], pub), true);
  assert.equal(originOk(req('POST', 'https://QUEST.example.com', 'Quest.Example.com'), [], pub), true);
  assert.equal(originOk(req('POST', 'https://quest.example.com:8443', 'quest.example.com:8443'), [], pub), false); // another port is another site
  assert.equal(originOk(req('POST', 'https://evil.example', 'quest.example.com'), [], pub), false);
  assert.equal(originOk(req('POST', 'https://quest.example.com', 'evil.example'), [], pub), false);
  assert.equal(originOk(req('POST', 'https://quest.example.com.evil.example', 'quest.example.com.evil.example'), [], pub), false);
  assert.equal(originOk(req('POST', undefined, 'quest.example.com'), [], pub), false);
  assert.equal(originOk(req('POST', 'http://localhost:8787', 'localhost:8787'), [], pub), true); // this computer still works

  // sameSite is the same check for any method: the live socket's upgrade is a GET, and must send an Origin
  assert.equal(sameSite(req('GET', 'http://localhost:8787', 'localhost:8787')), true);
  assert.equal(sameSite(req('GET', undefined, 'localhost:8787')), false);
  assert.equal(sameSite(req('GET', 'null', 'localhost:8787')), false);
  assert.equal(sameSite(req('GET', 'https://evil.example', 'localhost:8787')), false);
  assert.equal(sameSite(req('GET', 'https://quest.example.com', 'quest.example.com'), pub), true);
  assert.equal(sameSite(req('GET', 'https://quest.example.com', 'quest.example.com')), false);
  assert.equal(sameSite({ method: 'GET', headers: { origin: 'http://localhost:8787' } }), false);
  // a request that came over https (TLS here, or the tunnel on this machine saying so) must come from an https page
  const tunnel = (origin) => ({ method: 'POST', socket: { remoteAddress: '127.0.0.1' }, headers: { origin, host: 'quest.example.com', 'x-forwarded-proto': 'https' } });
  assert.equal(sameSite(tunnel('https://quest.example.com'), pub), true);
  assert.equal(sameSite(tunnel('http://quest.example.com'), pub), false, 'the same name over plain http is another origin');
  assert.equal(sameSite({ method: 'POST', socket: { encrypted: true }, headers: { origin: 'http://quest.example.com', host: 'quest.example.com' } }, pub), false);
  assert.equal(sameSite({ method: 'POST', socket: { encrypted: true }, headers: { origin: 'https://quest.example.com', host: 'quest.example.com' } }, pub), true);
  // a forwarded-proto header from anywhere but this machine is not believed, so nothing more is asked of the scheme
  assert.equal(sameSite({ method: 'POST', socket: { remoteAddress: '203.0.113.9' }, headers: { origin: 'http://quest.example.com', host: 'quest.example.com', 'x-forwarded-proto': 'https' } }, pub), true);

  assert.deepEqual(parsePublicHosts(undefined), []);
  assert.deepEqual(parsePublicHosts(''), []);
  assert.deepEqual(parsePublicHosts(' Quest.Example.com , https://pilot.example.org/ ,quest.example.com:8443'), ['quest.example.com', 'pilot.example.org', 'quest.example.com:8443']);
  for (const bad of ['quest example.com', 'https://quest.example.com/path', 'user@quest.example.com', 'quest.example.com/x', '*', 'http://']) {
    assert.throws(() => parsePublicHosts(bad), /PUBLIC_HOST/, bad);
  }
});
