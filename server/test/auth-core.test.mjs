import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { normalizeEmail, emailOk, passwordProblem, hashPassword, verifyPassword } from '../auth/password.mjs';
import { newToken, createSessions } from '../auth/tokens.mjs';
import { parseCookies, sessionCookie, clearCookie, isHttps, originOk, createLoginGuard, ipGroup } from '../auth/http.mjs';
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
  const time = async (fn) => {
    const started = process.hrtime.bigint();
    const result = await fn();
    return { result, ms: Number(process.hrtime.bigint() - started) / 1e6 };
  };
  const real = await time(() => verifyPassword('wrong password!', stored));
  const none = await time(() => verifyPassword('wrong password!', null));
  assert.equal(none.result, false);
  assert.equal((await time(() => verifyPassword('wrong password!', undefined))).result, false);
  assert.ok(none.ms > real.ms * 0.3, `no-hash check took ${none.ms} ms against ${real.ms} ms`);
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
  assert.equal(sessionCookie('tok', { secure: true }), 'eluvo_sid=tok; HttpOnly; SameSite=Strict; Path=/; Max-Age=2592000; Secure');
  assert.equal(clearCookie({ secure: false }), 'eluvo_sid=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');
  assert.equal(clearCookie({ secure: true }), 'eluvo_sid=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0; Secure');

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

test('the login guard locks an email after 5 failures for 15 minutes, and success resets it', () => {
  let t = 0;
  const guard = createLoginGuard({ now: () => t });
  for (let i = 0; i < 4; i += 1) guard.fail('sam@example.com');
  assert.equal(guard.check('sam@example.com'), 'ok');
  guard.fail(' Sam@Example.COM '); // the same person, written differently
  assert.equal(guard.check('sam@example.com'), 'locked');
  assert.equal(guard.check('SAM@example.com'), 'locked');
  assert.equal(guard.check('li@example.com'), 'ok'); // nobody else is affected
  t += 15 * MINUTE - 1;
  assert.equal(guard.check('sam@example.com'), 'locked');
  t += 1;
  assert.equal(guard.check('sam@example.com'), 'ok');

  for (let i = 0; i < 4; i += 1) guard.fail('sam@example.com');
  guard.succeed('sam@example.com');
  for (let i = 0; i < 4; i += 1) guard.fail('sam@example.com');
  assert.equal(guard.check('sam@example.com'), 'ok'); // success wiped the earlier four

  // failures spread over more than the window do not add up
  const slow = createLoginGuard({ now: () => t });
  for (let i = 0; i < 12; i += 1) {
    slow.fail('li@example.com');
    t += 4 * MINUTE;
  }
  assert.equal(slow.check('li@example.com'), 'ok');

  const strict = createLoginGuard({ maxFails: 2, windowMs: MINUTE, lockMs: HOUR, now: () => t });
  strict.fail('a@example.com');
  strict.fail('a@example.com');
  t += 59 * MINUTE;
  assert.equal(strict.check('a@example.com'), 'locked');
  t += MINUTE;
  assert.equal(strict.check('a@example.com'), 'ok');

  // a flood of made-up emails cannot grow the guard without bound
  const flooded = createLoginGuard({ now: () => t });
  for (let i = 0; i < 30_000; i += 1) flooded.fail(`bot${i}@example.com`);
  assert.ok(flooded.size() <= 20_000, `${flooded.size()} entries`);
  for (const junk of [undefined, null, 42, '']) {
    assert.equal(flooded.check(junk), 'ok');
    flooded.fail(junk);
    flooded.succeed(junk);
  }
});

test('normalizeEmail makes " Sam@Example.COM " and "sam@example.com" equal', () => {
  assert.equal(normalizeEmail(' Sam@Example.COM '), 'sam@example.com');
  assert.equal(normalizeEmail(' Sam@Example.COM '), normalizeEmail('sam@example.com'));
  assert.equal(normalizeEmail('\tOWNER@example.com\n'), 'owner@example.com');
  for (const none of [undefined, null, 42, {}]) assert.equal(normalizeEmail(none), '');

  for (const good of ['sam@example.com', 'sam.smith+jobs@mail.example.com.au', 'a@b.co']) assert.equal(emailOk(good), true, good);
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

test('flooding the login guard with made-up emails does not clear a lockout, or lock anyone else out', () => {
  let t = 0;
  const guard = createLoginGuard({ now: () => t });
  for (let i = 0; i < 5; i += 1) guard.fail('victim@example.com', { ip: '10.0.0.1' });
  assert.equal(guard.check('victim@example.com'), 'locked');
  t += MINUTE;
  for (let i = 0; i < 10_000; i += 1) guard.fail(`junk${i}@example.com`, { ip: `10.1.${i >> 8}.${i & 255}` }); // each from its own address
  assert.equal(guard.check('victim@example.com'), 'locked', 'the victim is still locked');
  assert.ok(guard.size() <= 10_000, `${guard.size()} entries`);
  // a full table does not turn away an email it has not seen
  assert.equal(guard.check('newcomer@example.com', { ip: '10.9.9.9' }), 'ok');
  for (let i = 0; i < 5; i += 1) guard.fail('newcomer@example.com', { ip: '10.9.9.9' });
  assert.equal(guard.check('newcomer@example.com', { ip: '10.9.9.8' }), 'locked'); // and it is still tracked: the oldest junk made room
  assert.ok(guard.size() <= 10_000);
  assert.equal(guard.check('victim@example.com'), 'locked');
  t += 14 * MINUTE - 1;
  assert.equal(guard.check('victim@example.com'), 'locked');
  t += 1;
  assert.equal(guard.check('victim@example.com'), 'ok'); // the lock ends on time, not early and not late
  assert.ok(guard.work() < 50_000, `${guard.work()} entries walked`); // the flood was not paid for by walking the table each time
});

test('a table full of locked emails: none is dropped, and an unseen email is not refused for that alone', () => {
  let t = 0;
  const guard = createLoginGuard({ now: () => t, maxEntries: 3, maxFailsPerIp: 6 });
  const all = ['a@example.com', 'b@example.com', 'c@example.com'];
  for (const email of all) for (let i = 0; i < 5; i += 1) guard.fail(email);
  assert.equal(guard.size(), 3);

  const flooder = '203.0.113.9';
  assert.equal(guard.check('new@example.com', { ip: '198.51.100.1' }), 'ok'); // from a clean address
  for (let i = 0; i < 6; i += 1) guard.fail(`new${i}@example.com`, { ip: flooder });
  assert.equal(guard.size(), 3);
  for (const email of all) assert.equal(guard.check(email), 'locked', email);
  assert.equal(guard.check('new@example.com', { ip: flooder }), 'locked'); // the flooding address is limited
  assert.equal(guard.check('new@example.com', { ip: '198.51.100.1' }), 'ok');
  assert.equal(guard.check('new@example.com'), 'ok');

  t += 15 * MINUTE; // the locks are over: they are the first to go
  guard.fail('new@example.com');
  assert.equal(guard.size(), 1);
  assert.equal(guard.check('a@example.com'), 'ok');
});

test('the login guard groups addresses: IPv6 by its /64, and an IPv4 address written as IPv6', () => {
  assert.equal(ipGroup('203.0.113.9'), '203.0.113.9');
  assert.equal(ipGroup('::ffff:203.0.113.9'), '203.0.113.9');
  assert.equal(ipGroup('2001:db8:1:2:aaaa:bbbb:cccc:dddd'), '2001:db8:1:2::/64');
  assert.equal(ipGroup('2001:0DB8:0001:0002::1'), '2001:db8:1:2::/64');
  assert.equal(ipGroup('2001:db8::1'), '2001:db8:0:0::/64');
  assert.equal(ipGroup('::1'), '0:0:0:0::/64');
  assert.equal(ipGroup('fe80::1%eth0'), 'fe80:0:0:0::/64');
  // forms the same address can arrive in
  assert.equal(ipGroup('203.0.113.9:54321'), '203.0.113.9'); // host:port
  assert.equal(ipGroup('::ffff:cb00:7109'), '203.0.113.9'); // IPv4 written as IPv6, in hex
  assert.equal(ipGroup('0:0:0:0:0:ffff:cb00:7109'), '203.0.113.9');
  assert.equal(ipGroup('[::ffff:203.0.113.9]:443'), '203.0.113.9');
  assert.equal(ipGroup('[2001:db8:1:2::9]:443'), '2001:db8:1:2::/64');
  assert.equal(ipGroup('[2001:db8:1:2::9]'), '2001:db8:1:2::/64');
  assert.equal(ipGroup(' 203.000.113.009 '), '203.0.113.9');
  // an address that cannot be read is still counted, under its own text
  assert.equal(ipGroup('Not An Address'), 'raw:not an address');
  assert.equal(ipGroup('1.2.3'), 'raw:1.2.3');
  assert.equal(ipGroup('999.1.1.1'), 'raw:999.1.1.1');
  assert.equal(ipGroup('2001:db8:::1'), 'raw:2001:db8:::1');
  assert.equal(ipGroup('x'.repeat(5000)), `raw:${'x'.repeat(64)}`);
  for (const none of [undefined, null, 42, '', '  ', {}]) assert.equal(ipGroup(none), '', String(none));

  let t = 0;
  const guard = createLoginGuard({ now: () => t, maxFailsPerIp: 3 });
  for (let i = 0; i < 3; i += 1) guard.fail(`bot${i}@example.com`, { ip: `2001:db8:1:2::${i + 1}` }); // one network, three addresses
  assert.equal(guard.ips(), 1);
  assert.equal(guard.check('real@example.com', { ip: '2001:db8:1:2:ffff::9' }), 'locked');
  assert.equal(guard.check('real@example.com', { ip: '2001:db8:1:3::1' }), 'ok'); // the network next door
});

test('one address can only fail so many logins, whatever emails it tries', () => {
  let t = 0;
  const guard = createLoginGuard({ now: () => t, maxFailsPerIp: 20 });
  const ip = '203.0.113.9';
  for (let i = 0; i < 20; i += 1) {
    assert.equal(guard.check(`bot${i}@example.com`, { ip }), 'ok');
    guard.fail(`bot${i}@example.com`, { ip });
  }
  assert.equal(guard.check('real@example.com', { ip }), 'locked'); // this address is done for now
  assert.equal(guard.check('real@example.com', { ip: '203.0.113.10' }), 'ok'); // nobody else is affected
  assert.equal(guard.check('real@example.com'), 'ok');
  for (let i = 20; i < 5000; i += 1) guard.fail(`bot${i}@example.com`, { ip });
  assert.equal(guard.size(), 20, 'a blocked address adds nothing to the table');
  guard.succeed('bot3@example.com');
  assert.equal(guard.check('real@example.com', { ip }), 'locked'); // a right password elsewhere does not unblock the address
  t += 15 * MINUTE;
  assert.equal(guard.check('real@example.com', { ip }), 'ok');

  // the table of addresses is bounded too, and keeping it so never means walking it
  const many = createLoginGuard({ now: () => t, maxIps: 50 });
  for (let i = 0; i < 20_000; i += 1) many.fail(`x${i}@example.com`, { ip: `198.${i >> 16}.${(i >> 8) & 255}.${i & 255}` });
  assert.equal(many.ips(), 50);
  assert.ok(many.work() < 1000, `${many.work()} entries walked for 20,000 failures`);
  for (const junk of [undefined, null, 42, '', {}]) {
    many.fail('y@example.com', { ip: junk });
    assert.equal(many.check('z@example.com', { ip: junk }), 'ok');
  }
  // an address the guard cannot read is limited like any other, not waved through
  const odd = createLoginGuard({ now: () => t, maxFailsPerIp: 3 });
  for (let i = 0; i < 3; i += 1) odd.fail(`bot${i}@example.com`, { ip: 'unix:/tmp/sock' });
  assert.equal(odd.check('real@example.com', { ip: 'UNIX:/tmp/sock ' }), 'locked');
  assert.equal(odd.check('real@example.com', { ip: 'unix:/tmp/other' }), 'ok');
});

test('cycling the table does not reset a count, and an email there is no room for is still limited', () => {
  let t = 0;
  const guard = createLoginGuard({ now: () => t, maxEntries: 3 });
  for (let i = 0; i < 4; i += 1) guard.fail('victim@example.com'); // one short of a lock
  for (let i = 0; i < 200; i += 1) guard.fail(`other${i}@example.com`); // an attacker walks other emails through the table
  assert.equal(guard.size(), 3);
  assert.equal(guard.check('victim@example.com'), 'ok');
  guard.fail('victim@example.com');
  assert.equal(guard.check('victim@example.com'), 'locked', 'the four earlier failures were not forgotten');

  // no room for these: they are counted in the fixed table instead, each on its own
  assert.equal(guard.check('late@example.com'), 'ok');
  for (let i = 0; i < 4; i += 1) guard.fail('late@example.com');
  assert.equal(guard.check('late@example.com'), 'ok');
  guard.fail(' LATE@example.com ');
  assert.equal(guard.check('late@example.com'), 'locked');
  assert.equal(guard.check('someone-else@example.com'), 'ok', 'not everyone is locked');
  assert.equal(guard.size(), 3);
  t += 15 * MINUTE;
  assert.equal(guard.check('late@example.com'), 'ok'); // and it ends with the window
  assert.equal(guard.check('victim@example.com'), 'ok');

  // a table full of active locks: the same fallback
  const full = createLoginGuard({ now: () => t, maxEntries: 2 });
  for (const email of ['a@example.com', 'b@example.com']) for (let i = 0; i < 5; i += 1) full.fail(email);
  for (let i = 0; i < 5; i += 1) {
    assert.equal(full.check('c@example.com'), 'ok');
    full.fail('c@example.com');
  }
  assert.equal(full.check('c@example.com'), 'locked');
  assert.equal(full.check('d@example.com'), 'ok');
  assert.equal(full.check('a@example.com'), 'locked');
  assert.equal(full.size(), 2);

  // failures counted in the fixed table still count once there is room for the email
  const moved = createLoginGuard({ now: () => t, maxEntries: 1 });
  moved.fail('first@example.com');
  for (let i = 0; i < 3; i += 1) moved.fail('second@example.com'); // no room: counted in the fixed table
  moved.succeed('first@example.com'); // now there is room
  moved.fail('second@example.com');
  assert.equal(moved.check('second@example.com'), 'ok');
  moved.fail('second@example.com');
  assert.equal(moved.check('second@example.com'), 'locked');

  // the fixed table is fixed: a huge flood of emails adds nothing
  const flooded = createLoginGuard({ now: () => t, maxEntries: 10, buckets: 64 });
  for (let i = 0; i < 50_000; i += 1) flooded.fail(`bot${i}@example.com`);
  assert.equal(flooded.size(), 10);
  assert.ok(flooded.work() < 1000, `${flooded.work()} entries walked`);
});
