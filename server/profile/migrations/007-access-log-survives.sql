-- The access log outlives the accounts it names. Before, a row went with its actor or its target
-- (ON DELETE CASCADE), so deleting an account also deleted the record that someone had looked at it.
-- Now the row stays and the column that named the deleted account is blanked (ON DELETE SET NULL):
-- that a look happened, what kind, and when is kept; whose data it was is not.
-- SQLite cannot change a column's rule in place, so the table is rebuilt: a new table, every row
-- copied with its own id, the old one dropped, the new one renamed. No other table points at
-- access_log, so this is safe with foreign keys on, and db.mjs runs each migration file inside one
-- transaction: it happens whole or not at all.
CREATE TABLE access_log_rebuilt (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_id       TEXT REFERENCES users(id) ON DELETE SET NULL,
  action         TEXT NOT NULL,
  target_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  session_id     TEXT,
  at             TEXT NOT NULL
);
INSERT INTO access_log_rebuilt (id, actor_id, action, target_user_id, session_id, at)
  SELECT id, actor_id, action, target_user_id, session_id, at FROM access_log ORDER BY id;
-- New ids carry on after the highest one ever given, also when the latest rows had been deleted.
UPDATE sqlite_sequence SET seq = MAX(seq, COALESCE((SELECT seq FROM sqlite_sequence WHERE name = 'access_log'), 0)) WHERE name = 'access_log_rebuilt';
INSERT INTO sqlite_sequence (name, seq)
  SELECT 'access_log_rebuilt', seq FROM sqlite_sequence WHERE name = 'access_log' AND NOT EXISTS (SELECT 1 FROM sqlite_sequence WHERE name = 'access_log_rebuilt');
DROP TABLE access_log;
ALTER TABLE access_log_rebuilt RENAME TO access_log;
CREATE INDEX idx_access_log_actor ON access_log(actor_id);
CREATE INDEX idx_access_log_target ON access_log(target_user_id);
