// Duration of a WAV file from its RIFF header. Returns null when the buffer is not a usable WAV.
export function wavSeconds(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 44) return null;
  if (buf.toString('latin1', 0, 4) !== 'RIFF' || buf.toString('latin1', 8, 12) !== 'WAVE') return null;
  let byteRate = 0;
  let pos = 12;
  while (pos + 8 <= buf.length) {
    const id = buf.toString('latin1', pos, pos + 4);
    const size = buf.readUInt32LE(pos + 4);
    const body = pos + 8;
    if (id === 'fmt ' && body + 12 <= buf.length) byteRate = buf.readUInt32LE(body + 8);
    if (id === 'data') {
      if (!byteRate) return null;
      // streamed WAVs may carry 0 or 0xFFFFFFFF as the size: trust the bytes we have
      const bytes = size === 0 || size === 0xffffffff || body + size > buf.length ? buf.length - body : size;
      return bytes / byteRate;
    }
    pos = body + size + (size % 2);
  }
  return null;
}
