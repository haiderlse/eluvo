// A ZIP archive, written here so the page needs no library: each file stored as it is (not compressed), names and
// text in UTF-8, a CRC-32 for each. It is all a Word file needs. zip([{ name, text }]) -> Uint8Array.
const TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(bytes) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < bytes.length; i += 1) c = TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}

const UTF8 = 0x0800, DAY = 0x21;   // names are UTF-8; every file is dated 1 January 1980 (the format's first day)
// Little-endian numbers: [value, bytes] pairs into one run of bytes.
function packed(pairs) {
  const out = [];
  for (const [value, size] of pairs) for (let i = 0; i < size; i += 1) out.push((value >>> (8 * i)) & 0xFF);
  return out;
}
// What a local header and a directory entry share: version, flags, method, time, date, CRC, sizes, name length, extra.
const common = (crc, size, nameLength) => [[20, 2], [UTF8, 2], [0, 2], [0, 2], [DAY, 2], [crc, 4], [size, 4], [size, 4], [nameLength, 2], [0, 2]];

// Runs of bytes laid end to end in one array. (Never spread into a call: a browser refuses past a limit, and a long
// resume would then give no file.)
function joined(chunks) {
  const out = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
  let at = 0;
  for (const c of chunks) { out.set(c, at); at += c.length; }
  return out;
}

export function zip(files) {
  const encoder = new TextEncoder();
  const body = [], directory = [];
  let offset = 0, listed = 0;
  for (const file of files) {
    const name = encoder.encode(file.name), data = encoder.encode(file.text);
    const shared = common(crc32(data), data.length, name.length);
    const local = [Uint8Array.from(packed([[0x04034b50, 4], ...shared])), name, data];
    const entry = [Uint8Array.from(packed([[0x02014b50, 4], [20, 2], ...shared, [0, 2], [0, 2], [0, 2], [0, 4], [offset, 4]])), name];
    body.push(...local);
    directory.push(...entry);
    offset += local.reduce((n, c) => n + c.length, 0);
    listed += entry.reduce((n, c) => n + c.length, 0);
  }
  const end = Uint8Array.from(packed([[0x06054b50, 4], [0, 2], [0, 2], [files.length, 2], [files.length, 2], [listed, 4], [offset, 4], [0, 2]]));
  return joined([...body, ...directory, end]);
}
