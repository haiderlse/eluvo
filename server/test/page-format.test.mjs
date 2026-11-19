import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const html = fs.readFileSync('artifact/c-quest.html', 'utf8');
const m = html.match(/function shown\(t\)\{[^\n]*\}/);
assert.ok(m, 'shown() not found in artifact/c-quest.html');
const shown = new Function(m[0] + '; return shown;')();

test('shown strips leading EMO line and trailing STATE', () => {
  assert.equal(shown('@@EMO warm\nThat sounds like a lot. What happened?\n@@STATE {"step":1}'),
               'That sounds like a lot. What happened?');
});
test('shown keeps text with no markers', () => assert.equal(shown('Hi there.'), 'Hi there.'));
test('rules.txt asks for EMO first and emo in STATE', () => {
  const r = fs.readFileSync('server/rules.txt', 'utf8');
  assert.match(r, /@@EMO/); assert.match(r, /"emo"/);
  assert.match(r, /never comment on .*body/i);
});

test('the website page loads the Live scripts and the standalone artifact does not', () => {
  const quest = fs.readFileSync('quest.html', 'utf8');
  assert.match(quest, /<script src="live-media\.js" defer><\/script>\s*<script src="live-state\.js" defer><\/script>\s*<script src="live\.js" defer><\/script>/);
  assert.ok(quest.indexOf('config.js') < quest.indexOf('live.js'));
  assert.ok(!html.includes('live.js') && !html.includes('live-media.js') && !html.includes('live-state.js'));
});

test('the Live notice says pictures and sound are not saved, and the page has the live-only notice', () => {
  assert.ok(html.includes('Your camera picture is sent to the AI each time you speak. Pictures and sound are not saved.'));
  assert.ok(!html.includes('Nothing is saved.'));
  assert.ok(html.includes('Ali can talk in Live mode. Typing needs an Anthropic API key on the server.'));
});
