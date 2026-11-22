// Uploaded files (a CV, a LinkedIn "Save to PDF"): how they are kept, and how their text is read.
//   - Kept under DATA_DIR/files/<user id>/, which is never served, under a random name of our own,
//     encrypted (AES-256-GCM, key FILES_KEY from the settings), readable only by the server's user.
//   - What kind of file it is comes from its first bytes (sniff), never from its name or from what
//     the browser said it was.
//   - The text is read in memory: Word XML by our own bounded zip reader, PDF by the pdftotext tool
//     given the bytes on stdin and fixed arguments (no shell, nothing of the person's on the command
//     line). The text is never written to disk and never logged. Nothing in this file logs anything.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawn as nodeSpawn } from 'node:child_process';
import { listZip, readZipEntry } from './zip.mjs';

export const MAX_FILE_BYTES = 5 * 1024 * 1024;
export const MAX_FILES_PER_USER = 5;
export const MIME = Object.freeze({ pdf: 'application/pdf', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });

const IV_BYTES = 12;
const TAG_BYTES = 16;
const USER_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
const STORED = /^([A-Za-z0-9][A-Za-z0-9_-]{0,63})\/([0-9a-f]{32}\.bin)$/;
const DOCX_ENTRIES = 2000; // a Word file has a few dozen parts
const DOCX_TOTAL_BYTES = 100 * 1024 * 1024;
const DOCUMENT_XML_BYTES = 10 * 1024 * 1024;
const PDF_PAGES = 30;
const PDF_TIMEOUT_MS = 20_000;
const PDF_OUTPUT_BYTES = 1_000_000;
const MAX_PARAGRAPHS = 400;
const MAX_PARAGRAPH_CHARS = 2500;
const MIN_LETTERS = 80; // fewer than this in the whole file: a scan, or nothing worth reading

const badFile = () => Object.assign(new Error('bad_file'), { code: 'bad_file' });

// FILES_KEY: 64 hex characters (32 bytes). null when it is not set; anything else is a mistake to fix.
export function parseFilesKey(text) {
  const raw = String(text ?? '').trim();
  if (raw === '') return null;
  if (!/^[0-9a-fA-F]{64}$/.test(raw)) throw new Error('FILES_KEY must be 64 hex characters (make one with: openssl rand -hex 32).');
  return Buffer.from(raw, 'hex');
}

// { save(userId, buf) -> stored name, read(stored) -> Buffer, remove(stored), removeUser(userId) }
// A stored name is "<user id>/<32 hex>.bin": nothing of the person's own file name is in it.
export function createFileStore({ dir, key }) {
  if (!Buffer.isBuffer(key) || key.length !== 32) throw new Error('the file store needs a 32-byte key');
  const root = path.resolve(dir);
  const folderOf = (userId) => {
    if (typeof userId !== 'string' || !USER_ID.test(userId)) throw badFile();
    return path.join(root, userId);
  };
  // The file a stored name stands for. Only names of the shape we make, and only inside the folder.
  const fileOf = (stored) => {
    const m = typeof stored === 'string' ? STORED.exec(stored) : null;
    if (!m) throw badFile();
    const file = path.join(root, m[1], m[2]);
    if (!file.startsWith(root + path.sep)) throw badFile();
    return file;
  };

  function save(userId, buf) {
    const folder = folderOf(userId);
    if (!Buffer.isBuffer(buf)) throw badFile();
    fs.mkdirSync(root, { recursive: true, mode: 0o700 });
    fs.chmodSync(root, 0o700);
    fs.mkdirSync(folder, { recursive: true, mode: 0o700 });
    fs.chmodSync(folder, 0o700);
    const name = `${crypto.randomBytes(16).toString('hex')}.bin`;
    const iv = crypto.randomBytes(IV_BYTES);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const sealed = Buffer.concat([cipher.update(buf), cipher.final()]);
    fs.writeFileSync(path.join(folder, name), Buffer.concat([iv, cipher.getAuthTag(), sealed]), { mode: 0o600, flag: 'wx' });
    return `${userId}/${name}`;
  }

  function read(stored) {
    const file = fileOf(stored);
    let raw;
    try {
      raw = fs.readFileSync(file);
    } catch {
      throw badFile();
    }
    if (raw.length < IV_BYTES + TAG_BYTES) throw badFile();
    try {
      const decipher = crypto.createDecipheriv('aes-256-gcm', key, raw.subarray(0, IV_BYTES));
      decipher.setAuthTag(raw.subarray(IV_BYTES, IV_BYTES + TAG_BYTES));
      return Buffer.concat([decipher.update(raw.subarray(IV_BYTES + TAG_BYTES)), decipher.final()]);
    } catch {
      throw badFile(); // the wrong key, or the file was changed
    }
  }

  const remove = (stored) => fs.rmSync(fileOf(stored), { force: true });
  const removeUser = (userId) => fs.rmSync(folderOf(userId), { recursive: true, force: true });

  return { save, read, remove, removeUser };
}

// 'pdf' | 'docx' | null, from the bytes alone. A Word file is a zip that holds word/document.xml and
// passes the zip guards (not too many entries, no unsafe names, no absurd unpacked size).
export function sniff(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 8) return null;
  if (buf.subarray(0, 5).toString('latin1') === '%PDF-') return 'pdf';
  if (buf.readUInt32LE(0) !== 0x04034b50) return null;
  try {
    return listZip(buf, { maxEntries: DOCX_ENTRIES, maxTotalBytes: DOCX_TOTAL_BYTES }).some((e) => e.name === 'word/document.xml') ? 'docx' : null;
  } catch {
    return null;
  }
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
function decodeXml(text) {
  return text.replace(/&(#x[0-9a-fA-F]{1,6}|#\d{1,7}|[a-z]{2,4});/g, (whole, body) => {
    if (body[0] !== '#') return Object.hasOwn(ENTITIES, body) ? ENTITIES[body] : whole;
    const code = body[1] === 'x' ? parseInt(body.slice(2), 16) : Number(body.slice(1));
    return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : '';
  });
}
const tidy = (text) => text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();

// At most MAX_PARAGRAPHS pieces: when there are more lines than that, neighbours are joined.
function bounded(pieces) {
  const kept = pieces.map(tidy).filter(Boolean);
  const per = Math.ceil(kept.length / MAX_PARAGRAPHS) || 1;
  const out = [];
  for (let i = 0; i < kept.length; i += per) out.push(kept.slice(i, i + per).join(' ').slice(0, MAX_PARAGRAPH_CHARS));
  return out;
}
function readable(paragraphs) {
  const letters = paragraphs.join('').match(/\p{L}/gu)?.length ?? 0;
  return letters >= MIN_LETTERS ? { paragraphs } : { unreadable: true };
}

function docxParagraphs(buf) {
  listZip(buf, { maxEntries: DOCX_ENTRIES, maxTotalBytes: DOCX_TOTAL_BYTES });
  const xml = readZipEntry(buf, 'word/document.xml', { maxBytes: DOCUMENT_XML_BYTES });
  if (!xml) throw badFile();
  const out = [];
  for (const block of xml.toString('utf8').split('</w:p>')) {
    const start = block.search(/<w:p[\s>]/);
    if (start < 0) continue;
    let text = '';
    for (const m of block.slice(start).matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>|<w:(?:tab|br|cr)(?:\s[^>]*)?\/>/g)) text += m[1] === undefined ? ' ' : decodeXml(m[1]);
    out.push(text);
  }
  return out;
}

// pdftotext, given the bytes on stdin; text comes back on stdout. Fixed arguments: quiet, UTF-8, the
// first PDF_PAGES pages only. Resolves with the text, or { missing: true } when the tool is not installed.
function pdfText(buf, { pdftotext, spawn, timeoutMs }) {
  return new Promise((resolve, reject) => {
    let child;
    try {
      child = spawn(pdftotext, ['-q', '-enc', 'UTF-8', '-l', String(PDF_PAGES), '-', '-'], { stdio: ['pipe', 'pipe', 'ignore'], env: { PATH: process.env.PATH ?? '' }, shell: false });
    } catch {
      return resolve({ missing: true });
    }
    const chunks = [];
    let size = 0;
    let done = false;
    const finish = (fn, value) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      if (child.exitCode === null && !child.signalCode) child.kill('SIGKILL');
      fn(value);
    };
    const timer = setTimeout(() => finish(reject, badFile()), timeoutMs);
    timer.unref?.();
    child.on('error', (error) => finish(error?.code === 'ENOENT' || error?.code === 'EACCES' ? resolve : reject, error?.code === 'ENOENT' || error?.code === 'EACCES' ? { missing: true } : badFile()));
    child.stdout.on('data', (chunk) => {
      size += chunk.length;
      chunks.push(chunk);
      if (size > PDF_OUTPUT_BYTES) finish(resolve, { text: Buffer.concat(chunks).subarray(0, PDF_OUTPUT_BYTES).toString('utf8') }); // enough: the rest is not read
    });
    child.stdin.on('error', () => {}); // the tool stopped reading: its exit says why
    child.on('close', (code) => finish(code === 0 ? resolve : reject, code === 0 ? { text: Buffer.concat(chunks).toString('utf8') } : badFile()));
    child.stdin.end(buf);
    return undefined;
  });
}

// kind: what sniff said. { paragraphs: string[] } | { unreadable: true } | { noPdfTool: true }.
// Never throws: a file that cannot be read is unreadable.
export async function extractText(buf, kind, { pdftotext = 'pdftotext', spawn = nodeSpawn, timeoutMs = PDF_TIMEOUT_MS } = {}) {
  try {
    if (kind === 'docx') return readable(bounded(docxParagraphs(buf)));
    if (kind === 'pdf') {
      const got = await pdfText(buf, { pdftotext, spawn, timeoutMs });
      if (got.missing) return { noPdfTool: true };
      return readable(bounded(got.text.split(/[\r\n\f]+/)));
    }
  } catch {
    // not a file we can read
  }
  return { unreadable: true };
}
