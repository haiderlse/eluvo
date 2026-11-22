-- Accounts, profiles, sessions and turns. Text only: pictures and audio never reach this file.
-- Every table that holds a person's data points at users(id) and is emptied when the user row goes.

CREATE TABLE users (
  id             TEXT PRIMARY KEY,
  email          TEXT NOT NULL UNIQUE,
  password_hash  TEXT,
  role           TEXT NOT NULL CHECK (role IN ('owner', 'admin', 'user')),
  stage          INTEGER NOT NULL DEFAULT 1,
  created_at     TEXT NOT NULL,
  last_active_at TEXT NOT NULL
);

CREATE TABLE consents (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind    TEXT NOT NULL CHECK (kind IN ('terms', 'privacy', 'ai', 'guardian', 'parts_work', 'share_with_coach')),
  value   TEXT NOT NULL,
  version TEXT,
  detail  TEXT,
  at      TEXT NOT NULL
);
CREATE INDEX idx_consents_user ON consents(user_id, kind);

CREATE TABLE profile_fields (
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  field      TEXT NOT NULL,
  value      TEXT NOT NULL,
  source     TEXT NOT NULL CHECK (source IN ('form', 'session', 'person', 'upload', 'system')),
  session_id TEXT,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (user_id, field)
);

CREATE TABLE profile_records (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type       TEXT NOT NULL,
  data       TEXT NOT NULL,
  source     TEXT NOT NULL CHECK (source IN ('form', 'session', 'person', 'upload', 'system')),
  session_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX idx_profile_records_user ON profile_records(user_id, type);

CREATE TABLE stories (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind       TEXT NOT NULL CHECK (kind IN ('quest', 'free')),
  state      TEXT NOT NULL DEFAULT '{}',
  started_at TEXT NOT NULL,
  closed_at  TEXT
);
CREATE INDEX idx_stories_user ON stories(user_id, kind);

CREATE TABLE sessions (
  id             TEXT PRIMARY KEY,
  user_id        TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  story_id       TEXT REFERENCES stories(id) ON DELETE SET NULL,
  mode           TEXT NOT NULL CHECK (mode IN ('quest', 'free')),
  channel        TEXT NOT NULL CHECK (channel IN ('live', 'text', 'import')),
  persona        TEXT,
  state          TEXT,
  started_at     TEXT NOT NULL,
  ended_at       TEXT,
  end_reason     TEXT,
  summary_status TEXT NOT NULL DEFAULT 'pending' CHECK (summary_status IN ('pending', 'done', 'failed')),
  attempts       INTEGER NOT NULL DEFAULT 0,
  last_error     TEXT
);
CREATE INDEX idx_sessions_user ON sessions(user_id);
CREATE INDEX idx_sessions_story ON sessions(story_id);
CREATE INDEX idx_sessions_summary_status ON sessions(summary_status);

CREATE TABLE turns (
  session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  idx        INTEGER NOT NULL,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role       TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
  text       TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (session_id, idx)
);
CREATE INDEX idx_turns_user ON turns(user_id);

CREATE TABLE auth_tokens (
  hash       TEXT NOT NULL,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind       TEXT NOT NULL CHECK (kind IN ('session', 'reset')),
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE UNIQUE INDEX idx_auth_tokens_hash ON auth_tokens(hash);
CREATE INDEX idx_auth_tokens_user ON auth_tokens(user_id);

CREATE TABLE files (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind       TEXT NOT NULL,
  name       TEXT NOT NULL,
  mime       TEXT NOT NULL,
  size       INTEGER NOT NULL,
  path       TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_files_user ON files(user_id);

-- Who looked at whose data, and when. Never any content.
CREATE TABLE access_log (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_id       TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  action         TEXT NOT NULL,
  target_user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
  session_id     TEXT,
  at             TEXT NOT NULL
);
CREATE INDEX idx_access_log_actor ON access_log(actor_id);
CREATE INDEX idx_access_log_target ON access_log(target_user_id);

-- One row per deleted account: a time and nothing else.
CREATE TABLE deletions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL
);
