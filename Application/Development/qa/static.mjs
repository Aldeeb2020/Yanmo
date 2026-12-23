import {readFileSync} from 'node:fs';
import {strict as assert} from 'node:assert';

const base='http://127.0.0.1:8767';
const config=await (await fetch(base+'/api/config',{redirect:'error'})).json();
assert.equal(config.staging,true);
const routes=readFileSync(new URL('../yanmu/http/static.mjs',import.meta.url),'utf8');
const entries=Array.from(routes.matchAll(/\['(\/[^']*)',\s*\['([^']+)'/g));
assert.ok(entries.length>40);
for(const [,route,file] of entries){
  const res=await fetch(base+route,{method:'HEAD',redirect:'error'});
  assert.equal(res.status,200,route);
  const bytes=readFileSync(new URL('../static/'+file,import.meta.url));
  assert.equal(Number(res.headers.get('content-length')),bytes.length,route);
}
console.log('Static routes checked with file lengths',entries.length);
