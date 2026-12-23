import { Worker, MessageChannel, receiveMessageOnPort } from 'node:worker_threads';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import type { MessagePort } from 'node:worker_threads';

type Row=Record<string, any>;
type Event={hook:string,args:unknown[]};
type Reply={rows: Row[], changes:number, events?:Event[], error?:string, code?:string, position?:number};
type SqlValue=string|number|boolean|Uint8Array|null;

export function sqlParams(sql:string) {
  let n=0;
  return sql.replace(/'(?:[^']|'')*'|[?]/g, token => token==='?' ? '$'+(++n) : token);
}

// Preserve the synchronous boundary of the original transaction callbacks. One worker
// owns the pinned PG connection. Events never leave that transaction before auditing.
export class PgStore {
  readonly postgres=true;
  isTransaction=false;
  isOpen=true;
  worker:Worker;
  port:MessagePort;
  signal=new Int32Array(new SharedArrayBuffer(4));
  hooks=new Map<string,(...args:any[])=>void>();
  readonly test:boolean;
  constructor(options:{test?:boolean,config?:object}={}) {
    this.test=options.test===true;
    const {port1,port2}=new MessageChannel();
    this.port=port1;
    this.worker=new Worker(new URL(import.meta.url.endsWith('.ts')?'./postgres-worker.ts':'./postgres-worker.js',import.meta.url), {
      workerData:{...options,port:port2,signal:this.signal},transferList:[port2],execArgv:[]
    });
    this.worker.on('error',()=>{this.isOpen=false});
    this.worker.unref();
    try { this.query('SELECT 1'); } catch(e){this.isOpen=false;this.close();throw e}
  }
  onEvent(hook:string,cb:(...args:any[])=>void){this.hooks.set(hook,cb)}
  private send(op:string,sql:string,values:SqlValue[]=[]):Reply {
    if(!this.isOpen) throw Error('PostgreSQL connection closed');
    Atomics.store(this.signal,0,0);
    this.port.postMessage({op,sql,values});
    if(Atomics.wait(this.signal,0,0,90000)==='timed-out'){
      this.isOpen=false;void this.worker.terminate();throw Error('PostgreSQL worker timeout');
    }
    const reply=receiveMessageOnPort(this.port)?.message as Reply;
    if(!reply) throw Error('PostgreSQL worker stopped');
    if(reply.error) {
      if(process.env.YANMO_DEBUG_SQL==='1' && process.env.YANMO_TEST==='1')
        console.error(reply.error,reply.position,sql.slice(0,350),sql.slice(Math.max(0,(reply.position||0)-70),(reply.position||0)+95));
      throw Object.assign(Error('PostgreSQL '+(reply.code||'failed')), {code:reply.code});
    }
    return reply;
  }
  query(sql:string,values:SqlValue[]=[]):Reply {
    const write=/^\s*(INSERT|DELETE|UPDATE)\b/i.test(sql);
    const own=write && !this.isTransaction && !!this.hooks.size;
    if(own)this.exec('BEGIN');
    try {
      const result=this.send(write && this.hooks.size?'capture':'query',sql,values);
      for(const event of result.events||[]) {
        const hook=this.hooks.get(event.hook);
        if(!hook)throw Error('Missing audit hook');
        hook(...event.args);
      }
      if(own)this.exec('COMMIT');
      return result;
    }catch(e){
      if(own && this.isTransaction)this.exec('ROLLBACK');
      throw e;
    }
  }
  prepare(sql:string){
    const stmt=sqlParams(sql);
    const run=(...values:SqlValue[])=>this.query(stmt,values);
    return {run,all:(...values:SqlValue[])=>run(...values).rows,get:(...values:SqlValue[])=>run(...values).rows[0],
      iterate:(...values:SqlValue[])=>run(...values).rows.values()};
  }
  exec(sql:string) {
    this.send('exec',sql);
    if(sql==='BEGIN')this.isTransaction=true;
    if(sql==='COMMIT'||sql==='ROLLBACK')this.isTransaction=false;
  }
  migrate() {
    const sql=readFileSync(new URL('../sql/001-schema.sql',import.meta.url),'utf8');
    const sum=createHash('sha256').update(sql).digest('hex');
    this.exec('BEGIN');
    try{
      if(!this.query("SELECT to_regclass('public.yanmo_versions') AS v").rows[0].v){
        if(this.query("SELECT count(*) n FROM pg_tables WHERE schemaname='public'").rows[0].n>0)
          throw Error('Target is not an empty Yanmo V2 database.');
        this.exec(sql);
        this.exec('CREATE TABLE yanmo_versions(version integer primary key, checksum text not null)');
        this.query('INSERT INTO yanmo_versions VALUES (1,$1)',[sum]);
      }
      if(this.query('SELECT checksum FROM yanmo_versions ORDER BY version DESC LIMIT 1').rows[0]?.checksum!==sum)
        throw Error('Different schema revision. Stop before starting the server.');
      this.exec('COMMIT');
    }catch(e){this.exec('ROLLBACK');throw e}
  }
  close(){
    try { if(this.isOpen)this.send('close',''); }
    finally{this.port.close();this.isOpen=false;void this.worker.terminate()}
  }
}
