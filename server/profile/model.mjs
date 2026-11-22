// One model call that must answer with a JSON object of a given shape: the session summary and the
// CV summary use it. On the API it is one Messages call with structured output; on the owner's
// subscription it is one headless Claude Code run. Nothing here logs anything: what goes in and
// what comes out is a person's conversation. Errors carry a code only:
//   bad_output (not the JSON asked for), refused, model_failed, model_timeout, aborted, not_configured.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn as nodeSpawn } from 'node:child_process';
import { childEnv } from '../live/brain-claude-code.mjs';
import { backendFor } from './backend.mjs';

export const PROFILE_MODEL = 'claude-haiku-5-5';
const DEFAULT_TIMEOUT_MS = 90_000;
const MAX_OUTPUT_BYTES = 2_000_000;

const fail = (code) => Object.assign(new Error(code), { code });
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
function parseObject(text) {
  let value;
  try {
    value = JSON.parse(text);
  } catch {
    throw fail('bad_output');
  }
  if (!isObject(value)) throw fail('bad_output');
  return value;
}

// What the API client is made with: the key, or the sign-in token when that is what is set (the
// same two settings profile/backend.mjs accepts, so "this person can be answered" and "a client can
// be made" always agree). With neither, the error is not_configured: the summary waits, uncounted.
export function clientOptions(env) {
  const apiKey = env?.ANTHROPIC_API_KEY || null;
  const authToken = env?.ANTHROPIC_AUTH_TOKEN || null;
  if (!apiKey && !authToken) throw fail('not_configured');
  return { apiKey, authToken, ...(env.ANTHROPIC_BASE_URL ? { baseURL: env.ANTHROPIC_BASE_URL } : {}) };
}
async function makeClient(env) {
  const options = clientOptions(env);
  const { default: Anthropic } = await import('@anthropic-ai/sdk');
  return new Anthropic(options);
}

function apiModel(env, anthropicClient) {
  let client = anthropicClient || null;
  return {
    async json({ system, user, schema, signal }) {
      client ??= await makeClient(env);
      let response;
      try {
        response = await client.messages.create({
          model: env.PROFILE_MODEL || PROFILE_MODEL,
          max_tokens: 4000,
          system,
          messages: [{ role: 'user', content: user }],
          output_config: { effort: 'low', format: { type: 'json_schema', schema } },
        }, { signal, timeout: Number(env.PROFILE_TIMEOUT_MS) || DEFAULT_TIMEOUT_MS });
      } catch {
        throw fail(signal?.aborted ? 'aborted' : 'model_failed');
      }
      if (response?.stop_reason === 'refusal') throw fail('refused');
      const text = (response?.content ?? []).filter((b) => b?.type === 'text').map((b) => b.text).join('');
      return parseObject(text);
    },
  };
}

// The CLI's flags. Never --bare: it turns off the subscription login.
export function profileArgs(env, { systemFile, schema }) {
  const prefix = (env.PROFILE_CLAUDE_ARGS_PREFIX ?? env.CLAUDE_ARGS_PREFIX ?? '').split(/\s+/).filter(Boolean);
  return [
    ...prefix, '-p', '--output-format', 'json', '--tools', '', '--strict-mcp-config', '--setting-sources', '', '--no-session-persistence',
    '--system-prompt-file', systemFile, '--model', env.PROFILE_MODEL || PROFILE_MODEL, '--effort', 'low', '--json-schema', JSON.stringify(schema),
  ];
}

function cliModel(env, spawn) {
  return {
    json({ system, user, schema, signal }) {
      return new Promise((resolve, reject) => {
        if (signal?.aborted) return reject(fail('aborted'));
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'profile-model-'));
        const systemFile = path.join(dir, 'system.txt');
        let done = false;
        let timer = null;
        let child = null;
        const finish = (error, value) => {
          if (done) return;
          done = true;
          clearTimeout(timer);
          signal?.removeEventListener('abort', onAbort);
          if (child && child.exitCode === null && !child.signalCode) child.kill('SIGKILL');
          fs.rmSync(dir, { recursive: true, force: true });
          if (error) reject(error);
          else resolve(value);
        };
        const onAbort = () => finish(fail('aborted'));
        try {
          fs.writeFileSync(systemFile, system, { mode: 0o600 });
          // The subscription login, never an API key: childEnv passes neither keys nor tokens.
          child = spawn(env.PROFILE_CLAUDE_BIN || env.CLAUDE_BIN || 'claude', profileArgs(env, { systemFile, schema }), { cwd: dir, env: childEnv(env), stdio: ['pipe', 'pipe', 'pipe'] });
        } catch {
          return finish(fail('model_failed'));
        }
        signal?.addEventListener('abort', onAbort, { once: true });
        timer = setTimeout(() => finish(fail('model_timeout')), Number(env.PROFILE_TIMEOUT_MS) || DEFAULT_TIMEOUT_MS);
        timer.unref?.();
        let out = '';
        child.stdout.setEncoding('utf8');
        child.stdout.on('data', (chunk) => {
          out += chunk;
          if (out.length > MAX_OUTPUT_BYTES) finish(fail('bad_output'));
        });
        child.stderr.on('data', () => {});
        child.stdin.on('error', () => {});
        child.on('error', () => finish(fail('model_failed')));
        child.on('close', () => {
          if (done) return;
          try {
            const result = parseObject(out.trim());
            if (result.is_error) throw fail('model_failed');
            if (isObject(result.structured_output)) return finish(null, result.structured_output);
            if (typeof result.result !== 'string') throw fail('bad_output');
            return finish(null, parseObject(result.result));
          } catch (error) {
            return finish(error?.code ? error : fail('bad_output'));
          }
        });
        child.stdin.end(user);
        return undefined;
      });
    },
  };
}

// backend: 'anthropic' or 'claude-code', as profile/backend.mjs chose it for this person.
export function createProfileModel(env, { backend = env?.LLM_BACKEND, spawn = nodeSpawn, anthropicClient } = {}) {
  if (backend === 'anthropic') return apiModel(env, anthropicClient);
  if (backend === 'claude-code') return cliModel(env, spawn);
  throw fail('model_failed');
}

// The model for one person's summaries, by the same rule as their replies (profile/backend.mjs): the
// owner's subscription is for the owner only; everyone else goes through the API key. With no key
// for them this throws an error with the code not_configured, and their summary waits.
export function modelForUser(user, env, { ownerEmail, spawn, anthropicClient } = {}) {
  const chosen = backendFor(user, env, { ownerEmail });
  return createProfileModel(chosen.env, { backend: chosen.backend, spawn, anthropicClient });
}
