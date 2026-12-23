import { exportImages } from '/reminder-image.js';
const groups = {
  party:['مواعيد الحفلات','مناسبة أو اسم صاحب الحفل','قاعة الحفل','calendar'],
  court:['مواعيد القضايا','اسم القضية أو رقمها','المحكمة أو رابط الجلسة','file'],
  other:['مواعيد أخرى','عنوان الموعد','المكان أو رابط اللقاء','clock'],
};
const date = new Intl.DateTimeFormat('ar-EG',{weekday:'long',day:'numeric',month:'long',year:'numeric',timeZone:'Asia/Riyadh',numberingSystem:'latn'});
const clock = time => (Number(time.slice(0,2))%12 || 12) + time.slice(2) + (Number(time.slice(0,2))<12?' ص':' م');
const base = '/api/reminders';

export async function renderReminders(ctx,id) {
  const {root,api,icon,escape:e,dialog,toast} = ctx;
  let {rows,today} = await api(base);
  if(!root.isConnected) return;
  const target = rows.find(r=>r.id===id);
  let group = target?.category || 'party', selected = new Set();
  root.innerHTML=`<div class="rm">
    <header class="rm-hero"><div><h1>التذكيرات</h1><p>مواعيدي الخاصة · بتوقيت الرياض</p></div>
      <button class="button primary" data-new>${icon('plus')} إضافة موعد</button></header>
    <nav aria-label="فئات التذكيرات" class="rm-tabs"></nav>
    <section class="panel rm-panel">
      <div class="rm-tools"><label>${icon('search')}<input type="search" placeholder="بحث في المواعيد" aria-label="بحث في المواعيد"></label>
      <select aria-label="عرض المواعيد"><option value="future">اليوم والقادمة</option><option value="all">كل المواعيد</option><option value="past">السابقة</option><option value="done">المنجزة</option><option value="trash">المحذوفة</option></select>
      <button class="button primary" data-export>${icon('download',17)} تصدير صورة <span></span></button></div>
      <div class="rm-bulk"><label><input type="checkbox" data-all> تحديد المعروض</label><small></small><button data-clear>إلغاء التحديد</button></div>
      <div class="rm-list"></div>
    </section></div>`;
  const $=s=>root.querySelector(s), search=$('input[type=search]'), mode=$('select'), all=$('[data-all]');
  if(target) mode.value=target.deleted?'trash':'all';
  let visible=[];
  function counts(){
    const count=visible.filter(r=>selected.has(r.id)).length;
    all.disabled=!visible.length;
    all.checked=count>0&&count===visible.length;
    all.indeterminate=!!count&&!all.checked;
    $('[data-export]').disabled=!count;
    $('[data-export] span').textContent=count?'('+count+')':'';
    $('[data-clear]').hidden=!count;
    $('.rm-bulk small').textContent='عدد المواعيد '+visible.length;
  }
  function draw(){
    $('.rm').className='rm rm-'+group;
    $('.rm-tabs').innerHTML=Object.entries(groups).map(([k,[name,,,symbol]])=>`<button data-group="${k}" aria-pressed="${k===group}">${icon(symbol,21)}${name}<b>${rows.filter(r=>r.category===k&&!r.deleted&&!r.done&&r.day>=today).length}</b></button>`).join('');
    const term=search.value.trim().toLowerCase();
    visible=rows.filter(r=>r.category===group && (mode.value==='trash'?r.deleted:!r.deleted&&
      (mode.value==='all'||(mode.value==='done'?r.done:!r.done&&(mode.value==='past'?r.day<today:r.day>=today)))) &&
      [r.title,r.location,r.notes,r.day].join(' ').toLowerCase().includes(term));
    if(mode.value==='past')visible.reverse();
    selected=new Set(visible.filter(r=>selected.has(r.id)).map(r=>r.id));
    $('.rm-list').innerHTML=visible.map(r=>`<article data-id="${r.id}" class="${r.id===id?'rm-focus':''}">
      ${r.deleted?'':`<input type="checkbox" aria-label="تحديد ${e(r.title)}" ${selected.has(r.id)?'checked':''}>`}
      <div class="rm-when"><strong>${clock(r.time)}</strong><small>${r.day===today?'اليوم':date.format(new Date(r.day))}</small></div>
      <div class="rm-text"><h3>${e(r.title)} ${r.done?'<small>تمّ</small>':''}</h3>
      ${r.location?`<p dir="auto">${e(r.location)}</p>`:''}
      ${r.notes?`<details><summary>ملاحظات خاصة</summary><p>${e(r.notes)}</p></details>`:''}</div>
      <div class="rm-actions">${r.deleted?'<button class="button secondary" data-task="restore">استرجاع</button>':`
      <button class="button secondary" data-task="done">${r.done?'إعادة فتح':'تمّ'}</button>
      <button class="icon-button" data-task="edit" aria-label="تعديل الموعد">${icon('pencil',17)}</button>
      <button class="icon-button" data-task="delete" aria-label="حذف الموعد">${icon('trash',17)}</button>`}</div>
      </article>`).join('')||`<div class="rm-empty">${icon(groups[group][3],36)}<h3>لا توجد مواعيد هنا</h3>
      ${term||mode.value!=='future'?'<button class="button secondary" data-reset>عرض كل المواعيد</button>':'<button class="button secondary" data-new>إضافة أول موعد</button>'}</div>`;
    $('.rm-bulk').hidden=$('[data-export]').hidden=mode.value==='trash';
    counts();
  }
  async function save(r,body,node){
    const result=await api(r?base+'/'+r.id:base,{method:r?'PATCH':'POST',body:{...body,revision:r?.revision}});
    node?.close();
    if(!ctx.isAccountCurrent()||!root.isConnected)return;
    if(body.category){
      group=body.category; search.value=''; selected.clear();
      mode.value=body.day<today||r?.done?'all':'future'; id=result.id;
    }
    try{
      ({rows,today}=await api(base));
      draw();
      if(!body.deleted)toast('تم الحفظ.');
    }catch{toast('تم الحفظ. حدّث الصفحة لإظهار التغييرات.','error');}
  }
  function editor(r){
    const category=r?.category||group;
    const node=dialog(r?'تعديل الموعد':'إضافة موعد',`<form class="rm-form">
      <label>القسم<select name="category">${Object.entries(groups).map(([k,[name]])=>`<option value="${k}" ${category===k?'selected':''}>${name}</option>`).join('')}</select></label>
      <label>العنوان<input name="title" required maxlength="100" value="${e(r?.title)}"></label>
      <div><label>التاريخ<input type="date" name="day" required value="${r?.day||today}"></label>
      <label>الوقت بتوقيت الرياض<input type="time" name="time" required value="${r?.time||''}"></label></div>
      <label>المكان<input name="location" maxlength="100" value="${e(r?.location)}"></label>
      <label>ملاحظات خاصة · لن تظهر في الصورة<textarea rows="2" name="notes" maxlength="2000">${e(r?.notes)}</textarea></label>
      <p class="form-error" role="alert"></p><button class="button primary">حفظ الموعد</button></form>`);
    const f=node.querySelector('form'), fields=f.elements;
    fields.category.onchange=()=>{
      const [,title,place]=groups[fields.category.value];
      fields.namedItem('title').placeholder=title;
      fields.namedItem('location').placeholder=place;
    };
    fields.category.onchange();
    f.onsubmit=async ev=>{
      ev.preventDefault();
      const btn=f.querySelector('button');btn.disabled=true;
      try{await save(r,Object.fromEntries(new FormData(f)),node)}
      catch(err){f.querySelector('p').textContent=Object.values(err.fields||{}).join(' ')||err.message;btn.disabled=false}
    };
  }
  search.oninput=mode.onchange=draw;
  all.onchange=()=>{selected=new Set(all.checked?visible.map(r=>r.id):[]);draw()};
  $('.rm-list').onchange=ev=>{
    if(!ev.target.matches('input[type=checkbox]'))return;
    const key=ev.target.closest('article').dataset.id;
    if(ev.target.checked)selected.add(key);else selected.delete(key);
    counts();
  };
  root.onclick=async ev=>{
    const btn=ev.target.closest('button');if(!btn)return;
    const d=btn.dataset;
    if(d.group||'reset'in d){
      if(d.group)group=d.group;
      selected.clear();mode.value=d.group?'future':'all';search.value='';return draw();
    }
    if('new'in d)return editor();
    if('clear'in d){selected.clear();return draw()}
    if('export'in d)return exportImages(ctx,group,groups[group][0],visible.filter(r=>selected.has(r.id)).sort((a,b)=>(a.day+a.time).localeCompare(b.day+b.time)),clock);
    const r=visible.find(r=>r.id===btn.closest('article')?.dataset.id);
    if(!r)return;
    if(d.task==='edit')return editor(r);
    if(d.task==='delete')return ctx.confirmRemoval('حذف الموعد','نقل «'+r.title+'» إلى المحذوفات؟',()=>save(r,{deleted:true}),()=>{});
    btn.disabled=true;
    try{await save(r,d.task==='done'?{done:!r.done}:{deleted:false})}catch(err){toast(err.message,'error');btn.disabled=false}
  };
  draw();
  $('.rm-focus')?.scrollIntoView({block:'nearest'});
}
