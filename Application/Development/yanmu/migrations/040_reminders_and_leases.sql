CREATE TABLE reminders (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category TEXT NOT NULL CHECK(category IN ('party','court','other')),
  title TEXT NOT NULL, day TEXT NOT NULL, time TEXT NOT NULL,
  location TEXT, notes TEXT, done INTEGER NOT NULL DEFAULT 0 CHECK(done IN (0,1)),
  deleted INTEGER NOT NULL DEFAULT 0 CHECK(deleted IN (0,1)),
  revision INTEGER NOT NULL DEFAULT 1
) STRICT;
CREATE INDEX reminder_schedule ON reminders(user_id,deleted,done,day,time);

CREATE TABLE lease_files (
  id TEXT PRIMARY KEY, contract_id TEXT NOT NULL REFERENCES rental_contracts(id),
  version INTEGER NOT NULL, original_filename TEXT NOT NULL, relative_path TEXT NOT NULL UNIQUE,
  mime_type TEXT NOT NULL, size INTEGER NOT NULL CHECK(size BETWEEN 1 AND 31457280),
  sha256 TEXT NOT NULL, uploaded_at TEXT NOT NULL, uploaded_by TEXT NOT NULL,
  UNIQUE(contract_id,version), UNIQUE(contract_id,sha256)
) STRICT;
