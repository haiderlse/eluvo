// The plain-language terms and privacy notice, as versioned text files beside this one.
// A sign-up records the version the person agreed to; an older version is refused.
import fs from 'node:fs';
import crypto from 'node:crypto';

// v2: both notices were reworded before anyone had agreed to v1 (no real account existed), so v1 is
// simply gone. From here on, a change to a notice's text is a new version and a new file.
export const CONSENT_VERSIONS = Object.freeze({ terms: 'v2', privacy: 'v2' });

const cache = new Map();
const WIDTH = 100;
const CLOUD_SPEECH = new Set(['ElevenLabs', 'OpenAI']);
const CLOUD_VOICE = new Set(['ElevenLabs']);

// One paragraph, wrapped like the rest of the notice.
function wrap(sentence) {
  const lines = [];
  let line = '';
  for (const word of sentence.split(' ')) {
    if (line && line.length + 1 + word.length > WIDTH) {
      lines.push(line);
      line = word;
    } else line = line ? `${line} ${word}` : word;
  }
  if (line) lines.push(line);
  return lines.join('\n');
}

// Where speech and the voice run, said from how this server is set up, so the notice is true:
//   stt:   'ElevenLabs' | 'OpenAI' (a cloud service, named) | 'local' (this machine) | 'remote'
//          (another computer) | null (speech is off)
//   voice: 'ElevenLabs' | null   the voice that reads typed replies aloud
//   live:  'local' | 'remote' | null   the live call's voice and face
// "On our own server" is only ever said for 'local'. An unknown value claims nothing.
export function speechLines({ stt = null, voice = null, live = null } = {}) {
  const out = [];
  if (CLOUD_SPEECH.has(stt)) out.push(`Turning your voice into text is done by ${stt}, an outside speech service: your audio is sent to it.`);
  else if (stt === 'local') out.push('Turning your voice into text is done on our own server.');
  else if (stt === 'remote') out.push('Turning your voice into text is done by a speech service on another computer: your audio is sent to it.');
  else out.push('Turning your voice into text is switched off on this site.');
  if (CLOUD_VOICE.has(voice)) out.push(`The voice that reads replies aloud is made by ${voice}, an outside voice service: the words of each reply are sent to it.`);
  if (live === 'local') out.push('In a live video call, the voice and face you hear and see are made on our own server.');
  else if (live === 'remote') out.push('In a live video call, the voice and face you hear and see are made by a video service on another computer: the words of each reply are sent to it.');
  return out.map(wrap).join('\n');
}

// { version, text } for 'terms' or 'privacy'; null for anything else. facts: see speechLines; the
// privacy notice's "Speech and voice" part is written from them each time it is asked for.
export function legalText(kind, facts) {
  if (typeof kind !== 'string' || !Object.hasOwn(CONSENT_VERSIONS, kind)) return null;
  if (!cache.has(kind)) {
    const version = CONSENT_VERSIONS[kind];
    const text = fs.readFileSync(new URL(`./${kind}-${version}.txt`, import.meta.url), 'utf8').trim();
    cache.set(kind, Object.freeze({ version, text }));
  }
  const { version, text } = cache.get(kind);
  return { version, text: text.replace('{{SPEECH}}', () => speechLines(facts)) };
}

// The SHA-256 (hex) of the exact text of a notice as this server serves it now (its own facts filled
// in). Kept with each consent, so it can be shown later which words the person agreed to.
export function noticeHash(kind, facts) {
  const notice = legalText(kind, facts);
  return notice ? crypto.createHash('sha256').update(notice.text, 'utf8').digest('hex') : null;
}
