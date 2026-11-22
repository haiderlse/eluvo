// The owner's unlock tool: run from the repo on the server machine, it clears one account's lock.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { startServer, api, signUp } from './helpers/spawn-server.mjs';
import { openDb } from '../profile/db.mjs';
import { createStore } from '../profile/store.mjs';
import { unlockAccount, dataDirFor } from '../../tools/profile/unlock.mjs';

const TOOL = fileURLToPath(new URL('../../tools/profile/unlock.mjs', import.meta.url));
const SERVER_DIR = fileURLToPath(new URL('..', import.meta.url));
const cleanups = [];
after(async () => { for (const fn of cleanups.reverse()) await fn(); });

const login = (base, email, password) => api(base, '/api/auth/login', { method: 'POST', body: { email, password } });
async function lockOut(base, email) {
  for (let i = 0; i < 5; i += 1) assert.equal((await login(base, email, `wrong password ${i}`)).status, 401);
  assert.equal((await login(base, email, 'correct horse battery')).status, 401, 'locked: even the right password is refused');
}
const run = (args, env) => spawnSync(process.execPath, [TOOL, ...args], { encoding: 'utf8', env: { PATH: process.env.PATH, ELUVO_NO_ENV_FILE: '1', ...env } });

test('a locked account signs in again after the unlock tool has run, and nobody else is touched', async () => {
  const s = await startServer({ OWNER_EMAIL: 'owner@example.com' });
  cleanups.push(s.stop);
  await signUp(s.base);
  await signUp(s.base, { email: 'li@example.com' });
  await lockOut(s.base, 'sam@example.com');
  // the second account is locked straight in the database: one visitor only gets ten sign-in tries here
  const db = openDb(path.join(s.dataDir, 'cquest.db'));
  cleanups.push(() => db.close());
  const store = createStore(db);
  const li = store.userByEmail('li@example.com');
  for (let i = 0; i < 5; i += 1) store.recordLoginFailure(li.id, Date.now());
  assert.ok(store.loginLock(li.id, Date.now()));

  assert.equal(unlockAccount({ email: ' SAM@Example.com ', dataDir: s.dataDir }), 'unlocked'); // however the email is written
  assert.equal((await login(s.base, 'sam@example.com', 'correct horse battery')).status, 200);
  assert.ok(store.loginLock(li.id, Date.now()), 'the other account is still locked');
  assert.equal(unlockAccount({ email: 'nobody@example.com', dataDir: s.dataDir }), 'no such account');
  assert.equal(unlockAccount({ email: 'sam@example.com', dataDir: s.dataDir }), 'unlocked'); // not locked: the same word, nothing about its state

  // from the command line: one word out, and nothing else
  const cli = run(['li@example.com'], { DATA_DIR: s.dataDir });
  assert.deepEqual([cli.status, cli.stdout, cli.stderr], [0, 'unlocked\n', '']);
  assert.equal((await login(s.base, 'li@example.com', 'correct horse battery')).status, 200);
  const unknown = run(['nobody@example.com'], { DATA_DIR: s.dataDir });
  assert.deepEqual([unknown.status, unknown.stdout, unknown.stderr], [1, 'no such account\n', '']);
});

test('the unlock tool refuses a bad argument, and never makes a database that is not there', () => {
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'eluvo-unlock-'));
  cleanups.push(() => fs.rmSync(empty, { recursive: true, force: true }));
  for (const args of [[], [''], ['not-an-email'], ['sam@example.com', 'li@example.com'], ['--all'], ['sam@example.com\nli@example.com']]) {
    const r = run(args, { DATA_DIR: empty });
    assert.equal(r.status, 2, JSON.stringify(args));
    assert.equal(r.stdout, '', JSON.stringify(args));
    assert.match(r.stderr, /^Usage: node tools\/profile\/unlock\.mjs <email>\n$/, JSON.stringify(args));
  }
  for (const email of [undefined, null, 42, '', 'nope']) assert.throws(() => unlockAccount({ email, dataDir: empty }), /bad_email/, String(email));
  const none = run(['sam@example.com'], { DATA_DIR: empty });
  assert.deepEqual([none.status, none.stdout], [1, 'no such account\n']);
  assert.deepEqual(fs.readdirSync(empty), [], 'no database was made');
});

test('the unlock tool finds the database where the server keeps it', () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'eluvo-unlock-env-')), '.env');
  cleanups.push(() => fs.rmSync(path.dirname(file), { recursive: true, force: true }));
  fs.writeFileSync(file, '# settings\nOWNER_EMAIL=owner@example.com\nDATA_DIR="/srv/eluvo data"\n');
  assert.equal(dataDirFor({}, { envFile: file }), '/srv/eluvo data'); // server/.env, as the server reads it
  assert.equal(dataDirFor({ DATA_DIR: '/tmp/other' }, { envFile: file }), '/tmp/other'); // the environment wins, as it does there
  assert.equal(dataDirFor({ ELUVO_NO_ENV_FILE: '1' }, { envFile: file }), path.join(SERVER_DIR, 'data')); // the default: server/data
  assert.equal(dataDirFor({}, { envFile: path.join(path.dirname(file), 'missing') }), path.join(SERVER_DIR, 'data'));
  assert.equal(dataDirFor({ DATA_DIR: 'rel/data' }, { envFile: file }), path.resolve('rel/data'));
  // there is no way to do this over HTTP
  const routes = fs.readFileSync(new URL('../auth/routes.mjs', import.meta.url), 'utf8') + fs.readFileSync(new URL('../server.mjs', import.meta.url), 'utf8');
  assert.ok(!/unlock\.mjs|unlockAccount/.test(routes));
  assert.ok(fs.readFileSync(new URL('../.env.example', import.meta.url), 'utf8').includes('node tools/profile/unlock.mjs <email>'));
});
