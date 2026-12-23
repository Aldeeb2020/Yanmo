// The local launcher must not replace, restart or stop an existing instance.
import {strict as assert} from 'node:assert';
const base='http://127.0.0.1:8767';
const get=path=>fetch(base+path,{redirect:'error',signal:AbortSignal.timeout(5000)});
async function existing(){
  let response;
  try {response=await get('/api/config')}
  catch(error){
    if(error.cause?.code==='ECONNREFUSED')return false;
    throw error;
  }
  const config=await response.json();
  assert.ok(response.ok && config.staging===true && config.demo===false,'A different server occupies 8767');
  const script=await get('/app.js');
  assert.ok(script.ok && (await script.text()).includes('V2 · بيئة التطوير'),'Port 8767 is not Yanmo V2');
  const health=await get('/api/health');
  const status=await health.json();
  assert.ok(status.storage==='windows-pg19','Close the previous V2 window before switching to Windows PostgreSQL');
  assert.ok(health.ok && status.ok,'Yanmo V2 did not pass its health check');
  return true;
}
if(await existing()){
  console.log('Yanmo V2 is already running: '+base+'/');
  console.log('Staging configuration and health checks passed. Existing process left untouched.');
}else{
  process.argv.splice(2,0,'scripts/start.mjs');
  await import('./offline.mjs');
}
