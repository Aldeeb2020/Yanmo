import {Client} from 'pg';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';

import {randomBytes} from 'node:crypto';
import {home,pgPort,production} from '../dist/config.js';

if(production)throw Error('Native tests are disabled on release installations');
const name='yanmo_v2_qa_'+randomBytes(12).toString('hex');
const db=new Client({host:'127.0.0.1',port:pgPort,database:'postgres',user:'yanmo_owner',
  password:readFileSync(join(home,'owner.secret'),'utf8').trim(),connectionTimeoutMillis:4000});
await db.connect();
try{
  await db.query('CREATE DATABASE '+name+' OWNER yanmo_app');
  try{
    Object.assign(process.env,{YANMO_TEST:'1',YANMO_QA_DATABASE:name,TEMP:join(home,'../../Temp/Development'),TMP:join(home,'../../Temp/Development')});
    if(process.argv[3]==='recovery'){
      await import('./roundtrip.mjs');
    }else{
      const {exercise}=await import('./exercise.mjs');
      const cleanup=[];
      try{await exercise({after:hook=>cleanup.push(hook)})}
      finally{for(const fn of cleanup.reverse())await fn()}
    }
    console.log('Native test database on PostgreSQL '+(await db.query('SHOW server_version')).rows[0].server_version);
  }finally{
    // Only the random, successfully created database above can be removed.
    await db.query('DROP DATABASE '+name);
  }
}finally{await db.end()}
