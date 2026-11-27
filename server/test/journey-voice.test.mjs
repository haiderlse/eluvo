// "Read this to me" uses the phone's own voice (the sessions design, section 12): which of the browser's voices
// journey/main.mjs reads with (journey/voice.mjs). A voice from the internet would send their words, their own reasons
// among them, off the phone. Found by plan 4's final review, 2026-11-27.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickVoice, withVoice } from '../../journey/voice.mjs';

const voice = (name, lang, localService) => ({ name, lang, localService });
const ONLINE_AU = voice('Natasha Online (Natural)', 'en-AU', false);
const KAREN = voice('Karen', 'en-AU', true), DANIEL = voice('Daniel', 'en-GB', true), SAMANTHA = voice('Samantha', 'en-US', true);
const THOMAS = voice('Thomas', 'fr-FR', true);

test('the reading voice: the phone’s own Australian one first, then its first English one', () => {
  assert.equal(pickVoice([ONLINE_AU, SAMANTHA, KAREN, DANIEL]), KAREN);
  assert.equal(pickVoice([THOMAS, SAMANTHA, DANIEL]), SAMANTHA);
  assert.equal(pickVoice([voice('Lee', 'en_AU', true)]).name, 'Lee', 'Android writes en_AU');
});

test('a voice from the internet is never chosen, and with no English voice of the phone’s own there is none', () => {
  assert.equal(pickVoice([ONLINE_AU, voice('Google UK English Female', 'en-GB', false)]), null);
  assert.equal(pickVoice([THOMAS]), null);
  assert.equal(pickVoice([]), null);
  assert.equal(pickVoice(undefined), null);
});

// The automated security review of the fix (2026-11-27): with the browser's list not in yet, the reading went ahead with
// its default voice, which can be one from the internet. It waits a moment for the list, and reads only with the phone's
// own voice: fails closed.
function fakeSynth(voices) {
  return { voices, heard: {}, getVoices() { return this.voices; },
    addEventListener(type, fn) { this.heard[type] = fn; }, removeEventListener(type) { delete this.heard[type]; } };
}
function clock() {
  const timers = [];
  return { timers, wait: (fn, ms) => timers.push({ fn, ms }) };
}

test('withVoice: with the list in, the phone’s own voice at once', () => {
  const synth = fakeSynth([ONLINE_AU, KAREN]), c = clock(), got = [];
  withVoice(synth, c.wait, (v) => got.push(v));
  assert.deepEqual(got, [KAREN]);
  assert.equal(c.timers.length, 0);
});

test('withVoice: a list that comes a moment later is waited for, once; one that never comes gives no voice', () => {
  const synth = fakeSynth([]), c = clock(), got = [];
  withVoice(synth, c.wait, (v) => got.push(v));
  assert.deepEqual(got, [], 'nothing read yet');
  assert.deepEqual(c.timers.map((t) => t.ms), [3000], 'a slow speech engine gets three seconds');
  synth.voices = [SAMANTHA];
  synth.heard.voiceschanged();
  c.timers[0].fn();
  assert.deepEqual(got, [SAMANTHA], 'once, with the phone’s own voice');
  assert.equal(synth.heard.voiceschanged, undefined, 'it stops listening');

  const late = fakeSynth([]), c2 = clock(), none = [];
  withVoice(late, c2.wait, (v) => none.push(v));
  c2.timers[0].fn();
  assert.deepEqual(none, [null], 'no list in time: no voice, so nothing is read');
  const online = fakeSynth([]), c3 = clock(), off = [];
  withVoice(online, c3.wait, (v) => off.push(v));
  online.voices = [ONLINE_AU];
  online.heard.voiceschanged();
  assert.deepEqual(off, [null], 'only voices from the internet: no voice');
});
