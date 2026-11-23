import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn as realSpawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createBrain, userContent, rulesPath, PERSONAS, MODES } from '../live/brain.mjs';
import { historyText } from '../live/brain-content.mjs';
import { buildArgs } from '../live/brain-claude-code.mjs';

const FAKE = fileURLToPath(new URL('./fakes/fake-claude.mjs', import.meta.url));
const FIXED = '@@EMO warm\nHello there. Nice to see you.\n@@STATE {"step":1}';
const brains = [];
const tmpDirs = [];

after(() => {
  brains.forEach((b) => b.close());
  tmpDirs.forEach((d) => fs.rmSync(d, { recursive: true, force: true }));
});

// The stand-in's mode in a file, so a test can change it between turns. The brain starts its next process as soon as
// a turn is stopped: that process is already running when the test moves on, and would not see a changed environment.
function modeFile(mode = '') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fake-claude-mode-'));
  tmpDirs.push(dir);
  const file = path.join(dir, 'mode');
  fs.writeFileSync(file, mode);
  return { env: { FAKE_CLAUDE_MODE_FILE: file }, set: (m) => fs.writeFileSync(file, m) };
}

// A brain wired to the fake CLI. `calls` records every spawn.
function fakeBrain(extra = {}, opts = {}) {
  const env = { ...process.env, LLM_BACKEND: 'claude-code', CLAUDE_BIN: process.execPath, CLAUDE_ARGS_PREFIX: FAKE, ...extra };
  const calls = [];
  const spawn = (cmd, args, opts) => {
    const child = realSpawn(cmd, args, opts);
    child.signals = [];
    const kill = child.kill.bind(child);
    child.kill = (sig) => { child.signals.push(sig); return kill(sig); };
    const writes = []; // what the brain wrote to this child's stdin, one entry per message
    const write = child.stdin.write.bind(child.stdin);
    child.stdin.write = (data, ...rest) => { writes.push(String(data)); return write(data, ...rest); };
    calls.push({ cmd, args, cwd: opts.cwd, env: opts.env, child, writes });
    return child;
  };
  const brain = createBrain(env, { spawn, ...opts });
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

test('abort kills the process and the next reply is on a new one, with history replayed', async () => {
  const mode = modeFile('hang');
  const { brain, calls } = fakeBrain({ ...mode.env, LLM_TIMEOUT_MS: '5000' });
  const ac = new AbortController();
  const pending = collect(brain.reply(turn({ signal: ac.signal })));
  setTimeout(() => ac.abort(), 100);
  await assert.rejects(pending, { code: 'aborted' });

  mode.set('echo');
  const history = [{ role: 'user', content: 'my name is Sam' }, { role: 'assistant', content: 'Nice to meet you, Sam.' }];
  const echoed = await collect(brain.reply(turn({ history, text: 'what now' })));
  assert.equal(calls.length, 2);
  assert.match(echoed, /my name is Sam/);
  assert.match(echoed, /Nice to meet you, Sam/);
  assert.match(echoed, /what now/);
});

test('crashed process rejects, and the next reply is on a new one that was started at once', async () => {
  const mode = modeFile('crash');
  const { brain, calls } = fakeBrain(mode.env);
  await assert.rejects(collect(brain.reply(turn())), { code: 'brain_failed' });
  assert.equal(calls.length, 2);
  mode.set('');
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
  assert.equal(calls.length, 2, 'the next process is started as the reply is left');
  assert.equal(await collect(brain.reply(turn({ text: 'next' }))), FIXED);
  assert.equal(calls.length, 2);
  await exited(calls[0].child);
});

test('abort takes priority over buffered deltas and kills the child at once', async () => {
  const mode = modeFile('flood');
  const { brain, calls } = fakeBrain({ ...mode.env, LLM_TIMEOUT_MS: '5000' });
  const ac = new AbortController();
  const it = brain.reply(turn({ signal: ac.signal }))[Symbol.asyncIterator]();
  assert.equal((await it.next()).done, false);
  await sleep(100); // let more deltas buffer
  ac.abort();
  await exited(calls[0].child); // killed without resuming the iterator
  await assert.rejects(it.next(), { code: 'aborted' });
  // a new reply started without draining the old iterator works
  mode.set('');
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
  const mode = modeFile('stubborn');
  const { brain, calls } = fakeBrain({ ...mode.env, LLM_TIMEOUT_MS: '5000' });
  const ac = new AbortController();
  const pending = collect(brain.reply(turn({ signal: ac.signal })));
  await sleep(150);
  ac.abort();
  await assert.rejects(pending, { code: 'aborted' });
  mode.set('');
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
  const mode = modeFile('hang');
  const { brain, calls } = fakeBrain({ ...mode.env, LLM_TIMEOUT_MS: '300' });
  await assert.rejects(collect(brain.reply(turn())), { code: 'brain_timeout' });
  mode.set('');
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

// ---------- anthropic brain: message list, timeout, abort, refusal ----------

// A fake client that records the params and plays the given events. `hang` never ends the stream,
// but does end when the request signal aborts, like the SDK.
function fakeClient({ events = [{ type: 'content_block_delta', delta: { type: 'text_delta', text: 'ok' } }], hang = false } = {}) {
  const rec = { params: null, signal: null };
  const client = {
    messages: {
      stream(params, opts) {
        rec.params = params;
        rec.signal = opts?.signal || null;
        return (async function* () {
          for (const ev of events) yield ev;
          if (hang) {
            await new Promise((resolve, reject) => {
              if (!rec.signal) return;
              if (rec.signal.aborted) reject(new Error('aborted'));
              rec.signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true });
            });
          }
        })();
      },
    },
  };
  return { client, rec };
}

function assertWellFormed(messages) {
  assert.equal(messages[0].role, 'user');
  for (let i = 1; i < messages.length; i++) assert.notEqual(messages[i].role, messages[i - 1].role);
  assert.equal(messages[messages.length - 1].role, 'user');
  messages.slice(0, -1).forEach((m) => assert.equal(typeof m.content, 'string')); // no image in earlier messages
}

const STATE_LINE = 'STATE SO FAR, kept by the page: {"step":0}\n\n';
const IMAGE = { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: 'QUJD' } };

test('anthropic brain drops a leading assistant turn (the greeting)', async () => {
  const { client, rec } = fakeClient();
  const brain = createBrain({ LLM_BACKEND: 'anthropic' }, { anthropicClient: client });
  const history = [{ role: 'assistant', content: 'Hi, I am Kim.' }];
  await collect(brain.reply(turn({ history, text: 'hello', frame: 'QUJD' })));
  assert.deepEqual(rec.params.messages, [{ role: 'user', content: [{ type: 'text', text: STATE_LINE + 'hello' }, IMAGE] }]);
  assertWellFormed(rec.params.messages);
});

test('anthropic brain merges consecutive same-role turns with a newline', async () => {
  const { client, rec } = fakeClient();
  const brain = createBrain({ LLM_BACKEND: 'anthropic' }, { anthropicClient: client });
  const history = [
    { role: 'assistant', content: 'Greeting.' },
    { role: 'user', content: 'one' },
    { role: 'user', content: 'two' },
    { role: 'assistant', content: 'A.' },
    { role: 'assistant', content: 'B.' },
  ];
  await collect(brain.reply(turn({ history, text: 'three', frame: 'QUJD' })));
  assert.deepEqual(rec.params.messages, [
    { role: 'user', content: 'one\ntwo' },
    { role: 'assistant', content: 'A.\nB.' },
    { role: 'user', content: [{ type: 'text', text: STATE_LINE + 'three' }, IMAGE] },
  ]);
  assertWellFormed(rec.params.messages);
});

test('anthropic brain folds a trailing user turn into the new user message', async () => {
  const { client, rec } = fakeClient();
  const brain = createBrain({ LLM_BACKEND: 'anthropic' }, { anthropicClient: client });
  const history = [
    { role: 'user', content: 'a' },
    { role: 'assistant', content: 'b' },
    { role: 'user', content: 'cut off' },
  ];
  await collect(brain.reply(turn({ history, text: 'now', frame: 'QUJD' })));
  assert.deepEqual(rec.params.messages, [
    { role: 'user', content: 'a' },
    { role: 'assistant', content: 'b' },
    { role: 'user', content: [{ type: 'text', text: STATE_LINE + 'cut off\nnow' }, IMAGE] },
  ]);
  assertWellFormed(rec.params.messages);
});

test('anthropic brain times out an idle stream with brain_timeout and aborts the request', async () => {
  const { client, rec } = fakeClient({ hang: true });
  const brain = createBrain({ LLM_BACKEND: 'anthropic', LLM_TIMEOUT_MS: '200' }, { anthropicClient: client });
  const t0 = Date.now();
  await assert.rejects(collect(brain.reply(turn())), { code: 'brain_timeout' });
  assert.ok(Date.now() - t0 < 1000);
  assert.equal(rec.signal.aborted, true);
});

test("anthropic brain: the caller's abort aborts the stream", async () => {
  const { client, rec } = fakeClient({ hang: true });
  const brain = createBrain({ LLM_BACKEND: 'anthropic', LLM_TIMEOUT_MS: '5000' }, { anthropicClient: client });
  const ac = new AbortController();
  const pending = collect(brain.reply(turn({ signal: ac.signal })));
  setTimeout(() => ac.abort(), 50);
  await assert.rejects(pending, { code: 'aborted' });
  assert.equal(rec.signal.aborted, true);
});

test('anthropic brain throws refused when the stop reason is a refusal', async () => {
  const { client } = fakeClient({
    events: [
      { type: 'content_block_delta', delta: { type: 'text_delta', text: 'I ' } },
      { type: 'message_delta', delta: { stop_reason: 'refusal' } },
    ],
  });
  const brain = createBrain({ LLM_BACKEND: 'anthropic' }, { anthropicClient: client });
  await assert.rejects(collect(brain.reply(turn())), { code: 'refused' });
});

// ---------- claude-code brain: only the newest picture, and a clean environment ----------
const images = (write) => JSON.parse(write).message.content.filter((b) => b.type === 'image').length;
const textOf = (write) => JSON.parse(write).message.content.find((b) => b.type === 'text').text;
const alive = (child) => child.exitCode === null && !child.signalCode;

test('each framed reply gets its own process, pre-spawned between turns, holding one image', async () => {
  const { brain, calls } = fakeBrain();
  await collect(brain.reply(turn({ frame: 'QUJD' })));
  assert.equal(calls.length, 2); // the first process, and the fresh one waiting for the next turn
  assert.equal(calls[1].writes.length, 0);
  const history = [{ role: 'user', content: 'my name is Sam' }, { role: 'assistant', content: 'Nice to meet you, Sam.' }];
  await collect(brain.reply(turn({ history, text: 'look at this', frame: 'REVG' })));
  assert.equal(calls.length, 3);
  const first = calls[1].writes;
  assert.equal(first.length, 1);
  assert.equal(images(first[0]), 1);
  assert.match(textOf(first[0]), /my name is Sam/);
  assert.match(textOf(first[0]), /Nice to meet you, Sam/);
  assert.match(textOf(first[0]), /look at this/);
  await exited(calls[0].child);
  await exited(calls[1].child);
  assert.ok(alive(calls[2].child));
});

test('an unframed turn after an unframed turn reuses the process', async () => {
  const { brain, calls } = fakeBrain();
  await collect(brain.reply(turn()));
  await collect(brain.reply(turn({ text: 'again' })));
  assert.equal(calls.length, 1);
});

test('history is not replayed into a warm process that already holds it', async () => {
  const { brain, calls } = fakeBrain({ FAKE_CLAUDE_MODE: 'echo' });
  await collect(brain.reply(turn({ text: 'my name is Sam' })));
  const history = [{ role: 'user', content: 'my name is Sam' }, { role: 'assistant', content: 'Hi Sam.' }];
  const echoed = await collect(brain.reply(turn({ history, text: 'what now' })));
  assert.equal(calls.length, 1);
  assert.doesNotMatch(echoed, /EARLIER IN THIS CONVERSATION|Hi Sam/);
  assert.match(echoed, /what now/);
});

test('LLM_KEEP_PROCESS=1 keeps one process across framed turns', async () => {
  const { brain, calls } = fakeBrain({ LLM_KEEP_PROCESS: '1' });
  await collect(brain.reply(turn({ frame: 'QUJD' })));
  await collect(brain.reply(turn({ frame: 'REVG' })));
  assert.equal(calls.length, 1);
});

test('close() stops the idle pre-spawned process too: no child is left alive', async () => {
  const { brain, calls } = fakeBrain();
  await collect(brain.reply(turn({ frame: 'QUJD' })));
  assert.equal(calls.length, 2);
  brain.close();
  await Promise.all(calls.map((c) => exited(c.child)));
  assert.ok(calls.every((c) => !alive(c.child)));
  assert.equal(fs.existsSync(calls[0].cwd), false);
});

test('the Claude Code child gets only the allowed environment variables', async () => {
  const secrets = {
    ANTHROPIC_API_KEY: 'a', ANTHROPIC_AUTH_TOKEN: 'b', ANTHROPIC_BASE_URL: 'c', AVATAR_API_TOKEN: 'd', ACCESS_CODE: 'e',
    ELEVENLABS_API_KEY: 'f', OPENAI_API_KEY: 'g', SOMETHING_ELSE: 'h',
  };
  const { brain } = fakeBrain({ FAKE_CLAUDE_MODE: 'env', HOME: '/tmp/h', LANG: 'C', ...secrets });
  const keys = JSON.parse(await collect(brain.reply(turn())));
  for (const k of Object.keys(secrets)) assert.ok(!keys.includes(k), k);
  for (const k of ['PATH', 'HOME', 'LANG', 'FAKE_CLAUDE_MODE']) assert.ok(keys.includes(k), k);
  const allowed = new Set(['PATH', 'HOME', 'USER', 'LOGNAME', 'SHELL', 'LANG', 'LC_ALL', 'LC_CTYPE', 'TERM', 'TMPDIR',
    'XDG_CONFIG_HOME', 'XDG_DATA_HOME', 'XDG_CACHE_HOME', 'XDG_RUNTIME_DIR', 'NODE_EXTRA_CA_CERTS', 'HTTPS_PROXY', 'HTTP_PROXY', 'NO_PROXY', 'CLAUDE_CONFIG_DIR']);
  for (const k of keys) assert.ok(allowed.has(k) || k.startsWith('FAKE_CLAUDE_'), k);
});

test("the Claude Code child does not inherit another Claude Code session's settings", async () => {
  const inherited = {
    CLAUDE_CODE_SESSION_ID: 's', CLAUDE_CODE_MESSAGING_TOKEN: 't', CLAUDE_EFFORT: 'max', ANTHROPIC_BASE_URL: 'http://x',
  };
  const { brain } = fakeBrain({ FAKE_CLAUDE_MODE: 'env', HOME: '/tmp/h', CLAUDE_CONFIG_DIR: '/tmp/cfg', ...inherited });
  const keys = JSON.parse(await collect(brain.reply(turn())));
  for (const k of Object.keys(inherited)) assert.ok(!keys.includes(k), k);
  assert.ok(keys.includes('CLAUDE_CONFIG_DIR'));
  assert.ok(keys.includes('HOME'));
});

// ---------- a brain per persona and mode ----------
const RULES_DIR = fileURLToPath(new URL('../', import.meta.url));
test('rulesPath names each persona and mode file, and refuses anything else', () => {
  assert.deepEqual(Object.keys(PERSONAS), ['kim']);   // one AI professional
  assert.deepEqual(MODES, ['quest', 'free']);
  assert.equal(PERSONAS.kim.name, 'Kim');
  for (const p of ['kim']) for (const m of ['quest', 'free']) {
    assert.equal(rulesPath(p, m), RULES_DIR + `rules-${p}-${m}.txt`);
    assert.ok(fs.existsSync(rulesPath(p, m)));
  }
  for (const [p, m] of [['bob', 'quest'], ['ali', 'quest'], ['ali', 'free'], ['kiran', 'quest'], ['kim', 'chat'], ['__proto__', 'quest'], ['toString', 'free']]) assert.throws(() => rulesPath(p, m));
});

test('the claude-code brain is started with the rules file for its persona and mode; quest with Kim by default', async () => {
  const sys = (calls) => calls[0].args[calls[0].args.indexOf('--system-prompt-file') + 1];
  const a = fakeBrain();
  await collect(a.brain.reply(turn()));
  assert.equal(sys(a.calls), rulesPath('kim', 'quest'));
  const f = fakeBrain({}, { persona: 'kim', mode: 'free' });
  await collect(f.brain.reply(turn()));
  assert.equal(sys(f.calls), rulesPath('kim', 'free'));
});

test("the anthropic brain's system text is the rules file for its persona and mode", async () => {
  let seen;
  const client = { messages: { stream(params) { seen = params; return (async function* () { yield { type: 'message_stop' }; })(); } } };
  const brain = createBrain({ LLM_BACKEND: 'anthropic' }, { anthropicClient: client, persona: 'kim', mode: 'free' });
  await collect(brain.reply(turn()));
  assert.equal(seen.system, fs.readFileSync(rulesPath('kim', 'free'), 'utf8'));
  const quest = createBrain({ LLM_BACKEND: 'anthropic' }, { anthropicClient: client });
  await collect(quest.reply(turn()));
  assert.equal(seen.system, fs.readFileSync(rulesPath('kim', 'quest'), 'utf8'));
});

test("a restarted process hears the earlier conversation with the guide's own name", async () => {
  assert.equal(historyText([{ role: 'assistant', content: 'Hi.' }, { role: 'user', content: 'Yo.' }]), 'EARLIER IN THIS CONVERSATION:\nKim: Hi.\nPerson: Yo.\n\n');
  assert.equal(historyText([{ role: 'assistant', content: 'Hi.' }], 'Sam'), 'EARLIER IN THIS CONVERSATION:\nSam: Hi.\n\n');
  const { brain } = fakeBrain({ FAKE_CLAUDE_MODE: 'echo' }, { persona: 'kim', mode: 'quest' });
  const echoed = await collect(brain.reply(turn({ history: [{ role: 'assistant', content: 'Hello, I am Kim.' }], text: 'hi' })));
  assert.match(echoed, /Kim: Hello, I am Kim\./);
  assert.doesNotMatch(echoed, /Ali:/);
});

// ---------- claude-code brain: the process is started before it is needed ----------
// Starting the CLI takes most of a second. A brain starts one when it is made, and the next one the moment a turn is
// stopped, so the reply that follows does not wait for it. A waiting process is sent nothing: it asks Claude nothing.

test('a process is started when the brain is made, and is sent nothing until the first reply', async () => {
  const { brain, calls } = fakeBrain();
  assert.equal(calls.length, 1);
  await sleep(150); // the stand-in is up and waiting
  assert.ok(alive(calls[0].child));
  assert.equal(calls[0].writes.length, 0);
  assert.equal(await collect(brain.reply(turn())), FIXED);
  assert.equal(calls.length, 1, 'the reply used the waiting process');
  assert.equal(calls[0].writes.length, 1);
});

test('a brain that is never used asks Claude nothing: close() stops its waiting process, which got no message', async () => {
  const { brain, calls } = fakeBrain();
  await sleep(150);
  const cwd = calls[0].cwd;
  brain.close();
  await exited(calls[0].child);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].writes.length, 0);
  assert.deepEqual(calls[0].child.signals, ['SIGTERM']);
  assert.equal(fs.existsSync(cwd), false);
});

test('a brain closed the moment it is made leaves no process behind', async () => {
  const { brain, calls } = fakeBrain();
  brain.close();
  await exited(calls[0].child);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].writes.length, 0);
});

test('after an abort the next process is started at once, and the next reply uses it', async () => {
  const mode = modeFile('hang');
  const { brain, calls } = fakeBrain({ ...mode.env, LLM_TIMEOUT_MS: '5000' });
  const ac = new AbortController();
  const pending = collect(brain.reply(turn({ signal: ac.signal })));
  setTimeout(() => ac.abort(), 100);
  await assert.rejects(pending, { code: 'aborted' });
  assert.equal(calls.length, 2, 'started without waiting for the next reply');
  assert.equal(calls[1].writes.length, 0);
  mode.set('');
  assert.equal(await collect(brain.reply(turn({ text: 'next' }))), FIXED);
  assert.equal(calls.length, 2);
  assert.equal(calls[1].writes.length, 1);
  await exited(calls[0].child);
});

test('after a timeout the next process is started at once', async () => {
  const mode = modeFile('hang');
  const { brain, calls } = fakeBrain({ ...mode.env, LLM_TIMEOUT_MS: '300' });
  await assert.rejects(collect(brain.reply(turn())), { code: 'brain_timeout' });
  assert.equal(calls.length, 2);
  assert.equal(calls[1].writes.length, 0);
  assert.ok(alive(calls[1].child));
});

test('a stopped reply that carried a picture is stopped once and replaced once', async () => {
  const mode = modeFile('hang');
  const { brain, calls } = fakeBrain({ ...mode.env, LLM_TIMEOUT_MS: '5000' });
  const ac = new AbortController();
  const pending = collect(brain.reply(turn({ frame: 'QUJD', signal: ac.signal })));
  setTimeout(() => ac.abort(), 100);
  await assert.rejects(pending, { code: 'aborted' });
  await exited(calls[0].child);
  assert.deepEqual(calls[0].child.signals, ['SIGTERM']);
  assert.equal(calls.length, 2);
  assert.ok(alive(calls[1].child));
});

test('close() during a reply starts no new process, and none is left alive', async () => {
  const { brain, calls } = fakeBrain({ FAKE_CLAUDE_MODE: 'hang', LLM_TIMEOUT_MS: '5000' });
  const pending = collect(brain.reply(turn({ frame: 'QUJD' })));
  await sleep(100);
  brain.close();
  await assert.rejects(pending, { code: 'aborted' });
  await Promise.all(calls.map((c) => exited(c.child)));
  assert.equal(calls.length, 1);
});

test('a stopped turn after close() starts nothing: no process outlives the brain', async () => {
  const { brain, calls } = fakeBrain({ FAKE_CLAUDE_MODE: 'hang', LLM_TIMEOUT_MS: '5000' });
  const ac = new AbortController();
  const pending = collect(brain.reply(turn({ signal: ac.signal })));
  await sleep(100);
  brain.close();
  ac.abort(); // the session aborts its turn as it closes
  await assert.rejects(pending, { code: 'aborted' });
  await sleep(50);
  assert.equal(calls.length, 1);
  await assert.rejects(collect(brain.reply(turn())), { code: 'brain_failed' });
  assert.equal(calls.length, 1);
});

test('a waiting process that dies is replaced when the next reply needs one', async () => {
  const { brain, calls } = fakeBrain();
  await sleep(150);
  calls[0].child.kill('SIGKILL');
  await exited(calls[0].child);
  await sleep(20);
  assert.equal(calls.length, 1, 'nothing is restarted while nobody is waiting for a reply');
  assert.equal(await collect(brain.reply(turn())), FIXED);
  assert.equal(calls.length, 2);
});

test('a brain is still made when the CLI cannot be started; the reply then fails with brain_failed', async () => {
  let tries = 0;
  const brain = createBrain({ LLM_BACKEND: 'claude-code' }, { spawn: () => { tries += 1; throw new Error('EACCES'); } });
  brains.push(brain);
  assert.equal(tries, 1);
  await assert.rejects(collect(brain.reply(turn())), { code: 'brain_failed' });
  // a missing program fails a moment after it is started, not as it is started
  const missing = createBrain({ LLM_BACKEND: 'claude-code', CLAUDE_BIN: path.join(os.tmpdir(), 'no-such-claude-program') });
  brains.push(missing);
  await assert.rejects(collect(missing.reply(turn())), { code: 'brain_failed' });
  await sleep(50); // nothing unhandled follows
});

test('LLM_KEEP_PROCESS=1 also starts its one process when the brain is made', async () => {
  const { brain, calls } = fakeBrain({ LLM_KEEP_PROCESS: '1' });
  assert.equal(calls.length, 1);
  await collect(brain.reply(turn({ frame: 'QUJD' })));
  assert.equal(calls.length, 1);
});
