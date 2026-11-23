// Stand-in for the `claude` CLI. Speaks the same stream-json shapes observed on the real one:
//   in : {"type":"user","message":{"role":"user","content":[...blocks]}} per line
//   out: {"type":"stream_event","event":{"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":...}}}
//        then {"type":"result","subtype":"success","is_error":false}
// FAKE_CLAUDE_MODE: crash (exit 1 after the first delta), hang (never answers),
// echo (replies with the text of the received message), flood (200 deltas at once, never finishes),
// stubborn (like hang, but ignores SIGTERM), env (replies with its environment's variable names), unset (fixed reply),
// rules (the fixed reply, naming the file it was given as --system-prompt-file, so a test can tell which rules it got).
// FAKE_CLAUDE_MODE_FILE: a file that holds the mode instead, read again for every message. The brain starts its next
// process before the next reply asks for it, so a test changes what an already running stand-in does through this file.

import fs from 'node:fs';
import readline from 'node:readline';
import path from 'node:path';

// FAKE_CLAUDE_MARK_FILE: a file that gets one line each time this stand-in is started, so a test can tell it ever ran.
if (process.env.FAKE_CLAUDE_MARK_FILE) fs.appendFileSync(process.env.FAKE_CLAUDE_MARK_FILE, 'started\n');
const modeNow = () => (process.env.FAKE_CLAUDE_MODE_FILE
  ? fs.readFileSync(process.env.FAKE_CLAUDE_MODE_FILE, 'utf8').trim()
  : process.env.FAKE_CLAUDE_MODE || '');
if (modeNow() === 'stubborn') process.on('SIGTERM', () => {});
const FIXED = '@@EMO warm\nHello there. Nice to see you.\n@@STATE {"step":1}';

const send = (obj) => process.stdout.write(JSON.stringify(obj) + '\n');
const delta = (text) =>
  send({ type: 'stream_event', event: { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text } } });

send({ type: 'system', subtype: 'init', tools: [], mcp_servers: [], plugins: [] });

const rl = readline.createInterface({ input: process.stdin });
rl.on('line', (line) => {
  if (!line.trim()) return;
  const mode = modeNow();
  if (mode === 'hang' || mode === 'stubborn') return;
  const msg = JSON.parse(line);
  if (mode === 'flood') {
    for (let i = 0; i < 200; i++) delta('x' + i + ' ');
    return;
  }
  const first = msg.message.content.find((b) => b.type === 'text');
  const rules = path.basename(process.argv[process.argv.indexOf('--system-prompt-file') + 1] || 'none');
  const reply = mode === 'echo' ? first.text : mode === 'env' ? JSON.stringify(Object.keys(process.env))
    : mode === 'rules' ? `@@EMO warm\nRules ${rules} here.\n@@STATE {"step":1}` : FIXED;
  const chunks = reply.match(/[\s\S]{1,12}/g);
  delta(chunks[0]);
  if (mode === 'crash') process.exit(1);
  for (const c of chunks.slice(1)) delta(c);
  send({ type: 'result', subtype: 'success', is_error: false });
  if (mode === 'exit-after-result') process.exit(0);
});
