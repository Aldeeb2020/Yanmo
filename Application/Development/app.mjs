import {build} from './dist/main.js';
const fixtures=new Map();
export function testDb(path){
  if(!fixtures.has(path))throw Error('A running fixture is required');
  return fixtures.get(path);
}
export async function createApp({dbPath,demo}){
  if(demo!==true)throw Error('Use scripts/start.mjs to start staging');
  process.env.YANMO_TEST='1';
  const {http,app,runtime}=await build({dbPath,demo:true});
  fixtures.set(dbPath,runtime.store.db);
  http.once('close',()=>{fixtures.delete(dbPath);void app.close()});
  return http;
}
