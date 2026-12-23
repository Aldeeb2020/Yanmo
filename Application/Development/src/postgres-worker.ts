import {workerData} from 'node:worker_threads';
const {port,signal,test,config}=workerData;
async function connect(){
  const safe=(v:string)=>{
    const x=Number(v);
    if(!Number.isFinite(x)||Math.abs(x)>Number.MAX_SAFE_INTEGER)throw Error('Unsafe numeric result');
    return x;
  };
  if(test && process.env.YANMO_TEST!=='1')throw Error('Test only');
  if(test && config && !/^yanmo_v2_qa_[a-f0-9]{24}$/.test(config.database))throw Error('Only isolated QA databases are allowed');
  if(test && !config) {
    const {PGlite}=await import('@electric-sql/pglite');
    const db=new PGlite({parsers:{20:safe,1700:safe}});
    await db.waitReady;
    return {query:(q:string,p:any[])=>db.query(q,p),exec:(s:string)=>db.exec(s),close:()=>db.close()};
  }
  const {Client,types}=await import('pg');
  types.setTypeParser(20,safe);types.setTypeParser(1700,safe);
  if(!config || !/^yanmo_v2(?:_[a-z0-9_]+)?$/.test(config.database))throw Error('Unknown target');
  const db=new Client({...config,connectionTimeoutMillis:8000,statement_timeout:60000,application_name:'yanmo-v2'});
  db.on('error',()=>{});
  await db.connect();
  const server=(await db.query("SELECT current_setting('cluster_name') AS name,inet_server_port() AS port, current_database() AS db")).rows[0];
  if(server.name!=='yanmo_dev_19'||server.port!==55478||server.db!==config.database){
    await db.end();
    throw Error('Wrong PostgreSQL instance');
  }
  await db.query("SET search_path = public; SET TIME ZONE 'UTC'; SET DateStyle = 'ISO, YMD'");
  if(!config.backup && !(await db.query("SELECT pg_try_advisory_lock(21886, hashtext(current_database())) AS locked")).rows[0].locked)
    throw Error('A V2 instance already owns this database');
  return {query:(q:string,p:any[])=>db.query(q,p),exec:(s:string)=>db.query(s),close:()=>db.end()};
}
let connection: ReturnType<typeof connect>|undefined;
port.on('message',async ({op,sql,values}:{op:string,sql:string,values:any[]})=>{
 try{
   const db=await (connection??=connect());
   if(op==='close'){await db.close();port.postMessage({});port.close()}
   else if(op==='exec'){await db.exec(sql);port.postMessage({})}
   else{
     const result:any=await db.query(sql,values.map(v=>v instanceof Uint8Array?Buffer.from(v):v));
     const events=op==='capture'?(await db.query('DELETE FROM pg_temp.audit_queue RETURNING seq,hook,args',[])).rows as any[]:[];
     events.sort((a,b)=>a.seq-b.seq);
     port.postMessage({rows:result.rows,changes:result.rowCount??result.affectedRows,events});
   }
 }catch(e:any){port.postMessage({error:e.message,code:e.code,position:Number(e.position)})}
 finally{Atomics.store(signal,0,1);Atomics.notify(signal,0)}
});
