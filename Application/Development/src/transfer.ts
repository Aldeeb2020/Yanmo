import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {readFileSync, existsSync,cpSync,mkdirSync,writeFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {PgStore} from './store.ts';
import {connection,root,home,dataRoot} from './config.ts';
import {FileStorage} from '../yanmu/files/storage.mjs';

export const tables=Array.from(readFileSync(join(root,'sql/001-schema.sql'),'utf8')
 .matchAll(/^CREATE TABLE "?(\w+)"? \(/gm),m=>m[1]);
export function columns(db:DatabaseSync,t:string,all=false):string[]{
  if(!tables.includes(t))throw Error('Invalid table');
  return db.prepare('PRAGMA table_xinfo('+t+')').all().filter(r=>all||!r.hidden).map(r=>String(r.name));
}
export function digest(rows:Record<string,any>[],keys:string[]):string {
  const hashes=rows.map(row=>createHash('sha256').update(JSON.stringify(keys.map(key=>{
    if(!(key in row)) throw Error('Missing field '+key);
    return row[key] instanceof Uint8Array?{bytes:Buffer.from(row[key]).toString('base64')}:row[key];
  }))).digest('hex')).sort();
  return createHash('sha256').update(hashes.join('')).digest('hex');
}
export function transfer(snapshot:string,fixture?:PgStore){
 if(fixture && (!fixture.test || process.env.YANMO_TEST!=='1' || snapshot===dataRoot))throw Error('Test database required');
 const source=new DatabaseSync(snapshot,{readOnly:true});
 const target=fixture??new PgStore({config:connection()});
 const report:Record<string,{count:number,sha256:string}>={};
 try{
  if(source.prepare('PRAGMA integrity_check').get()?.integrity_check!=='ok'||source.prepare('PRAGMA foreign_key_check').get())throw Error('Invalid backup');
  if(tables.length!==58||source.prepare("SELECT count(*) n FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").get()?.n!==tables.length)
    throw Error('Unexpected tables');
  const history=source.prepare('SELECT * FROM schema_migrations ORDER BY version').all();
  if(history.length!==44)throw Error('Expected 44 migrations');
  for(const row of history){
    if(!/^\d{3}_[a-z0-9_]+\.sql$/.test(String(row.filename)))throw Error('Invalid schema filename');
    const sql=readFileSync(join(root,'yanmu','migrations',String(row.filename)),'utf8').replaceAll('\r\n','\n');
    if(createHash('sha256').update(sql).digest('hex')!==row.checksum)throw Error('Schema mismatch '+row.version);
  }
  if(source.prepare('SELECT 1 FROM sessions').get()||source.prepare('SELECT 1 FROM session_details').get())throw Error('Active sessions in snapshot');
  const files=new FileStorage({db:source},snapshot+'.files');
  const items=files.entries();
  for(const entry of items)files.readEntry(entry);
  target.migrate();
  target.exec('BEGIN');
  for(const table of tables){
    if(target.query('SELECT 1 FROM '+table+' LIMIT 1').rows.length)throw Error('Refusing to overwrite '+table);
  }
  target.exec('ALTER TABLE owners DISABLE TRIGGER remember_company_creation_order');
  for(const table of tables){
   const keys=columns(source,table);
   const rows=source.prepare('SELECT * FROM '+table).all();
   for(let i=0;i<rows.length;i+=100){
    const params:any[]=[];
    const part=rows.slice(i,i+100).map(row=>'('+keys.map(k=>'$'+params.push(row[k])).join(',')+')');
    try{target.query('INSERT INTO '+table+' ('+keys.join(',')+') VALUES '+part.join(','),params)}
    catch(error:any){throw Error('Import failed: '+table+' batch '+i+' '+error.code)}
   }
   const all=columns(source,table,true);
   const expected=digest(rows,all);
   const actual=target.query('SELECT * FROM '+table).rows;
   if(actual.length!==rows.length||digest(actual,all)!==expected)throw Error('Content mismatch: '+table);
   report[table]={count:rows.length,sha256:expected};
  }
  target.exec('ALTER TABLE owners ENABLE TRIGGER remember_company_creation_order');
  for(const r of target.query("SELECT table_name,column_name FROM information_schema.columns WHERE table_schema='public' AND is_identity='YES'").rows){
    if(!tables.includes(r.table_name)||!['id','sequence'].includes(r.column_name))throw Error('Unrecognised identity');
    const max=Number(source.prepare('SELECT max('+r.column_name+') n FROM '+r.table_name).get()?.n);
    const last=Number(source.prepare('SELECT seq FROM sqlite_sequence WHERE name=?').get(r.table_name)?.seq||0);
    target.query('SELECT setval(pg_get_serial_sequence($1,$2),$3,$4)',[r.table_name,r.column_name,Math.max(last,max,1),!!(last||max)]);
  }
  if(fixture){
    target.exec('COMMIT');
    return;
  }
  mkdirSync(dirname(dataRoot),{recursive:true});
  if(existsSync(dataRoot+'.files'))throw Error('Stage file folder is already in use');
  cpSync(snapshot+'.files',dataRoot+'.files',{recursive:true,errorOnExist:true,force:false});
  const destination=new FileStorage({db:target},dataRoot+'.files');
  const copied=destination.entries();
  if(copied.length!==items.length)throw Error('Missing attachments');
  for(const entry of copied)destination.readEntry(entry);
  const summary={at:new Date().toISOString(),tables:tables.length,rows:Object.values(report).reduce((n,v)=>n+v.count,0),files:copied.length,bytes:copied.reduce((n,v)=>n+v.size,0)};
  target.exec('COMMIT');
  writeFileSync(join(home,'verification.json'),JSON.stringify({summary,report},null,2));
  console.log(summary);
 }finally{
   if(target.isTransaction)target.exec('ROLLBACK');
   if(!fixture)target.close();source.close();
 }
}
