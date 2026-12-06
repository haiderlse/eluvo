// The call page's side of "Talk it through live": what the journey left for it (a moment, and the answers the person
// agreed to share), read once, and what the page shows and sends because of it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { MOMENTS, modeOf } from '../live/moment.mjs';

const { momentFrom, MOMENT_KEY } = createRequire(import.meta.url)('../../live-state.js');
const read = (p) => fs.readFileSync(new URL('../../' + p, import.meta.url), 'utf8');

test('a moment left by the journey: its call, its name, the way back, and what to send', () => {
  assert.equal(MOMENT_KEY, 'eluvo-kim-moment');
  const pp = momentFrom(JSON.stringify({ id: 'pp.sentence', answers: { reasons: ['To earn my own money'] } }));
  assert.deepEqual(pp, { id: 'pp.sentence', mode: 'free', note: 'You came from “Your purpose in a sentence”. Kim knows that’s what you’re working on.', back: 'index.html#/pp', backLabel: 'Back to your sentence', send: { id: 'pp.sentence', answers: { reasons: ['To earn my own money'] } } });
  const sx = momentFrom(JSON.stringify({ id: 'sx.reply' }));
  assert.deepEqual(sx, { id: 'sx.reply', mode: 'quest', note: 'You came from “Your kind reply”. Kim knows that’s what you’re working on.', back: 'index.html#/sx', backLabel: 'Back to your reply', send: { id: 'sx.reply' } });
  for (const m of [pp, sx]) { assert.equal(m.mode, modeOf(m.id)); assert.ok(m.note.includes('“' + MOMENTS[m.id].title + '”')); }
});

test('anything else left there is no moment', () => {
  for (const raw of [null, '', 'nonsense', '[]', 'null', '{"id":"iv.room"}', '{"id":"constructor"}', '{"id":"pp.sentence","answers":"all"}', '{"id":"pp.sentence","answers":[1]}', 'x'.repeat(5000)]) assert.equal(momentFrom(raw), null, String(raw).slice(0, 40));
});

test('the call page reads the moment once, picks its call, shows the way back and sends it with the start', () => {
  const live = read('live.js'), page = read('artifact/c-quest.html');
  assert.match(live, /sessionStorage\.getItem\(H\.MOMENT_KEY\)/);
  assert.match(live, /sessionStorage\.removeItem\(H\.MOMENT_KEY\)/);
  assert.match(live, /if \(moment && c\.mode === moment\.mode\) start\.moment = moment\.send;/);
  assert.match(page, /id="momentNote"[^>]*hidden/);
  assert.match(page, /id="momentBack"[^>]*hidden/);
});
