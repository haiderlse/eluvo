// "Read this to me" uses the phone's own voice (the sessions design, section 12): which of the browser's voices
// journey/main.mjs reads with (journey/voice.mjs). A voice from the internet would send their words, their own reasons
// among them, off the phone. Found by plan 4's final review, 2026-11-27.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickVoice } from '../../journey/voice.mjs';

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
