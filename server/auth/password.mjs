// Emails and passwords. Hashing is Node's own scrypt; a password or its hash is never logged.
import crypto from 'node:crypto';
import fs from 'node:fs';
import { promisify } from 'node:util';
import { createWorkGate } from './limits.mjs';

const scrypt = promisify(crypto.scrypt);
// One scrypt takes about 32 MB and a tenth of a second of a core. Every hash and every check in this
// process goes through this gate: four at a time, 32 waiting, and after that an error with code 'busy'.
const work = createWorkGate({ max: 4, queue: 32 });

const MIN_PASSWORD = 10;
const MAX_PASSWORD = 200;
const EMAIL_MAX = 254;
const N = 32768;
const R = 8;
const P = 1;
const SALT_BYTES = 16;
const KEY_BYTES = 64;
const MAXMEM = 64 * 1024 * 1024;
// Checked when no account matches, so a wrong email costs the same time as a wrong password.
const DUMMY_HASH = `scrypt$${N}$${R}$${P}$${Buffer.alloc(SALT_BYTES, 7).toString('base64')}$${Buffer.alloc(KEY_BYTES).toString('base64')}`;

export function normalizeEmail(s) {
  return typeof s === 'string' ? s.trim().toLowerCase() : '';
}

// One @, something before it, and a dot inside the part after it.
export function emailOk(s) {
  if (typeof s !== 'string' || s.length > EMAIL_MAX) return false;
  return /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(s);
}

let commonPasswords = null;
function common() {
  if (!commonPasswords) {
    const text = fs.readFileSync(new URL('./common-passwords.txt', import.meta.url), 'utf8');
    commonPasswords = new Set(text.split('\n').map((line) => line.trim().toLowerCase()).filter(Boolean));
  }
  return commonPasswords;
}

// null, or 'too_short' | 'too_long' | 'too_common' | 'same_as_email'.
export function passwordProblem(pw, email) {
  if (typeof pw !== 'string') return 'too_short';
  if (pw.length > MAX_PASSWORD * 2) return 'too_long'; // far too long: refuse before reading it
  const length = [...pw].length;
  if (length > MAX_PASSWORD) return 'too_long';
  if (length < MIN_PASSWORD || pw.trim() === '') return 'too_short'; // only spaces is no password
  const lower = pw.toLowerCase();
  if (common().has(lower)) return 'too_common';
  const address = normalizeEmail(email);
  if (address && (lower.trim() === address || lower.trim() === address.split('@')[0])) return 'same_as_email';
  return null;
}

export async function hashPassword(pw) {
  const salt = crypto.randomBytes(SALT_BYTES);
  const key = await work.run(() => scrypt(pw, salt, KEY_BYTES, { N, r: R, p: P, maxmem: MAXMEM }));
  return `scrypt$${N}$${R}$${P}$${salt.toString('base64')}$${key.toString('base64')}`;
}

// The parts of a stored hash, or null when it is not one of ours (or asks for absurd work).
function parseHash(stored) {
  if (typeof stored !== 'string') return null;
  const parts = stored.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return null;
  const [n, r, p] = parts.slice(1, 4).map(Number);
  const salt = Buffer.from(parts[4], 'base64');
  const key = Buffer.from(parts[5], 'base64');
  const sane = Number.isInteger(n) && n >= 2 && n <= 2 ** 17 && (n & (n - 1)) === 0 && Number.isInteger(r) && r >= 1 && r <= 16 && Number.isInteger(p) && p >= 1 && p <= 4;
  if (!sane || salt.length < 8 || key.length < 32 || 128 * n * r > MAXMEM) return null;
  return { n, r, p, salt, key };
}

// kdf: the key derivation, scrypt unless a test hands in one that counts its calls.
export async function verifyPassword(pw, stored, { kdf = scrypt } = {}) {
  const real = parseHash(stored);
  const target = real ?? parseHash(DUMMY_HASH);
  const attempt = typeof pw === 'string' ? pw : '';
  const key = await work.run(() => kdf(attempt, target.salt, target.key.length, { N: target.n, r: target.r, p: target.p, maxmem: MAXMEM }));
  const same = crypto.timingSafeEqual(key, target.key);
  return Boolean(real) && typeof pw === 'string' && same;
}
