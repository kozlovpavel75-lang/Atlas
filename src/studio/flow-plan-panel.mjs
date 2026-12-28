import {insertGraph} from '../core/export-tools.mjs';
import {projectPlan,bpmnGraph,roomSchedule,addLane,setProcess,checkFlow,importFlow,calibratePlan,addPlanMark,planMeasure} from '../core/flow-plan.mjs';
export function mountFlowPlan(api){const panel=document.createElement('section');panel.hidden=true;panel.innerHTML=`<div id="fp-flow"><details><summary>BPMN 2.0</summary><input class="full" id="fp-xml" type="file" accept=".xml,.bpmn"><button class="full" id="fp-bpmn">Імпортувати процес</button></details><h2>FLOW · процеси</h2><details><summary>Доріжки та картки</summary><input id="fp-lane" class="full" placeholder="Назва доріжки"><input id="fp-box" class="full" value="0,0,900,220" placeholder="x,y,ширина,висота"><button id="fp-addlane" class="full">Додати доріжку</button><select id="fp-role" class="full"><option value="step">Дія</option><option value="start">Початок</option><option value="end">Кінець</option><option value="decision">Рішення</option><option value="subprocess">Підпроцес</option></select><input id="fp-assignee" class="full" placeholder="Виконавець"><textarea id="fp-desc" style="width:100%" placeholder="Опис"></textarea><input id="fp-duration" type="number" min="0" class="full" placeholder="Тривалість (хв)"><select id="fp-target" class="full"></select><button id="fp-read" class="full">Читати вибрану картку</button><button id="fp-card" class="full">Зберегти вибрану картку</button><button id="fp-goto" class="full">Відкрити підпроцес</button></details><button id="fp-check" class="full">Перевірити схему</button><details><summary>Mermaid і PlantUML</summary><p class="hint">PlantUML — від @startuml до @enduml, блоки rectangle "Назва" as A та стрілки A --&gt; B на окремих рядках. Mermaid — flowchart TD/TB/LR, окремі A[Назва] і A --> B. Інший синтаксис відхиляється.</p><textarea id="fp-mermaid" style="width:100%;height:90px">flowchart TD&#10;A[Початок]&#10;B[Кінець]&#10;A --> B</textarea><button id="fp-import" class="full">Імпортувати</button></details></div><div id="fp-plan"><h2>План приміщення</h2><p class="hint">Основні інструменти доступні на полотні. Для точного введення відкрийте додаткові параметри.</p><details><summary>Координати та калібрування</summary><p class="hint">Локальні координати x,y. Один рядок на точку. Кімнати — прості контури без самоперетинів.</p><textarea id="fp-points" style="width:100%;height:90px" placeholder="0,0&#10;100,0"></textarea><input id="fp-meters" type="number" min="0" step="any" class="full" placeholder="Відома відстань, м"><button id="fp-scale" class="full">Калібрувати за двома точками</button><select id="fp-mark" class="full"><option value="wall">Стіна</option><option value="room">Контур приміщення</option><option value="dimension">Розмір</option><option value="callout">Виноска</option></select><input id="fp-name" class="full" placeholder="Підпис"><button id="fp-addmark" class="full">Додати на план</button><button id="fp-measure" class="full">Виміряти вибране</button><button id="fp-views" class="full">Ізометрія й накладання планів</button><button id="fp-rooms" class="full">Експлікація приміщень</button></details></div><pre id="fp-result" style="white-space:pre-wrap;overflow-wrap:anywhere;font:12px/1.4 Arial" aria-live="polite"></pre>`;document.querySelector('.workspace .panel').append(panel);const $=id=>panel.querySelector('#fp-'+id),v=id=>$(id).value,result=$('result'),run=f=>()=>{try{f();}catch(e){result.textContent=e.message;}};const req=()=>({revision:api.history().project.revision,sheetId:api.sheet().id,layerId:api.layerId()});const nums=t=>t.split(',').map(x=>{if(!x.trim()||!Number.isFinite(Number(x)))throw Error('Некоректне число');return Number(x);});const points=()=>v('points').split(/\r?\n/).filter(x=>x.trim()).map(nums);const selected=()=>{const es=api.selection();if(es.length!==1||es[0].kind!=='shape')throw Error('Виберіть одну фігуру');return es[0];};
  $('addlane').onclick=run(()=>{const [x,y,w,h]=nums(v('box')),id=addLane(api.history(),{...req(),label:v('lane')||'Доріжка',geometry:{x,y,w,h}});api.changed([id]);api.fit();});
  $('read').onclick=run(()=>{const p=selected().process??{};for(const [k,val] of Object.entries({role:p.role??'step',assignee:p.assignee,desc:p.description,duration:p.duration,target:p.targetSheetId}))$(k).value=val??'';});
  $('card').onclick=run(()=>{const e=selected(),role=v('role'),{revision,sheetId}=req();setProcess(api.history(),{revision,sheetId,id:e.id,process:{role,assignee:v('assignee'),description:v('desc'),...(v('duration')!==''?{duration:Number(v('duration'))}:{}),...(role==='subprocess'&&v('target')?{targetSheetId:v('target')}:{})}});api.changed([e.id]);});
  $('goto').onclick=run(()=>{const id=selected().process?.targetSheetId;if(!id)throw Error('Аркуш підпроцесу не задано');api.gotoSheet(id);});
  $('check').onclick=run(()=>{const sheet=api.sheet(),names=new Map(sheet.elements.map(e=>[e.id,e.label||'Без назви'])),labels={'Unsupported endpoint':'Непідтримуваний кінець зв’язку','Isolated':'Ізольований блок','Dead end':'Глухий кут','Decision needs branches':'Рішенню потрібні щонайменше дві гілки','Unexpected direction':'Некоректний напрямок','Unreachable from start':'Недосяжний з початку','No path to end':'Немає шляху до завершення'};result.textContent=checkFlow(sheet).map(w=>{if(w==='Cycle present (may be intentional)')return 'Виявлено цикл (може бути навмисним)';const i=w.indexOf(': '),kind=w.slice(0,i),id=w.slice(i+2);return labels[kind]?labels[kind]+': '+(names.get(id)||id):w;}).join('\n')||'Структурних попереджень не знайдено';});$('import').onclick=run(()=>{const ids=importFlow(api.history(),{...req(),text:v('mermaid')});api.changed(ids);api.fit();});
  $('scale').onclick=run(()=>{const p=points();if(p.length!==2)throw Error('Потрібні дві точки');const {revision,sheetId}=req();calibratePlan(api.history(),{revision,sheetId,a:p[0],b:p[1],meters:Number(v('meters'))});api.changed([]);result.textContent='Масштаб: '+api.sheet().planScale+' м/од.';});
  $('bpmn').onclick=async()=>{
   try{
    const h=api.history(),p=h.project,file=$('xml').files[0];
    if(!file||file.size>2000000)throw Error('Виберіть BPMN 2.0 до 2 МБ');
    const graph=bpmnGraph(await file.text(),s=>new DOMParser().parseFromString(s,'application/xml'));
    if(api.history()!==h||h.project!==p)throw Error('Проєкт змінився');
    if(!confirm('Імпортувати блоків — '+graph.nodes.length+', переходів — '+graph.edges.length+'? Лише графіка, без виконання процесу.'+(graph.omitted.length?' Пропущено — '+graph.omitted.join(', '):'')))return;
    const id=insertGraph(h,{revision:p.revision,graph,bpmn:true});
    $('xml').value='';api.changed([]);api.gotoSheet(id);api.fit();
   }catch(e){result.textContent=e.message;}
  };
  $('views').onclick=run(()=>{
   const s=api.sheet(),dialog=document.createElement('dialog');dialog.style.cssText='width:92vw;max-width:92vw;padding:16px';
   dialog.innerHTML='<div class="row"><select aria-label="Режим плану"><option value="iso">Ізометрія</option><option value="overlay">Накласти плани</option></select><select aria-label="Інший план"></select><label>Стіни, м <input type="number" step=".1" value="2.8" min=".1" max="50"></label><button>Закрити</button></div><p></p><canvas width="1800" height="1000" style="width:100%;height:auto;max-height:68vh;object-fit:contain"></canvas>';
   const [mode,other]=dialog.querySelectorAll('select'),input=dialog.querySelector('input'),note=dialog.querySelector('p'),canvas=dialog.querySelector('canvas'),ctx=canvas.getContext('2d');
   for(const a of api.history().project.sheets)if(a.module==='PLAN'&&a.id!==s.id)other.add(new Option(a.name,a.id));
   function render(){
    const iso=mode.value==='iso';other.hidden=iso;input.parentElement.hidden=!iso;
    ctx.fillStyle='#f7fafb';ctx.fillRect(0,0,1800,1000);
    try{
     const lists=[projectPlan(s,{iso,height:input.valueAsNumber})];
     if(!iso){
      const target=api.history().project.sheets.find(a=>a.id===other.value);
      if(!target||!s.planScale||!target.planScale)throw Error('Потрібні два відкалібровані плани');
      lists.push(projectPlan(target));
     }
     let x=Infinity,y=Infinity,u=-Infinity,v=-Infinity;
     for(const list of lists)for(const e of list)for(const [a,b] of e.points){x=Math.min(x,a);y=Math.min(y,b);u=Math.max(u,a);v=Math.max(v,b);}
     const k=Math.min(1700/Math.max(.01,u-x),900/Math.max(.01,v-y));
     lists.forEach((items,i)=>{
      for(const e of items){
       ctx.beginPath();e.points.forEach(([a,b],j)=>ctx[j?'lineTo':'moveTo'](900+(a-(x+u)/2)*k,500+(b-(y+v)/2)*k));
       const tone=i?'#d0531d':'#006e8a';
       if(e.closed){ctx.closePath();ctx.fillStyle=iso?({wall:'#bdd2ddd0',room:'#e0ecdf',door:'#a87649aa',window:'#62c8ee90'}[e.kind]??'#8fa8bada'):tone+'18';ctx.fill();}
       ctx.strokeStyle=iso?'#375869':tone;ctx.lineWidth=iso?1.6:i?2:5;ctx.stroke();
      }
     });
     note.textContent=iso?'Умовна висота обладнання. Модель побудовано за видимими контурами.':'Синій — '+s.name+' · помаранчевий — '+other.selectedOptions[0].text+'. Суміщення за початком координат і масштабом.';
    }catch(e){note.textContent=e.message;}
   }
   dialog.onchange=render;dialog.querySelector('button').onclick=()=>dialog.close();dialog.onclose=()=>dialog.remove();
   document.body.append(dialog);dialog.showModal();render();
  });
  $('rooms').onclick=run(()=>{
   const {rooms,area}=roomSchedule(api.sheet());
   result.textContent=[...rooms.map(r=>r.name+' · '+r.squareMeters.toFixed(2)+' м² · периметр '+r.meters.toFixed(2)+' м'),'Разом — '+area.toFixed(2)+' м². Перекриття площ враховані повторно.'].join('\n');
  });
  $('addmark').onclick=run(()=>{const id=addPlanMark(api.history(),{...req(),mark:v('mark'),points:points(),label:v('name')});api.changed([id]);api.fit();});$('measure').onclick=run(()=>{const es=api.selection().filter(e=>e.kind==='planMark');if(!es.length)throw Error('Виберіть позначку');result.textContent=es.map(e=>{if(e.mark==='marker')return (e.label||'Позначка')+': '+e.points[0].map(n=>n.toFixed(1)).join(', ');const m=planMeasure(e.points,api.sheet().planScale,e.mark==='room');return (e.label||e.mark)+': '+m.meters.toFixed(2)+' м'+(m.squareMeters===undefined?'':' · '+m.squareMeters.toFixed(2)+' м²');}).join('\n');});
  return ()=>{const m=api.sheet().module;panel.hidden=!['FLOW','PLAN'].includes(m);$('flow').hidden=m!=='FLOW';$('plan').hidden=m!=='PLAN';if(m==='FLOW'){const t=$('target'),old=t.value;t.replaceChildren(...[{id:'',name:'Без підпроцесу'},...api.history().project.sheets.filter(s=>s.id!==api.sheet().id)].map(s=>{const o=document.createElement('option');o.value=s.id;o.textContent=s.name;return o;}));t.value=old;}};
}

