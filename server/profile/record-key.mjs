// The key a removed record is remembered by, so that no summary and no upload saves it again
// (store.suppress, summary.mjs). Only its SHA-256 is kept, never the words.
//
// A key is STORED, for as long as the person keeps the record removed. So how it is made is fixed:
// this file has its own normalisation and shares none with the rest of the code (not the fold that
// matches quotes in summary.mjs, which changes when quote matching is tuned). Each way of making a
// key has a version number, the version is stored with every row, and a row is compared with a key
// made by its own version. To change how keys are made: add recordKeyV2 beside V1, point
// RECORD_KEY_VERSION at it, and leave V1 exactly as it is. test/profile-record-key.test.mjs pins
// V1's output for fixed records.
import crypto from 'node:crypto';
import { recordOf } from './schema.mjs';

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

// Version 1 of the text normalisation: Unicode NFKC, lower case, every punctuation mark and symbol
// removed (all the apostrophe-like marks among them: ' ’ ‘ ` ´ ʼ), white space collapsed to one
// space and trimmed. FROZEN: never edit; add a new version instead.
export function normaliseV1(text) {
  return String(text ?? '').normalize('NFKC').toLowerCase().replace(/[\p{P}\p{S}ʹʼ]/gu, '').replace(/\s+/gu, ' ').trim();
}

// Version 1 of the key: the record's type and what identifies it, which is its required values (or,
// for a type that needs one of several, the first of those it has; or, for a type with neither,
// every value by name), each normalised by normaliseV1. The other details never count: the same
// thing said again with more, or fewer, details is the same record. null when it is not a record.
// FROZEN, like normaliseV1.
export function recordKeyV1(type, data) {
  const record = typeof type === 'string' ? recordOf(type) : null;
  if (!record || !isObject(data)) return null;
  const text = (value) => normaliseV1(typeof value === 'string' ? value : JSON.stringify(value ?? ''));
  const names = record.required?.length ? record.required : (record.requiredAny ?? []).filter((name) => text(data[name] ?? '') !== '').slice(0, 1);
  const parts = (names.length ? names : Object.keys(data).sort()).map((name) => [name, text(data[name] ?? '')]);
  return crypto.createHash('sha256').update(JSON.stringify(['v1', type, parts]), 'utf8').digest('hex');
}

const VERSIONS = Object.freeze({ 1: recordKeyV1 });
export const RECORD_KEY_VERSION = 1; // what new marks are written with

// The key of this record as version `version` makes it; null for a version this code does not know.
export function recordKey(type, data, version = RECORD_KEY_VERSION) {
  return Object.hasOwn(VERSIONS, version) ? VERSIONS[version](type, data) : null;
}
