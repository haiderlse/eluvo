// Brain factory. A brain turns one user turn (text, optional JPEG frame, story state)
// into a stream of reply text deltas.
//
//   const brain = createBrain(env, opts);
//   for await (const delta of brain.reply({ state, history, text, frame, signal })) ...
//   brain.close();
//
// Rejections carry err.code: 'brain_failed', 'brain_timeout' or 'aborted'.

import { createClaudeCodeBrain } from './brain-claude-code.mjs';
import { createAnthropicBrain } from './brain-anthropic.mjs';

export { userContent } from './brain-content.mjs';

export function createBrain(env, opts = {}) {
  const backend = env.LLM_BACKEND || 'claude-code';
  if (backend === 'claude-code') return createClaudeCodeBrain(env, opts);
  if (backend === 'anthropic') return createAnthropicBrain(env, opts);
  throw new Error(`Unknown LLM_BACKEND "${backend}" (use claude-code or anthropic)`);
}
