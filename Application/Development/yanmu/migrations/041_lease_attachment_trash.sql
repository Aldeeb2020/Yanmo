ALTER TABLE lease_files ADD COLUMN trash_id TEXT REFERENCES trash_entries(id);
CREATE UNIQUE INDEX lease_files_trash ON lease_files(trash_id) WHERE trash_id IS NOT NULL;
