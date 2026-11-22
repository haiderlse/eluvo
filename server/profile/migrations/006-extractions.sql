-- One row each time a model is asked to read one of a person's uploaded files. It is what the daily
-- cap counts (EXTRACTIONS_PER_DAY), and it does not go when the file goes: removing a file gives no
-- try back. A time and nothing else; it goes with the account.
CREATE TABLE extractions (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  at      TEXT NOT NULL
);
CREATE INDEX idx_extractions_user ON extractions(user_id, at);
