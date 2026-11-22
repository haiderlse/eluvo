// The plain-language terms and privacy notice, as versioned text files beside this one.
// A sign-up records the version the person agreed to; an older version is refused.
import fs from 'node:fs';

export const CONSENT_VERSIONS = Object.freeze({ terms: 'v1', privacy: 'v1' });

const cache = new Map();

// { version, text } for 'terms' or 'privacy'; null for anything else.
export function legalText(kind) {
  if (typeof kind !== 'string' || !Object.hasOwn(CONSENT_VERSIONS, kind)) return null;
  if (!cache.has(kind)) {
    const version = CONSENT_VERSIONS[kind];
    const text = fs.readFileSync(new URL(`./${kind}-${version}.txt`, import.meta.url), 'utf8').trim();
    cache.set(kind, Object.freeze({ version, text }));
  }
  return { ...cache.get(kind) };
}
