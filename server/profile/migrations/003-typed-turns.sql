-- A person's line that was typed or tapped, not spoken. The microphone had no part in it, so it
-- can never be the guide's own voice heard back (profile/summary.mjs).
ALTER TABLE turns ADD COLUMN typed INTEGER NOT NULL DEFAULT 0;
