import { randomUUID } from 'node:crypto';
import { DomainError, expiryStatus, riyadhDay, shiftDay } from '../../shared/domain.mjs';
import { input, requireBody, validation } from '../../shared/input.mjs';
import { json, requestBody } from '../transport.mjs';

export function upcoming(db, userId) {
  const today = riyadhDay();
  return db.prepare(`SELECT id, category, title, day, time FROM reminders
    WHERE user_id=? AND deleted=0 AND done=0 AND day BETWEEN ? AND ?
    ORDER BY day,time,id LIMIT 5`).all(userId, today, shiftDay(today, 7));
}

export async function routeReminders(req, res, path, store, user, refreshUser) {
  const match = /^\/api\/reminders(?:\/([a-f0-9-]{36}))?$/.exec(path);
  if (!match) throw new DomainError('الموعد غير موجود.', 404);
  const { db } = store;
  const id = match[1];
  if (!id && req.method === 'GET') {
    const rows = db.prepare(`SELECT id,category,title,day,time,location,notes,done,deleted,revision
      FROM reminders WHERE user_id=? ORDER BY day,time,id`).all(user.id);
    return json(res, 200, { today: riyadhDay(), rows });
  }
  if (req.method !== (id ? 'PATCH' : 'POST')) throw new DomainError('طلب غير صالح.', 405);
  const body = await requestBody(req);
  requireBody(body);
  const owner = refreshUser().id;
  const result = store.transaction(() => {
    const prior = id && db.prepare('SELECT * FROM reminders WHERE id=? AND user_id=?').get(id, owner);
    if (id && !prior) throw new DomainError('الموعد غير موجود.', 404);
    if (id && prior.revision !== body.revision) throw new DomainError('تغيّر الموعد، حدّث القائمة ثم أعد المحاولة.', 409);
    const errors: Record<string,string> = {};
    const read = input(body, prior, errors);
    const category = read('category',{ required:true, options:['party','court','other'] });
    const title = read('title',{ required:true, max:100 });
    const day = read('day',{ required:true, digits:true, max:10 });
    const time = read('time',{ required:true, digits:true, max:5 });
    const location = read('location',{ max:100 });
    const notes = read('notes',{ max:2000 });
    if (!day || expiryStatus(day, riyadhDay()).state === 'missing') errors.day = 'راجع التاريخ.';
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) errors.time = 'راجع الوقت.';
    const flag = (key) => {
      if (!Object.hasOwn(body,key)) return prior?.[key] || 0;
      if (typeof body[key] !== 'boolean') errors[key] = 'اختيار غير صالح.';
      return Number(body[key]);
    };
    const values = [category,title,day,time,location,notes,flag('done'),flag('deleted')];
    if (Object.keys(errors).length) throw validation(errors);
    const key = id || randomUUID();
    if (id) db.prepare(`UPDATE reminders SET category=?,title=?,day=?,time=?,location=?,notes=?,done=?,deleted=?,revision=revision+1
      WHERE id=? AND user_id=?`).run(...values,key,owner);
    else db.prepare(`INSERT INTO reminders(category,title,day,time,location,notes,done,deleted,id,user_id)
      VALUES (?,?,?,?,?,?,?,?,?,?)`).run(...values,key,owner);
    return { id:key };
  });
  json(res, id ? 200 : 201, result);
}
