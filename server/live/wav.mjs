// Strict check of the WAV a browser sends for one turn: 16 kHz, mono, 16-bit PCM, 0.2 s to 30 s.
// The duration comes from the bytes actually present, never from a header's claim.
export const WAV_RATE = 16000;
export const MIN_SECONDS = 0.2;
export const MAX_SECONDS = 30;

// Returns { ok: true, seconds } or { ok: false, code: 'bad_audio' | 'too_long' }.
export function inspectWav(buf) {
  const badAudio = { ok: false, code: 'bad_audio' };
  if (!Buffer.isBuffer(buf) || buf.length < 12) return badAudio;
  if (buf.toString('latin1', 0, 4) !== 'RIFF' || buf.toString('latin1', 8, 12) !== 'WAVE') return badAudio;
  let fmt = null;
  let pos = 12;
  while (pos + 8 <= buf.length) {
    const id = buf.toString('latin1', pos, pos + 4);
    const size = buf.readUInt32LE(pos + 4);
    const body = pos + 8;
    if (id === 'fmt ') {
      if (size < 16 || body + 16 > buf.length) return badAudio;
      fmt = {
        format: buf.readUInt16LE(body),
        channels: buf.readUInt16LE(body + 2),
        rate: buf.readUInt32LE(body + 4),
        byteRate: buf.readUInt32LE(body + 8),
        blockAlign: buf.readUInt16LE(body + 12),
        bits: buf.readUInt16LE(body + 14),
      };
    } else if (id === 'data') {
      if (!fmt) return badAudio; // data before fmt: cannot be trusted
      if (fmt.format !== 1 || fmt.channels !== 1 || fmt.rate !== WAV_RATE || fmt.bits !== 16 || fmt.blockAlign !== 2) return badAudio;
      if (fmt.byteRate !== fmt.rate * fmt.blockAlign) return badAudio;
      const present = buf.length - body;
      const bytes = Math.min(size, present); // a size field larger than the file is a lie or a stream
      const seconds = Math.floor(bytes / fmt.blockAlign) / fmt.rate;
      if (seconds < MIN_SECONDS) return badAudio;
      if (seconds > MAX_SECONDS) return { ok: false, code: 'too_long' };
      return { ok: true, seconds };
    }
    pos = body + size + (size % 2);
  }
  return badAudio;
}
