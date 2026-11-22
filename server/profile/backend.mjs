// Which Claude answers for which person. The owner's Claude subscription (the claude-code backend)
// may only ever serve the owner. Everyone else is answered through the Anthropic API key, and
// without a key they cannot start a session.
import { normalizeEmail } from '../auth/password.mjs';

const NOT_CONFIGURED = 'Ali is not available for this account yet.';
const NO_AI_CONSENT = 'You turned off AI replies. Turn them back on in Your profile to talk to Ali.';

// The owner is the account whose stored role is 'owner' AND whose email is OWNER_EMAIL. Both must
// hold: the role is only ever given at sign-up with the setup token (auth/routes.mjs), so changing
// the setting to someone's email does not make them the owner, and neither does the role alone.
export function isOwner(user, ownerEmail) {
  const owner = normalizeEmail(ownerEmail);
  return owner !== '' && user?.role === 'owner' && normalizeEmail(user?.email) === owner;
}

const hasApiKey = (env) => Boolean(env?.ANTHROPIC_API_KEY || env?.ANTHROPIC_AUTH_TOKEN);

// { backend, env }: env is a copy with LLM_BACKEND set for this person.
// Throws an error with code 'not_configured' when this person cannot be answered.
export function backendFor(user, env, { ownerEmail } = {}) {
  const backend = isOwner(user, ownerEmail) ? env?.LLM_BACKEND || 'claude-code' : 'anthropic';
  if (backend !== 'claude-code' && !hasApiKey(env)) throw Object.assign(new Error(NOT_CONFIGURED), { code: 'not_configured' });
  return { backend, env: { ...env, LLM_BACKEND: backend } };
}

// null when this person may start a session, or the reason they may not.
export function canTalk(user, store, env, opts) {
  if (store.consentsOf(user.id).ai?.value !== 'Yes') return { code: 'no_ai_consent', message: NO_AI_CONSENT };
  try {
    backendFor(user, env, opts);
  } catch (error) {
    if (error?.code !== 'not_configured') throw error;
    return { code: 'not_configured', message: NOT_CONFIGURED };
  }
  return null;
}
