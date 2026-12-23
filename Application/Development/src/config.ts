import {fileURLToPath} from 'node:url';
import {join,resolve} from 'node:path';
import {readFileSync} from 'node:fs';
export const root=fileURLToPath(new URL('../',import.meta.url));
export const base=resolve(root,'../..');
export const production=false;
export const home=join(base,'Config','Development');
export const dataRoot=join(base,'Storage','Development','records');
export const database='yanmo_v2_dev';
export const pgPort=55478;
export function connection(backup=false){
 return {host:'127.0.0.1',database,user:'yanmo_app',port:pgPort,password:readFileSync(join(home,'app.secret'),'utf8').trim(),backup};
}
