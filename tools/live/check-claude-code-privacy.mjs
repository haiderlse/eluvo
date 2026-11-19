// Privacy and latency check for the Claude Code brain (spec 5.4).
// Runs three real turns with a generated solid-colour JPEG (not a camera image),
// then reports any new files under ~/.claude/projects or the system temp directory.
// Prints nothing about the replies. Usage: node tools/live/check-claude-code-privacy.mjs

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createBrain } from '../../server/live/brain.mjs';

// 16x16 solid red JPEG, generated offline.
const RED_JPEG = '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAAQABADASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDl6KKK8c/Rz//Z';

const WATCHED = [path.join(os.homedir(), '.claude', 'projects'), os.tmpdir()];

function snapshot(root) {
  const seen = new Map();
  const walk = (dir) => {
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const p = path.join(dir, e.name);
      try { seen.set(p, fs.lstatSync(p).isDirectory() ? 'dir' : 'file'); } catch { continue; }
      if (e.isDirectory()) walk(p);
    }
  };
  walk(root);
  return seen;
}

// Paths that did not exist before the run, as [kind, path]. Existing files that merely
// grew (other sessions appending to their own transcripts) are not new files.
function added(before, after) {
  return [...after].filter(([p]) => !before.has(p)).map(([p, kind]) => [kind, p]);
}

async function timedTurn(brain, text) {
  const start = performance.now();
  let first = null;
  for await (const _ of brain.reply({ state: { step: 0 }, history: [], text, frame: RED_JPEG, signal: new AbortController().signal })) {
    first ??= performance.now() - start;
  }
  return first;
}

const [PROJECTS] = WATCHED;
const before = WATCHED.map(snapshot);
const brain = createBrain({ ...process.env, LLM_BACKEND: 'claude-code' });
const latencies = [];
try {
  for (const text of ['Say hello in five words.', 'Now say goodbye in five words.', 'Name one colour.']) {
    latencies.push(await timedTurn(brain, text));
  }
} finally {
  brain.close();
}
const after = WATCHED.map(snapshot);

const [newInProjects, newInTmp] = WATCHED.map((_, i) => added(before[i], after[i]));
// The temp dir is shared with other programs, so only paths made by our scratch directory count.
const ours = newInTmp.filter(([, p]) => p.includes('live-ali-'));
const newFiles = [...newInProjects, ...ours.filter(([kind]) => kind === 'file')];
const newDirs = ours.filter(([kind]) => kind === 'dir');
const sorted = [...latencies].sort((a, b) => a - b);

if (newFiles.length === 0) console.log('no new files');
else console.log('NEW FILES (' + PROJECTS + ' and temp dir):\n' + newFiles.map(([, p]) => p).join('\n'));
if (newDirs.length) console.log('new empty-or-not directories in temp dir (informational):\n' + newDirs.map(([, p]) => p).join('\n'));
console.log('first token latencies ms: ' + latencies.map((n) => Math.round(n)).join(', '));
console.log('first token p50 ' + Math.round(sorted[Math.floor(sorted.length / 2)]) + ' ms');
process.exitCode = newFiles.length === 0 ? 0 : 1;
