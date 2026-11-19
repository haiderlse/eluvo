import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { spawn as realSpawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createBrain, userContent } from '../live/brain.mjs';
import { buildArgs } from '../live/brain-claude-code.mjs';

const FAKE = fileURLToPath(new URL('./fakes/fake-claude.mjs', import.meta.url));
const FIXED = '@@EMO warm\nHello there. Nice to see you.\n@@STATE {"step":1}';
const brains = [];

after(() => brains.forEach((b) => b.close()));

// A brain wired to the fake CLI. `calls` records every spawn.
function fakeBrain(extra = {}) {
  const env = { ...process.env, LLM_BACKEND: 'claude-code', CLAUDE_BIN: process.execPath, CLAUDE_ARGS_PREFIX: FAKE, ...extra };
  const calls = [];
  const spawn = (cmd, args, opts) => {
    const child = realSpawn(cmd, args, opts);
    child.signals = [];
    const kill = child.kill.bind(child);
    child.kill = (sig) => { child.signals.push(sig); return kill(sig); };
    calls.push({ cmd, args, cwd: opts.cwd, child });
    return child;
  };
  const brain = createBrain(env, { spawn });
  brains.push(brain);
  return { brain, env, calls };
}

async function collect(iter) {
  let out = '';
  for await (const d of iter) out += d;
  return out;
}

const turn = (over = {}) => ({ state: { step: 0 }, history: [], text: 'hi', signal: new AbortController().signal, ...over });

test('claude-code brain streams deltas for one turn', async () => {
  const { brain } = fakeBrain();
  assert.equal(await collect(brain.reply(turn())), FIXED);
});

test('claude-code brain keeps one process across two turns', async () => {
  const { brain, calls } = fakeBrain();
  await collect(brain.reply(turn()));
  await collect(brain.reply(turn({ text: 'again' })));
  assert.equal(calls.length, 1);
});

test('abort kills the process and the next reply respawns with history replayed', async () => {
  const { brain, env, calls } = fakeBrain({ FAKE_CLAUDE_MODE: 'hang', LLM_TIMEOUT_MS: '5000' });
  const ac = new AbortController();
  const pending = collect(brain.reply(turn({ signal: ac.signal })));
  setTimeout(() => ac.abort(), 100);
  await assert.rejects(pending, { code: 'aborted' });

  env.FAKE_CLAUDE_MODE = 'echo';
  const history = [{ role: 'user', content: 'my name is Sam' }, { role: 'assistant', content: 'Nice to meet you, Sam.' }];
  const echoed = await collect(brain.reply(turn({ history, text: 'what now' })));
  assert.equal(calls.length, 2);
  assert.match(echoed, /my name is Sam/);
  assert.match(echoed, /Nice to meet you, Sam/);
  assert.match(echoed, /what now/);
});

test('crashed process rejects and next reply respawns', async () => {
  const { brain, env, calls } = fakeBrain({ FAKE_CLAUDE_MODE: 'crash' });
  await assert.rejects(collect(brain.reply(turn())), { code: 'brain_failed' });
  env.FAKE_CLAUDE_MODE = '';
  assert.equal(await collect(brain.reply(turn())), FIXED);
  assert.equal(calls.length, 2);
});

test('hung process times out', async () => {
  const { brain } = fakeBrain({ FAKE_CLAUDE_MODE: 'hang', LLM_TIMEOUT_MS: '500' });
  await assert.rejects(collect(brain.reply(turn())), { code: 'brain_timeout' });
});

test('spawn args include the privacy flags', () => {
  const args = buildArgs({ LLM_MODEL: 'm-1' }, '/x/rules.txt');
  assert.ok(args.some((a, i) => a === '--effort' && args[i + 1] === 'low'));
  const hi = buildArgs({ LLM_EFFORT: 'high' }, '/x');
  assert.equal(hi[hi.indexOf('--effort') + 1], 'high');
  const has = (...seq) => args.some((_, i) => seq.every((s, j) => args[i + j] === s));
  assert.ok(args.includes('--no-session-persistence'));
  assert.ok(has('--tools', ''));
  assert.ok(args.includes('--strict-mcp-config'));
  assert.ok(has('--setting-sources', ''));
  assert.ok(has('--system-prompt-file', '/x/rules.txt'));
  assert.ok(has('--model', 'm-1'));
  assert.ok(!args.includes('--bare'));
});

test('spawn uses an empty scratch directory that close() removes', async () => {
  const { brain, calls } = fakeBrain();
  await collect(brain.reply(turn()));
  const cwd = calls[0].cwd;
  assert.deepEqual(fs.readdirSync(cwd), []);
  brain.close();
  assert.equal(fs.existsSync(cwd), false);
});

const exited = (child) => new Promise((r) => (child.exitCode !== null || child.signalCode ? r(true) : child.once('exit', () => r(true))));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test('breaking out of a reply kills the process; the next turn is a complete fresh reply', async () => {
  const { brain, calls } = fakeBrain();
  for await (const _ of brain.reply(turn())) break;
  assert.equal(await collect(brain.reply(turn({ text: 'next' }))), FIXED);
  assert.equal(calls.length, 2);
  await exited(calls[0].child);
});

test('abort takes priority over buffered deltas and kills the child at once', async () => {
  const { brain, env, calls } = fakeBrain({ FAKE_CLAUDE_MODE: 'flood', LLM_TIMEOUT_MS: '5000' });
  const ac = new AbortController();
  const it = brain.reply(turn({ signal: ac.signal }))[Symbol.asyncIterator]();
  assert.equal((await it.next()).done, false);
  await sleep(100); // let more deltas buffer
  ac.abort();
  await exited(calls[0].child); // killed without resuming the iterator
  await assert.rejects(it.next(), { code: 'aborted' });
  // a new reply started without draining the old iterator works
  env.FAKE_CLAUDE_MODE = '';
  assert.equal(await collect(brain.reply(turn())), FIXED);
  assert.equal(calls.length, 2);
});

test('close() ends an in-flight reply promptly with aborted', async () => {
  const { brain } = fakeBrain({ FAKE_CLAUDE_MODE: 'hang', LLM_TIMEOUT_MS: '5000' });
  const pending = collect(brain.reply(turn()));
  setTimeout(() => brain.close(), 50);
  const t0 = Date.now();
  await assert.rejects(pending, { code: 'aborted' });
  assert.ok(Date.now() - t0 < 200);
});

async function abortMidReply(mode) {
  const { brain, calls } = fakeBrain({ FAKE_CLAUDE_MODE: mode, LLM_TIMEOUT_MS: '5000' });
  const ac = new AbortController();
  const pending = collect(brain.reply(turn({ signal: ac.signal })));
  await sleep(150); // the fake has started and is silent
  const t0 = Date.now();
  ac.abort();
  await assert.rejects(pending, { code: 'aborted' });
  return { child: calls[0].child, ms: Date.now() - t0 };
}

test('a process that exits on SIGTERM is not sent SIGKILL, and the turn ends at once', async () => {
  const { child, ms } = await abortMidReply('hang');
  assert.ok(ms < 200);
  await exited(child);
  await sleep(700); // past the 500 ms grace
  assert.deepEqual(child.signals, ['SIGTERM']);
});

test('a process that ignores SIGTERM is killed within about a second, and the turn ends at once', async () => {
  const t0 = Date.now();
  const { child, ms } = await abortMidReply('stubborn');
  assert.ok(ms < 200);
  await exited(child);
  assert.ok(Date.now() - t0 < 1000 + 150);
  assert.deepEqual(child.signals, ['SIGTERM', 'SIGKILL']);
});

test('the next reply does not wait for the old process to die', async () => {
  const { brain, env, calls } = fakeBrain({ FAKE_CLAUDE_MODE: 'stubborn', LLM_TIMEOUT_MS: '5000' });
  const ac = new AbortController();
  const pending = collect(brain.reply(turn({ signal: ac.signal })));
  await sleep(150);
  ac.abort();
  await assert.rejects(pending, { code: 'aborted' });
  env.FAKE_CLAUDE_MODE = '';
  const t0 = Date.now();
  assert.equal(await collect(brain.reply(turn())), FIXED);
  assert.ok(Date.now() - t0 < 400);
  assert.equal(calls.length, 2);
});

test('a process that exits right after the result still gives the complete reply; the next reply respawns', async () => {
  const { brain, env, calls } = fakeBrain({ FAKE_CLAUDE_MODE: 'exit-after-result' });
  let out = '';
  for await (const d of brain.reply(turn())) {
    out += d;
    await sleep(15); // slow consumer: the child is long gone while deltas are still buffered
  }
  assert.equal(out, FIXED);
  env.FAKE_CLAUDE_MODE = '';
  assert.equal(await collect(brain.reply(turn())), FIXED);
  assert.equal(calls.length, 2);
});

test('a timeout is followed by a working next turn', async () => {
  const { brain, env, calls } = fakeBrain({ FAKE_CLAUDE_MODE: 'hang', LLM_TIMEOUT_MS: '300' });
  await assert.rejects(collect(brain.reply(turn())), { code: 'brain_timeout' });
  env.FAKE_CLAUDE_MODE = '';
  assert.equal(await collect(brain.reply(turn())), FIXED);
  assert.equal(calls.length, 2);
});

test('userContent puts state first and adds the image only when given', () => {
  const plain = userContent({ state: { a: 1 }, text: 'hello' });
  assert.equal(plain.length, 1);
  assert.equal(plain[0].text, 'STATE SO FAR, kept by the page: {"a":1}\n\nhello');
  const withImg = userContent({ state: {}, text: 'hello', frame: 'QUJD' });
  assert.equal(withImg.length, 2);
  assert.deepEqual(withImg[1], { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: 'QUJD' } });
});

test('anthropic brain streams text deltas', async () => {
  let seen;
  const client = {
    messages: {
      stream(params) {
        seen = params;
        return (async function* () {
          yield { type: 'message_start' };
          yield { type: 'content_block_delta', delta: { type: 'text_delta', text: 'Hello ' } };
          yield { type: 'content_block_delta', delta: { type: 'text_delta', text: 'there.' } };
        })();
      },
    },
  };
  const brain = createBrain({ LLM_BACKEND: 'anthropic' }, { anthropicClient: client });
  const history = [{ role: 'user', content: 'a' }, { role: 'assistant', content: 'b' }];
  assert.equal(await collect(brain.reply(turn({ history }))), 'Hello there.');
  assert.equal(seen.max_tokens, 1200);
  assert.deepEqual(seen.output_config, { effort: 'low' });
  assert.equal(seen.messages.length, 3);
  assert.equal(seen.messages[2].role, 'user');
  assert.ok(seen.system.length > 0);
});

test('anthropic brain maps client errors to brain_failed', async () => {
  const client = { messages: { stream() { throw new Error('boom'); } } };
  const brain = createBrain({ LLM_BACKEND: 'anthropic' }, { anthropicClient: client });
  await assert.rejects(collect(brain.reply(turn())), { code: 'brain_failed' });
});
