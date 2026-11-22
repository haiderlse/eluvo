// Uploaded files (a CV, a LinkedIn "Save to PDF"): how they are kept, and how their text is read.
//   - Kept under DATA_DIR/files/<user id>/, which is never served, under a random name of our own,
//     encrypted (AES-256-GCM, key FILES_KEY from the settings), readable only by the server's user.
//     What FILES_KEY protects: the files as they lie on disk and in a back-up of DATA_DIR taken
//     without server/.env. Such a copy cannot be read, and a file that was changed, swapped with
//     another or moved to another name does not open. What it does not protect: the key sits in
//     server/.env on the same machine, so anyone who can read that file, or who gets into the
//     running server, can read every upload; and it does not cover the database (profiles and
//     transcripts are not encrypted by it). Lose the key and the files cannot be read again.
//   - What kind of file it is comes from its first bytes (sniff), never from its name or from what
//     the browser said it was.
//   - The text is read in memory, in a worker thread with a hard time limit (file-worker.mjs,
//     file-text.mjs): Word XML by our own bounded zip reader and a one-pass scan, PDF by the
//     pdftotext tool given the bytes on stdin and fixed arguments (no shell, nothing of the person's
//     on the command line), under prlimit and with no network where the machine allows (detectSandbox).
//     A read that runs over its time is stopped and the file is unreadable;
//     the server's own thread never waits on a file. The text is never written to disk and never
//     logged. Nothing in this file logs anything.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Worker } from 'node:worker_threads';
import { spawnSync } from 'node:child_process';
import { listZip, readZipEntry } from './zip.mjs';
import { pdfText } from './file-text.mjs';

export const MAX_FILE_BYTES = 5 * 1024 * 1024;
export const MAX_FILES_PER_USER = 5;
export const MIME = Object.freeze({ pdf: 'application/pdf', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });

const IV_BYTES = 12;
const TAG_BYTES = 16;
const USER_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
const STORED = /^([A-Za-z0-9][A-Za-z0-9_-]{0,63})\/([0-9a-f]{32}\.bin)$/;
const DOCX_ENTRIES = 2000; // a Word file has a few dozen parts
const DOCX_TOTAL_BYTES = 100 * 1024 * 1024;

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

  // The file's own stored name is bound into its encryption (AES-GCM associated data): the bytes
  // only open under the name they were saved as. Someone who can write in the folder but does not
  // have the key cannot swap one person's file for another's, or move one to a new name.
  const boundTo = (stored) => Buffer.from(`eluvo-file:${stored}`, 'utf8');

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
    cipher.setAAD(boundTo(`${userId}/${name}`));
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
      decipher.setAAD(boundTo(stored));
      decipher.setAuthTag(raw.subarray(IV_BYTES, IV_BYTES + TAG_BYTES));
      return Buffer.concat([decipher.update(raw.subarray(IV_BYTES + TAG_BYTES)), decipher.final()]);
    } catch {
      throw badFile(); // the wrong key, the file was changed, or it is not under the name it was saved as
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

// Why a Word file is not taken although it is one; null when it is fine.
//   'macros'          it carries a macro project (vbaProject.bin): a .docm under a .docx's name;
//   'outside_content' one of its relationships points outside the file (TargetMode="External"): a
//                     remote template, picture, frame or object, which Word would fetch on opening.
// An ordinary hyperlink (the link to a LinkedIn page in a CV) is also stored as an outside
// relationship; it is fetched only if someone clicks it, and is allowed. A relationship part that
// cannot be read is treated as outside content. One pass over each part, with caps.
const RELS_PARTS = 60;
const RELS_BYTES = 512 * 1024;
export function docxProblem(buf) {
  let entries;
  try {
    entries = listZip(buf, { maxEntries: DOCX_ENTRIES, maxTotalBytes: DOCX_TOTAL_BYTES });
  } catch {
    return null; // not a zip we take at all: sniff says so
  }
  if (entries.some((e) => e.name.toLowerCase().endsWith('vbaproject.bin'))) return 'macros';
  const rels = entries.filter((e) => e.name.toLowerCase().endsWith('.rels'));
  if (rels.length > RELS_PARTS) return 'outside_content';
  for (const entry of rels) {
    let xml;
    try {
      xml = readZipEntry(buf, entry.name, { maxBytes: RELS_BYTES })?.toString('utf8') ?? '';
    } catch {
      return 'outside_content';
    }
    for (let at = xml.indexOf('<Relationship'); at !== -1; at = xml.indexOf('<Relationship', at + 1)) {
      const end = xml.indexOf('>', at);
      const tag = end === -1 ? xml.slice(at, at + 4000) : xml.slice(at, Math.min(end, at + 4000));
      if (tag.startsWith('<Relationships')) continue;
      if (!/TargetMode\s{0,20}=\s{0,20}["']External["']/i.test(tag)) continue;
      if (!/Type\s{0,20}=\s{0,20}["'][^"']{0,300}\/hyperlink["']/.test(tag)) return 'outside_content';
    }
  }
  return null;
}

const PARSE_TIMEOUT_MS = 25_000;
const WORKER = new URL('./file-worker.mjs', import.meta.url);
const UNREADABLE = Object.freeze({ unreadable: true });

// What a reader may answer: exactly one of the three shapes, with a bounded list of strings.
function checked(result) {
  if (result?.noPdfTool === true) return { noPdfTool: true };
  const list = result?.paragraphs;
  if (!Array.isArray(list) || list.length === 0 || list.length > 400 || !list.every((p) => typeof p === 'string' && p.length <= 2500)) return { ...UNREADABLE };
  return { paragraphs: list };
}

// What this machine has to hold the PDF tool in (file-text.mjs pdfCommand), found once by trying it:
//   prlimit: 'prlimit' when it can set a memory and a CPU limit on a command; null otherwise;
//   unshare: 'unshare' when it can give a command an empty network without root (user namespaces
//            are allowed to ordinary users here); null otherwise.
// Linux only. Never throws.
export function detectSandbox({ run = spawnSync, platform = process.platform } = {}) {
  const none = { prlimit: null, unshare: null };
  if (platform !== 'linux') return none;
  const works = (command, args) => {
    try {
      const result = run(command, args, { stdio: 'ignore', timeout: 5000, env: { PATH: process.env.PATH ?? '' } });
      return !result?.error && result?.status === 0;
    } catch {
      return false;
    }
  };
  return {
    prlimit: works('prlimit', ['--as=536870912', '--cpu=20', '--', 'true']) ? 'prlimit' : null,
    unshare: works('unshare', ['-r', '-n', '--', 'true']) ? 'unshare' : null,
  };
}

// kind: what sniff said. { paragraphs: string[] } | { unreadable: true } | { noPdfTool: true }.
// A Word file is read in a worker thread of its own, so nothing it does can hold up the server. A
// PDF is first turned into text by the pdftotext tool, which this thread starts and owns (so the
// tool is always killed and reaped: when it answers, at its time limit, when the server stops; no
// worker can leave one running), and that text is then cut into paragraphs in a worker thread.
// When timeoutMs passes in all, the worker is stopped for good and the file is unreadable. Never
// throws. sandbox: what detectSandbox found (the server looks once at start-up). workerFile is for tests.
export async function extractText(buf, kind, { pdftotext = 'pdftotext', timeoutMs = PARSE_TIMEOUT_MS, workerFile = WORKER, sandbox = null } = {}) {
  if (!Buffer.isBuffer(buf) || (kind !== 'pdf' && kind !== 'docx')) return { ...UNREADABLE };
  const began = Date.now();
  let bytes = buf;
  if (kind === 'pdf') {
    try {
      const got = await pdfText(buf, { pdftotext, timeoutMs: Math.max(100, Math.floor(timeoutMs * 0.8)), sandbox });
      if (got.missing) return { noPdfTool: true };
      bytes = Buffer.from(got.text, 'utf8');
    } catch {
      return { ...UNREADABLE };
    }
  }
  const left = Math.max(100, timeoutMs - (Date.now() - began));
  return new Promise((resolve) => {
    let worker;
    let timer = null;
    let done = false;
    const finish = (result) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      worker?.terminate().catch(() => {});
      resolve(result);
    };
    try {
      worker = new Worker(workerFile, { workerData: { bytes: new Uint8Array(bytes), kind: kind === 'pdf' ? 'pdftext' : 'docx' }, stdout: true, stderr: true, resourceLimits: { maxOldGenerationSizeMb: 256 } });
    } catch {
      return resolve({ ...UNREADABLE });
    }
    timer = setTimeout(() => finish({ ...UNREADABLE }), left);
    worker.once('message', (result) => finish(checked(result)));
    worker.once('error', () => finish({ ...UNREADABLE }));
    worker.once('exit', () => finish({ ...UNREADABLE }));
    return undefined;
  });
}
