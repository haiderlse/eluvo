// Stage 2 brain: the Anthropic API with streaming.

import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { userContent, brainError } from './brain-content.mjs';

const RULES_PATH = fileURLToPath(new URL('../rules.txt', import.meta.url));

async function makeClient(env) {
  if (!env.ANTHROPIC_API_KEY) throw brainError('brain_failed', 'ANTHROPIC_API_KEY is not set');
  const { default: Anthropic } = await import('@anthropic-ai/sdk');
  return new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
}

export function createAnthropicBrain(env, { anthropicClient } = {}) {
  const model = env.ANTHROPIC_MODEL || 'claude-opus-5-5';
  const effort = env.ANTHROPIC_EFFORT || 'low';
  let rules = null;
  let client = anthropicClient || null;

  async function* reply({ state, history = [], text, frame, signal }) {
    if (signal?.aborted) throw brainError('aborted', 'reply aborted');
    try {
      rules ??= fs.readFileSync(RULES_PATH, 'utf8');
      client ??= await makeClient(env);
      const messages = [
        ...history.map((t) => ({ role: t.role, content: t.content })),
        { role: 'user', content: userContent({ state, text, frame }) },
      ];
      const stream = client.messages.stream(
        { model, max_tokens: 1200, system: rules, output_config: { effort }, messages },
        signal ? { signal } : undefined,
      );
      for await (const ev of stream) {
        if (signal?.aborted) throw brainError('aborted', 'reply aborted');
        if (ev.type === 'content_block_delta' && ev.delta?.type === 'text_delta') yield ev.delta.text;
      }
    } catch (err) {
      if (err.code === 'aborted' || err.code === 'brain_failed') throw err;
      if (signal?.aborted) throw brainError('aborted', 'reply aborted');
      throw brainError('brain_failed', 'The Anthropic API call failed.');
    }
  }

  return { reply, close() {} };
}
