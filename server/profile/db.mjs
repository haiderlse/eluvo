// Open the SQLite file that holds accounts and profiles, and bring it up to the latest migration.
// Uses Node's built-in node:sqlite (Node 22.13 or newer), so there is nothing to install.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const MIGRATIONS_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'migrations');

// node:sqlite prints an ExperimentalWarning the first time it loads. Drop that one warning, and
// only that one, so the server's and the tests' output stay clean.
function loadSqlite() {
  const original = process.emitWarning;
  process.emitWarning = function emitWarning(warning, ...rest) {
    const text = typeof warning === 'string' ? warning : String(warning?.message ?? '');
    const type = typeof rest[0] === 'string' ? rest[0] : rest[0]?.type ?? warning?.name;
    if (type === 'ExperimentalWarning' && /sqlite/i.test(text)) return undefined;
    return original.call(process, warning, ...rest);
  };
  try {
    return createRequire(import.meta.url)('node:sqlite');
  } finally {
    process.emitWarning = original;
  }
}

const { DatabaseSync } = loadSqlite();

function migrationFiles() {
  return fs
    .readdirSync(MIGRATIONS_DIR)
    .map((name) => ({ name, match: /^(\d{3})-[\w-]+\.sql$/.exec(name) }))
    .filter((f) => f.match)
    .map((f) => ({ version: Number(f.match[1]), file: path.join(MIGRATIONS_DIR, f.name) }))
    .sort((a, b) => a.version - b.version);
}

function migrate(db) {
  db.exec('CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL)');
  const applied = new Set(db.prepare('SELECT version FROM schema_migrations').all().map((r) => r.version));
  for (const { version, file } of migrationFiles()) {
    if (applied.has(version)) continue;
    db.exec('BEGIN IMMEDIATE');
    try {
      db.exec(fs.readFileSync(file, 'utf8'));
      db.prepare('INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)').run(version, new Date().toISOString());
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }
}

// file: a path, or ':memory:' for tests. The folder is made private (0700) and the file 0600.
// busyTimeoutMs: how long a write waits for another writer before it fails as busy. The wait blocks
// the whole server, so the connection that saves live calls is opened with a short one.
// autoCheckpoint: false stops this connection from ever folding the write-ahead log back into the
// file on its own (a checkpoint can take a while, and must never happen inside a live call's write);
// another connection does it on a timer (checkpoint below).
export function openDb(file, { busyTimeoutMs = 2000, autoCheckpoint = true } = {}) {
  if (!Number.isInteger(busyTimeoutMs) || busyTimeoutMs < 0 || busyTimeoutMs > 60_000) throw new Error('busyTimeoutMs must be a whole number of milliseconds');
  if (file !== ':memory:') {
    const dir = path.dirname(file);
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    fs.chmodSync(dir, 0o700); // a folder that was already there keeps its old mode otherwise
    fs.closeSync(fs.openSync(file, 'a', 0o600));
    fs.chmodSync(file, 0o600);
  }
  const db = new DatabaseSync(file);
  try {
    db.exec('PRAGMA foreign_keys = ON');
    db.exec('PRAGMA journal_mode = WAL');
    // With the write-ahead log, NORMAL keeps the file whole through a crash or a power cut; only the
    // last moments' writes can be lost in a power cut. FULL would sync the disk on every saved turn.
    db.exec('PRAGMA synchronous = NORMAL');
    db.exec(`PRAGMA busy_timeout = ${busyTimeoutMs}`);
    if (!autoCheckpoint) db.exec('PRAGMA wal_autocheckpoint = 0');
    db.exec('PRAGMA secure_delete = ON'); // a deleted row (a turn, a profile value, an account) is overwritten, not just unlinked
    migrate(db);
  } catch (error) {
    db.close();
    throw error;
  }
  return db;
}

// Folds the write-ahead log back into the database file, as far as it can without waiting for
// anyone (PASSIVE). { busy, log, checkpointed }: pages in the log, and how many were folded back.
export function checkpoint(db) {
  const row = db.prepare('PRAGMA wal_checkpoint(PASSIVE)').get();
  return { busy: row?.busy ?? 0, log: row?.log ?? 0, checkpointed: row?.checkpointed ?? 0 };
}
