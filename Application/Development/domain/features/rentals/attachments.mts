import { createHash, randomUUID } from 'node:crypto';
import { DomainError } from '../../shared/domain.mjs';
import { validation } from '../../shared/input.mjs';
import { readDocumentFile } from '../documents/input.mjs';
import { leaseFolder, leaseFilename } from '../../files/storage.mjs';

export function listLeaseFiles(db, id) {
  return db.prepare(`SELECT id,version,original_filename,mime_type,size,uploaded_at,uploaded_by
    FROM lease_files WHERE contract_id=? AND trash_id IS NULL ORDER BY version DESC`).all(id);
}

export function uploadLease(rentals, unit, id, body, login) {
  const { store, db } = rentals;
  const file = readDocumentFile(body?.file);
  if (!file) throw validation({ file: 'اختر نسخة العقد.' });
  const sha256 = createHash('sha256').update(file.data).digest('hex');
  return store.transaction(() => {
    const contract = rentals.contractRecord(unit,id);
    const existing = db.prepare('SELECT trash_id FROM lease_files WHERE contract_id=? AND sha256=?').get(id,sha256);
    if (existing?.trash_id) throw new DomainError('النسخة موجودة في سلة المحذوفات. يمكن لمسؤول النظام استرجاعها.', 409);
    if (existing) {
      throw new DomainError('نسخة العقد مرفقة بالفعل.',409);
    }
    const version = db.prepare('SELECT coalesce(max(version),0)+1 AS n FROM lease_files WHERE contract_id=?').get(id).n;
    const key = randomUUID();
    const label = 'عقد إيجار ' + (contract.number || contract.tenant_name);
    const folder = leaseFolder(contract);
    store.files.ensureDirectory(folder);
    const name = leaseFilename(contract,file.mime_type,version,true);
    const path = store.files.placeAttachment(folder,{ ...file, id:key, sha256 },{ display:name,physical:name });
    db.prepare(`INSERT INTO lease_files (id,contract_id,version,original_filename,relative_path,mime_type,size,sha256,uploaded_at,uploaded_by)
      VALUES (?,?,?,?,?,?,?,?,?,?)`).run(key,id,version,file.original_filename,path,file.mime_type,file.size,sha256,new Date().toISOString(),login);
    store.auditLog.write({ section:'rentals', action:'file_added', actor:login, title:label, recordId:id, detail:'نسخة ' + version });
    return { id:key,version };
  });
}

function activeLeaseFile(db, id, key) {
  const file = db.prepare('SELECT * FROM lease_files WHERE id=? AND contract_id=? AND trash_id IS NULL').get(key,id);
  if (!file) throw new DomainError('المرفق غير موجود في هذا العقد.',404);
  return file;
}

export function removeLeaseFile(rentals, unit, id, key, actor) {
  const { db, store } = rentals;
  const result = store.transaction(() => {
    const contract = rentals.contractRecord(unit, id);
    const file = activeLeaseFile(db, id, key);
    const trashId = randomUUID();
    const title = ['عقد إيجار', contract.number, contract.tenant_name, 'نسخة ' + file.version, file.original_filename]
      .filter(Boolean).join(' · ');
    db.prepare(`INSERT INTO trash_entries (id, kind, title, actor, deleted_at, snapshot)
      VALUES (?, 'lease_files', ?, ?, ?, '[]')`).run(trashId, title, actor, new Date().toISOString());
    db.prepare('UPDATE lease_files SET trash_id=? WHERE id=?').run(trashId, key);
    store.files.syncLeaseFiles(id);
    store.auditLog.write({ section:'rentals', action:'file_deleted', actor, recordId:id, title });
    return { ok:true, attachments:listLeaseFiles(db,id) };
  });
  store.files.flushDeletions();
  return result;
}

export function downloadLease(rentals,unit,id,key) {
  const contract = rentals.contractRecord(unit,id);
  const file = activeLeaseFile(rentals.db, id, key);
  const filename = leaseFilename(contract,file.mime_type,file.version);
  return { filename, mime_type:file.mime_type, size:file.size, data:rentals.store.files.readEntry(file) };
}
