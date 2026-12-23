import {PgStore} from './store.ts';
import {connection,dataRoot} from './config.ts';
import {Store as PortableDatabase} from '../yanmu/db/portable.mjs';
import {FileStorage} from '../yanmu/files/storage.mjs';
import {validateSnapshot} from '../yanmu/db/snapshots.mjs';
import {columns,digest,tables} from './transfer.ts';
import {mkdirSync,writeFileSync,existsSync} from 'node:fs';
import {dirname} from 'node:path';

// Create a portable YMB payload readable by the existing recovery tools.
// SQLite is the interchange format only. All live reads come from PostgreSQL.
export function snapshot(target:string,source:string,fixture?:PgStore){
 if(fixture ? !fixture.test || process.env.YANMO_TEST!=='1'||source===dataRoot : source!==dataRoot)
   throw Error('Backup source does not match the running instance');
 if(existsSync(target)||existsSync(target+'.files'))throw Error('Snapshot path is occupied');
 const pg=fixture??new PgStore({config:connection(true)});
 const out=new PortableDatabase(target);
 const db=out.db;
 try{
  out.migrate();
  db.exec('BEGIN IMMEDIATE');
  pg.exec('BEGIN');
  pg.exec('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');
  pg.exec('LOCK TABLE '+tables.join(',')+' IN SHARE MODE');
  for(const t of tables){
    if(t==='sessions'||t==='session_details')continue;
    // Fresh PostgreSQL-native databases have no V1 history. Retain portable migration checksums.
    if(t==='schema_migrations' && !pg.query('SELECT 1 FROM schema_migrations LIMIT 1').rows.length)continue;
    if(t==='company_creation_order'||t==='schema_migrations')db.exec('DELETE FROM '+t);
    const keys=columns(db,t);
    const insert=db.prepare('INSERT INTO '+t+' ('+keys.join(',')+') VALUES ('+keys.map(()=>'?').join(',')+')');
    const rows=pg.query('SELECT * FROM '+t).rows;
    for(const row of rows)insert.run(...keys.map(key=>row[key]));
    const all=columns(db,t,true);
    if(digest(rows,all)!==digest(db.prepare('SELECT * FROM '+t).all(),all))throw Error('Export mismatch '+t);
  }
  for(const table of ['company_visits','company_creation_order']){
    const seq=pg.query('SELECT last_value,is_called FROM '+table+'_sequence_seq').rows[0];
    if(seq.is_called){
      db.prepare('DELETE FROM sqlite_sequence WHERE name=?').run(table);
      db.prepare('INSERT INTO sqlite_sequence(name,seq) VALUES (?,?)').run(table,seq.last_value);
    }
  }
  const from=new FileStorage({db:pg},source+'.files');
  const to=new FileStorage({db},target+'.files');
  mkdirSync(target+'.files',{recursive:true});
  for(const item of from.entries()){
    const dest=to.absolutePath(item.relative_path);
    mkdirSync(dirname(dest),{recursive:true});
    writeFileSync(dest,from.readEntry(item),{flag:'wx',mode:0o600});
    to.readEntry(item);
  }
  db.exec('COMMIT; PRAGMA wal_checkpoint(TRUNCATE); PRAGMA journal_mode=DELETE');
  pg.exec('COMMIT');
 }finally{
  if(pg.isTransaction)pg.exec('ROLLBACK');
  if(!fixture)pg.close();
  out.close();
 }
 validateSnapshot(target);
}
