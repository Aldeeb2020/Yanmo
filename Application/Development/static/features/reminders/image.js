const themes={
  party:['#69293f','#fdf6ef','#f0c785','المناسبات'],
  court:['#182e48','#eff3f7','#e0bd80','جدول الجلسات'],
  other:['#0b524d','#eff8f4','#9de4c7','جدول المواعيد'],
};
const day=new Intl.DateTimeFormat('ar-EG',{day:'numeric',month:'long',year:'numeric',numberingSystem:'latn',timeZone:'Asia/Riyadh'});
const weekday=new Intl.DateTimeFormat('ar-EG',{weekday:'long',timeZone:'Asia/Riyadh'});

function paint(canvas,category,heading,rows,page,total,clock){
  const [ink,paper,gold,caption]=themes[category];
  const party=category==='party',court=category==='court';
  const c=canvas.getContext('2d');
  function font(px,weight){c.font=weight+' '+px+'px "IBM Plex Sans Arabic", sans-serif'}
  function text(value,x,y,px,weight,color,align='right'){
    font(px,weight);c.fillStyle=color;c.textAlign=align;c.fillText(value,x,y);
  }
  function box(x,y,w,h,r,color,stroke=false){
    c.beginPath();c.roundRect(x,y,w,h,r);
    if(stroke){c.strokeStyle=color;c.stroke()}else{c.fillStyle=color;c.fill()}
  }
  function lines(value,px,weight,max){
    font(px,weight);
    const result=[];let line='';
    for(const word of (value||'').split(/\s+/)){
      if(line&&c.measureText(line+' '+word).width>max){result.push(line);line=''}
      if(line)line+=' ';
      for(const letter of word){
        if(c.measureText(line+letter).width>max){result.push(line);line=''}
        line+=letter;
      }
    }
    if(line)result.push(line);
    return result;
  }
  const parts=rows.map(r=>{
    const title=lines(r.title,35,700,592),place=lines(r.location,27,400,592);
    return {r,title,place,height:Math.max(181,64+title.length*51+place.length*41)};
  });
  const start=court?328:295;
  canvas.width=1080;canvas.height=start+parts.reduce((h,p)=>h+p.height+(court?0:22),0)+104;
  const h=canvas.height;
  c.direction='rtl';c.lineWidth=2;
  box(0,0,1080,h,0,paper);box(0,0,1080,248,0,ink);
  if(party){
    for(const x of [47,1033]){
      c.save();c.translate(x,120);c.strokeStyle=gold;
      for(let i=0;i<12;i++){c.rotate(Math.PI/6);c.beginPath();c.ellipse(0,-80,26,80,0,0,Math.PI*2);c.stroke()}
      c.restore();
    }
    text(caption,540,72,28,500,gold,'center');
    text(heading,540,163,65,700,'white','center');
    text('✦',540,222,33,400,gold,'center');
    box(20,265,1040,h-285,22,'#d9b894',true);
  }else{
    text(caption,1008,82,28,500,gold);
    text(heading,1008,171,64,700,'white');
    if(court){
      c.fillStyle=gold;c.beginPath();c.moveTo(72,94);c.lineTo(172,43);c.lineTo(272,94);c.fill();
      for(let i=0;i<4;i++)box(92+48*i,106,16,67,2,gold);
      box(72,184,200,10,2,gold);box(0,242,1080,6,0,gold);
      text('اليوم والوقت',985,302,26,600,ink);text('القضية ومكان الجلسة',663,302,26,600,ink);
    }else{
      for(let i=0;i<4;i++)box(62-i*32,28-i*32,190+i*64,190+i*64,95+i*32,'#ffffff30',true);
      c.strokeStyle=gold;c.lineWidth=8;c.beginPath();c.moveTo(157,65);c.lineTo(157,125);c.lineTo(116,148);c.stroke();c.lineWidth=2;
      box(997,start,5,h-start-122,2,'#a7cfc3');
    }
  }
  let y=start;
  parts.forEach(({r,title,place,height},i)=>{
    const right=party||court?982:934;
    const middle=y+height/2;
    box(54,y,party||court?972:912,height,court?0:24,court&&i%2?'#e4ebf1':'#ffffff');
    if(party)box(54,y,972,height,24,'#edd6c2',true);
    if(!party&&!court)box(984,middle-15,30,30,15,ink);
    box(705,y+22,2,height-44,0,party?'#efdace':'#cfdedf');
    const d=new Date(r.day);
    text(weekday.format(d),right,middle-36,31,700,ink);
    text(day.format(d),right,middle+7,26,500,'#46515b');
    text(clock(r.time),right,middle+58,34,700,ink);
    let baseline=middle-(title.length*51+place.length*41)/2+36;
    for(const line of title){text(line,663,baseline,35,700,ink);baseline+=51}
    for(const line of place){text(line,663,baseline,27,400,'#566069');baseline+=41}
    y+=height+(court?0:22);
  });
  text('توقيت الرياض',1007,h-49,24,500,ink);
  text(total>1?'صفحة '+page+' من '+total:'عدد المواعيد '+rows.length,73,h-49,24,500,ink,'left');
}

export async function exportImages(ctx,category,heading,rows,clock){
  if(!rows.length)return;
  const pages=Math.ceil(rows.length/6);
  const node=ctx.dialog('معاينة الصورة',`<div class="rm-preview">
    <p>راجع العناوين والأماكن قبل المشاركة. لا تظهر الملاحظات الخاصة في الصورة.</p>
    <canvas aria-label="${heading}"></canvas>
    <div class="rm-actions"><button class="button secondary" data-prev>السابق</button>
      <span></span><button class="button secondary" data-next>التالي</button>
      <button class="button primary" data-save>تنزيل الصورة PNG</button></div></div>`);
  const canvas=node.querySelector('canvas'),save=node.querySelector('[data-save]');
  const prev=node.querySelector('[data-prev]'),next=node.querySelector('[data-next]');
  let index=0;
  function show(){
    paint(canvas,category,heading,rows.slice(index*6,index*6+6),index+1,pages,clock);
    prev.disabled=index===0;next.disabled=index===pages-1;
    prev.hidden=next.hidden=pages===1;
    node.querySelector('.rm-actions span').textContent=pages>1?'صورة '+(index+1)+' من '+pages:'';
    save.disabled=false;
  }
  save.disabled=prev.disabled=next.disabled=true;
  next.onclick=()=>{index++;show()};prev.onclick=()=>{index--;show()};
  save.onclick=()=>{
    const filename=heading+' - '+rows[index*6].day+' - '+(index+1)+'.png';
    canvas.toBlob(blob=>{
      if(!blob||!node.open)return;
      const a=document.createElement('a');
      a.href=URL.createObjectURL(blob);a.download=filename;a.click();
      setTimeout(()=>URL.revokeObjectURL(a.href),30000);
    });
  };
  await document.fonts.ready;
  if(node.open)show();
}
