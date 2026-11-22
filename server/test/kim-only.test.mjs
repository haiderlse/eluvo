// Ali is removed: Kim is the one AI professional. Nothing a person can see, and nothing the AI is told, names Ali.
// The one exception is the human coach, Kim Ali, where the site talks about the real person and her booking page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const ALI = /\bAli\b/g;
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
  assert.match(read('quest.html'), /Kim is an AI professional, modelled on Kim’s coaching approach\. She is not Kim herself, and not a person\./);
  assert.match(read('index.html'), /Kim is an AI modelled on Kim’s coaching approach, and is not Kim herself\./);
  assert.match(read('more.html'), /Kim is an AI professional, modelled on Kim’s coaching approach\. She is not Kim herself and not a person\./);
  assert.match(read('coaches.html'), /It is an AI modelled on Kim’s coaching approach, not Kim herself\./);
});
