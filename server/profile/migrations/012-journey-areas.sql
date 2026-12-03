-- The journey (her eight areas) kept for a signed-in person: one document per area. `rev` goes up by one with every
-- save; a save says which rev it started from, and one that started from an older rev is refused (two devices).
-- `data` is the area as the app keeps it (journey/store.mjs), as JSON, checked before it is written. It goes with the
-- person's deletion (ON DELETE CASCADE) and is in their download.
CREATE TABLE journey_areas (
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  area       TEXT NOT NULL,
  data       TEXT NOT NULL,
  rev        INTEGER NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (user_id, area)
);
