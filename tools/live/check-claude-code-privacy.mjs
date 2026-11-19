// Privacy and latency check for the Claude Code brain (spec 5.4).
// Runs three real turns with a generated solid-colour JPEG (not a camera image) and a random
// marker token in every prompt, then checks (nothing about the replies is printed):
//   1. CONTENT (the real rule): FAIL if any new or modified file in the walked areas contains the
//      marker or the JPEG's base64 prefix (the JPEG carries a random comment, so the prefix is unique).
//   2. FAIL on any new or modified file under ~/.claude/projects.
//   3. REGISTRY: the CLI's ~/.claude/sessions/<pid>.json and <pid>.*.key for OUR child pids must be
//      gone 1.5 s after brain.close(); otherwise FAIL. Else "registry files cleaned up".
//   4. FAIL on any other new non-empty file. Zero-byte markers and new directories are listed only.
// Walked areas: ~/.claude (minus plugins, security and skills, named in SKIP and echoed; uploads and
// file-history ARE walked and content-checked), <tmpdir>/claude-<uid>/, our scratch dir.
//
// Usage: node tools/live/check-claude-code-privacy.mjs [--ignore=<substring>]...
// --ignore skips paths containing the substring and is echoed, so it is never silent
// (use it to exclude the transcript of the Claude Code session you run this from).

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { createBrain } from '../../server/live/brain.mjs';

const MARKER = 'LIVEALI-' + crypto.randomBytes(8).toString('hex');

// 16x16 solid red JPEG, generated offline, with a random JPEG comment segment right after SOI.
function makeJpeg() {
  const base = Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAAQABADASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDl6KKK8c/Rz//Z', 'base64');
  const comment = Buffer.from(MARKER.slice(0, 24));
  const seg = Buffer.concat([Buffer.from([0xff, 0xfe, 0, comment.length + 2]), comment]);
  return Buffer.concat([base.subarray(0, 2), seg, base.subarray(2)]).toString('base64');
}
const JPEG = makeJpeg();
const JPEG_PREFIX = JPEG.slice(0, 48); // covers SOI + the random comment

const CLAUDE_HOME = path.join(os.homedir(), '.claude');
const PROJECTS = path.join(CLAUDE_HOME, 'projects');
const SESSIONS = path.join(CLAUDE_HOME, 'sessions');
const TMP_AREA = path.join(os.tmpdir(), 'claude-' + process.getuid());
// Large caches under ~/.claude that the CLI does not write session data to. Named, not hidden.
const SKIP = ['plugins', 'security', 'skills'].map((n) => path.join(CLAUDE_HOME, n));
const IGNORE = process.argv.filter((a) => a.startsWith('--ignore=')).map((a) => a.slice(9));
const MAX_SCAN_BYTES = 256 * 1024 * 1024;

function snapshot(root) {
  const seen = new Map();
  const walk = (dir) => {
    if (SKIP.includes(dir)) return;
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const p = path.join(dir, e.name);
      let st;
      try { st = fs.lstatSync(p); } catch { continue; }
      if (IGNORE.some((i) => p.includes(i))) continue;
      seen.set(p, { dir: st.isDirectory(), size: st.size, mtime: st.mtimeMs });
      if (st.isDirectory()) walk(p);
    }
  };
  walk(root);
  return seen;
}

// New or modified entries, as [path, info, isNew].
function changes(before, after) {
  const out = [];
  for (const [p, v] of after) {
    const b = before.get(p);
    if (!b) out.push([p, v, true]);
    else if (!v.dir && (b.size !== v.size || b.mtime !== v.mtime)) out.push([p, v, false]);
  }
  return out;
}

function leaks(p) {
  try {
    if (fs.statSync(p).size > MAX_SCAN_BYTES) return ['unscanned: too large'];
    const data = fs.readFileSync(p);
    const hit = [];
    if (data.includes(MARKER)) hit.push('prompt marker');
    if (data.includes(JPEG_PREFIX)) hit.push('JPEG base64');
    return hit;
  } catch (err) {
    return ['unreadable: ' + (err.code || 'error')]; // an unreadable file is never treated as clean
  }
}

async function timedTurn(brain, text) {
  const start = performance.now();
  let first = null;
  for await (const _ of brain.reply({ state: { step: 0 }, history: [], text: text + ' ' + MARKER, frame: JPEG, signal: new AbortController().signal })) {
    first ??= performance.now() - start;
  }
  return first;
}

const areas = [CLAUDE_HOME, TMP_AREA];
const before = areas.map(snapshot);

let scratch = null;
const pids = [];
const trackingSpawn = (cmd, args, opts) => {
  scratch = opts.cwd;
  const child = spawn(cmd, args, opts);
  pids.push(child.pid);
  return child;
};
const brain = createBrain({ ...process.env, LLM_BACKEND: 'claude-code' }, { spawn: trackingSpawn });
const latencies = [];
let scratchSnap = new Map();
try {
  for (const text of ['Say hello in five words.', 'Now say goodbye in five words.', 'Name one colour.']) {
    latencies.push(await timedTurn(brain, text));
  }
  if (scratch) scratchSnap = snapshot(scratch); // before close() removes it
} finally {
  brain.close();
}
await new Promise((r) => setTimeout(r, 1500));
const after = areas.map(snapshot);

const failures = [];
const markers = [];
const dirs = [];
const all = [
  ...changes(before[0], after[0]).map((c) => ['~/.claude', ...c]),
  ...changes(before[1], after[1]).map((c) => [TMP_AREA, ...c]),
  ...changes(new Map(), scratchSnap).map((c) => ['scratch dir', ...c]),
];
for (const [where, p, v, isNew] of all) {
  if (v.dir) { if (isNew) dirs.push(p); continue; }
  const kind = isNew ? 'new' : 'modified';
  const hit = leaks(p);
  if (hit.length) failures.push('CONTENT (' + hit.join(', ') + ') in ' + kind + ' file: ' + p);
  if (p.startsWith(PROJECTS + path.sep)) failures.push(kind + ' file under ~/.claude/projects: ' + p);
  else if (where === 'scratch dir') failures.push('file in scratch dir: ' + p);
  else if (isNew && v.size === 0) markers.push(p + ' (0 bytes)');
  else if (isNew && !hit.length) failures.push('new non-empty file under ' + where + ': ' + p + ' (' + v.size + ' bytes)');
}

const registry = [];
try {
  for (const name of fs.readdirSync(SESSIONS)) {
    if (pids.some((pid) => name === pid + '.json' || (name.startsWith(pid + '.') && name.endsWith('.key')))) registry.push(path.join(SESSIONS, name));
  }
} catch {}
for (const p of registry) failures.push('registry file still present 1.5 s after close: ' + p);

console.log('scanned: ' + CLAUDE_HOME + ' (skipping ' + SKIP.map((s) => path.basename(s)).join(', ') + '), ' + TMP_AREA + ', scratch dir');
console.log('ignored substrings: ' + (IGNORE.length ? IGNORE.join(', ') : '(none)'));
console.log('child pids: ' + pids.join(', '));
if (markers.length) console.log('markers (zero-byte new files):\n' + markers.join('\n'));
if (dirs.length) console.log('new directories (informational):\n' + dirs.join('\n'));
if (registry.length === 0) console.log('registry files cleaned up');
console.log(failures.length === 0 ? 'no new files' : 'FAILURES:\n' + failures.join('\n'));
const sorted = [...latencies].sort((a, b) => a - b);
console.log('first token latencies ms: ' + latencies.map((n) => Math.round(n)).join(', '));
console.log('first token p50 ' + Math.round(sorted[Math.floor(sorted.length / 2)]) + ' ms');
process.exitCode = failures.length === 0 ? 0 : 1;
