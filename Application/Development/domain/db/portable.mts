import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash, randomUUID } from 'node:crypto';


const migrations = fileURLToPath(new URL('../migrations/', import.meta.url));
const tableRebuildMigrations = [
  '026_people_optional_details.sql', '029_asset_registered_owners.sql', '030_asset_legal_owners.sql',
  '031_attachment_size_limit.sql', '039_independent_stage_statuses.sql',
];
export class Store {
  declare db: any;
  declare rollbackActions: Array<() => void> | null;
  declare auditLog: any;
  declare trash: any;
  declare files: any;

  constructor(dbPath) {
    if (dbPath !== ':memory:') mkdirSync(dirname(dbPath), { recursive: true });
    this.db = new DatabaseSync(dbPath);
    this.db.exec('PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;');
  }
  close() {
    if (this.db.isOpen) this.db.close();
  }

  transaction(action) {
    this.db.exec('BEGIN IMMEDIATE');
    const rollbackActions = this.rollbackActions = [];
    try {
      const result = action();
      this.db.exec('COMMIT');
      return result;
    } catch (error) {
      for (const cleanup of rollbackActions.reverse()) {
        try { cleanup(); } catch { /* Preserve the original mutation error. */ }
      }
      if (this.db.isTransaction) this.db.exec('ROLLBACK');
      throw error;
    } finally {
      this.rollbackActions = null;
    }
  }

  onRollback(action) {
    if (!this.rollbackActions) throw new Error('Rollback actions require a store transaction.');
    this.rollbackActions.push(action);
  }

  migrate(target?) {
    const files = readdirSync(migrations).filter((file) => /^\d{3}_.+\.sql$/.test(file)).sort();
    const hasHistory = this.db.prepare("SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = 'schema_migrations'").get();
    const rebuildsTable = tableRebuildMigrations.some((file) => {
      const version = files.indexOf(file) + 1;
      return version > 0 && (target === undefined || target >= version) &&
        !(hasHistory && this.db.prepare('SELECT 1 FROM schema_migrations WHERE version = ?').get(version));
    });
    const applyMigrations = () => {
      this.db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
        version INTEGER PRIMARY KEY, filename TEXT NOT NULL, checksum TEXT NOT NULL, applied_at TEXT NOT NULL
      )`);
      const previous = this.db.prepare('SELECT * FROM schema_migrations ORDER BY version').all();
      if (previous.length > files.length) throw new Error('Database schema is newer than this release.');
      const applied = [];
      for (const [index, filename] of files.entries()) {
        const version = Number(filename.slice(0, 3));
        if (version !== index + 1) throw new Error(`Invalid migration sequence at ${filename}`);
        if (target !== undefined && version > target) break;
        const sql = readFileSync(join(migrations, filename), 'utf8').replace(/\r\n/g, '\n');
        const checksum = createHash('sha256').update(sql).digest('hex');
        const existing = previous[index];
        if (existing) {
          if (existing.version !== version || existing.filename !== filename || existing.checksum !== checksum) {
            throw new Error(`Migration does not match the applied migration: ${filename}`);
          }
          continue;
        }
        this.db.exec(sql);
        this.db.prepare('INSERT INTO schema_migrations VALUES (?, ?, ?, ?)').run(version, filename, checksum, new Date().toISOString());
        applied.push(version);
      }
      if (rebuildsTable && this.db.prepare('PRAGMA foreign_key_check').get()) {
        throw new Error('Database migration left invalid foreign-key references.');
      }
      return applied;
    };
    if (!rebuildsTable) return this.transaction(applyMigrations);

    // Rebuilding the referenced table must leave its child records in place.
    this.db.exec('PRAGMA foreign_keys = OFF');
    try {
      return this.transaction(applyMigrations);
    } finally {
      this.db.exec('PRAGMA foreign_keys = ON');
    }
  }

}
