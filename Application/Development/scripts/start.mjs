import {existsSync,readFileSync,writeFileSync,unlinkSync} from 'node:fs';
import {join} from 'node:path';
import {home} from '../dist/config.js';
const pid=join(home,'v2-running'),request=join(home,'v2-stop');
let timer;
import {build} from '../dist/main.js';
import assert from 'node:assert/strict';

const base='http://127.0.0.1:8767';
const check=process.argv.includes('--check');
const shutdown=new AbortController();
const stop=()=>shutdown.abort();
for (const signal of ['SIGINT','SIGTERM','SIGBREAK']) process.on(signal,stop);
const {app}=await build();
try{
  await app.listen(8767,'127.0.0.1');
  const config=await (await fetch(base+'/api/config')).json();
  assert.equal(config.staging,true);
  assert.equal(config.demo,false);
  const health=await fetch(base+'/api/health');
  assert.equal(health.status,200);
  assert.equal((await health.json()).storage,'windows-pg19');
  console.log('PostgreSQL 19 for Windows - 127.0.0.1:55478');
  console.log('Yanmo Development: '+base+'/');
  if(check){
    console.log('Staging configuration and health checks passed.');
  }else if(!shutdown.signal.aborted){
    if(existsSync(request))unlinkSync(request);
    writeFileSync(pid,String(process.pid));
    timer=setInterval(()=>{
      if(existsSync(request)&&readFileSync(request,'utf8')===String(process.pid))stop();
    },450);
    console.log('Keep this window open. Press Ctrl+C to stop V2.');
    await new Promise(resolve=>shutdown.signal.addEventListener('abort',resolve,{once:true}));
  }
}finally{
  clearInterval(timer);
  await app.close();
  if(timer)process.once('exit',()=>{
    if(existsSync(pid)&&readFileSync(pid,'utf8')===String(process.pid))unlinkSync(pid);
    if(existsSync(request)&&readFileSync(request,'utf8')===String(process.pid))unlinkSync(request);
  });
  for (const signal of ['SIGINT','SIGTERM','SIGBREAK']) process.off(signal,stop);
}
