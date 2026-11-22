-- What a person cleared from their own profile, so that no summary and no uploaded file fills it in
-- again behind their back. One row per cleared field (kind 'field', name = the field) or removed
-- record (kind 'record', name = the record type, key = a SHA-256 of what identified it). Never the
-- value itself. The row goes when the person sets the field, or adds that record, again; and with
-- the account.
CREATE TABLE suppressed (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind    TEXT NOT NULL CHECK (kind IN ('field', 'record')),
  name    TEXT NOT NULL,
  key     TEXT NOT NULL DEFAULT '',
  at      TEXT NOT NULL,
  PRIMARY KEY (user_id, kind, name, key)
);
