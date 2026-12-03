// Every query against the accounts and profiles database, in one place (a repository).
// All SQL is parameterised. Times are ISO strings. Field values, record data and story or session
// state are JSON text in the database and plain objects here. Nothing in this file logs anything.
import crypto from 'node:crypto';

const SUMMARY_STATUSES = new Set(['pending', 'done', 'failed']);
const MAX_SUMMARY_ATTEMPTS = 3;
// Wrong passwords: this many inside the window lock the account for the lock time.
const LOGIN_MAX_FAILS = 5;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_LOCK_MS = 15 * 60 * 1000;

const AsyncFunction = (async () => {}).constructor;
const noUser = () => new Error('no_user');
const isConstraint = (error, kind) => error?.code === 'ERR_SQLITE_ERROR' && String(error.message).includes(`${kind} constraint failed`);
const json = (value) => JSON.stringify(value ?? null);
const parse = (text) => (text === null || text === undefined ? null : JSON.parse(text));

const toUser = (r) => r && { id: r.id, email: r.email, role: r.role, stage: r.stage, createdAt: r.created_at, lastActiveAt: r.last_active_at };
const toRecord = (r) => ({ id: r.id, type: r.type, data: parse(r.data), source: r.source, sessionId: r.session_id, updatedAt: r.updated_at });
const toStory = (r) => ({ id: r.id, kind: r.kind, state: parse(r.state) ?? {}, startedAt: r.started_at });
const toSession = (r) => r && {
  id: r.id, userId: r.user_id, storyId: r.story_id, mode: r.mode, channel: r.channel, persona: r.persona, state: parse(r.state),
  startedAt: r.started_at, endedAt: r.ended_at, endReason: r.end_reason, summaryStatus: r.summary_status, attempts: r.attempts, lastError: r.last_error,
};
const toTurn = (r) => ({ index: r.idx, role: r.role, text: r.text, typed: r.typed === 1, createdAt: r.created_at });
const toFile = (r) => r && { id: r.id, userId: r.user_id, kind: r.kind, name: r.name, mime: r.mime, size: r.size, path: r.path, createdAt: r.created_at };

export function createStore(db, { now = Date.now, uuid = crypto.randomUUID } = {}) {
  const statements = new Map();
  const sql = (text) => {
    if (!statements.has(text)) statements.set(text, db.prepare(text));
    return statements.get(text);
  };
  const iso = () => new Date(now()).toISOString();

  // A write that points at a user (or their session or story) that is gone fails the foreign key.
  // Callers get one plain error for that, whatever the table.
  const write = (fn) => {
    try {
      return fn();
    } catch (error) {
      if (isConstraint(error, 'FOREIGN KEY')) throw noUser();
      throw error;
    }
  };
  const mustChange = (result) => {
    if (result.changes === 0) throw noUser();
  };

  // Everything inside fn is saved together or not at all. Calls may nest. fn must be synchronous:
  // a promise would settle after the COMMIT, outside the transaction it was meant to be part of.
  // An async function is refused before anything begins: it is never called, so nothing of it can
  // run late. An ordinary function that hands back a promise is caught after it returns.
  let depth = 0;
  function transaction(fn) {
    if (fn instanceof AsyncFunction) throw new Error('transaction must be synchronous');
    const outer = depth === 0;
    const name = `sp_${depth}`;
    db.exec(outer ? 'BEGIN IMMEDIATE' : `SAVEPOINT ${name}`);
    depth += 1;
    let result;
    try {
      result = fn();
      if (typeof result?.then === 'function') {
        Promise.resolve(result).catch(() => {}); // its own failure has nowhere to go
        throw new Error('transaction must be synchronous');
      }
    } catch (error) {
      depth -= 1;
      if (!outer) db.exec(`ROLLBACK TO ${name}; RELEASE ${name}`);
      else if (db.isTransaction) db.exec('ROLLBACK');
      throw error;
    }
    depth -= 1;
    if (!outer) {
      db.exec(`RELEASE ${name}`);
      return result;
    }
    try {
      db.exec('COMMIT');
    } catch (error) {
      // A COMMIT can fail (a deferred check, a full disk). Undo it, so the next transaction starts clean.
      try {
        if (db.isTransaction) db.exec('ROLLBACK');
      } catch {
        // the original error is the one to report
      }
      depth = 0;
      throw error;
    }
    return result;
  }

  // ---------- Users ----------

  // linkedinSubHash: the SHA-256 of LinkedIn's id for the person, for an account made through LinkedIn.
  // An email, or a LinkedIn id, that another account already has: email_taken.
  function createUser({ email, passwordHash = null, role, linkedinSubHash = null }) {
    const id = uuid();
    const at = iso();
    try {
      sql('INSERT INTO users (id, email, password_hash, role, stage, created_at, last_active_at, linkedin_sub_hash) VALUES (?, ?, ?, ?, 1, ?, ?, ?)').run(id, email, passwordHash, role, at, at, linkedinSubHash);
    } catch (error) {
      if (isConstraint(error, 'UNIQUE')) throw new Error('email_taken');
      throw error;
    }
    return userById(id);
  }
  // ---------- Sign in with LinkedIn: the account is found by the hash of LinkedIn's id, never by email ----------

  function userByLinkedinSub(hash) {
    if (typeof hash !== 'string' || hash === '') return null;
    return toUser(sql('SELECT * FROM users WHERE linkedin_sub_hash = ?').get(hash)) ?? null;
  }
  function linkedinConnected(id) {
    return (sql('SELECT linkedin_sub_hash FROM users WHERE id = ?').get(id)?.linkedin_sub_hash ?? null) !== null;
  }
  // Throws sub_taken when another account already holds this LinkedIn id.
  function setLinkedinSub(id, hash) {
    try {
      mustChange(sql('UPDATE users SET linkedin_sub_hash = ? WHERE id = ?').run(hash, id));
    } catch (error) {
      if (isConstraint(error, 'UNIQUE')) throw new Error('sub_taken');
      throw error;
    }
  }
  function clearLinkedinSub(id) {
    sql('UPDATE users SET linkedin_sub_hash = NULL WHERE id = ?').run(id);
  }
  function userById(id) {
    return toUser(sql('SELECT * FROM users WHERE id = ?').get(id)) ?? null;
  }
  function userByEmail(email) {
    return toUser(sql('SELECT * FROM users WHERE email = ?').get(email)) ?? null;
  }
  function passwordHashOf(id) {
    return sql('SELECT password_hash FROM users WHERE id = ?').get(id)?.password_hash ?? null;
  }
  function setPassword(id, hash) {
    mustChange(sql('UPDATE users SET password_hash = ? WHERE id = ?').run(hash, id));
  }
  function touchUser(id) {
    mustChange(sql('UPDATE users SET last_active_at = ? WHERE id = ?').run(iso(), id));
  }
  function setStage(id, n) {
    mustChange(sql('UPDATE users SET stage = ? WHERE id = ?').run(n, id));
  }
  // ---------- Wrong passwords (per account; an email with no account keeps no state at all) ----------

  // The time (ISO) this account's lock ends, or null when it is not locked at `at` (milliseconds).
  function loginLock(userId, at) {
    const until = sql('SELECT locked_until FROM users WHERE id = ?').get(userId)?.locked_until ?? null;
    return until !== null && Date.parse(until) > at ? until : null;
  }
  // Counts one wrong password. Returns the time the lock ends when the account is, or has just
  // become, locked; otherwise null. A failure during a lock changes nothing.
  function recordLoginFailure(userId, at) {
    return transaction(() => {
      const row = sql('SELECT failed_count, first_failed_at, locked_until FROM users WHERE id = ?').get(userId);
      if (!row) return null;
      if (row.locked_until !== null && Date.parse(row.locked_until) > at) return row.locked_until;
      const inWindow = row.first_failed_at !== null && at - Date.parse(row.first_failed_at) < LOGIN_WINDOW_MS;
      const count = inWindow ? row.failed_count + 1 : 1;
      if (count < LOGIN_MAX_FAILS) {
        sql('UPDATE users SET failed_count = ?, first_failed_at = ?, locked_until = NULL WHERE id = ?').run(count, inWindow ? row.first_failed_at : new Date(at).toISOString(), userId);
        return null;
      }
      const until = new Date(at + LOGIN_LOCK_MS).toISOString();
      sql('UPDATE users SET failed_count = 0, first_failed_at = NULL, locked_until = ? WHERE id = ?').run(until, userId);
      return until;
    });
  }
  function clearLoginFailures(userId) {
    sql('UPDATE users SET failed_count = 0, first_failed_at = NULL, locked_until = NULL WHERE id = ?').run(userId);
  }

  function ownerExists() {
    return Boolean(sql("SELECT 1 AS yes FROM users WHERE role = 'owner' LIMIT 1").get());
  }
  // How many accounts were made at or after this time (ISO).
  function usersCreatedSince(since) {
    return sql('SELECT COUNT(*) AS n FROM users WHERE created_at >= ?').get(since).n;
  }
  function listUsers() {
    return sql('SELECT * FROM users ORDER BY created_at, rowid').all().map(toUser);
  }
  // One page of the accounts, oldest first, for the owner's list. Never the whole table.
  function usersPage({ limit, offset = 0 }) {
    return sql('SELECT * FROM users ORDER BY created_at, rowid LIMIT ? OFFSET ?').all(limit, offset).map(toUser);
  }
  function countUsers() {
    return sql('SELECT COUNT(*) AS n FROM users').get().n;
  }

  // ---------- Consents ----------

  // textSha256: the SHA-256 (hex) of the exact notice text that was being served when they agreed.
  function setConsent(userId, { kind, value, version = null, detail = null, textSha256 = null }) {
    write(() => sql('INSERT INTO consents (user_id, kind, value, version, detail, text_sha256, at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(userId, kind, value, version, detail === null ? null : json(detail), textSha256, iso()));
  }
  const toConsent = (r) => ({ value: r.value, version: r.version, at: r.at, detail: parse(r.detail), textSha256: r.text_sha256 ?? null });
  function consentsOf(userId) {
    const latest = {};
    for (const r of sql('SELECT * FROM consents WHERE user_id = ? ORDER BY id').all(userId)) latest[r.kind] = toConsent(r);
    return latest;
  }
  function consentHistory(userId) {
    return sql('SELECT * FROM consents WHERE user_id = ? ORDER BY id').all(userId).map((r) => ({ kind: r.kind, ...toConsent(r) }));
  }

  // ---------- Profile fields ----------

  function getFields(userId) {
    const out = {};
    for (const r of sql('SELECT * FROM profile_fields WHERE user_id = ? ORDER BY rowid').all(userId)) {
      out[r.field] = { value: parse(r.value), source: r.source, sessionId: r.session_id, updatedAt: r.updated_at };
    }
    return out;
  }
  // fileId: the uploaded file the value was read from (source 'upload').
  function setField(userId, name, value, { source, sessionId = null, fileId = null }) {
    write(() => sql(
      `INSERT INTO profile_fields (user_id, field, value, source, session_id, file_id, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (user_id, field) DO UPDATE SET value = excluded.value, source = excluded.source, session_id = excluded.session_id, file_id = excluded.file_id, updated_at = excluded.updated_at`,
    ).run(userId, name, json(value), source, sessionId, fileId, iso()));
  }
  // What was read from one uploaded file: how much there is, and removing it. Only values and records
  // still marked as coming from that file (a later edit by the person makes them the person's own).
  function valuesFromFile(userId, fileId) {
    return {
      fields: sql("SELECT COUNT(*) AS n FROM profile_fields WHERE user_id = ? AND source = 'upload' AND file_id = ?").get(userId, fileId).n,
      records: sql("SELECT COUNT(*) AS n FROM profile_records WHERE user_id = ? AND source = 'upload' AND file_id = ?").get(userId, fileId).n,
    };
  }
  function removeValuesFromFile(userId, fileId) {
    return transaction(() => ({
      fields: Number(sql("DELETE FROM profile_fields WHERE user_id = ? AND source = 'upload' AND file_id = ?").run(userId, fileId).changes),
      records: Number(sql("DELETE FROM profile_records WHERE user_id = ? AND source = 'upload' AND file_id = ?").run(userId, fileId).changes),
    }));
  }
  function clearField(userId, name) {
    sql('DELETE FROM profile_fields WHERE user_id = ? AND field = ?').run(userId, name);
  }

  // ---------- Profile records ----------

  function addRecord(userId, type, data, { source, sessionId = null, fileId = null }) {
    const id = uuid();
    const at = iso();
    write(() => sql('INSERT INTO profile_records (id, user_id, type, data, source, session_id, file_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').run(id, userId, type, json(data), source, sessionId, fileId, at, at));
    return id;
  }
  // Replaces the record's data. False when this person has no such record.
  // The file a record was read from stays only while its source is still 'upload' with that file.
  function updateRecord(userId, id, data, { source, sessionId, fileId = null }) {
    const result = sessionId === undefined
      ? sql('UPDATE profile_records SET data = ?, source = ?, file_id = ?, updated_at = ? WHERE id = ? AND user_id = ?').run(json(data), source, fileId, iso(), id, userId)
      : sql('UPDATE profile_records SET data = ?, source = ?, session_id = ?, file_id = ?, updated_at = ? WHERE id = ? AND user_id = ?').run(json(data), source, sessionId, fileId, iso(), id, userId);
    return result.changes > 0;
  }
  function deleteRecord(userId, id) {
    return sql('DELETE FROM profile_records WHERE id = ? AND user_id = ?').run(id, userId).changes > 0;
  }
  // Any person's record by its id alone: only for the owner's routes, which check who is asking first.
  function recordById(id) {
    const r = sql('SELECT * FROM profile_records WHERE id = ?').get(id);
    return r ? { ...toRecord(r), userId: r.user_id } : null;
  }
  function recordsPage(userId, { limit, offset = 0 }) {
    return sql('SELECT * FROM profile_records WHERE user_id = ? ORDER BY created_at, rowid LIMIT ? OFFSET ?').all(userId, limit, offset).map(toRecord);
  }
  function countRecords(userId) {
    return sql('SELECT COUNT(*) AS n FROM profile_records WHERE user_id = ?').get(userId).n;
  }
  // How many support flags of this person are still open.
  function openFlagsOf(userId) {
    return sql("SELECT COUNT(*) AS n FROM profile_records WHERE user_id = ? AND type = 'support_flags' AND json_extract(data, '$.status') = 'open'").get(userId).n;
  }
  function recordsOf(userId, type) {
    const rows = type === undefined
      ? sql('SELECT * FROM profile_records WHERE user_id = ? ORDER BY created_at, rowid').all(userId)
      : sql('SELECT * FROM profile_records WHERE user_id = ? AND type = ? ORDER BY created_at, rowid').all(userId, type);
    return rows.map(toRecord);
  }

  // ---------- What the person cleared: a summary or an upload never fills it in again ----------

  // kind: 'field' (name: the field) or 'record' (name: the record type; key: a hash of what
  // identified it, and keyVersion: which version of record-key.mjs made that hash). Marking the
  // same thing twice keeps one row.
  function suppress(userId, kind, name, key = '', keyVersion = 0) {
    write(() => sql(
      `INSERT INTO suppressed (user_id, kind, name, key, at, key_version) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT (user_id, kind, name, key) DO UPDATE SET at = excluded.at, key_version = excluded.key_version`,
    ).run(userId, kind, name, key, iso(), keyVersion));
  }
  // The person set it again: the mark goes. With no key, every mark of that kind and name; with a
  // key, the mark with that key made by that version.
  function unsuppress(userId, kind, name, key, keyVersion = 0) {
    if (key === undefined) sql('DELETE FROM suppressed WHERE user_id = ? AND kind = ? AND name = ?').run(userId, kind, name);
    else sql('DELETE FROM suppressed WHERE user_id = ? AND kind = ? AND name = ? AND key = ? AND key_version = ?').run(userId, kind, name, key, keyVersion);
  }
  // { fields: Set of names, records: [{ name (the record type), key, version }] }
  function suppressedOf(userId) {
    const out = { fields: new Set(), records: [] };
    for (const r of sql('SELECT kind, name, key, key_version FROM suppressed WHERE user_id = ?').all(userId)) {
      if (r.kind === 'field') out.fields.add(r.name);
      else out.records.push({ name: r.name, key: r.key, version: r.key_version });
    }
    return out;
  }
  // The versions of the record key this person's marks of one record type were made with.
  function suppressedVersions(userId, name) {
    return sql("SELECT DISTINCT key_version AS v FROM suppressed WHERE user_id = ? AND kind = 'record' AND name = ?").all(userId, name).map((r) => r.v);
  }

  // ---------- Stories ----------

  // The person's open story of this kind; one is opened when there is none.
  function currentStory(userId, kind) {
    const open = sql('SELECT * FROM stories WHERE user_id = ? AND kind = ? AND closed_at IS NULL ORDER BY rowid DESC LIMIT 1').get(userId, kind);
    if (open) return toStory(open);
    const id = uuid();
    write(() => sql("INSERT INTO stories (id, user_id, kind, state, started_at) VALUES (?, ?, ?, '{}', ?)").run(id, userId, kind, iso()));
    return toStory(sql('SELECT * FROM stories WHERE id = ?').get(id));
  }
  function saveStoryState(storyId, state) {
    mustChange(sql('UPDATE stories SET state = ? WHERE id = ?').run(json(state ?? {}), storyId));
  }
  // When a story saved in a browser was brought into the account, or null. Set once (story-routes.mjs).
  function importedAt(userId) {
    return sql('SELECT imported_at FROM users WHERE id = ?').get(userId)?.imported_at ?? null;
  }
  function markImported(userId) {
    mustChange(sql('UPDATE users SET imported_at = ? WHERE id = ? AND imported_at IS NULL').run(iso(), userId));
  }
  function closeStory(userId, kind) {
    sql('UPDATE stories SET closed_at = ? WHERE user_id = ? AND kind = ? AND closed_at IS NULL').run(iso(), userId, kind);
  }

  // ---------- Sessions and turns ----------

  // A session may only join a story of the same person.
  function openSession({ userId, mode, channel, persona = null, storyId = null }) {
    const id = uuid();
    if (storyId !== null) {
      const story = sql('SELECT user_id FROM stories WHERE id = ?').get(storyId);
      if (!story) throw noUser();
      if (story.user_id !== userId) throw new Error('not_owner');
    }
    write(() => sql('INSERT INTO sessions (id, user_id, story_id, mode, channel, persona, started_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(id, userId, storyId, mode, channel, persona, iso()));
    return id;
  }
  function endSession(id, reason) {
    sql('UPDATE sessions SET ended_at = ?, end_reason = ? WHERE id = ? AND ended_at IS NULL').run(iso(), reason, id);
  }
  function setSessionState(id, state) {
    mustChange(sql('UPDATE sessions SET state = ? WHERE id = ?').run(json(state), id));
  }
  // typed: the person typed or tapped the line (no microphone had a part in it).
  function addTurn(sessionId, role, text, { typed = false } = {}) {
    return transaction(() => {
      const session = sql('SELECT user_id FROM sessions WHERE id = ?').get(sessionId);
      if (!session) throw noUser();
      const index = sql('SELECT COALESCE(MAX(idx), -1) + 1 AS next FROM turns WHERE session_id = ?').get(sessionId).next;
      write(() => sql('INSERT INTO turns (session_id, idx, user_id, role, text, typed, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(sessionId, index, session.user_id, role, text, typed === true ? 1 : 0, iso()));
      return index;
    });
  }
  // The words of one turn, replaced (a live call's merged turn takes the place of the line it joins).
  function replaceTurn(sessionId, index, role, text) {
    mustChange(sql('UPDATE turns SET text = ? WHERE session_id = ? AND idx = ? AND role = ?').run(text, sessionId, index, role));
  }
  // When a session last had a turn (an ISO time), or null when it has none.
  function lastTurnAt(sessionId) {
    return sql('SELECT MAX(created_at) AS at FROM turns WHERE session_id = ?').get(sessionId).at ?? null;
  }
  function turnsOf(sessionId) {
    return sql('SELECT * FROM turns WHERE session_id = ? ORDER BY idx').all(sessionId).map(toTurn);
  }
  // The latest turns of one story, across its own person's sessions, oldest first.
  function storyTurns(storyId, limit = 24) {
    return sql(
      `SELECT t.role, t.text FROM turns t
         JOIN sessions s ON s.id = t.session_id
         JOIN stories st ON st.id = s.story_id AND st.user_id = s.user_id
       WHERE s.story_id = ? ORDER BY t.rowid DESC LIMIT ?`,
    ).all(storyId, limit).reverse().map((r) => ({ role: r.role, content: r.text }));
  }
  function sessionById(id) {
    return toSession(sql('SELECT * FROM sessions WHERE id = ?').get(id)) ?? null;
  }
  function sessionsOf(userId) {
    return sql('SELECT * FROM sessions WHERE user_id = ? ORDER BY started_at, rowid').all(userId).map(toSession);
  }
  // One page of a person's sessions, newest first; and of a session's turns, in order.
  function sessionsPage(userId, { limit, offset = 0 }) {
    return sql('SELECT * FROM sessions WHERE user_id = ? ORDER BY started_at DESC, rowid DESC LIMIT ? OFFSET ?').all(userId, limit, offset).map(toSession);
  }
  // Whether the person has any session in this mode, open or ended, with or without turns.
  function hasSession(userId, mode) {
    return sql('SELECT 1 AS n FROM sessions WHERE user_id = ? AND mode = ? LIMIT 1').get(userId, mode) !== undefined;
  }
  function countSessions(userId) {
    return sql('SELECT COUNT(*) AS n FROM sessions WHERE user_id = ?').get(userId).n;
  }
  function turnsPage(sessionId, { limit, offset = 0 }) {
    return sql('SELECT * FROM turns WHERE session_id = ? ORDER BY idx LIMIT ? OFFSET ?').all(sessionId, limit, offset).map(toTurn);
  }
  function countTurns(sessionId) {
    return sql('SELECT COUNT(*) AS n FROM turns WHERE session_id = ?').get(sessionId).n;
  }
  function openSessions({ channel } = {}) {
    const rows = channel === undefined
      ? sql('SELECT * FROM sessions WHERE ended_at IS NULL ORDER BY started_at, rowid').all()
      : sql('SELECT * FROM sessions WHERE ended_at IS NULL AND channel = ? ORDER BY started_at, rowid').all(channel);
    return rows.map(toSession);
  }
  // Ended sessions still waiting for a summary, with a try left: never tried, failed fewer than
  // three times, or begun fewer than three times (a try is counted before the model is asked, so one
  // that takes the server down with it every time is still bounded).
  function summaryQueue() {
    return sql(
      `SELECT id FROM sessions WHERE ended_at IS NOT NULL AND summary_status IN ('pending', 'failed') AND attempts < ?
       ORDER BY ended_at, rowid`,
    ).all(MAX_SUMMARY_ATTEMPTS).map((r) => r.id);
  }
  // Ended sessions whose every try was used up while they were still pending: each one stopped with the server.
  function summaryStranded() {
    return sql("SELECT id FROM sessions WHERE ended_at IS NOT NULL AND summary_status = 'pending' AND attempts >= ? ORDER BY ended_at, rowid").all(MAX_SUMMARY_ATTEMPTS).map((r) => r.id);
  }
  // The same, for one person: what is tried when they next start a session.
  function summaryQueueOf(userId) {
    return sql(
      `SELECT id FROM sessions WHERE user_id = ? AND ended_at IS NOT NULL AND summary_status IN ('pending', 'failed') AND attempts < ?
       ORDER BY ended_at, rowid`,
    ).all(userId, MAX_SUMMARY_ATTEMPTS).map((r) => r.id);
  }
  // One try at a summary begins: counted now, before the model is asked.
  function beginSummary(id) {
    sql('UPDATE sessions SET attempts = attempts + 1 WHERE id = ?').run(id);
  }
  // `error` is a short code, never content. `attempts` sets the count (0: the owner's "run again").
  // counted: this try was already counted by beginSummary, so a failure does not count it again.
  function markSummary(id, status, { error = null, attempts, counted = false } = {}) {
    if (!SUMMARY_STATUSES.has(status)) throw new Error('bad_summary_status');
    if (status === 'failed') {
      sql(`UPDATE sessions SET summary_status = 'failed', attempts = attempts + ${counted ? 0 : 1}, last_error = ? WHERE id = ?`).run(error, id);
    } else {
      sql('UPDATE sessions SET summary_status = ?, last_error = NULL WHERE id = ?').run(status, id);
    }
    if (attempts !== undefined) sql('UPDATE sessions SET attempts = ? WHERE id = ?').run(attempts, id);
  }

  // ---------- Sign-in and reset tokens (hashes only) ----------

  function addToken({ userId, hash, kind, expiresAt }) {
    write(() => sql('INSERT INTO auth_tokens (hash, user_id, kind, expires_at, created_at) VALUES (?, ?, ?, ?, ?)').run(hash, userId, kind, expiresAt, iso()));
  }
  function tokenByHash(hash) {
    const r = sql('SELECT user_id, kind, expires_at FROM auth_tokens WHERE hash = ?').get(hash);
    return r ? { userId: r.user_id, kind: r.kind, expiresAt: r.expires_at } : null;
  }
  function extendToken(hash, expiresAt) {
    sql('UPDATE auth_tokens SET expires_at = ? WHERE hash = ?').run(expiresAt, hash);
  }
  function deleteToken(hash) {
    sql('DELETE FROM auth_tokens WHERE hash = ?').run(hash);
  }
  function deleteTokensOf(userId, kind) {
    if (kind === undefined) sql('DELETE FROM auth_tokens WHERE user_id = ?').run(userId);
    else sql('DELETE FROM auth_tokens WHERE user_id = ? AND kind = ?').run(userId, kind);
  }

  // ---------- Files (the rows; the bytes live on disk) ----------

  function addFile(userId, { kind, name, mime, size, path }) {
    const id = uuid();
    write(() => sql('INSERT INTO files (id, user_id, kind, name, mime, size, path, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(id, userId, kind, name, mime, size, path, iso()));
    return id;
  }
  function filesOf(userId) {
    return sql('SELECT * FROM files WHERE user_id = ? ORDER BY created_at, rowid').all(userId).map(toFile);
  }
  function fileById(id) {
    return toFile(sql('SELECT * FROM files WHERE id = ?').get(id)) ?? null;
  }
  function deleteFile(id) {
    sql('DELETE FROM files WHERE id = ?').run(id);
  }

  // ---------- Reading a file with a model: counted per person per day ----------

  // Counts one try and gives its id, unless this person already has `max` tries at or after `since`
  // (an ISO time): then nothing is counted and it gives null. One step, so two uploads cannot both
  // take the last try.
  function claimExtraction(userId, { since, max }) {
    return transaction(() => {
      if (sql('SELECT COUNT(*) AS n FROM extractions WHERE user_id = ? AND at >= ?').get(userId, since).n >= max) return null;
      return Number(write(() => sql('INSERT INTO extractions (user_id, at) VALUES (?, ?)').run(userId, iso())).lastInsertRowid);
    });
  }
  // Gives a try back: only for one that ended before any model was asked.
  function releaseExtraction(userId, id) {
    sql('DELETE FROM extractions WHERE id = ? AND user_id = ?').run(id, userId);
  }

  // ---------- Logs: who and when, never what ----------

  function logAccess({ actorId, action, targetUserId = null, sessionId = null }) {
    write(() => sql('INSERT INTO access_log (actor_id, action, target_user_id, session_id, at) VALUES (?, ?, ?, ?, ?)').run(actorId, action, targetUserId, sessionId, iso()));
  }
  function accessLog(limit = 100) {
    return sql('SELECT * FROM access_log ORDER BY id DESC LIMIT ?').all(limit)
      .map((r) => ({ actorId: r.actor_id, action: r.action, targetUserId: r.target_user_id, sessionId: r.session_id, at: r.at }));
  }
  function accessLogPage({ limit, offset = 0 }) {
    return sql('SELECT * FROM access_log ORDER BY id DESC LIMIT ? OFFSET ?').all(limit, offset)
      .map((r) => ({ actorId: r.actor_id, action: r.action, targetUserId: r.target_user_id, sessionId: r.session_id, at: r.at }));
  }
  function countAccessLog() {
    return sql('SELECT COUNT(*) AS n FROM access_log').get().n;
  }
  function logDeletion() {
    sql('INSERT INTO deletions (at) VALUES (?)').run(iso());
  }

  // ---------- The journey: one document per area, with a revision ----------

  const toArea = (r) => ({ area: r.area, data: JSON.parse(r.data), rev: r.rev, updatedAt: r.updated_at });
  function journeyOf(userId) {
    return sql('SELECT * FROM journey_areas WHERE user_id = ? ORDER BY area').all(userId).map(toArea);
  }
  // Saved only on top of the revision it started from (0: none yet). Otherwise nothing changes, and the caller is
  // handed what is there now (null when there is nothing).
  function saveJourneyArea(userId, area, data, baseRev) {
    return transaction(() => {
      const had = sql('SELECT * FROM journey_areas WHERE user_id = ? AND area = ?').get(userId, area);
      if ((had ? had.rev : 0) !== baseRev) return { ok: false, current: had ? toArea(had) : null };
      const rev = baseRev + 1, at = iso();
      if (had) sql('UPDATE journey_areas SET data = ?, rev = ?, updated_at = ? WHERE user_id = ? AND area = ?').run(JSON.stringify(data), rev, at, userId, area);
      else sql('INSERT INTO journey_areas (user_id, area, data, rev, updated_at) VALUES (?, ?, ?, ?, ?)').run(userId, area, JSON.stringify(data), rev, at);
      return { ok: true, rev, updatedAt: at };
    });
  }

  // ---------- The person's own controls ----------

  // Every row linked to the person. No password hash, no token hashes, no server file paths.
  function exportUser(userId) {
    const user = userById(userId);
    if (!user) return null;
    return {
      user,
      consents: consentHistory(userId),
      fields: getFields(userId),
      records: recordsOf(userId),
      stories: sql('SELECT * FROM stories WHERE user_id = ? ORDER BY started_at, rowid').all(userId).map((r) => ({ ...toStory(r), closedAt: r.closed_at })),
      sessions: sessionsOf(userId).map((s) => ({ ...s, turns: turnsOf(s.id) })),
      files: filesOf(userId).map(({ id, kind, name, mime, size, createdAt }) => ({ id, kind, name, mime, size, createdAt })),
      cleared: sql('SELECT kind, name, at FROM suppressed WHERE user_id = ? ORDER BY at, rowid').all(userId).map((r) => ({ kind: r.kind, name: r.name, at: r.at })),
      journey: journeyOf(userId),
    };
  }
  // One transaction: the user row goes and every linked row goes with it; a bare time is kept. The
  // access log stays: its rows no longer name this person (migration 007). The owner account is
  // never deleted here: with it would go the only account that can read that log.
  function deleteUser(userId) {
    transaction(() => {
      if (sql('SELECT role FROM users WHERE id = ?').get(userId)?.role === 'owner') throw new Error('owner_cannot_delete');
      if (sql('DELETE FROM users WHERE id = ?').run(userId).changes > 0) logDeletion();
    });
  }

  return {
    transaction,
    createUser, userById, userByEmail, userByLinkedinSub, linkedinConnected, setLinkedinSub, clearLinkedinSub, passwordHashOf, setPassword, touchUser, setStage, listUsers, usersPage, countUsers, ownerExists, usersCreatedSince,
    loginLock, recordLoginFailure, clearLoginFailures,
    setConsent, consentsOf, consentHistory,
    getFields, setField, clearField, valuesFromFile, removeValuesFromFile, suppress, unsuppress, suppressedOf, suppressedVersions,
    addRecord, updateRecord, deleteRecord, recordsOf, recordById, recordsPage, countRecords, openFlagsOf,
    currentStory, saveStoryState, closeStory, importedAt, markImported,
    openSession, endSession, setSessionState, addTurn, replaceTurn, lastTurnAt, turnsOf, storyTurns, sessionById, sessionsOf, sessionsPage, countSessions, hasSession, turnsPage, countTurns, openSessions, summaryQueue, summaryQueueOf, summaryStranded, beginSummary, markSummary,
    addToken, tokenByHash, extendToken, deleteToken, deleteTokensOf,
    addFile, filesOf, fileById, deleteFile, claimExtraction, releaseExtraction,
    logAccess, accessLog, accessLogPage, countAccessLog, logDeletion,
    journeyOf, saveJourneyArea,
    exportUser, deleteUser,
  };
}
