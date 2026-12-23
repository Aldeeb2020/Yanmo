import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Client, fixtures } from './helpers.mjs';

test('reminders are private, validated, revision checked and restorable', async t => {
  const { admin, origin } = await fixtures(t);
  const { today } = await admin.request('reminders');
  const event = { category:'party', day:today, title:'لقاء', time:'17:30', notes:'خاص' };
  for (const category of ['party','court','other']) await admin.add('reminders', { ...event, category });
  const { rows } = await admin.request('reminders');
  assert.equal(rows.length, 3);
  const { id, revision } = rows[0];
  const path = 'reminders/' + id;
  const viewer = new Client(origin);
  await viewer.login('viewer','demo-viewer');
  assert.deepEqual((await viewer.request('reminders')).rows, []);
  const change = { method:'PATCH', body:{ revision, done:true } };
  await viewer.request(path, { ...change, status:404 });
  await admin.request(path, { ...change, includeCsrf:false, status:403 });
  for (const invalid of [{ day:'2026-02-30' },{ time:'24:00' },{ category:'invalid' }]) {
    await admin.request('reminders', { method:'POST', body:{ ...event,...invalid }, status:400 });
  }
  const next = async () => (await admin.request('dashboard')).reminders;
  assert.equal((await next()).length, 3);
  assert.ok(!('notes' in (await next())[0]));
  await admin.request(path, change);
  await admin.request(path, { ...change, status:409 });
  assert.equal((await next()).length, 2);
  await admin.request(path, { method:'PATCH', body:{ revision:revision+1, done:false, deleted:true } });
  assert.equal((await next()).length, 2);
  await admin.request(path, { method:'PATCH', body:{ revision:revision+2, deleted:false } });
  assert.equal((await next()).length, 3);
});
