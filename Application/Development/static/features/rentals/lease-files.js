import { maxAttachmentBytes, maxAttachmentMiB } from '/attachment-limits.js';
import { openDocumentPreview } from '/company-documents.js';

async function preview(ctx,source,file) {
  const title='عقد الإيجار · نسخة '+file.version;
  if(file.mime_type!=='application/pdf')return openDocumentPreview(ctx,{
    title,name:file.original_filename,filename:file.original_filename,source:source+'/preview',download:source+'/download',
  });
  const node=ctx.dialog(title,`<div class="rm-actions"><button class="button primary" data-print disabled>طباعة</button>
    <a class="button secondary" href="${source}/download" download>تنزيل</a></div>
    <div class="document-pdf-preview">جارٍ تحميل العقد…</div>`);
  node.classList.add('document-preview-dialog');
  const area=node.querySelector('.document-pdf-preview');
  try{
    const {mountPdfPreview}=await import('/pdf-preview.js');
    await mountPdfPreview(area,source+'/preview',{title,printButton:node.querySelector('[data-print]')});
  }catch{area.textContent='تعذّرت المعاينة. يمكنك تنزيل العقد.'}
}

export function mount(ctx,contract,editable,url){
  const {escape:e,icon,root}=ctx;
  const container=root.querySelector('[data-lease-files]');
  const base=url+'/attachments';
  function item(file){
    const source=base+'/'+file.id;
    return `<div class="lease-row">
      <div><strong><bdi>${e(file.original_filename)}</bdi></strong>
      <small>نسخة ${file.version} · ${ctx.formatDate(file.uploaded_at)} · ${e(file.uploaded_by)} · ${Math.ceil(file.size/1024)} ك.ب</small></div>
      <div class="rm-actions"><button class="button secondary" data-view="${file.id}">${icon('file',16)}معاينة</button>
      <a class="button secondary" href="${source}/download" download>${icon('download',16)}تنزيل</a>
      ${editable?`<button type="button" class="button danger" data-delete-lease="${file.id}">${icon('trash',16)}حذف المرفق</button>`:''}</div></div>`;
  }
  const [latest,...history]=contract.attachments;
  container.innerHTML=`<section class="panel lease-files"><header><h2>${icon('file')} نسخة عقد الإيجار</h2>
    ${editable?`<button class="button secondary" data-attach>${icon('upload',17)}${latest?'رفع نسخة جديدة':'إرفاق العقد'}</button>`:''}</header>
    ${latest?item(latest):'<small>لم تُرفق نسخة حتى الآن.</small>'}
    ${history.length?`<details><summary>النسخ السابقة (${history.length})</summary>${history.map(item).join('')}</details>`:''}</section>`;
  container.onclick=ev=>{
    const btn=ev.target.closest('button');if(!btn)return;
    const file=contract.attachments.find(v=>v.id===btn.dataset.view);
    if(file)return preview(ctx,base+'/'+file.id,file);
    const target=contract.attachments.find(v=>v.id===btn.dataset.deleteLease);
    if(editable && target){
      const message = 'نقل «'+target.original_filename+'» (نسخة '+target.version+') إلى سلة المحذوفات؟ سيبقى العقد والدفعات وباقي المرفقات كما هي. يمكن لمسؤول النظام استرجاع هذه النسخة.';
      return ctx.confirmRemoval('حذف المرفق فقط', message, async ()=>{
        if(!ctx.isAccountCurrent() || !container.isConnected)throw new Error('أعد فتح العقد.');
        try {
          const result=await ctx.api(base+'/'+target.id,{method:'DELETE'});
          contract.attachments=result.attachments??contract.attachments.filter(v=>v.id!==target.id);
        } catch(error) {
          if(error.status!==404)throw error;
          const current=await ctx.api(url);
          if(current.attachments.some(v=>v.id===target.id)){
            throw new Error('الخادم لم يتعرّف على طلب حذف المرفق. شغّل إصدار الخادم المحدّث ثم أعد تحميل الصفحة.');
          }
          contract.attachments=current.attachments;
        }
      }, async ()=>{
        if(!ctx.isAccountCurrent() || !container.isConnected)return;
        mount(ctx,contract,editable,url);
      });
    }
    if(!editable||!btn.hasAttribute('data-attach'))return;
    const node=ctx.dialog('إرفاق عقد الإيجار',`<form class="rm-form"><strong>${e(contract.tenant_name)} · ${e(contract.number)}</strong>
      <label>اختر العقد PDF أو صورة JPG أو PNG حتى ${maxAttachmentMiB} ميجابايت
        <input type="file" required accept=".pdf,.jpeg,.jpg,.png"></label>
      <small>سيُحفظ الملف كنسخة جديدة وتظل النسخ السابقة متاحة.</small><p class="form-error" role="alert"></p>
      <button class="button primary">حفظ المرفق</button></form>`);
    const f=node.querySelector('form'),submit=f.querySelector('button');
    f.onsubmit=async event=>{
      event.preventDefault();if(submit.disabled)return;
      submit.disabled=true;submit.textContent='جارٍ الرفع…';
      try{
        const picked=f.querySelector('input').files[0];
        if(!picked.size||picked.size>maxAttachmentBytes)throw new Error('راجع حجم الملف.');
        const data=await new Promise((resolve,reject)=>{
          const reader=new FileReader();
          reader.onload=()=>resolve(reader.result.split(',')[1]);
          reader.onerror=()=>reject(new Error('تعذّرت قراءة الملف.'));
          reader.readAsDataURL(picked);
        });
        if(!node.open||!ctx.isAccountCurrent())return;
        await ctx.api(base,{method:'POST',body:{file:{name:picked.name,data}}});
        node.close();
        if(!root.isConnected||!ctx.isAccountCurrent())return;
        ctx.toast('تم إرفاق نسخة العقد.');
        try{
          contract.attachments=(await ctx.api(url)).attachments;
          if(container.isConnected)mount(ctx,contract,editable,url);
        }catch{ctx.toast('تم الحفظ. حدّث الصفحة لعرض النسخة.','error')}
      }catch(err){
        f.querySelector('p').textContent=err.fields?.file||err.message;
        submit.disabled=false;submit.textContent='حفظ المرفق';
      }
    };
  };
}
