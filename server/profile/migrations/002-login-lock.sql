-- Wrong-password counts and the lock they lead to, kept with the account itself: bounded by the
-- number of real accounts, nothing to evict, and still there after a restart.
ALTER TABLE users ADD COLUMN failed_count    INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN first_failed_at TEXT;
ALTER TABLE users ADD COLUMN locked_until    TEXT;
