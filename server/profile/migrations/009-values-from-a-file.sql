-- Which uploaded file a profile value or record was read from (source 'upload'), so that removing
-- the file can also remove what came from it, and only that. NULL for everything else.
ALTER TABLE profile_fields  ADD COLUMN file_id TEXT;
ALTER TABLE profile_records ADD COLUMN file_id TEXT;
