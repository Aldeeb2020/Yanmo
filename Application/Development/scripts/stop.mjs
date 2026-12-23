import {readFileSync,existsSync,writeFileSync} from 'node:fs';
import {setTimeout as wait} from 'node:timers/promises';
import {join} from 'node:path';
import {home} from '../src/config.ts';
const pid=join(home,'v2-running');
if(existsSync(pid)){
 const id=readFileSync(pid,'utf8');
 if(!/^\d+$/.test(id))throw Error('Invalid V2 instance');
 writeFileSync(join(home,'v2-stop'),id);
 for(let n=0;n<120&&existsSync(pid);n++)await wait(250);
 if(existsSync(pid))throw Error('V2 did not confirm shutdown. Please use Ctrl+C in its original window.');
 console.log('Yanmo V2 stopped. A registered PostgreSQL service stays online.');
}else console.log('No active V2 launcher found.');
