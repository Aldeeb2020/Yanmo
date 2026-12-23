import {after} from 'node:test';
import {Store as DomainStore} from '../yanmu/db/store.mjs';
import {PgStore} from '../src/store.ts';
import {tables} from '../src/transfer.ts';
process.env.YANMO_TEST='1';
let db;
after(()=>db?.close());
export class Store extends DomainStore{
  constructor(name){
    if(name!==':memory:')throw Error('This test store only supports isolated fixtures');
    if(!db){db=new PgStore({test:true});db.migrate()}
    else db.exec('TRUNCATE '+tables.join(',')+' RESTART IDENTITY CASCADE');
    super(db);
  }
  migrate(version){if(version!=null)throw Error('Historical SQLite migration tests only run on V1')}
  close(){}
}
