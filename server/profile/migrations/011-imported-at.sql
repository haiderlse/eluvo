-- When a story saved in a browser was brought into this account (POST /api/story/import). One import
-- per account: once this is set no other is taken, and "Start over" does not clear it.
ALTER TABLE users ADD COLUMN imported_at TEXT;
