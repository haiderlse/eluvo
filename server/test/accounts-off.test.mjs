// With accounts off (no OWNER_EMAIL) the server is the one feat/live-ali had: it never loads node:sqlite, so it
// runs on a Node that does not have it, and the account settings are not read at all.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer, api } from './helpers/spawn-server.mjs';

const serverDir = fileURLToPath(new URL('..', import.meta.url));
const NO_SQLITE = { NODE_OPTIONS: '--no-experimental-sqlite' }; // on this Node, node:sqlite then fails to load, as on an older one
const cleanups = [];
after(async () => { for (const fn of cleanups.reverse()) await fn(); });

// Every file a module loads when it is imported: its static imports, followed all the way down. An import()
// inside the code is not followed: that is what loads later, and only when asked.
function staticGraph(entry) {
  const seen = new Set();
  const builtins = new Set();
  const walk = (file) => {
    if (seen.has(file)) return;
    seen.add(file);
    const text = fs.readFileSync(file, 'utf8');
    for (const m of text.matchAll(/^\s*(?:import|export)\s[^'"`;]*?from\s*["']([^"']+)["']|^\s*import\s*["']([^"']+)["']/gm)) {
      const spec = m[1] ?? m[2];
      if (spec.startsWith('node:')) builtins.add(spec);
      else if (spec.startsWith('.')) walk(path.resolve(path.dirname(file), spec));
    }
    for (const m of text.matchAll(/createRequire\([^)]*\)\(\s*["'](node:[^"']+)["']\s*\)/g)) builtins.add(m[1]);
  };
  walk(entry);
  return { files: [...seen].map((f) => path.relative(serverDir, f)), builtins };
}

test('I3: with accounts off the server starts and answers on a Node without node:sqlite', async () => {
  const s = await startServer(NO_SQLITE);
  cleanups.push(s.stop);
  const health = await (await api(s.base, '/api/health')).json();
  assert.deepEqual([health.accounts, health.chat], [false, false]);
  const page = await fetch(`${s.base}/quest.html`);
  assert.equal(page.status, 200);
  await page.arrayBuffer();
  // /api/chat is as it was before accounts: no key here, so "not configured" (never "gone")
  const chat = await api(s.base, '/api/chat', { method: 'POST', body: { turns: [{ role: 'user', content: 'hi' }], state: {} }, origin: null });
  assert.deepEqual([chat.status, (await chat.json()).error], [503, 'not_configured']);
  assert.match(s.output(), /Accounts: {4}off/);
  assert.equal(s.errors(), '');
});

test('I3: with accounts on, a Node without node:sqlite is told so in one plain message, and the server does not start', async () => {
  await assert.rejects(startServer({ ...NO_SQLITE, OWNER_EMAIL: 'owner@example.com' }), (error) => {
    assert.match(error.message, /server exited early \(1\)/);
    assert.match(error.message, /Accounts need Node\.js 22\.13 or newer\. This computer has \d+\.\d+\.\d+/);
    assert.match(error.message, /remove OWNER_EMAIL from server\/\.env to run without accounts/);
    assert.doesNotMatch(error.message, /\n\s+at /, 'no stack trace');
    return true;
  });
});

test('I3: what server.mjs loads when it is imported has no node:sqlite in it; the accounts wiring, loaded only with accounts on, does', () => {
  const off = staticGraph(path.join(serverDir, 'server.mjs'));
  assert.ok(off.files.includes('live/ws.mjs'), 'the graph is followed');
  assert.ok(!off.builtins.has('node:sqlite'));
  for (const file of ['profile/db.mjs', 'profile/store.mjs', 'accounts-wiring.mjs']) assert.ok(!off.files.includes(file), file);
  const server = fs.readFileSync(path.join(serverDir, 'server.mjs'), 'utf8');
  assert.match(server, /ACCOUNTS \? await loadAccounts\(\) : null/);
  assert.match(server, /await import\("\.\/accounts-wiring\.mjs"\)/);
  const on = staticGraph(path.join(serverDir, 'accounts-wiring.mjs'));
  assert.ok(on.builtins.has('node:sqlite') && on.files.includes('profile/db.mjs'));
});

test('M9: the account limits are read only with accounts on: a bad one stops that server, and is nothing to a server without accounts', async () => {
  const s = await startServer({ LOGIN_PER_WINDOW: 'lots', EXTRACTIONS_PER_DAY: '0' });
  cleanups.push(s.stop);
  assert.equal((await api(s.base, '/api/health')).status, 200);
  await assert.rejects(startServer({ OWNER_EMAIL: 'owner@example.com', LOGIN_PER_WINDOW: 'lots' }), /LOGIN_PER_WINDOW must be a whole number from 1 to 1000\. Fix it in server\/\.env/);
});

test('M7: the account wiring has its own file, and no file of the server is over about 800 lines', () => {
  const lines = (file) => fs.readFileSync(path.join(serverDir, file), 'utf8').split('\n').length;
  const all = ['.', 'live', 'auth', 'profile'].flatMap((dir) => fs.readdirSync(path.join(serverDir, dir)).filter((f) => f.endsWith('.mjs')).map((f) => path.join(dir, f)));
  assert.ok(all.includes('accounts-wiring.mjs'));
  for (const file of all) assert.ok(lines(file) <= 800, `${file}: ${lines(file)} lines`);
  assert.doesNotMatch(fs.readFileSync(path.join(serverDir, 'server.mjs'), 'utf8'), /createStore|createAuthRoutes|createSummaryWorker|accountLimits/);
});

test('a test server that exits early leaves no data folder behind in the temp folder', async () => {
  let dataDir;
  await assert.rejects(startServer({ OWNER_EMAIL: 'not an email' }), (error) => {
    dataDir = error.dataDir;
    return /server exited early \(1\)/.test(error.message);
  });
  assert.match(path.basename(dataDir), /^eluvo-accounts-/);
  assert.ok(!fs.existsSync(dataDir), 'the folder the helper made is removed');
  // a folder the test passed in itself is the test's own to remove
  const mine = fs.mkdtempSync(path.join(path.dirname(dataDir), 'eluvo-accounts-kept-'));
  cleanups.push(() => fs.rmSync(mine, { recursive: true, force: true }));
  await assert.rejects(startServer({ OWNER_EMAIL: 'not an email', DATA_DIR: mine }));
  assert.ok(fs.existsSync(mine));
});

test('README: the settings table is one table with OWNER_SETUP_TOKEN and TRUST_PROXY in it, and "Turning accounts on" is a 12-step list', () => {
  const readme = fs.readFileSync(path.join(serverDir, 'README.md'), 'utf8');
  const settings = readme.slice(readme.indexOf('\n## Settings\n'), readme.indexOf('\n## Accounts\n'));
  const rows = settings.split('\n').filter((l) => l.startsWith('|'));
  assert.equal(settings.trim().split('\n').slice(2).filter((l) => l.trim() === '').length, 0, 'no blank line cuts the table in two');
  for (const name of ['OWNER_EMAIL', 'OWNER_SETUP_TOKEN', 'PUBLIC_HOST', 'TRUST_PROXY', 'DATA_DIR', 'FILES_KEY']) assert.equal(rows.filter((r) => r.startsWith(`| \`${name}\``)).length, 1, name);
  const list = readme.slice(readme.indexOf('\n### Turning accounts on\n'), readme.indexOf('\n### How accounts work\n'));
  const steps = [...list.matchAll(/^(\d+)\. /gm)].map((m) => Number(m[1]));
  assert.deepEqual(steps, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  for (const words of ['Node.js 22.13', "server's own address", '`OWNER_EMAIL`', '`OWNER_SETUP_TOKEN`', '/account/signup.html?setup=1', '`PUBLIC_HOST`', '`TRUST_PROXY=cloudflare`', '`ALLOWED_ORIGINS`', '`ACCESS_CODE`',
    '`ANTHROPIC_API_KEY`', '/api/auth/linkedin/callback', '`FILES_KEY`', 'poppler-utils', '`prlimit`', '`DATA_DIR`', 'node tools/profile/unlock.mjs <email>', 'legal review']) {
    assert.ok(list.includes(words), words);
  }
});
