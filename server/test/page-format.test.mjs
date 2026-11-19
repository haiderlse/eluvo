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
