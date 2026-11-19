// Privacy and latency check for the Claude Code brain (spec 5.4).
// Runs three real turns with a generated solid-colour JPEG (not a camera image), then diffs:
//   - ~/.claude (minus the big caches named in SKIP below), where anything new or modified under
//     projects/ FAILS, and any new non-empty file elsewhere FAILS;
//   - the CLI's own temp area <tmpdir>/claude-<uid>/ : any new non-empty file FAILS;
//   - our scratch directory (inspected before close): any file FAILS.
// Zero-byte new files are printed as "markers" with their size; new directories are listed too.
// Nothing about the replies is printed.
//
// Usage: node tools/live/check-claude-code-privacy.mjs [--ignore=<substring>]...
// --ignore skips paths containing the substring and is echoed in the output, so it is never silent
// (use it to exclude the transcript of the Claude Code session you are running this from).

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createBrain } from '../../server/live/brain.mjs';

// 16x16 solid red JPEG, generated offline.
const RED_JPEG = '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAAQABADASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDl6KKK8c/Rz//Z';

const CLAUDE_HOME = path.join(os.homedir(), '.claude');
const PROJECTS = path.join(CLAUDE_HOME, 'projects');
const TMP_AREA = path.join(os.tmpdir(), 'claude-' + process.getuid());
// Large caches under ~/.claude that the CLI does not write session data to. Named, not hidden.
const SKIP = ['plugins', 'security', 'skills', 'file-history', 'uploads'].map((n) => path.join(CLAUDE_HOME, n));
const IGNORE = process.argv.filter((a) => a.startsWith('--ignore=')).map((a) => a.slice(9));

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

const added = (before, after) => [...after].filter(([p]) => !before.has(p));
const modified = (before, after) =>
  [...after].filter(([p, v]) => before.has(p) && !v.dir && (before.get(p).size !== v.size || before.get(p).mtime !== v.mtime));

async function timedTurn(brain, text) {
  const start = performance.now();
  let first = null;
  for await (const _ of brain.reply({ state: { step: 0 }, history: [], text, frame: RED_JPEG, signal: new AbortController().signal })) {
    first ??= performance.now() - start;
  }
  return first;
}

const homeBefore = snapshot(CLAUDE_HOME);
const tmpBefore = snapshot(TMP_AREA);

let scratch = null;
const trackingSpawn = (cmd, args, opts) => { scratch = opts.cwd; return spawn(cmd, args, opts); };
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
const homeAfter = snapshot(CLAUDE_HOME);
const tmpAfter = snapshot(TMP_AREA);

const failures = [];
const markers = [];
const dirs = [];
const classify = (entries, where) => {
  for (const [p, v] of entries) {
    if (v.dir) dirs.push(p);
    else if (v.size === 0 && where !== 'scratch') markers.push(p + ' (' + v.size + ' bytes)');
    else failures.push(where + ': ' + p + ' (' + v.size + ' bytes)');
  }
};
const homeNew = added(homeBefore, homeAfter);
classify(homeNew, 'new file under ~/.claude');
classify(added(tmpBefore, tmpAfter), 'new file under ' + TMP_AREA);
classify([...scratchSnap], 'scratch');
for (const [p, v] of modified(homeBefore, homeAfter)) {
  if (p.startsWith(PROJECTS + path.sep)) failures.push('modified under ~/.claude/projects: ' + p + ' (' + v.size + ' bytes)');
}

console.log('scanned: ' + CLAUDE_HOME + ' (skipping ' + SKIP.map((s) => path.basename(s)).join(', ') + '), ' + TMP_AREA + ', scratch dir');
console.log('ignored substrings: ' + (IGNORE.length ? IGNORE.join(', ') : '(none)'));
if (markers.length) console.log('markers (zero-byte new files):\n' + markers.join('\n'));
if (dirs.length) console.log('new directories (informational):\n' + dirs.join('\n'));
console.log(failures.length === 0 ? 'no new files' : 'FAILURES:\n' + failures.join('\n'));
const sorted = [...latencies].sort((a, b) => a - b);
console.log('first token latencies ms: ' + latencies.map((n) => Math.round(n)).join(', '));
console.log('first token p50 ' + Math.round(sorted[Math.floor(sorted.length / 2)]) + ' ms');
process.exitCode = failures.length === 0 ? 0 : 1;
