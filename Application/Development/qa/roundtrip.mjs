import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {strict as assert} from 'node:assert';
import {dataRoot,home} from '../dist/config.js';
import {PgStore} from '../dist/store.js';
import {transfer,tables} from '../dist/transfer.js';
import {backupFile,keyPath,recover,catalog} from '../yanmu/features/system/vault.mjs';
import {FileStorage} from '../yanmu/files/storage.mjs';

process.env.YANMO_TEST='1';
const backup=catalog(dataRoot)[0];
assert.ok(backup,'Create a protected backup first');
const folder=mkdtempSync(join(home,'../../Temp/Development','restore-'));
const destination=join(folder,'test.db');
try{
  const {count}=await recover(backupFile(dataRoot,backup.id),keyPath(dataRoot),{destination});
  const native=process.env.YANMO_QA_DATABASE;
  const db=new PgStore({test:true,config:native?{...(await import('../dist/config.js')).connection(),database:native}:undefined});
  try{
    transfer(destination,db);
    const files=new FileStorage({db},destination+'.files');
    const entries=files.entries();
    assert.equal(entries.length,count);
    for(const entry of entries)files.readEntry(entry);
    assert.equal(db.query('SELECT count(*) n FROM sessions').rows[0].n,0);
    console.log('YMB recovery in isolated PostgreSQL fixture verified',tables.length,'tables and',count,'attachments');
  }finally{db.close()}
}finally{rmSync(folder,{force:true,recursive:true})}
