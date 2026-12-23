// Normal Windows PostgreSQL installs stay running independently. Only stop
// a temporary test server if this command started it and no service owns it.
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {existsSync} from 'node:fs';
import {join} from 'node:path';
import {root,production} from '../src/config.ts';
import {ready,ensure,control} from './windows-pg.mjs';
if(production && !process.argv[1].replaceAll('\\','/').endsWith('/scripts/release.mjs'))throw Error('Use the deployment entry point');
const script=process.argv[2];
const wasRunning=await ready();
if(!wasRunning)await ensure();
try{
  await import(pathToFileURL(resolve(script)).href);
}finally{
  if(!wasRunning){
    const {Client}=await import('pg');
    const {connection}=await import('../src/config.ts');
    const client=new Client({...connection(),connectionTimeoutMillis:3000});
    let idle=false;
    try{
      await client.connect();
      idle=!(await client.query("SELECT 1 FROM pg_stat_activity WHERE backend_type='client backend' AND pid<>pg_backend_pid() LIMIT 1")).rowCount;
    }finally{await client.end()}
    if(idle)control('stop','-m','fast','-w');
  }
}
