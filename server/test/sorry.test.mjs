// Kim's own lines for a turn that came to nothing: which one she says, how they rotate, and when she points to the
// text box (live/sorry.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSorry, MISSED_LINES, SORRY_LINES, TYPE_AFTER } from '../live/sorry.mjs';
import { SORRY } from '../live/stats.mjs';

const ALL = [...MISSED_LINES, ...Object.values(SORRY_LINES).flat()];

test('every line is short, plain and unique: sentence case, no em dash, and it ends a sentence', () => {
  assert.equal(new Set(ALL).size, ALL.length);
  for (const l of ALL) {
    assert.ok(l.length <= 80, l);
    assert.match(l, /^[A-Z]/, l);
    assert.match(l, /[.?]$/, l);
    assert.ok(!/[—–]/.test(l), l);
  }
});

test('the kinds are the ones the stats count, and each has more than one wording, the greeting apart', () => {
  assert.deepEqual(Object.keys(SORRY_LINES), SORRY);
  for (const [kind, lines] of Object.entries(SORRY_LINES)) assert.ok(lines.length >= (kind === 'hello' ? 1 : 2), kind);
});

test('a Whisper error says it was her end and asks again; a brain failure says she lost her thread and asks again', () => {
  for (const l of SORRY_LINES.stt) assert.match(l, /\b(my end|my side)\b.*\?$/i, l);
  for (const l of SORRY_LINES.brain) assert.match(l, /\blost my (thread|train of thought)\b.*\?$/i, l);
  for (const l of SORRY_LINES.cut) assert.match(l, /^Sorry, /, l);
  for (const l of SORRY_LINES.type) assert.match(l, /You can also type it below\.$/, l);
});

test('a kind rotates through its wordings, so the same one is never said twice in a row', () => {
  for (const kind of ['missed', 'stt', 'brain', 'cut']) {
    const s = createSorry();
    const lines = [s.pick(kind), s.pick(kind), s.pick(kind), s.pick(kind)];
    for (let i = 1; i < lines.length; i++) assert.notEqual(lines[i].line, lines[i - 1].line, kind);
    for (const p of lines) assert.equal(p.kind, kind);
  }
});

test('the first wording is picked at random, so calls differ', () => {
  const first = (random) => createSorry({ random: () => random }).pick('stt').line;
  assert.equal(first(0), SORRY_LINES.stt[0]);
  assert.equal(first(0.99), SORRY_LINES.stt.at(-1));
});

test('the third turn in a row that came to nothing in hearing points to the text box', () => {
  assert.equal(TYPE_AFTER, 3);
  const s = createSorry();
  s.nothing();
  assert.equal(s.pick('stt').kind, 'stt');
  s.nothing();
  assert.equal(s.pick('missed').kind, 'missed');
  s.nothing();
  const third = s.pick('stt');
  assert.equal(third.kind, 'type');
  assert.ok(SORRY_LINES.type.includes(third.line));
});

test('a brain failure never points to the text box: typing would fail the same way', () => {
  const s = createSorry();
  for (let i = 0; i < 3; i++) s.nothing();
  assert.equal(s.pick('brain').kind, 'brain');
});

test('from the third in a row on she speaks at most once every gapMs, so a noise cannot keep her apologising', () => {
  let clock = 0;
  const s = createSorry({ now: () => clock, gapMs: 20000 });
  for (let i = 0; i < 3; i++) s.nothing();
  assert.equal(s.pick('stt').kind, 'type');
  clock = 19999;
  s.nothing();
  assert.equal(s.pick('stt'), null);
  assert.equal(s.pick('brain'), null);
  clock = 20000;
  assert.equal(s.pick('missed').kind, 'type');
});

test('a reply that was heard ends the run: the next failure gets its own line again', () => {
  const s = createSorry();
  for (let i = 0; i < 4; i++) s.nothing();
  s.heard();
  s.nothing();
  assert.equal(s.pick('stt').kind, 'stt');
});

test('a failed greeting has its own line, whatever came before it', () => {
  const s = createSorry();
  for (let i = 0; i < 5; i++) s.nothing();
  s.pick('stt');
  const p = s.pick('hello');
  assert.equal(p.kind, 'hello');
  assert.ok(SORRY_LINES.hello.includes(p.line));
});
