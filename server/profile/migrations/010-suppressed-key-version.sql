-- Which version of the record key (profile/record-key.mjs) a mark's hash was made with. A mark is
-- compared with a key of its own version, so a later change to how keys are made can never stop an
-- older mark from matching. 0: no version (a field's mark, which has no key; or a record's mark
-- written before versions existed, which matches nothing: there are none in production).
ALTER TABLE suppressed ADD COLUMN key_version INTEGER NOT NULL DEFAULT 0;
