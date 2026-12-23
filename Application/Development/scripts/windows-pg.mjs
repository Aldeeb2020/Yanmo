import {existsSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {Client} from 'pg';
import {base,home} from '../src/config.ts';
export const bin='C:\\Program Files\\PostgreSQL\\19\\bin';
export const data=join(base,'Database','Development','pg19');
const temp=join(base,'Temp','Development');
export const env={SystemRoot:process.env.SystemRoot,PATH:bin+';'+process.env.SystemRoot+'\\System32',TMP:temp,TEMP:temp,USERPROFILE:process.env.USERPROFILE};
const probe=()=>({user:'yanmo_app',host:'127.0.0.1',port:55478,database:'yanmo_v2_dev',password:readFileSync(join(home,'app.secret'),'utf8').trim(),connectionTimeoutMillis:3200});
export async function ready(){
 const c=new Client(probe());
 try{
   await c.connect();
   const r=(await c.query("SELECT current_setting('cluster_name') AS name, current_setting('server_version_num') AS ver")).rows[0];
   if(r.name!=='yanmo_dev_19'||Math.floor(Number(r.ver)/10000)!==19)throw Error('A different database is running on 55478');
   return true;
 } catch(e){if(e.code==='ECONNREFUSED')return false;throw e}
 finally{await c.end()}
}
export function control(...args){
 if(!existsSync(join(data,'PG_VERSION'))||readFileSync(join(data,'PG_VERSION'),'utf8').trim()!=='19')throw Error('Missing Windows V2 PostgreSQL 19 data');
 execFileSync(join(bin,'pg_ctl.exe'),['-D',data,...args],{env,windowsHide:true,stdio:'inherit',timeout:42000});
}
export async function ensure(){
 if(await ready())return;

 control('start','-l',join(base,'Logs','Development','pg.log'),'-w','-t','30');
 if(!await ready())throw Error('Windows PostgreSQL is not available');
}