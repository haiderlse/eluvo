// Reading the text out of an uploaded file. readText runs in a worker thread (file-worker.mjs), never
// on the server's own thread, and under a hard time limit (files.mjs extractText). The PDF tool is
// the one thing started from the server's own thread (pdfText): starting a process and collecting
// what it prints is no work for the thread, and a process must be owned by the thread that outlives
// it, so that it is always killed and always reaped, whatever happens to the worker. Even so, every
// step here is one pass over its input with fixed caps: a crafted file must not be able to make it
// slow. No pattern here can run back over the same text (no unbounded repeat followed by something
// that may fail to match). The text is never written to disk and never logged.
import { spawn } from 'node:child_process';
import { listZip, readZipEntry } from './zip.mjs';

const DOCX_ENTRIES = 2000; // a Word file has a few dozen parts
const DOCX_TOTAL_BYTES = 100 * 1024 * 1024;
const DOCUMENT_XML_BYTES = 10 * 1024 * 1024;
const PDF_PAGES = 30;
const PDF_OUTPUT_BYTES = 1_000_000;
export const MAX_PARAGRAPHS = 400;
export const MAX_PARAGRAPH_CHARS = 2500;
const MIN_LETTERS = 80; // fewer than this in the whole file: a scan, or nothing worth reading
// The Word XML scan: how many tags it looks at, how many paragraphs it starts, how long one
// paragraph and one run of text may be, and how much text it takes out in all.
const MAX_TAGS = 400_000;
const MAX_BLOCKS = 20_000;
const MAX_BLOCK_CHARS = 20_000;
const MAX_RUN_CHARS = 20_000;
const MAX_TOTAL_CHARS = MAX_PARAGRAPHS * MAX_PARAGRAPH_CHARS;
const NAME_CHARS = 8; // "w:tab" and friends are short; a longer name is not one of ours

const badFile = () => Object.assign(new Error('bad_file'), { code: 'bad_file' });

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
// Every repeat in this pattern has a fixed upper bound, so it is one pass.
function decodeXml(text) {
  return text.replace(/&(#x[0-9a-fA-F]{1,6}|#\d{1,7}|[a-z]{2,4});/g, (whole, body) => {
    if (body[0] !== '#') return Object.hasOwn(ENTITIES, body) ? ENTITIES[body] : whole;
    const code = body[1] === 'x' ? parseInt(body.slice(2), 16) : Number(body.slice(1));
    return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : '';
  });
}
// Single character classes with one repeat each: one pass.
const tidy = (text) => text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();

// At most MAX_PARAGRAPHS pieces: when there are more lines than that, neighbours are joined.
export function bounded(pieces) {
  const kept = pieces.map(tidy).filter(Boolean);
  const per = Math.ceil(kept.length / MAX_PARAGRAPHS) || 1;
  const out = [];
  for (let i = 0; i < kept.length; i += per) out.push(kept.slice(i, i + per).join(' ').slice(0, MAX_PARAGRAPH_CHARS));
  return out;
}
export function readable(paragraphs) {
  let letters = 0;
  for (const p of paragraphs) {
    letters += p.match(/\p{L}/gu)?.length ?? 0;
    if (letters >= MIN_LETTERS) return { paragraphs };
  }
  return { unreadable: true };
}

// The name of the tag that starts at `lt` and ends at `gt`: "w:t", "/w:p", ... ('' when it is long).
function tagName(xml, lt, gt) {
  const stop = Math.min(gt, lt + 2 + NAME_CHARS);
  let end = lt + 1;
  if (xml.charCodeAt(end) === 47) end += 1; // "/"
  while (end < stop) {
    const c = xml.charCodeAt(end);
    if (c === 32 || c === 9 || c === 10 || c === 13 || c === 47) break; // white space or "/"
    end += 1;
  }
  const next = xml.charCodeAt(end);
  return end === gt || next === 32 || next === 9 || next === 10 || next === 13 || next === 47 ? xml.slice(lt + 1, end) : '';
}

// The paragraphs of a Word document's XML, as text. One walk from tag to tag with indexOf; every
// position is looked at a bounded number of times, whatever the XML looks like:
//   - a tag runs from "<" to the next ">" and never reaches across another "<" (so an attribute
//     part cannot swallow later tags);
//   - a text run is <w:t ...> up to the very next "<", and counts only when that is its </w:t>;
//   - <w:p> starts a paragraph and </w:p> ends it; <w:tab/>, <w:br/> and <w:cr/> are a space.
// It stops at its caps (tags, paragraphs, characters) and gives back what it has by then.
export function docxParagraphsOf(xml) {
  const out = [];
  let current = null; // the paragraph being read; null between paragraphs
  let total = 0;
  let tags = 0;
  let at = 0;
  let gt = -2; // where the next ">" is, once looked for (kept while it is still ahead); -1: there is none
  const close = () => {
    if (current !== null) out.push(current);
    current = null;
  };
  const add = (text) => {
    const room = Math.min(MAX_BLOCK_CHARS - (current?.length ?? 0), MAX_TOTAL_CHARS - total);
    if (room <= 0) return;
    const piece = text.length > room ? text.slice(0, room) : text;
    current = (current ?? '') + piece;
    total += piece.length;
  };
  while (tags < MAX_TAGS && out.length < MAX_BLOCKS && total < MAX_TOTAL_CHARS) {
    const lt = xml.indexOf('<', at);
    if (lt < 0) break;
    if (gt !== -1 && gt < lt) gt = xml.indexOf('>', lt + 1);
    if (gt === -1) break; // no tag is ever closed from here on
    const nextLt = xml.indexOf('<', lt + 1);
    if (nextLt !== -1 && nextLt < gt) { // not a tag: another one starts inside it
      at = nextLt;
      continue;
    }
    tags += 1;
    at = gt + 1;
    const name = tagName(xml, lt, gt);
    const selfClosing = xml.charCodeAt(gt - 1) === 47;
    if (name === 'w:p' && !selfClosing) {
      close();
      current = '';
    } else if (name === '/w:p') {
      close();
    } else if (name === 'w:tab' || name === 'w:br' || name === 'w:cr') {
      add(' ');
    } else if (name === 'w:t' && !selfClosing && nextLt !== -1 && xml.startsWith('</w:t>', nextLt)) {
      add(decodeXml(xml.slice(gt + 1, Math.min(nextLt, gt + 1 + MAX_RUN_CHARS))));
    }
  }
  close();
  return bounded(out);
}

// Why a Word file is not taken although it is one; null when it is fine.
//   'macros'          it carries a macro project (vbaProject.bin): a .docm under a .docx's name;
//   'outside_content' a relationship says where its target is (any TargetMode at all) and is not a
//                     plain hyperlink: a remote template, picture, frame or object;
//   'bad_archive'     two parts of one name, a DOCTYPE or an entity declaration in an XML part,
//                     relationships that are not UTF-8, or XML parts too big to look through.
// This is hygiene, not a boundary. Looking for bad things in a file by scanning its text can be got
// round (another encoding, an entity, a field code, a part this does not look at), and nothing
// relies on it. The boundary is elsewhere: the file itself only ever goes back to the person who
// uploaded it (file-routes.mjs), and the site owner is only ever given its words as plain text
// (admin-routes.mjs). So nobody but its own author ever opens it in Word.
// An ordinary hyperlink (the link to a LinkedIn page in a CV) is stored as an outside relationship
// too; it is allowed only when the tag carries the exact hyperlink type. One pass over each part,
// with caps. Runs in the worker thread (readText).
const HYPERLINK = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink';
const XML_PART = /\.(xml|rels|vml)$/i;
const XML_PART_BYTES = 10 * 1024 * 1024;
const XML_TOTAL_BYTES = 40 * 1024 * 1024;
const utf8 = new TextDecoder('utf-8', { fatal: true });
export function docxProblem(buf) {
  let entries;
  try {
    entries = listZip(buf, { maxEntries: DOCX_ENTRIES, maxTotalBytes: DOCX_TOTAL_BYTES });
  } catch {
    return null; // not a zip this reader takes at all: reading it says so (unreadable)
  }
  const names = new Set();
  for (const entry of entries) {
    const name = entry.name.toLowerCase();
    if (names.has(name)) return 'bad_archive'; // two parts of one name: which one a reader takes is up to the reader
    names.add(name);
    if (name.endsWith('vbaproject.bin')) return 'macros';
  }
  let total = 0;
  for (const entry of entries) {
    if (!XML_PART.test(entry.name)) continue;
    let raw;
    try {
      raw = readZipEntry(buf, entry.name, { maxBytes: XML_PART_BYTES });
    } catch {
      if (entry.name === 'word/document.xml') continue; // too big to read at all: the reader says unreadable
      return 'bad_archive';
    }
    if (!raw) continue;
    total += raw.length;
    if (total > XML_TOTAL_BYTES) return 'bad_archive';
    const rels = entry.name.toLowerCase().endsWith('.rels');
    let xml;
    try {
      xml = utf8.decode(raw);
    } catch {
      if (rels) return 'bad_archive'; // relationships must be UTF-8: anything else cannot be looked through
      xml = raw.toString('latin1');
    }
    if (raw.includes(0)) return 'bad_archive'; // UTF-16 and the like
    const lower = xml.toLowerCase();
    if (lower.includes('<!doctype') || lower.includes('<!entity')) return 'bad_archive';
    if (!rels) continue;
    // Every tag of the part: one that says TargetMode, in any spelling, must be a plain hyperlink.
    for (let at = lower.indexOf('<'); at !== -1; at = lower.indexOf('<', at + 1)) {
      const next = lower.indexOf('<', at + 1);
      const end = next === -1 ? lower.length : next;
      if (lower.slice(at, end).includes('targetmode') && !xml.slice(at, end).includes(HYPERLINK)) return 'outside_content';
    }
    if (lower.includes('&#') && lower.includes('relationship')) return 'outside_content'; // an attribute spelt with character references
  }
  return null;
}

function docxParagraphs(buf) {
  listZip(buf, { maxEntries: DOCX_ENTRIES, maxTotalBytes: DOCX_TOTAL_BYTES });
  const xml = readZipEntry(buf, 'word/document.xml', { maxBytes: DOCUMENT_XML_BYTES });
  if (!xml) throw badFile();
  return docxParagraphsOf(xml.toString('utf8'));
}

// What the PDF tool is started as: [command, arguments]. Fixed arguments: quiet, UTF-8, the first
// PDF_PAGES pages only, stdin to stdout. sandbox (files.mjs detectSandbox) says what this machine has:
//   prlimit: the tool runs under a limit on its memory (address space) and its CPU seconds, which
//            the kernel enforces whatever the tool does;
//   unshare: and in a network namespace of its own with nothing in it, so it cannot reach anything.
export const PDF_MEMORY_BYTES = 512 * 1024 * 1024;
export const PDF_CPU_SECONDS = 20;
export function pdfCommand(pdftotext, sandbox) {
  let command = [pdftotext, '-q', '-enc', 'UTF-8', '-l', String(PDF_PAGES), '-', '-'];
  if (sandbox?.prlimit) command = [sandbox.prlimit, `--as=${Number(sandbox.memoryBytes) || PDF_MEMORY_BYTES}`, `--cpu=${Number(sandbox.cpuSeconds) || PDF_CPU_SECONDS}`, '--', ...command];
  if (sandbox?.unshare) command = [sandbox.unshare, '-r', '-n', '--', ...command];
  return [command[0], command.slice(1)];
}
const NOT_FOUND = new Set([126, 127]); // what prlimit and unshare exit with when the tool itself cannot be started

// pdftotext, given the bytes on stdin; text comes back on stdout. No shell, and nothing of the
// person's on the command line. Resolves with { text }, or { missing: true } when the tool is not
// installed. The tool is always stopped here: when it has answered, when it has printed enough, at
// its time limit, and when the server itself stops. signal: stops it early (rejects).
const running = new Set(); // PDF tools alive now
process.on('exit', () => { for (const child of running) { try { child.kill('SIGKILL'); } catch { /* gone */ } } });
export function pdfText(buf, { pdftotext = 'pdftotext', timeoutMs = 20_000, sandbox = null } = {}) {
  return new Promise((resolve, reject) => {
    let child;
    const wrapped = Boolean(sandbox?.prlimit || sandbox?.unshare);
    try {
      const [command, args] = pdfCommand(pdftotext, sandbox);
      child = spawn(command, args, { stdio: ['pipe', 'pipe', 'ignore'], env: { PATH: process.env.PATH ?? '' }, shell: false });
    } catch {
      return resolve({ missing: true });
    }
    running.add(child);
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
    child.on('error', (error) => {
      running.delete(child);
      const missing = error?.code === 'ENOENT' || error?.code === 'EACCES';
      finish(missing ? resolve : reject, missing ? { missing: true } : badFile());
    });
    child.stdout.on('data', (chunk) => {
      size += chunk.length;
      chunks.push(chunk);
      if (size > PDF_OUTPUT_BYTES) finish(resolve, { text: Buffer.concat(chunks).subarray(0, PDF_OUTPUT_BYTES).toString('utf8') }); // enough: the rest is not read
    });
    child.stdin.on('error', () => {}); // the tool stopped reading: its exit says why
    child.on('close', (code) => {
      running.delete(child);
      if (wrapped && NOT_FOUND.has(code)) return finish(resolve, { missing: true });
      return finish(code === 0 ? resolve : reject, code === 0 ? { text: Buffer.concat(chunks).toString('utf8') } : badFile());
    });
    child.stdin.end(buf);
    return undefined;
  });
}

// kind 'docx': the Word file's bytes. kind 'pdftext': what the PDF tool printed (UTF-8 bytes).
// { paragraphs: string[] } | { unreadable: true } | { refused: why } (a Word file we do not take). Never throws.
export function readText(buf, kind) {
  try {
    if (kind === 'docx') {
      const problem = docxProblem(buf);
      return problem ? { refused: problem } : readable(docxParagraphs(buf));
    }
    if (kind === 'pdftext') return readable(bounded(buf.toString('utf8').split(/[\r\n\f]+/))); // one character class, one repeat: one pass
  } catch {
    // not a file we can read
  }
  return { unreadable: true };
}
