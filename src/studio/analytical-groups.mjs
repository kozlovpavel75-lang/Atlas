import {analyticalGroups,groupPages,groupPaper,groupBundle} from '../core/analytical-groups.mjs';
import {papers} from '../core/composition.mjs';
import {rasterize} from './export-panel.mjs';

async function thumbnail(data){
 const im=new Image();im.src=data;await im.decode();
 const k=Math.min(1,160/Math.max(im.width,im.height)),c=document.createElement('canvas');
 c.width=Math.max(1,Math.round(im.width*k));c.height=Math.max(1,Math.round(im.height*k));
 const ctx=c.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(im,0,0,c.width,c.height);
 return c.toDataURL('image/jpeg',.91);
}

export async function openGroups({project,sheet,save,closeDesign,bundle=false,frame=sheet.printFrame}){
 const d=document.createElement('dialog');
 d.id='atlasGroups';
 d.innerHTML=`<style>
 #atlasGroups{width:96vw;height:93vh;max-width:1700px;background:#f5f8fa;color:#16364b;border:none;border-radius:12px;padding:14px}
 #atlasGroups[open]{display:grid;grid-template-rows:auto auto minmax(0,1fr) auto;gap:10px}
 #atlasGroups::backdrop{background:#081b2ccc}
 #atlasGroups .bar{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
 #atlasGroups select,#atlasGroups button{background:white;color:#17364c;border:1px solid #bbcdd6;border-radius:6px;padding:7px}
 #atlasGroups button.primary{background:#126460;color:white}
 #atlasGroups select{max-width:24vw}
 #atlasGroups .paper{overflow:auto;background:#d5e0e6;padding:10px}
 #atlasGroups img{display:block;max-width:none;margin:auto;cursor:grab;user-select:none;box-shadow:0 2px 10px #20304533}
 #atlasGroups output{flex:1;min-width:200px}
 </style>
 <div class="bar"><b>Аналітичні групи</b>
 <select id="edition" aria-label="Вміст друку"><option value="short">Стислий перелік</option><option value="full">Огляд + деталі</option></select>
 <select id="paper" aria-label="Папір"></select><select id="orient" aria-label="Орієнтація"><option value="wide">Альбомна</option><option value="tall">Книжкова</option></select>
 <button id="zoom">Збільшити</button><select id="page" aria-label="Сторінка"></select>
 <span style="flex:1"></span><button id="reset">Згрупувати заново</button><button id="close">Закрити</button></div>
 <div class="bar"><span>Перетягніть картку до групи або виберіть</span><select id="card" aria-label="Картка"></select> → <select id="target" aria-label="Група"></select><button id="move">Перенести</button>
 <button id="help" title="Зв’язок показано в обох картках. → від цієї картки, ← до неї, ↔ взаємний, — без напрямку. Номер вказує на іншу картку. Дружбу та партнерство показано як взаємні лише в цьому вигляді. PDF містить усі сторінки, SVG і PNG — поточну.">?</button></div>
 <div class="paper"><img draggable="false" alt="Аналітичні групи"></div>
 <div class="bar"><output aria-live="polite">Готуємо картки…</output><select id="format" aria-label="Формат експорту"><option>PDF</option><option>SVG</option><option>PNG</option></select><button id="export">Експортувати</button><button id="save" class="primary" title="Запам’ятати групи, формат та орієнтацію. Склад комплекту обирається перед друком.">Зберегти вигляд</button></div>`;
 document.body.append(d);
 const el=id=>d.querySelector('#'+id),img=d.querySelector('img'),out=d.querySelector('output');
 const full=()=>el('edition').value==='full';
 el('edition').value=bundle?'full':'short';
 const pref=sheet.analyticalView,photos=new Map(),moves=new Map(pref?.moves);
 for(const p of papers)el('paper').add(new Option(p,p));
 el('paper').value=pref?.paper??'A2';el('orient').value=pref?.landscape===false?'tall':'wide';
 const canvas=document.createElement('canvas').getContext('2d'),cache=new Map();
 function measure(t,size,bold){
  const key=[size,bold,t].join('|');
  if(!cache.has(key)){canvas.font=(bold?'bold ':'')+size+'px Arial, sans-serif';cache.set(key,canvas.measureText(t).width);}
  return cache.get(key);
 }
 let model,pages=[],page,url,big=false,held,ready=false;
 const config=()=>({paper:el('paper').value,landscape:el('orient').value==='wide',moves:[...moves]});
 function fit(){
  if(!page)return;
  const p=img.parentElement;
  img.style.width=(big?Math.max(p.clientWidth-24,page.w*1.55):Math.min(p.clientWidth-24,(p.clientHeight-24)*page.w/page.h))+'px';
 }
 const observer=new ResizeObserver(fit);observer.observe(img.parentElement);
 d.onclose=()=>{observer.disconnect();if(url)URL.revokeObjectURL(url);d.remove();};
 el('close').onclick=()=>d.close();
 el('help').onclick=()=>out.textContent=el('help').title;
 el('zoom').onclick=()=>{big=!big;el('zoom').textContent=big?'Вмістити':'Збільшити';fit();};
 function show(){
  page=pages[el('page').selectedIndex];if(!page)return;
  if(url)URL.revokeObjectURL(url);
  img.src=url=URL.createObjectURL(new Blob([page.svg],{type:'image/svg+xml'}));fit();
  out.textContent=(page.hits[0]?.jump!=null?'Натисніть групу для переходу. ':'')+'Карток '+model.nodes.size+'  ·  Зв’язків '+model.links.length+'  ·  Сторінок '+pages.length+'  ·  Від 10 пт. Початкова схема зберігається.';
 }
 function select(id){
  const n=model.nodes.get(id);if(!n)return;
  el('card').value=id;el('target').selectedIndex=model.groups.findIndex(g=>g.id===n.group);
 }
 function render(id=el('card').value){
  if(!ready)return;
  el('save').disabled=el('export').disabled=true;
  try{
   model=analyticalGroups(project,sheet,moves);
   el('card').replaceChildren();el('target').replaceChildren();
   for(const g of model.groups){
    el('target').add(new Option(g.label));
    for(const n of g.members)el('card').add(new Option(n.code+' '+n.label,n.id));
   }
   select(model.nodes.has(id)?id:el('card').value);
   pages=(full()?groupBundle:groupPages)(model,{...config(),measure,photos});
   let overviewCount=0;
   while(pages[overviewCount]?.hits[0]?.jump!=null)overviewCount++;
   el('page').replaceChildren(...pages.map((p,i)=>new Option(full()?(i<overviewCount?'Огляд '+(i+1):'Д'+(i+1-overviewCount)+' · Картки'):'Сторінка '+(i+1)+' / '+pages.length)));
   el('page').hidden=pages.length===1;
   el('page').selectedIndex=full()&&!id?0:Math.max(0,pages.findIndex(p=>p.hits.some(h=>h.id===id)));
   img.hidden=false;show();
   el('save').disabled=el('export').disabled=false;
  }catch(e){page=null;pages=[];el('page').replaceChildren();img.hidden=true;out.textContent=e.message;}
 }
 function move(id,target){
  if(!model?.nodes.has(id)||target===undefined||model.nodes.get(id).group===target)return;
  moves.set(id,target);render(id);
 }
 function hit(e){
  if(!page)return;
  const b=img.getBoundingClientRect(),x=(e.clientX-b.left)*page.w/b.width,y=(e.clientY-b.top)*page.h/b.height;
  return page.hits.find(h=>x>=h.x&&x<h.x+h.w&&y>=h.y&&y<h.y+h.h);
 }
 img.onpointerdown=e=>{
  const target=hit(e);
  if(target?.jump!=null){el('page').selectedIndex=target.jump;show();return;}
  held=target?.id;
  if(held){select(held);img.setPointerCapture(e.pointerId);}
 };
 img.onpointercancel=()=>{held=null;};
 img.onpointerup=e=>{if(held)move(held,hit(e)?.group);held=null;};
 el('move').onclick=()=>move(el('card').value,model?.groups[el('target').selectedIndex]?.id);
 el('card').onchange=()=>select(el('card').value);
 el('reset').onclick=()=>{moves.clear();render();};
 el('page').onchange=show;
 el('edition').onchange=el('paper').onchange=el('orient').onchange=()=>render('');
 el('save').onclick=()=>{
  try{save({...sheet,analyticalView:config()});d.close();closeDesign();}catch(e){out.textContent=e.message;}
 };
 el('export').onclick=async()=>{
  const type=el('format').value;
  if(!confirm('Експортувати '+type+' ('+(type==='PDF'?'усі сторінки':'поточна сторінка')+')? Видимі картки можуть містити приватні дані.'))return;
  try{
   let ok;
   if(type==='PDF')ok=await window.atlasStudio.exportVectorPdf(pages.map(({hits,cols,...p})=>p));
   else{
    const scale=Math.min(4,8192/Math.max(page.w,page.h),Math.sqrt(35900000/(page.w*page.h)));
    const data=type==='SVG'?new TextEncoder().encode(page.svg):await rasterize(page.svg,Math.floor(page.w*scale),Math.floor(page.h*scale),'image/png');
    ok=await window.atlasStudio.exportSvg(data,'ATLAS-groups-'+(el('page').selectedIndex+1)+'.'+type.toLowerCase());
   }
   out.textContent=ok?'Експорт завершено':'Експорт скасовано';
  }catch(e){out.textContent=e.message;}
 };
 el('save').disabled=el('export').disabled=true;
 d.showModal();
 try{
  const initial=analyticalGroups(project,sheet,moves);
  if(bundle&&papers.includes(frame?.paper)){
   el('paper').value=frame.paper;
   el('orient').value=frame.landscape?'wide':'tall';
  }else if(!pref){
   const suggestion=groupPaper(initial,measure);
   if(suggestion){
    el('paper').value=suggestion.paper;
    el('orient').value=suggestion.landscape?'wide':'tall';
   }
  }
  for(const n of initial.nodes.values()){
   if(!d.open)return;
   if(n.photo)photos.set(n.id,await thumbnail(n.photo));
  }
  if(d.open){ready=true;render('');}
 }catch(e){out.textContent=e.message;}
}
