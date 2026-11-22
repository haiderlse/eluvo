// Read one entry from a zip archive held in memory. Enough for .xlsx and .docx files:
// stored and deflated entries, found through the central directory. No zip64, no encryption.
import zlib from 'node:zlib';

const END_SIG = 0x06054b50;
const CENTRAL_SIG = 0x02014b50;
const LOCAL_SIG = 0x04034b50;
const MAX_ENTRY_BYTES = 64 * 1024 * 1024; // a guard against a zip bomb
const MAX_ENTRIES = 2000;
const MAX_TOTAL_BYTES = 256 * 1024 * 1024;

const bad = () => new Error('bad zip');

function findEnd(buf) {
  // The end record is 22 bytes plus a comment of up to 65535 bytes.
  const stop = Math.max(0, buf.length - 22 - 0xffff);
  for (let i = buf.length - 22; i >= stop; i -= 1) {
    if (buf.readUInt32LE(i) === END_SIG) return i;
  }
  return -1;
}

function findEntry(buf, name) {
  const end = findEnd(buf);
  if (end < 0) throw bad();
  const count = buf.readUInt16LE(end + 10);
  const size = buf.readUInt32LE(end + 12);
  let at = buf.readUInt32LE(end + 16);
  if (at + size > end) throw bad();
  let found = null;
  for (let i = 0; i < count; i += 1) {
    if (at + 46 > end || buf.readUInt32LE(at) !== CENTRAL_SIG) throw bad();
    const nameLen = buf.readUInt16LE(at + 28);
    const next = at + 46 + nameLen + buf.readUInt16LE(at + 30) + buf.readUInt16LE(at + 32);
    if (next > end) throw bad();
    if (!found && buf.toString('utf8', at + 46, at + 46 + nameLen) === name) {
      found = {
        flags: buf.readUInt16LE(at + 8),
        method: buf.readUInt16LE(at + 10),
        crc: buf.readUInt32LE(at + 16),
        packed: buf.readUInt32LE(at + 20),
        size: buf.readUInt32LE(at + 24),
        offset: buf.readUInt32LE(at + 42),
      };
    }
    at = next;
  }
  return found;
}

// A name that could climb out of a folder if anyone ever unpacked it: "..", a leading "/", a
// backslash, a drive letter, or a control character. Nothing here unpacks to disk; such an archive
// is refused all the same.
const unsafeName = (name) => name === '' || name.startsWith('/') || /[\\\u0000-\u001f\u007f]/.test(name) || /^[A-Za-z]:/.test(name) || name.split('/').includes('..');

// What an archive says it holds: [{ name, size, packed }]. Throws 'bad zip' for a broken archive,
// one with more than maxEntries entries, one that claims to unpack to more than maxTotalBytes in
// all, and one with an unsafe entry name. For a file a stranger uploaded, call this before anything else.
export function listZip(buf, { maxEntries = MAX_ENTRIES, maxTotalBytes = MAX_TOTAL_BYTES } = {}) {
  if (!Buffer.isBuffer(buf) || buf.length < 22) throw bad();
  const end = findEnd(buf);
  if (end < 0) throw bad();
  const count = buf.readUInt16LE(end + 10);
  if (count > maxEntries) throw bad();
  const size = buf.readUInt32LE(end + 12);
  let at = buf.readUInt32LE(end + 16);
  if (at + size > end) throw bad();
  const out = [];
  let total = 0;
  for (let i = 0; i < count; i += 1) {
    if (at + 46 > end || buf.readUInt32LE(at) !== CENTRAL_SIG) throw bad();
    const nameLen = buf.readUInt16LE(at + 28);
    const next = at + 46 + nameLen + buf.readUInt16LE(at + 30) + buf.readUInt16LE(at + 32);
    if (next > end) throw bad();
    const name = buf.toString('utf8', at + 46, at + 46 + nameLen);
    if (unsafeName(name)) throw bad();
    const entry = { name, size: buf.readUInt32LE(at + 24), packed: buf.readUInt32LE(at + 20) };
    total += entry.size;
    if (total > maxTotalBytes) throw bad();
    out.push(entry);
    at = next;
  }
  return out;
}

// maxBytes: the most an entry may unpack to. Unpacking stops at the size the archive itself gives
// for the entry, so one that lies about its size is refused without being unpacked in full.
export function readZipEntry(buf, name, { maxBytes = MAX_ENTRY_BYTES } = {}) {
  if (!Buffer.isBuffer(buf) || buf.length < 22) throw bad();
  const entry = findEntry(buf, name);
  if (!entry) return null;
  if (entry.flags & 1) throw bad(); // encrypted
  if (entry.size > maxBytes) throw bad();
  const at = entry.offset;
  if (at + 30 > buf.length || buf.readUInt32LE(at) !== LOCAL_SIG) throw bad();
  const start = at + 30 + buf.readUInt16LE(at + 26) + buf.readUInt16LE(at + 28);
  if (start + entry.packed > buf.length) throw bad();
  const packed = buf.subarray(start, start + entry.packed);
  let out;
  if (entry.method === 0) {
    out = Buffer.from(packed);
  } else if (entry.method === 8) {
    try {
      out = zlib.inflateRawSync(packed, { maxOutputLength: Math.max(1, entry.size) });
    } catch {
      throw bad();
    }
  } else {
    throw bad();
  }
  if (out.length !== entry.size || zlib.crc32(out) !== entry.crc) throw bad();
  return out;
}
