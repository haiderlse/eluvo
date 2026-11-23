// A check that Kim can really hear and speak. Answering a health address proves little: on 2026-11-23 Whisper's
// container had lost the graphics card, answered /health as usual, and failed every transcription for a whole call.
// So Whisper is sent a short spoken sentence (hearing-check.mp3: "Testing, one, two, three.", made once with Kokoro,
// so it is nobody's voice) and must send at least one of its words back; Kokoro is asked for a word and must send
// back sound. Nothing here is logged, and neither check ever throws.
import fs from 'node:fs';

export const CLIP = new URL('./hearing-check.mp3', import.meta.url);
const WORDS = /\b(testing|one|two|three|1|2|3)\b/i;
const MIN_SOUND_BYTES = 500; // a spoken word as MP3 is thousands of bytes; an empty answer or an error page is not
export const heard = (text) => typeof text === 'string' && WORDS.test(text);

const gone = (res) => res.body?.cancel().catch(() => {});

// -> { ok: true } | { ok: false, why: 'unreachable' | 'http' | 'no_words' | 'no_clip', status? }
// vad_filter=false as in a call: our own voice detection gates the clips, so Whisper's must not gate them again.
export async function checkHearing({ baseUrl, model, key = '', clip, fetch: ask = fetch, timeoutMs = 30_000 }) {
  let res;
  let bytes = clip;
  try { bytes ??= fs.readFileSync(CLIP); } catch { return { ok: false, why: 'no_clip' }; } // not Whisper's fault: say so
  try {
    const form = new FormData();
    form.append('file', new Blob([bytes], { type: 'audio/mpeg' }), 'check.mp3');
    form.append('model', model);
    form.append('vad_filter', 'false');
    res = await ask(`${baseUrl}/v1/audio/transcriptions`, { method: 'POST', headers: key ? { authorization: `Bearer ${key}` } : {}, body: form, signal: AbortSignal.timeout(timeoutMs) });
  } catch {
    return { ok: false, why: 'unreachable' };
  }
  if (!res.ok) { gone(res); return { ok: false, why: 'http', status: res.status }; }
  let text;
  try { text = (await res.json())?.text; } catch { /* not JSON: no words */ }
  return heard(text) ? { ok: true } : { ok: false, why: 'no_words' };
}

// -> { ok: true } | { ok: false, why: 'unreachable' | 'http' | 'no_sound', status? }
export async function checkVoice({ baseUrl, voice = 'af_heart', fetch: ask = fetch, timeoutMs = 30_000 }) {
  let res;
  try {
    res = await ask(`${baseUrl}/v1/audio/speech`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(timeoutMs),
      body: JSON.stringify({ model: 'kokoro', voice, input: 'Ready.', response_format: 'mp3' }),
    });
  } catch {
    return { ok: false, why: 'unreachable' };
  }
  if (!res.ok) { gone(res); return { ok: false, why: 'http', status: res.status }; }
  let bytes = 0;
  try { bytes = (await res.arrayBuffer()).byteLength; } catch { /* cut off: no sound */ }
  return bytes >= MIN_SOUND_BYTES ? { ok: true } : { ok: false, why: 'no_sound' };
}

// For the running server. state(): the last result ({ ok: null } until one is in). kick(): start a check in the
// background unless one is running, the last is under everyMs old, or a call is on (busy(): the graphics card is the
// call's then, and a call finds out for itself). It returns at once, so it never holds up the answer to /api/health.
export function createHearingWatch({ check, busy = () => false, everyMs = 60_000, now = Date.now }) {
  let last = { ok: null, at: null };
  let running = false;
  const keep = (r) => { last = { ok: r?.ok === true, ...(r?.ok === true ? {} : { why: r?.why ?? 'unreachable' }), at: now() }; };
  return {
    state: () => ({ ...last }),
    kick() {
      if (running) return false;
      // During a call nothing is checked, and an older "no" is forgotten rather than repeated for the whole call:
      // Whisper may have recovered since, and the call itself is now the proof either way.
      if (busy()) { if (last.ok === false) last = { ok: null, at: null }; return false; }
      if (last.at !== null && now() - last.at < everyMs) return false;
      running = true;
      Promise.resolve().then(check).then(keep, () => keep(null)).finally(() => { running = false; });
      return true;
    },
  };
}
