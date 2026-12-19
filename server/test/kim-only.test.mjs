// Ali is removed: Kim is the one AI professional. Nothing a person can see, and nothing the AI is told, names Ali.
// The one exception is the human coach, Kim Ali, where the site talks about the real person and her booking page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { CALL_HTML } from './helpers/kim-calls.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const ALI = /\bAli\b/g;
// live/docker-compose.live.yml with its comments taken out, at the app-shell change: only its comments may be reworded
const COMPOSE_SHA = 'f3fa0fa0d2fb6e1799bcae677bc9cbe442e2cf5f393da1dae573780b9471d681';
const around = (text, re) => [...text.matchAll(re)].map((m) => text.slice(Math.max(0, m.index - 30), m.index + 30).replace(/\s+/g, ' '));

// What a person sees or hears, and what the AI reads: the built pages, the scripts they load, the app's own files,
// and the rules.
const PAGES = ['index.html', 'quest.html', 'coaches.html', 'providers.html', 'more.html', 'offline.html'];
const RULES = ['server/rules.txt', 'server/rules-kim-quest.txt', 'server/rules-kim-free.txt'];
// comments are for developers, not people: only what is not a comment counts in a script
const code = (js) => js.replace(/\/\*[\s\S]*?\*\//g, '').split('\n').map((l) => l.replace(/(^|[\s;{}(),])\/\/.*$/, '$1')).join('\n');

test('no "Ali" in the rules, the manifest, the service worker or the shell', () => {
  for (const f of [...RULES, 'manifest.webmanifest', 'sw.js', 'app.js', 'app.css', 'live/avatars.json']) assert.deepEqual(around(read(f), ALI), [], f);
});

test('no "Ali" in what the pages and the call\'s scripts show or say', () => {
  for (const f of ['quest.html', 'index.html', 'providers.html', 'more.html', 'offline.html']) assert.deepEqual(around(read(f), ALI), [], f);
  for (const f of ['live.js', 'live-state.js', 'live-media.js', 'live-turn.js']) assert.deepEqual(around(code(read(f)), ALI), [], f + ' (outside comments)');
  // what the server says to the page: its error messages
  for (const f of ['server/live/ws.mjs', 'server/live/proxy.mjs', 'server/live/session.mjs', 'server/live/brain.mjs', 'server/live/brain-content.mjs', 'server/live/brain-claude-code.mjs']) {
    assert.deepEqual(around(code(read(f)), ALI), [], f + ' (outside comments)');
  }
});

test('the one place "Ali" remains is the human coach, Kim Ali, on the professionals page', () => {
  const h = read('coaches.html');
  const hits = around(h, ALI);
  assert.equal(hits.length, 2, hits.join(' | '));
  assert.ok(h.includes('<img src="kim-avatar.jpg" alt="Kim Ali" width="72" height="72">'));
  assert.ok(h.includes('<h2>Kim Ali</h2><p class="phead">Employment, confidence and career coach</p>'));
  assert.equal(h.split('Kim Ali').length - 1, 2, 'both are her full name');
  assert.ok(h.includes('href="https://cal.com/coach-kim/let-s-talk"'), 'the booking link is unchanged');
});

test('Kim is the only avatar and the only persona, and no page offers a choice of guide', () => {
  assert.deepEqual(Object.keys(JSON.parse(read('live/avatars.json'))), ['kim']);
  assert.ok(!fs.existsSync(path.join(ROOT, 'server/rules-ali-quest.txt')) && !fs.existsSync(path.join(ROOT, 'server/rules-ali-free.txt')));
  for (const f of PAGES) {
    const h = read(f);
    assert.ok(!/cquest-guide|livePick|Choose who to talk to/.test(h), f);
    assert.ok(!/\bAI guide\b|\byour guide\b/i.test(h.replace(/\/\/ RULES-BEGIN[\s\S]*?\/\/ RULES-END/, '')), f + ': people see "AI professional", not "guide"');
  }
});

test('wherever a page names Kim as the AI, it says she is an AI and not Kim herself', () => {
  assert.match(CALL_HTML, /Kim is an AI professional, modelled on Kim’s coaching approach\. She is not Kim herself, and not a person\./);
  // 2026-11-25: the tile that says this moved with the old Home page to about.html; the map page says it where it names Kim
  assert.match(read('about.html'), /Kim is an AI modelled on Kim’s coaching approach, and is not Kim herself\./);
  assert.match(read('index.html'), /Kim is an AI modelled on Kim’s coaching approach, and is not Kim herself\./);
  assert.match(read('journey/screens/support.mjs'), /She is modelled on Kim Ali’s coaching approach, and is not Kim herself\./);
  assert.match(read('more.html'), /Kim is an AI professional, modelled on Kim’s coaching approach\. She is not Kim herself and not a person\./);
  assert.match(read('coaches.html'), /It is an AI modelled on Kim’s coaching approach, not Kim herself\./);
});

// ---------- the words for developers, too: the guide is Kim in the docs, the comments, the defaults and the fixtures ----------
test('the READMEs, the env example, the Live scripts\' comments and the avatar tools name Kim, not Ali', () => {
  for (const f of ['server/README.md', 'live/README.md', 'server/.env.example', 'live/docker-compose.live.yml', 'live/avatar-probe.py', 'live/emo-renders.py',
    'server/live/avatar.mjs', 'live.js', 'live-state.js', 'live-media.js', 'live-turn.js', 'server/test/avatar.test.mjs']) {
    assert.deepEqual(around(read(f), ALI), [], f);
    assert.deepEqual(around(read(f), /["'`]ali["'`]|\bali\.png|--avatar ali\b|aliTalking/g), [], f + ': no ali id, portrait or name');
  }
  // the main README: only the human coach, by her full name
  const main = read('README.md');
  assert.equal(around(main, ALI).length, main.split('Kim Ali').length - 1, around(main, ALI).join(' | '));
  // the brain's tests still say Ali is gone (no rules for ali, no "Ali:" line); their fixtures are Kim
  const brain = read('server/test/brain.test.mjs');
  assert.ok(!brain.includes('I am Ali'));
  assert.ok(brain.includes("['ali', 'quest'], ['ali', 'free']"), 'ali has no rules');
});

test('the defaults are Kim: the avatar tools, and the brain\'s scratch folder', () => {
  assert.match(read('live/avatar-probe.py'), /"\/v1\/sessions", \{"avatar": "kim"\}/);
  assert.match(read('live/emo-renders.py'), /add_argument\("--avatar", default="kim"\)/);
  assert.match(read('server/live/brain-claude-code.mjs'), /mkdtempSync\(path\.join\(os\.tmpdir\(\), 'live-kim-'\)\)/);
  // comments only in the compose file: every service line is as it was
  const yml = read('live/docker-compose.live.yml').split('\n').map((l) => l.replace(/\s+#.*$|^\s*#.*$/, '')).filter(Boolean).join('\n');
  assert.equal(crypto.createHash('sha256').update(yml).digest('hex'), COMPOSE_SHA, 'a service definition or env changed');
});

// ---------- after the accounts work was merged in: the account pages and the server, too ----------
test('the account pages and everything the server says or is told about itself name Kim, never Ali', () => {
  const list = (dir, ext) => fs.readdirSync(path.join(ROOT, dir)).filter((f) => ext.some((e) => f.endsWith(e))).map((f) => `${dir}/${f}`);
  const files = [...list('account', ['.html', '.js']), 'server/server.mjs', ...list('server/auth', ['.mjs']), ...list('server/profile', ['.mjs', '.txt', '.json']), ...list('server/live', ['.mjs']),
    ...list('server/profile/migrations', ['.sql']), ...list('tools', ['.mjs', '.html']), ...list('tools/live', ['.mjs']), 'server/.env.example', 'start.bat', 'start.command'];
  assert.ok(files.length > 60, String(files.length));
  for (const f of files) {
    assert.deepEqual(around(read(f), ALI), [], f);
    assert.deepEqual(around(read(f), /["'`]ali["'`]/g), [], `${f}: no ali id`);
  }
  // the words a person reads on the way in
  assert.match(read('account/index.html'), /Sign in to talk to Kim/);
  assert.match(read('account/signup.html'), /Your answers help Kim, your AI professional/);
  assert.match(read('server/profile/privacy-v2.txt'), /conversations with Kim/);
});
