// The site's static handler serves the files Live needs (wasm, onnx, mjs) with the right types.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import zlib from 'node:zlib';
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

// One request with exactly these headers. The answer is given as it travelled: a packed file is not unpacked.
function ask(port, pathname, headers = {}, method = 'GET') {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: pathname, method, headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    });
    req.on('error', reject);
    req.end();
  });
}

// Nothing between the server and the phone may alter a file (no-transform, below), so nothing in between packs it
// either. The server does: on a slow connection the map's files are a third of the size.
test('a text file travels packed when the browser takes it (Brotli, else gzip), and whole when it does not', async () => {
  const port = await serve();
  const whole = fs.readFileSync(path.join(ROOT, 'app.css'));
  const unpack = { br: zlib.brotliDecompressSync, gzip: zlib.gunzipSync };
  for (const [accept, want] of [['gzip, deflate, br', 'br'], ['gzip, deflate', 'gzip'], ['br;q=0, gzip', 'gzip'], ['identity', undefined], [undefined, undefined]]) {
    const r = await ask(port, '/app.css', accept === undefined ? {} : { 'accept-encoding': accept });
    assert.equal(r.status, 200, String(accept));
    assert.equal(r.headers['content-encoding'], want, 'accept-encoding: ' + accept);
    assert.equal(r.headers.vary, 'Accept-Encoding', 'a cache keeps the packed answer and the whole one apart');
    assert.ok((want ? unpack[want](r.body) : r.body).equals(whole), 'the same file arrives: ' + accept);
    if (want) assert.ok(r.body.length < whole.length / 2, `${want}: ${r.body.length} of ${whole.length} bytes travel`);
  }
  for (const f of ['index.html', 'journey/page.mjs', 'manifest.webmanifest', 'sw.js']) assert.equal((await ask(port, '/' + f, { 'accept-encoding': 'br' })).headers['content-encoding'], 'br', f);
  // pictures and fonts are packed already
  for (const f of ['og.png', 'fonts/bricolage-grotesque-latin.woff2']) {
    const r = await ask(port, '/' + f, { 'accept-encoding': 'gzip, br' });
    assert.deepEqual([r.status, r.headers['content-encoding'], r.headers.vary], [200, undefined, undefined], f);
  }
  // HEAD says what GET says and sends no file
  const head = await ask(port, '/app.css', { 'accept-encoding': 'br' }, 'HEAD');
  assert.deepEqual([head.status, head.headers['content-encoding'], head.body.length], [200, 'br', 0]);
});

// GitHub showed 404.html for a missing address. The server does the same since it became the public site (2026-11-30).
test('a missing address shows the site\'s own page to a browser, at any depth, and stays a short answer for a script', async () => {
  const port = await serve();
  const browser = { accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8' };
  for (const p of ['/no-such-page.html', '/no-such-page', '/a/b/no-such-page', '/account/signin.html']) {
    const r = await ask(port, p, browser);
    assert.deepEqual([r.status, r.headers['content-type']], [404, 'text/html; charset=utf-8'], p);
    const html = r.body.toString();
    assert.ok(html.includes('<title>Page not found · Eluvo</title>') && html.includes('Go to your map'), p);
    // its links work from any depth: they start at the site root, and the skip link stays inside the page
    assert.ok(html.includes('<link rel="stylesheet" href="/app.css">') && html.includes('href="/index.html"') && html.includes('<script src="/app.js">'), p);
    assert.ok(html.includes('<a class="app-skip" href="#main">'), p);
    assert.doesNotMatch(html, /\b(href|src)="(?![a-z][a-z0-9+.-]*:|[#/])/i, p + ': no link is left relative');
  }
  // what is not part of the site is still never sent: the answer is the "not found" page, whatever was asked for
  for (const p of ['/server/.env', '/.git/config', '/live/models/avatars/kim.png', '/docs/launch/privacy-notice-draft.md', '/server/server.mjs']) {
    const r = await ask(port, p, browser);
    assert.equal(r.status, 404, p);
    assert.ok(r.body.toString().includes('<title>Page not found · Eluvo</title>'), p);
  }
  // a script or a picture that is missing gets the short answer, as before
  for (const accept of ['*/*', undefined]) {
    const r = await ask(port, '/no-such-file.js', accept ? { accept } : {});
    assert.deepEqual([r.status, r.headers['content-type'], r.body.toString()], [404, 'application/json; charset=utf-8', '{"error":"not_found"}']);
  }
  const head = await ask(port, '/no-such-page', browser, 'HEAD');
  assert.deepEqual([head.status, head.headers['content-type'], head.body.length], [404, 'text/html; charset=utf-8', 0]);
});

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

// A clip (journey/clips/*.mp3). An iPhone asks for a sound file in parts and will not play one from a server that
// cannot send a part, so a part is sent when one is asked for.
test('a sound file is served as audio, whole, or in the part asked for', async () => {
  const dir = path.join(ROOT, 'static-test-sound');
  fs.mkdirSync(dir, { recursive: true });
  cleanups.push(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(dir, 'a.mp3'), '0123456789');
  const port = await serve();
  const whole = await ask(port, '/static-test-sound/a.mp3');
  assert.deepEqual([whole.status, whole.headers['content-type'], whole.headers['accept-ranges'], whole.headers['content-length'], String(whole.body)],
    [200, 'audio/mpeg', 'bytes', '10', '0123456789']);
  assert.equal(whole.headers['content-encoding'], undefined, 'never packed');
  const part = await ask(port, '/static-test-sound/a.mp3', { range: 'bytes=2-5' });
  assert.deepEqual([part.status, part.headers['content-range'], part.headers['content-length'], String(part.body)], [206, 'bytes 2-5/10', '4', '2345']);
  const rest = await ask(port, '/static-test-sound/a.mp3', { range: 'bytes=7-' });
  assert.deepEqual([rest.status, rest.headers['content-range'], String(rest.body)], [206, 'bytes 7-9/10', '789']);
  const last = await ask(port, '/static-test-sound/a.mp3', { range: 'bytes=-3' });
  assert.deepEqual([last.status, last.headers['content-range'], String(last.body)], [206, 'bytes 7-9/10', '789']);
  const past = await ask(port, '/static-test-sound/a.mp3', { range: 'bytes=5-99' });
  assert.deepEqual([past.status, past.headers['content-range'], String(past.body)], [206, 'bytes 5-9/10', '56789']);
  const beyond = await ask(port, '/static-test-sound/a.mp3', { range: 'bytes=10-12' });
  assert.deepEqual([beyond.status, beyond.headers['content-range']], [416, 'bytes */10']);
  for (const odd of ['bytes=0-1,3-4', 'lines=1-2', 'bytes=x-y', 'bytes=5-2']) {
    const r = await ask(port, '/static-test-sound/a.mp3', { range: odd });
    assert.deepEqual([r.status, String(r.body)], [200, '0123456789'], odd + ': the whole file');
  }
  const head = await ask(port, '/static-test-sound/a.mp3', { range: 'bytes=0-1' }, 'HEAD');
  assert.deepEqual([head.status, head.headers['content-length'], head.body.length], [206, '2', 0]);
  // an empty file has no part to send
  fs.writeFileSync(path.join(dir, 'empty.mp3'), '');
  const none = await ask(port, '/static-test-sound/empty.mp3', { range: 'bytes=-5' });
  assert.deepEqual([none.status, none.headers['content-range']], [416, 'bytes */0']);
  // a page is never sent in parts
  fs.writeFileSync(path.join(dir, 'p.html'), '<p>hello</p>');
  const page = await ask(port, '/static-test-sound/p.html', { range: 'bytes=0-1' });
  assert.deepEqual([page.status, page.headers['accept-ranges'], String(page.body)], [200, undefined, '<p>hello</p>']);
});

// Kim's face in a clip (journey/clips/*.mp4, *.webm): a film is asked for in parts as a sound is.
test('a film is served as video, whole, or in the part asked for', async () => {
  const dir = path.join(ROOT, 'static-test-film');
  fs.mkdirSync(dir, { recursive: true });
  cleanups.push(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const [name, type] of [['a.mp4', 'video/mp4'], ['a.webm', 'video/webm']]) {
    fs.writeFileSync(path.join(dir, name), '0123456789');
    const port = await serve();
    const whole = await ask(port, '/static-test-film/' + name);
    assert.deepEqual([whole.status, whole.headers['content-type'], whole.headers['accept-ranges'], String(whole.body)], [200, type, 'bytes', '0123456789']);
    const part = await ask(port, '/static-test-film/' + name, { range: 'bytes=2-5' });
    assert.deepEqual([part.status, part.headers['content-range'], String(part.body)], [206, 'bytes 2-5/10', '2345']);
  }
});
