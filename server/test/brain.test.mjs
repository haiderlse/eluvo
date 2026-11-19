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
    calls.push({ cmd, args, cwd: opts.cwd });
    return realSpawn(cmd, args, opts);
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
