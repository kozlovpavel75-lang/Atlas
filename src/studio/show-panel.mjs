import {replaceShowSteps,SHOW_STEP_LIMIT} from '../core/show-settings.mjs';
import {gifStream,buildShow,showHtml} from '../core/show.mjs';
export function mountShow(api){
 const panel=document.createElement('details');panel.innerHTML='<summary>Режисер демонстрації</summary><p class="hint">Додавайте кроки з різних аркушів. Повний аркуш або накопичуване появлення вибраних об’єктів (без груп і TIME). Порядок зберігається разом із проєктом; HTML містить усі кадри, навіть ще не показані.</p><select id="show-mode" class="full"><option value="full">Повний аркуш</option><option value="reveal">Додати вибрані об’єкти</option></select><input id="show-caption" class="full" maxlength="500" placeholder="Підпис кроку"><label>Тривалість, с<input id="show-seconds" class="full" type="number" min="1" max="120" value="4"></label><select id="show-effect" class="full"><option value="none">Без ефекту</option><option value="fade">Плавна поява</option></select><button id="show-add" class="full">Додати крок</button><select id="show-list" size="5" class="full"></select><div class="row"><button id="show-up">Вгору</button><button id="show-down">Вниз</button><button id="show-remove">Вилучити</button></div><button id="show-clear" class="full">Очистити сценарій</button><button id="show-preview" class="full">Почати демонстрацію</button><button id="show-export" class="full">Автономний HTML</button><div class="row"><button id="show-gif">GIF</button><button id="show-mp4">MP4</button><button id="show-stopMedia" hidden>Скасувати</button></div><pre id="show-result" style="white-space:pre-wrap;overflow-wrap:anywhere;font:12px/1.4 Arial" aria-live="polite"></pre>';document.querySelector('.workspace .panel').append(panel);
 const $=id=>panel.querySelector('#show-'+id),result=$('result');let steps=[],owner=null,record=null,busy=false,frames=[],index=0,timer=null,playing=false;
 const dialog=document.createElement('dialog');dialog.style.cssText='width:95vw;height:92vh;max-width:none;max-height:none;background:var(--panel);color:var(--fg);border:1px solid var(--border);border-radius:8px;padding:12px';dialog.innerHTML='<div style="display:grid;grid-template-rows:auto 1fr auto;gap:10px;height:100%"><div style="display:flex;gap:12px;align-items:center"><strong id="show-title" style="flex:1"></strong><span id="show-count" aria-live="polite"></span><button id="show-close">Закрити</button></div><div style="min-height:0;display:grid;place-items:center;overflow:auto;background:var(--chrome)"><img id="show-image" alt="Схема" style="max-width:100%;max-height:100%;object-fit:contain"></div><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><button id="show-prev">Назад</button><button id="show-play">Пуск</button><button id="show-next">Далі</button><label><input id="show-motion" type="checkbox" checked> Ефекти</label><span id="show-note" style="flex:1;white-space:pre-wrap;overflow-wrap:anywhere"></span></div></div>';document.body.append(dialog);const d=id=>dialog.querySelector('#show-'+id);
 function stop(){clearTimeout(timer);timer=null;playing=false;d('play').textContent='Пуск';}
 function draw(){const f=frames[index];if(!f)return;const im=d('image');im.getAnimations().forEach(a=>a.cancel());im.src=f.uri;d('title').textContent=f.title;d('note').textContent=f.caption;d('count').textContent=(index+1)+' / '+frames.length;d('prev').disabled=index===0;d('next').disabled=index===frames.length-1;if(d('motion').checked&&f.effect==='fade'&&!matchMedia('(prefers-reduced-motion: reduce)').matches)im.animate([{opacity:.2},{opacity:1}],{duration:280});clearTimeout(timer);if(playing)timer=setTimeout(()=>{if(index+1<frames.length){index++;draw();}else stop();},f.seconds*1000);}
 function move(delta){stop();index=Math.max(0,Math.min(frames.length-1,index+delta));draw();}
 d('prev').onclick=()=>move(-1);d('next').onclick=()=>move(1);d('play').onclick=()=>{if(playing)stop();else{if(index===frames.length-1)index=0;playing=true;d('play').textContent='Пауза';draw();}};d('motion').onchange=()=>d('image').getAnimations().forEach(a=>a.cancel());d('close').onclick=()=>dialog.close();dialog.onclose=()=>{stop();frames=[];d('image').removeAttribute('src');};dialog.addEventListener('keydown',e=>{e.stopPropagation();if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();move(e.key==='ArrowLeft'?-1:1);}});
 function paint(selected){const el=$('list');el.replaceChildren(...steps.map((step,i)=>{const o=document.createElement('option'),s=api.history().project.sheets.find(s=>s.id===step.sheetId);o.value=String(i);o.textContent=(i+1)+'. '+(s?.name??'[Видалений аркуш]')+' · '+step.seconds+'с · '+step.mode+(step.caption?' · '+step.caption:'');return o;}));if(steps.length)el.selectedIndex=Math.max(0,Math.min(steps.length-1,selected??steps.length-1));}
 function refresh(){
   const h=api.history(),next=h.project.presentations?.[0]??null;
   if(h===owner&&record===next)return;
   if(h!==owner){if(dialog.open)dialog.close();result.textContent='';}
   owner=h;record=next;steps=next?.steps??[];paint($('list').selectedIndex);
 }
 function saveSteps(next,index){
   if(replaceShowSteps(api.history(),next))api.changed();
   paint(index);
 }
 const run=fn=>async()=>{if(busy)return;busy=true;try{refresh();await fn();}catch(e){result.textContent=e.message;}finally{busy=false;}};
 $('add').onclick=run(()=>{if(steps.length>=SHOW_STEP_LIMIT)throw Error('Максимум 32 кроки');const s=api.sheet(),mode=$('mode').value,seconds=Number($('seconds').value),ids=api.selection().map(e=>e.id);if(!Number.isInteger(seconds)||seconds<1||seconds>120)throw Error('Тривалість 1–120 секунд');if(mode==='reveal'&&(!ids.length||s.module==='TIME'||s.elements.some(e=>e.kind==='group'||e.parentGroupId)))throw Error('Виберіть об’єкти без груп; TIME не підтримує появлення');saveSteps([...steps,{sheetId:s.id,mode,seconds,effect:$('effect').value,caption:$('caption').value,ids:mode==='reveal'?ids:[]}]);result.textContent='Крок додано';});
 for(const [key,delta] of [['up',-1],['down',1]])$(key).onclick=run(()=>{const i=$('list').selectedIndex,j=i+delta;if(i>=0&&j>=0&&j<steps.length){const next=steps.slice();[next[i],next[j]]=[next[j],next[i]];saveSteps(next,j);}});
 $('remove').onclick=run(()=>{const i=$('list').selectedIndex;if(i>=0){saveSteps(steps.filter((_step,n)=>n!==i),i);}});$('clear').onclick=run(()=>{if(steps.length)saveSteps([]);result.textContent='Сценарій очищено';});
 function build(){const p=api.history().project,show=buildShow(p,steps,{measure:api.measure});result.textContent='Кадрів: '+show.frames.length+'\n'+show.warnings.slice(0,20).join('\n');return show;}
 $('preview').onclick=run(()=>{frames=build().frames;index=0;stop();dialog.showModal();draw();});
 let cancelMedia=false;
 $('stopMedia').onclick=()=>{cancelMedia=true;};
 async function media(kind){
  if(!window.atlasStudio)throw Error('Потрібен ATLAS Desktop');
  const project=api.history().project,show=build(),video=kind==='mp4';
  if(!confirm('Експортувати всі кадри та підписи без онлайн-підкладки? Перевірте конфіденційність даних. '+(video?'Запис відбудеться в реальному часі. Залиште вікно відкритим.':'')))return;
  const w=video?1920:960,h=video?1080:540,canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
  const ctx=canvas.getContext('2d',{alpha:false,willReadFrequently:!video});
  const gif=video?null:gifStream(w,h),parts=[];
  let recorder,stream,done,error,total=0;
  const check=()=>{
   if(error)throw error;
   if(cancelMedia||api.history().project!==project)throw Error('Експорт скасовано');
  };
  cancelMedia=false;$('stopMedia').hidden=false;
  try{
   if(video){
    const type=['video/mp4;codecs=avc1.420028','video/mp4'].find(t=>globalThis.MediaRecorder?.isTypeSupported(t));
    if(!type)throw Error('У цій версії Chromium немає кодека MP4. Доступні GIF та HTML.');
    stream=canvas.captureStream(25);
    recorder=new MediaRecorder(stream,{mimeType:type,videoBitsPerSecond:6500000});
    done=new Promise(resolve=>{recorder.onstop=resolve;});
    recorder.onerror=e=>{error=e.error||Error('Помилка запису MP4');};
    recorder.ondataavailable=({data})=>{
     total+=data.size;
     if(total>99*1024*1024)error=Error('Відео перевищує 99 МіБ. Скоротіть показ.');
     else if(data.size)parts.push(data);
    };
   }
   for(const [i,f] of show.frames.entries()){
    check();result.textContent=kind.toUpperCase()+' · '+(i+1)+' / '+show.frames.length;
    const im=new Image();im.src=f.uri;await im.decode();check();
    const pad=16,cap=f.caption?h*.09:0,k=Math.min((w-2*pad)/im.naturalWidth,(h-2*pad-cap)/im.naturalHeight);
    function paint(){
     ctx.fillStyle='#fff';ctx.fillRect(0,0,w,h);
     ctx.drawImage(im,(w-im.naturalWidth*k)/2,(h-cap-im.naturalHeight*k)/2,im.naturalWidth*k,im.naturalHeight*k);
     if(cap){ctx.fillStyle='#1d394d';ctx.font='600 '+Math.round(h*.033)+'px Arial';ctx.textAlign='center';ctx.fillText(f.caption,w/2,h-cap*.4,w-2*pad);}
    }
    paint();
    if(video){
     if(!i)recorder.start(500);
     const until=performance.now()+f.seconds*1000;
     while(performance.now()<until){check();paint();await new Promise(r=>setTimeout(r,40));}
    }else{
     gif.add(ctx.getImageData(0,0,w,h).data,f.seconds);
     await new Promise(r=>setTimeout(r,0));
    }
   }
   if(video){recorder.stop();await done;check();if(!total)throw Error('Порожній запис');}
   const data=video?new Uint8Array(await new Blob(parts).arrayBuffer()):gif.finish();check();
   result.textContent=await window.atlasStudio.exportSvg(data,'atlas-show.'+kind)?'Збережено':'Скасовано';
  }finally{
   if(recorder?.state==='recording')recorder.stop();
   stream?.getTracks().forEach(t=>t.stop());$('stopMedia').hidden=true;
  }
 }
 $('gif').onclick=run(()=>media('gif'));$('mp4').onclick=run(()=>media('mp4'));
 $('export').onclick=run(async()=>{const p=api.history().project,show=build();if(!confirm('HTML міститиме ВСІ кадри, включно з майбутніми кроками. Видимі підписи та вкладені схеми можуть бути конфіденційними. OSM онлайн не включається. Продовжити?\n'+show.warnings.slice(0,5).join('\n')))return;if(!window.atlasStudio)throw Error('Потрібен ATLAS Desktop');const data=new TextEncoder().encode(showHtml(p.title.slice(0,500),show));if(await window.atlasStudio.exportSvg(data,'atlas-presentation.html'))result.textContent='HTML збережено';});
 return refresh;
}

