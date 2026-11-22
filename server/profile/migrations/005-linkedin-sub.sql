-- Sign in with LinkedIn finds an account by this and nothing else: the SHA-256 (hex) of LinkedIn's
-- own id for the person (the OpenID Connect `sub`). The id itself is never kept. One account per id.
ALTER TABLE users ADD COLUMN linkedin_sub_hash TEXT;
CREATE UNIQUE INDEX idx_users_linkedin_sub ON users(linkedin_sub_hash) WHERE linkedin_sub_hash IS NOT NULL;
