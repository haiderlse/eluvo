// Start the real server on a free port with a throwaway data folder, for tests of the account routes.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SERVER = fileURLToPath(new URL('../../server.mjs', import.meta.url));

// env is added to a minimal environment: no keys from this machine, no server/.env.
export async function startServer(env = {}) {
  const made = env.DATA_DIR === undefined; // pass DATA_DIR to start again on the same data
  const dataDir = made ? fs.mkdtempSync(path.join(os.tmpdir(), 'eluvo-accounts-')) : env.DATA_DIR;
  const child = spawn(process.execPath, [SERVER], {
    env: { PATH: process.env.PATH, HOST: '127.0.0.1', PORT: '0', ELUVO_NO_ENV_FILE: '1', DATA_DIR: dataDir, ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let out = '';
  let err = '';
  child.stderr.on('data', (d) => { err += d; });
  const port = await new Promise((resolve, reject) => {
    child.stdout.on('data', (d) => {
      out += d;
      const m = /localhost:(\d+)\//.exec(out);
      if (m && /Accounts:.*\n/.test(out)) resolve(Number(m[1])); // the last line of the start-up report
    });
    child.once('exit', (code) => {
      // it never started, so there is no stop() to call: the folder made here goes now (one passed in is the caller's)
      if (made) fs.rmSync(dataDir, { recursive: true, force: true });
      reject(Object.assign(new Error(`server exited early (${code}): ${err}`), { dataDir }));
    });
  });
  const stop = () => new Promise((resolve) => {
    const done = () => {
      fs.rmSync(dataDir, { recursive: true, force: true });
      resolve();
    };
    if (child.exitCode !== null) return done();
    child.once('exit', done);
    child.kill();
  });
  return { port, base: `http://127.0.0.1:${port}`, child, dataDir, stop, output: () => out, errors: () => err };
}

// One request as the page would send it: same-site Origin, JSON body, the sign-in cookie when given.
export function api(base, pathname, { method = 'GET', body, cookie, origin = base, headers = {} } = {}) {
  const all = { ...headers };
  if (origin) all.origin = origin;
  if (cookie) all.cookie = cookie;
  if (body !== undefined) all['content-type'] = 'application/json';
  return fetch(base + pathname, { method, headers: all, body: body === undefined ? undefined : JSON.stringify(body) });
}

// A complete, valid sign-up. Values are the sheet's own.
export const goodSignup = (overrides = {}) => ({
  email: 'sam@example.com',
  password: 'correct horse battery',
  first_name: 'Sam',
  age_band: '18 to 25',
  start_option: 'I want to grow my confidence',
  situation: 'Studying',
  experience_level: 'None yet',
  world: 'Office and admin (more to come)',
  consents: { terms: true, privacy: true, ai: true, parts_work: 'Yes' },
  versions: { terms: 'v2', privacy: 'v2' },
  ...overrides,
});

// "eluvo_sid=..." (or "__Host-eluvo_sid=..." over https) from a response, ready to send back; '' when the response set none.
export function cookieOf(response) {
  const set = response.headers.getSetCookie?.() ?? [];
  const sid = set.find((c) => c.startsWith('eluvo_sid=') || c.startsWith('__Host-eluvo_sid='));
  return sid ? sid.split(';')[0] : '';
}

export async function signUp(base, overrides = {}) {
  const r = await api(base, '/api/auth/signup', { method: 'POST', body: goodSignup(overrides) });
  if (r.status !== 201) throw new Error(`sign-up failed: ${r.status} ${await r.text()}`);
  await r.arrayBuffer();
  return cookieOf(r);
}
