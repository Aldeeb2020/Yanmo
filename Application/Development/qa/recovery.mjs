import {dataRoot} from '../src/config.ts';
import {protect,backupFile,keyPath,recover,verify} from '../yanmu/features/system/vault.mjs';
const {id,count}=await protect(dataRoot,'manual');
verify(dataRoot,id);
const result=await recover(backupFile(dataRoot,id),keyPath(dataRoot));
if(count!==result.count)throw Error('Attachment mismatch');
console.log('Encrypted V2 backup and isolated recovery',result);
