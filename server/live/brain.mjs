// Brain factory. A brain turns one user turn (text, optional JPEG frame, story state)
// into a stream of reply text deltas.
//
//   const brain = createBrain(env, opts);
//   for await (const delta of brain.reply({ state, history, text, frame, signal })) ...
//   brain.close();
//
// Rejections carry err.code: 'brain_failed', 'brain_timeout' or 'aborted'.
// opts.persona ('ali' or 'kim') and opts.mode ('quest' or 'free') pick the rules: server/rules-<persona>-<mode>.txt,
// built from the page by tools/build-site.mjs. The default is Ali in C-Quest.
// opts.profile: the signed-in person's PROFILE: line; both brains put it before every message they send.

import { fileURLToPath } from 'node:url';
import { createClaudeCodeBrain } from './brain-claude-code.mjs';
import { createAnthropicBrain } from './brain-anthropic.mjs';

export { userContent } from './brain-content.mjs';

// The guides a call can have, and the two kinds of call. A persona's avatar must also be on the avatar service.
export const PERSONAS = Object.freeze({ ali: Object.freeze({ name: 'Ali' }), kim: Object.freeze({ name: 'Kim' }) });
export const MODES = Object.freeze(['quest', 'free']);
export const isPersona = (p) => typeof p === 'string' && Object.hasOwn(PERSONAS, p);
export const isMode = (m) => MODES.includes(m);

export function rulesPath(persona, mode) {
  if (!isPersona(persona) || !isMode(mode)) throw new Error(`No rules for persona "${persona}" in mode "${mode}"`);
  return fileURLToPath(new URL(`../rules-${persona}-${mode}.txt`, import.meta.url));
}

export function createBrain(env, { persona = 'ali', mode = 'quest', ...opts } = {}) {
  const backend = env.LLM_BACKEND || 'claude-code';
  const own = { ...opts, rulesPath: rulesPath(persona, mode), name: PERSONAS[persona].name };
  if (backend === 'claude-code') return createClaudeCodeBrain(env, own);
  if (backend === 'anthropic') return createAnthropicBrain(env, own);
  throw new Error(`Unknown LLM_BACKEND "${backend}" (use claude-code or anthropic)`);
}
