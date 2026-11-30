// The site's static handler serves the files Live needs (wasm, onnx, mjs) with the right types.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SERVER = fileURLToPath(new URL('../server.mjs', import.meta.url));
const ROOT = path.resolve(path.dirname(SERVER), '..');
const DIR = path.join(ROOT, 'static-test-tmp');
const cleanups = [];
after(async () => { for (const fn of cleanups.reverse()) await fn(); });

// Starts the server on a free port, without the owner's settings file, and resolves with the port.
function serve() {
  const child = spawn(process.execPath, [SERVER], {
    env: { PATH: process.env.PATH, HOST: '127.0.0.1', PORT: '0', ELUVO_NO_ENV_FILE: '1' },
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  cleanups.push(() => new Promise((r) => { if (child.exitCode !== null) return r(); child.once('exit', r); child.kill(); }));
  return new Promise((resolve, reject) => {
    let out = '';
    child.stdout.on('data', (d) => { out += d; const m = /localhost:(\d+)\//.exec(out); if (m) resolve(Number(m[1])); });
    child.once('exit', (c) => reject(new Error('server exited early: ' + c)));
  });
}

test('wasm, onnx and mjs files are served with their types', async () => {
  fs.mkdirSync(DIR, { recursive: true });
  cleanups.push(() => fs.rmSync(DIR, { recursive: true, force: true }));
  const files = { 'a.wasm': 'application/wasm', 'b.onnx': 'application/octet-stream', 'c.mjs': 'text/javascript; charset=utf-8' };
  for (const f of Object.keys(files)) fs.writeFileSync(path.join(DIR, f), 'x');

  const port = await serve();
  for (const [f, type] of Object.entries(files)) {
    const r = await fetch(`http://127.0.0.1:${port}/static-test-tmp/${f}`);
    assert.equal(r.status, 200, f);
    assert.equal(r.headers.get('content-type'), type, f);
    await r.arrayBuffer();
  }
});

// The site is reached through Cloudflare, which adds scripts of its own to a page unless the page says no-transform
// (seen on 2026-11-30: a visitor-analytics script and a bot check, on every page of the owner's domain).
test('the site\'s files are sent with no-transform, so nothing between the server and the phone may alter them', async () => {
  const port = await serve();
  const sent = { 'index.html': 'no-cache, no-transform', 'more.html': 'no-cache, no-transform', 'quest.html': 'no-cache, no-transform', 'app.css': 'no-cache, no-transform', 'journey/page.mjs': 'no-cache, no-transform', 'sw.js': 'no-cache, no-transform', 'account/account.css': 'no-store, no-transform' };
  for (const [f, want] of Object.entries(sent)) {
    const r = await fetch(`http://127.0.0.1:${port}/${f}`);
    assert.equal(r.status, 200, f);
    assert.equal(r.headers.get('cache-control'), want, f);
    await r.arrayBuffer();
  }
});

test('the avatar models and full portraits under live/models are never served', async () => {
  const port = await serve();
  for (const p of ['live/models/avatars/ali.png', 'live/models/avatars/kim.png', 'live/models/ditto/README.md', 'live/Models/avatars/ali.png']) {
    const r = await fetch(`http://127.0.0.1:${port}/${p}`);
    assert.equal(r.status, 404, p);
    await r.arrayBuffer();
  }
  const ok = await fetch(`http://127.0.0.1:${port}/live-state.js`);   // the rest of the site is still served
  assert.equal(ok.status, 200);
  await ok.arrayBuffer();
});
