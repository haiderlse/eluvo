-- Which words a person agreed to: the SHA-256 (hex) of the exact notice text the server was
-- serving when they agreed. The version says which file; this says what it said that day.
ALTER TABLE consents ADD COLUMN text_sha256 TEXT;
