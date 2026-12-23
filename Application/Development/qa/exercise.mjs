import assert from 'node:assert/strict';
import {fixtures,Client,dateAfter} from '../tests/helpers.mjs';
process.env.YANMO_DEBUG_SQL='1';
export async function exercise(t){
 const {origin,admin}=await fixtures(t);
 const user=new Client(origin);
 await user.login('viewer','demo-viewer');
 for(const path of ['me','options','dashboard','cars','owners','people','archive','assets','audit','cases','utilities','utilities/monthly?month=2026-11','rentals','rentals/properties','rentals/workbook','reminders','personal-board','settings','users','system','trash','search?q=test']){
  const response=await admin.fetch(path);
  console.log(path,response.status);
  await response.arrayBuffer();
  assert.equal(response.status,200,path);
 }
 const company=await admin.add('owners',{name:'شركة تحقق',cr_number:'1019220011',unified_number:'7009220011'});
 const asset=await admin.add('assets',{name:'مبنى التحقق',company_id:company.id,owner_type:'company',property_type:'building',use:'commercial',city:'الرياض',district:'حي الاختبار',area:375.5,deed_number:'00078162'});
 const meter=await admin.add('utilities',{asset_id:asset.id,service:'electricity',meter_number:'0001701',account_number:'ELEC-001',effective_from:'2025-01-01'});
 assert.equal(meter.current_account_number,'ELEC-001');
 const item=await admin.add('cases',{title:'إصدار رخصة تشغيل',reference:'V2-001',company_id:company.id,department:'التراخيص',owner:'المكتب',priority:'high',due_date:dateAfter(15)});
 assert.equal(item.status,'pending');
 await admin.add('owners/'+company.id+'/documents',{category:'commercial_registration',name:'مستند التحقق',authority:'تجربة',reference_number:'010120',issue_date:dateAfter(-60),due_date:dateAfter(1)});
 await admin.add('personal-board',{type:'note',title:'اختبار شخصي',body:'محتوى البطاقة'});
 const {today}=await admin.request('reminders');
 for(const category of ['party','court','other'])await admin.add('reminders',{category,day:today,title:'مراجعة',time:'17:30'});
 assert.equal((await admin.request('reminders')).rows.length,3);
 assert.equal((await user.request('reminders')).rows.length,0);
 const archive=await admin.add('archive',{name:'معاملات الاختبار',cabinet_no:204,file_no:415});
 await admin.add('archive/'+archive.id+'/documents',{name:'عقد التوريد',category:'عقود',document_date:'2026-10-31',reference_number:'REF-285',file:{name:'ملف.pdf',mime:'application/pdf',data:Buffer.from('%PDF-1.7\nunit\n%%EOF').toString('base64')}});
 console.log('Company, property, utility, case, documents, personal board, private reminders and archive attachment saved');
 const [person]=await admin.request('people');
 const route='owners/'+company.id+'/attendance';
 await admin.add(route+'/employees',{person_id:person.id,employee_code:'T1',fingerprint_code:'009',effective_month:'2026-11',monthly_salary:1500,scheduled_in:'08:00',scheduled_out:'17:00',grace_minutes:15});
 const body={days:[{date:'2026-11-23',actual_in:'08:20',actual_out:'17:05'}]};
 await admin.request(route+'/employees/'+person.id+'/days',{method:'PATCH',body});
 const result=await admin.request(route+'?person_id='+person.id+'&month=2026-11');
 assert.equal(result.days.find(d=>d.date==='2026-11-23').actual_in,'08:20');
 assert.equal(result.totals.offset_minutes,5);
 await admin.request('logout',{method:'POST'});
 assert.equal((await admin.fetch('me')).status,401);
}
