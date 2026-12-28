import {compareSheets,makeTemplate,insertTemplate,preflight} from '../core/review.mjs';
import {renderSheet} from '../core/render.mjs';
import {resolvedLabel} from '../core/project.mjs';
export function mountReview(api){
 const panel=document.createElement('details');panel.innerHTML='<summary>Перевірка, порівняння, шаблони</summary><button class="full" id="rv-split">Два аркуші поруч</button><details><summary>Порівняти версії</summary><p class="hint">Збережіть контрольний стан у пам’яті або виберіть інший аркуш того ж модуля. Ручне зіставлення: ID зліва, пробіл, ID справа; один рядок на пару. Знімок видаляється при зміні проєкту.</p><button id="rv-capture" class="full">Зафіксувати поточну версію</button><button id="rv-clear" class="full">Очистити порівняння</button><select id="rv-left" class="full"></select><textarea id="rv-pairs" style="width:100%;height:60px" placeholder="ID_ліва ID_права"></textarea><button id="rv-compare" class="full">Порівняти з поточним</button><div id="rv-preview" style="display:grid;grid-template-columns:1fr 1fr;gap:4px"></div><div id="rv-diff" style="max-height:280px;overflow:auto"></div></details><details><summary>Власний шаблон</summary><p class="hint">Лише прості фігури та стрілки без груп, назви замінюються заготовками; факти, джерела й вкладення не переносяться. Геометрія, зокрема прихованих фігур, може бути чутливою.</p><button id="rv-save" class="full">Зберегти шаблон</button><input id="rv-file" type="file" class="full" accept=".atlas-template,.json"><input id="rv-name" class="full" value="Новий шаблон" maxlength="200"><button id="rv-load" class="full">Імпортувати шаблон</button></details><button id="rv-check" class="full">Передекспортна перевірка</button><pre id="rv-result" style="white-space:pre-wrap;overflow-wrap:anywhere;font:12px/1.4 Arial" aria-live="polite"></pre>';document.querySelector('.workspace .panel').append(panel);
 const $=id=>panel.querySelector('#rv-'+id),result=$('result');let owner=null,baseline=null;const run=f=>async()=>{try{await f();}catch(e){result.textContent=e.message;}};
 function clear(){baseline=null;$('preview').replaceChildren();$('diff').replaceChildren();$('pairs').value='';}
 function refresh(){const h=api.history();if(owner!==h){clear();owner=h;result.textContent='';$('file').value='';}const s=api.sheet(),el=$('left'),old=el.value;el.replaceChildren(...[...(baseline?[{id:'@snapshot',name:'Зафіксована REV '+baseline.project.revision}]:[]),...h.project.sheets.filter(x=>x.id!==s.id&&x.module===s.module)].map(x=>{const o=document.createElement('option');o.value=x.id;o.textContent=x.name;return o;}));if([...el.options].some(o=>o.value===old))el.value=old;}
 $('split').onclick=run(()=>{
  const project=api.history().project,active=api.sheet().id,dialog=document.createElement('dialog');
  dialog.style.cssText='width:96vw;max-width:96vw;height:92vh;max-height:92vh;padding:14px';
  const close=document.createElement('button');close.textContent='Закрити';close.onclick=()=>dialog.close();
  const linked=document.createElement('input');linked.type='checkbox';linked.checked=true;
  const label=document.createElement('label');label.append(linked,' Синхронний огляд · колесо змінює масштаб, перетягування зсуває, два кліки скидають');
  const grid=document.createElement('div');grid.style.cssText='display:grid;grid-template-columns:repeat(2,minmax(0,1fr));height:calc(100% - 60px);gap:10px;margin-top:8px';
  dialog.append(close,label,grid);
  const panes=[];
  const apply=p=>{p.img.style.transform='translate('+p.x*100+'%,'+p.y*100+'%) scale('+p.z+')';};
  const move=(p,x,y,z)=>{for(const t of panes)if(t===p||linked.checked){Object.assign(t,{x,y,z});apply(t);}};
  const dispose=()=>{for(const p of panes)if(p.url)URL.revokeObjectURL(p.url);dialog.remove();};
  dialog.onclose=dispose;
  try{
   for(const initial of [active,project.sheets.find(s=>s.id!==active)?.id??active]){
    const panel=document.createElement('div'),select=document.createElement('select'),box=document.createElement('div'),img=document.createElement('img');
    select.style.width='100%';select.setAttribute('aria-label',panes.length?'Правий аркуш':'Лівий аркуш');
    for(const s of project.sheets)select.add(new Option(s.name,s.id));
    select.value=initial;
    box.style.cssText='overflow:hidden;position:relative;background:white;height:calc(100% - 40px);cursor:grab;touch-action:none';
    img.style.cssText='position:absolute;width:100%;height:100%;object-fit:contain;pointer-events:none';
    box.append(img);panel.append(select,box);grid.append(panel);
    const p={img,x:0,y:0,z:1};panes.push(p);
    const load=()=>{
     const svg=renderSheet(project,select.value,{target:'export'}).svg;
     const url=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml'}));
     if(p.url)URL.revokeObjectURL(p.url);
     p.url=url;img.src=url;img.alt=select.selectedOptions[0].text;move(p,0,0,1);
    };
    select.onchange=run(()=>{try{load();}catch(e){dialog.close();throw e;}});load();
    box.onwheel=e=>{
     e.preventDefault();const r=box.getBoundingClientRect(),z=Math.min(24,Math.max(1,p.z*Math.exp(-e.deltaY*.002))),k=z/p.z;
     const x=(e.clientX-r.left)/r.width-.5,y=(e.clientY-r.top)/r.height-.5;
     move(p,x+(p.x-x)*k,y+(p.y-y)*k,z);
    };
    box.onpointerdown=e=>box.setPointerCapture(e.pointerId);
    box.onpointermove=e=>{if(box.hasPointerCapture(e.pointerId))move(p,p.x+e.movementX/box.clientWidth,p.y+e.movementY/box.clientHeight,p.z);};
    box.ondblclick=()=>move(p,0,0,1);
   }
   document.body.append(dialog);dialog.showModal();
  }catch(e){dispose();throw e;}
 });
 $('capture').onclick=run(()=>{const p=api.history().project;if(JSON.stringify(p).length>8000000)throw Error('Знімок завеликий');baseline={project:p,id:api.sheet().id};refresh();$('left').value='@snapshot';result.textContent='Зафіксовано REV '+p.revision;});
 $('clear').onclick=run(()=>{clear();refresh();result.textContent='Очищено';});
 $('compare').onclick=run(()=>{const b=api.history().project,bid=api.sheet().id,k=$('left').value,a=k==='@snapshot'?baseline?.project:b,aid=k==='@snapshot'?baseline?.id:k;if(!a||!aid)throw Error('Оберіть ліву схему');const pairs=$('pairs').value.split(/\r?\n/).filter(t=>t.trim()).map(t=>t.trim().split(/\s+/)),r=compareSheets(a,aid,b,bid,{pairs}),left=a.sheets.find(s=>s.id===aid),right=b.sheets.find(s=>s.id===bid),lm=new Map(left.elements.map(e=>[e.id,e])),rm=new Map(right.elements.map(e=>[e.id,e]));$('preview').replaceChildren();$('diff').replaceChildren();for(const [p,id,key] of [[a,aid,'left'],[b,bid,'right']]){const box=document.createElement('div'),caption=document.createElement('div');caption.textContent=(key==='left'?'Було':'Стало')+' · REV '+p.revision;box.append(caption);const svg=renderSheet(p,id,{target:'screen',selection:r.rows.filter(x=>x.status!=='unchanged').map(x=>x[key]).filter(Boolean)}).svg;if(svg.length<=2000000){const view=document.createElement('img');view.alt='Попередній перегляд '+key;view.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);view.style.cssText='display:block;width:100%;height:auto';box.append(view);}else box.append(document.createTextNode('Перегляд завеликий'));$('preview').append(box);}
 const counts={added:0,removed:0,changed:0,unchanged:0};for(const x of r.rows){counts[x.status]++;const row=document.createElement('div'),tag=document.createElement('strong');tag.textContent={added:'Додано',removed:'Видалено',changed:'Змінено',unchanged:'Без змін'}[x.status];tag.dataset.status=x.status;const aLabel=x.left?resolvedLabel(a,lm.get(x.left)): '',bLabel=x.right?resolvedLabel(b,rm.get(x.right)):'';row.append(tag,document.createTextNode(' · '+aLabel+' → '+bLabel+(x.factsChanged?' · факти':'')+(x.appearanceChanged?' · оформлення/зв’язки':'')+'\n'+(x.left??'—')+' / '+(x.right??'—')));row.className='review-diff-row';$('diff').append(row);}result.textContent='Додано '+counts.added+' · видалено '+counts.removed+' · змінено '+counts.changed+' · без змін '+counts.unchanged+(r.sheetChanged?'\nЗмінено параметри аркуша':'');});
 $('save').onclick=run(async()=>{const t=makeTemplate(api.history().project,api.sheet().id);if(!confirm('Зберегти геометрію всіх базових фігур і стрілок, включно з прихованими? Назви, факти та вкладення не включаються.'))return;const data=new TextEncoder().encode(JSON.stringify(t,null,2));if(window.atlasStudio){if(await window.atlasStudio.exportSvg(data,'atlas.atlas-template'))result.textContent='Шаблон збережено';}else{const url=URL.createObjectURL(new Blob([data],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download='atlas.atlas-template';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}});
 $('load').onclick=run(async()=>{const f=$('file').files[0],h=api.history(),revision=h.project.revision;if(!f||f.size>1000000)throw Error('Оберіть шаблон до 1 МБ');const t=JSON.parse(await f.text());if(api.history()!==h||h.project.revision!==revision)throw Error('Проєкт змінився');const id=insertTemplate(h,{revision,template:t,name:$('name').value});$('file').value='';api.openSheet(id);result.textContent='Шаблон імпортовано';});
 $('check').onclick=run(()=>{const r=preflight(api.history().project,api.sheet().id);result.textContent=r.length?r.map(x=>x.code+': '+x.message+(x.elementId?' ['+x.elementId+']':'')).join('\n'):'Попереджень не знайдено (не гарантія відсутності помилок)';});
 return refresh;
}

