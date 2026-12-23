import {existsSync,mkdirSync,mkdtempSync,rmSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {dataRoot,home,connection} from '../dist/config.js';
import {transfer} from '../dist/transfer.js';
import {PgStore} from '../dist/store.js';
import {snapshot} from '../dist/export.js';
import {protect,recover,directory} from '../yanmu/features/system/vault.mjs';
import {inputPassword} from '../yanmu/cli/password.mjs';
import {Accounts} from '../yanmu/features/accounts/service.mjs';
import {configureDatabaseMode} from '../yanmu/db/mode.mjs';

const [command,file,key]=process.argv.slice(3);
if(command==='protect'){
  const result=await protect(dataRoot,'manual');
  console.log(join(directory(dataRoot),result.id+'.ymb'));
}else if(command==='rehearse' && file && key){
  console.log(await recover(resolve(file),resolve(key)));
}else if(command==='backup' && file){
  snapshot(resolve(file),dataRoot);
}else if(command==='init-admin'){
  if(existsSync(dataRoot+'.files'))throw Error('A data directory already exists');
  const password=await inputPassword();
  const db=new PgStore({config:connection()});
  try{
    db.migrate();
    if(db.prepare('SELECT 1 FROM users').get())throw Error('Existing users');
    configureDatabaseMode(db,false);
    await new Accounts(db).createInitial(file||'admin',key||'مدير النظام',password);
    mkdirSync(dataRoot+'.files',{recursive:true});
  }finally{db.close()}
}else if(command==='recover' && file && key){
  if(existsSync(dataRoot+'.files'))throw Error('Restore only to an empty installation');
  const folder=mkdtempSync(join(home,'recovery-'));
  try{
    const destination=join(folder,'copy.db');
    await recover(resolve(file),resolve(key),{destination});
    transfer(destination);
  }finally{rmSync(folder,{recursive:true,force:true})}
}else if(command==='restore' && file){
  if(existsSync(dataRoot+'.files'))throw Error('Restore only to an empty installation');
  transfer(resolve(file));
}else throw Error('Specify protect, rehearse FILE KEY, recover FILE KEY, backup FILE, restore FILE or init-admin [LOGIN NAME].');
