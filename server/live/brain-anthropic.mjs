// Stage 2 brain: the Anthropic API with streaming.

import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { userContent, brainError } from './brain-content.mjs';

const RULES_PATH = fileURLToPath(new URL('../rules.txt', import.meta.url));
const DEFAULT_TIMEOUT_MS = 20000;

async function makeClient(env) {
  if (!env.ANTHROPIC_API_KEY) throw brainError('brain_failed', 'ANTHROPIC_API_KEY is not set');
  const { default: Anthropic } = await import('@anthropic-ai/sdk');
  return new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
}

// The API needs a list that starts with the person and alternates. A live call's history can start with
// Kim's greeting, and a cut turn can leave two person turns in a row, so: drop leading assistant turns,
// merge neighbours with the same role, and fold a trailing person turn into the new message.
export function buildMessages(history, { state, text, frame, profile }) {
  const turns = [];
  for (const t of history) {
    const last = turns[turns.length - 1];
    if (!last && t.role !== 'user') continue;
    if (last && last.role === t.role) turns[turns.length - 1] = { role: t.role, content: last.content + '\n' + t.content };
    else turns.push({ role: t.role, content: t.content });
  }
  const tail = turns[turns.length - 1];
  const earlier = tail?.role === 'user' ? turns.slice(0, -1) : turns;
  const ownText = tail?.role === 'user' ? tail.content + '\n' + text : text;
  return [...earlier, { role: 'user', content: userContent({ state, text: ownText, frame, profile }) }];
}

// rulesPath: the system text for this brain's persona and mode.
// profile: the person's PROFILE: line, put before every new message (never logged).
export function createAnthropicBrain(env, { anthropicClient, rulesPath = RULES_PATH, profile = '' } = {}) {
  const model = env.ANTHROPIC_MODEL || 'claude-opus-5-5';
  const effort = env.ANTHROPIC_EFFORT || 'low';
  let rules = null;
  let client = anthropicClient || null;

  async function* reply({ state, history = [], text, frame, signal }) {
    if (signal?.aborted) throw brainError('aborted', 'reply aborted');
    const timeoutMs = Number(env.LLM_TIMEOUT_MS) || DEFAULT_TIMEOUT_MS;
    const ac = new AbortController(); // ends the request on the caller's abort or on the idle timeout
    let stopped = null; // the error that stopped the stream, if we stopped it
    let wake = null;
    const stop = (err) => {
      if (stopped) return;
      stopped = err;
      ac.abort();
      wake?.();
    };
    const onAbort = () => stop(brainError('aborted', 'reply aborted'));
    signal?.addEventListener('abort', onAbort, { once: true });
    let timer = null;
    const arm = () => {
      clearTimeout(timer);
      timer = setTimeout(() => stop(brainError('brain_timeout', 'The Anthropic API took too long to answer.')), timeoutMs);
    };
    const stopPromise = new Promise((resolve) => { wake = resolve; });
    let it = null;
    let completed = false;
    try {
      rules ??= fs.readFileSync(rulesPath, 'utf8');
      client ??= await makeClient(env);
      const messages = buildMessages(history, { state, text, frame, profile });
      arm();
      const stream = client.messages.stream(
        { model, max_tokens: 1200, system: rules, output_config: { effort }, messages },
        { signal: ac.signal },
      );
      it = stream[Symbol.asyncIterator]();
      for (;;) {
        // the idle timer and the abort win over a stream that has gone quiet
        const step = await Promise.race([it.next(), stopPromise.then(() => null)]);
        if (stopped) throw stopped;
        if (step.done) { completed = true; return; }
        arm();
        const ev = step.value;
        if (ev.type === 'content_block_delta' && ev.delta?.type === 'text_delta') yield ev.delta.text;
        else if (ev.type === 'message_delta' && ev.delta?.stop_reason === 'refusal') throw brainError('refused', 'Claude declined to answer.');
      }
    } catch (err) {
      if (stopped) throw stopped;
      if (['aborted', 'brain_failed', 'refused'].includes(err.code)) throw err;
      if (signal?.aborted) throw brainError('aborted', 'reply aborted');
      throw brainError('brain_failed', 'The Anthropic API call failed.');
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      if (!completed) {
        if (!ac.signal.aborted) ac.abort(); // a consumer that stops early also ends the request
        Promise.resolve(it?.return?.()).catch(() => {});
      }
    }
  }

  return { reply, close() {} };
}
