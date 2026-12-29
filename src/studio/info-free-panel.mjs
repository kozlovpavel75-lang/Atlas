import {flowStages,causeGroups,pageSizes,putVisual,setPage} from '../core/info-free.mjs';
import {renderVisual} from '../core/info-free-render.mjs';

const types={
  bar:['Стовпчики','Порівняти величини між категоріями'],
  line:['Лінія','Показати зміну за часом або за кроками'],
  pie:['Кругова','Показати частки одного цілого'],
  donut:['Кільцева','Показати частки навколо спільного підсумку'],
  sankey:['Санкі','Один рядок на маршрут, наприклад Склад → Порт → Магазин. Вкажіть обсяг один раз.'],
  ishikawa:['Ісікава','Назва — наслідок. До 100 рядків. Для групування пишіть «Категорія :: Причина».'],
  table:['Таблиця','Зберегти точні значення для читання'],
  kpi:['Показник KPI','Виділити одне головне число'],
  polyline:['Ламана','З’єднати точки відрізками'],
  polygon:['Контур','Накреслити замкнену область'],
  bezier:['Крива Безьє','Накреслити плавну лінію'],
};
const paths=new Set(['polyline','polygon','bezier']);
const samples=[
  {label:'Січ',value:18},{label:'Лют',value:32},{label:'Бер',value:24},{label:'Кві',value:46},
];
const pathSamples={
  polyline:[[.08,.7],[.28,.23],[.55,.58],[.86,.25]],
  polygon:[[.13,.69],[.24,.19],[.67,.13],[.87,.57],[.65,.8]],
  bezier:[[.09,.73],[.25,-.1],[.65,1],[.92,.26]],
};
const validPathSample=type=>pathSamples[type].map(point=>point.map(n=>Math.max(0,Math.min(1,n))));
const color='#28758a',fill='#cee7e7';

function preview(type){
  const visual={type,color,fill,unit:'',aggregate:'sum',...(paths.has(type)?{points:validPathSample(type)}:{rows:type==='sankey'?[{label:'A → X',value:6},{label:'A → Y',value:3},{label:'B → Y',value:4}]:samples})};
  const e={label:type==='kpi'?'Загалом':'',geometry:{x:0,y:0,w:330,h:145},visual};
  const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 330 145">'+renderVisual(e,false,false,'sample')+'</svg>';
  return 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);
}

export function mountInfoFree(api){
  const panel=document.createElement('section');
  panel.hidden=true;
  panel.innerHTML=`
    <button id="if-choose" class="primary full">Обрати діаграму…</button>
    <div class="chart-summary"><strong id="if-current"></strong><small id="if-purpose"></small></div>
    <label for="if-label">Назва</label><input id="if-label" class="full" placeholder="Назва на полотні">
    <div id="if-values">
      <div id="if-rows"></div>
      <button id="if-row" class="full">+ Рядок даних</button>
      <input id="if-unit" class="full" aria-label="Одиниця виміру" placeholder="Одиниця виміру">
    </div>
    <div id="if-kpi" hidden>
      <label>Підсумок<select id="if-aggregate" class="full"><option value="sum">Сума</option><option value="mean">Середнє</option><option value="percent">Частка від заданого цілого</option></select></label>
      <label id="if-base" hidden>Значення цілого<input id="if-denominator" class="full" type="number" step="any"></label>
    </div>
    <div id="if-path" hidden><label for="if-points">Точки контуру</label>
      <textarea id="if-points" class="full" rows="4"></textarea>
      <small class="hint">Пари x, y від 0 до 1. Безьє: початок, потім трійки точок.</small>
    </div>
    <button id="if-add" class="full">Додати на полотно</button>
    <div id="if-edit" class="row" hidden><button id="if-read">Зчитати вибране</button><button id="if-update">Оновити</button></div>
    <pre id="if-result" aria-live="polite"></pre>
    <details><summary>Формат сторінки</summary>
      <select id="if-page" class="full" aria-label="Формат сторінки"><option value="">Нескінченне полотно</option><option>A4</option><option>A3</option><option>16:9</option><option>4:3</option><option value="custom">Власний розмір</option></select>
      <input id="if-size" class="full" placeholder="ширина, висота" aria-label="Власний розмір" hidden>
      <button id="if-setpage" class="full">Застосувати формат</button>
    </details>
    <details id="if-advanced"><summary>Вигляд та імпорт JSON</summary>
      <label>Розміщення<input id="if-box" class="full" value="100,100,460,280" placeholder="x, y, ширина, висота"></label>
      <div class="row"><label>Колір <input id="if-color" type="color" value="${color}"></label><label>Заливка <input id="if-fill" type="color" value="${fill}"></label></div>
      <label for="if-data">Масив даних JSON</label><textarea id="if-data" class="full" rows="5"></textarea>
      <button id="if-import" class="full">Застосувати дані JSON</button>
    </details>`;
  document.querySelector('.workspace .panel').append(panel);
  const $=id=>panel.querySelector('#if-'+id),v=id=>$(id).value,result=$('result');
  const req=()=>({revision:api.history().project.revision,sheetId:api.sheet().id,layerId:api.layerId()});
  const nums=text=>text.split(',').map(x=>{if(!x.trim()||!Number.isFinite(Number(x)))throw Error('Вкажіть коректні числа');return Number(x);});
  const run=fn=>()=>{try{fn();}catch(e){result.textContent=e.message;}};
  const selected=()=>{const es=api.selection();return es.length===1&&es[0].kind==='visual'?es[0]:null;};
  const coordinateRows=points=>points.map(pair=>pair.join(', ')).join('\n');
  let type='bar',module,editing=null,activeSheet=null;
  function addRow(item={label:'',value:''}){
    const list=$('rows');
    if(list.children.length>=100)throw Error('До 100 рядків');
    const row=document.createElement('div');row.className='chart-data-row';
    const label=document.createElement('input');label.type='text';label.placeholder='Назва';label.setAttribute('aria-label','Назва рядка');label.value=item.label;
    const value=document.createElement('input');value.type='number';value.step='any';value.placeholder='0';value.setAttribute('aria-label','Значення рядка');value.value=String(item.value);
    const remove=document.createElement('button');remove.type='button';remove.textContent='×';remove.setAttribute('aria-label','Видалити рядок');remove.onclick=()=>{row.remove();if(!list.children.length)addRow();};
    row.append(label,value,remove);list.append(row);if(type==='ishikawa')row.querySelector('input[type=number]')?.setAttribute('hidden','');
  }
  function setRows(rows){$('rows').replaceChildren();for(const row of rows)addRow(row);}
  function setType(next,{defaults=false}={}){
    const wasPath=paths.has(type);
    type=next;
    const isPath=paths.has(next);
    $('current').textContent=types[next][0];$('purpose').textContent=types[next][1];
    $('values').hidden=isPath;$('path').hidden=!isPath;$('kpi').hidden=type!=='kpi';
    for(const n of $('rows').querySelectorAll('input[type=number]'))n.hidden=type==='ishikawa';
    $('base').hidden=v('aggregate')!=='percent';
    if(isPath&&(defaults||!wasPath||!v('points').trim()))$('points').value=coordinateRows(validPathSample(next));
  }
  const picker=document.createElement('dialog');picker.className='chart-picker';picker.setAttribute('aria-labelledby','chart-heading');
  picker.innerHTML='<div class="picker-title"><h2 id="chart-heading">Що показати?</h2><button id="chart-close">Закрити</button></div><div class="chart-grid"></div><nav aria-label="Контури"></nav>';
  document.body.append(picker);
  picker.querySelector('#chart-close').onclick=()=>picker.close();
  for(const [key,[label,purpose]] of Object.entries(types)){
    const choice=document.createElement('button');
    choice.type='button';choice.dataset.chartType=key;choice.className='chart-choice';
    const title=document.createElement('strong');title.textContent=label;
    const hint=document.createElement('span');hint.textContent=purpose;
    const img=document.createElement('img');img.alt='';img.src=preview(key);
    choice.append(img,title,hint);
    choice.onclick=()=>{editing=null;$('update').disabled=true;setType(key,{defaults:key!==type});picker.close();$('label').value='';if(!paths.has(key))setRows(key==='kpi'?[{label:'',value:''}]:[{label:'',value:''},{label:'',value:''}]);$('label').focus();};
    picker.querySelector('.chart-grid').append(choice);
  }
  $('choose').onclick=()=>{
    for(const choice of picker.querySelectorAll('[data-chart-type]'))choice.hidden=paths.has(choice.dataset.chartType)?module!=='FREE':false;
    picker.showModal();
    picker.querySelector(`[data-chart-type="${type}"]`).focus();
  };
  $('aggregate').onchange=()=>{$('base').hidden=v('aggregate')!=='percent';};
  $('page').onchange=()=>{$('size').hidden=v('page')!=='custom';};
  $('setpage').onclick=run(()=>{
    const key=v('page'),[w,h]=key==='custom'?nums(v('size')):pageSizes[key]??[];
    setPage(api.history(),{...req(),page:key?{w,h}:null});api.changed([]);api.fit();
  });
  $('row').onclick=run(()=>{addRow();$('rows').lastElementChild.firstElementChild.focus();});
  function rowsFromInput(){
    return Array.from($('rows').children).map(row=>{
      const [label,value]=row.querySelectorAll('input');
      if(type==='ishikawa')return {label:label.value.trim(),value:1};
      if(value.value.trim()==='')throw Error('Заповніть значення кожного рядка');
      return {label:label.value.trim(),value:Number(value.value)};
    });
  }
  $('import').onclick=run(()=>{
    const data=JSON.parse(v('data'));
    if(!Array.isArray(data)||!data.length)throw Error('Вкажіть непорожній масив');
    if(paths.has(type)){
      if(data.length>1000||data.some(p=>!Array.isArray(p)||p.length!==2||p.some(n=>typeof n!=='number')))throw Error('Очікуються пари чисел');
      $('points').value=coordinateRows(data);
    }else{
      if(data.length>100||data.some(row=>typeof row?.label!=='string'||!Number.isFinite(row.value)))throw Error('Очікуються рядки з label і числовим value');
      setRows(data);
    }
    result.textContent='Дані додано до редактора';
  });
  function put(id){
    if(id&&(!editing||editing.id!==id||editing.sheet!==api.sheet().id))throw Error('Спочатку зчитайте вибрану діаграму');
    let [x,y,w,h]=nums(v('box'));if(id&&!$('advanced').open){const g=selected().geometry;({x,y,w,h}=g);}
    const data=paths.has(type)?{points:v('points').split(/\r?\n/).filter(s=>s.trim()).map(nums)}:{rows:rowsFromInput()};
    if(!$('advanced').open&&data.rows){
      if(type==='sankey'){
        w=Math.max(w,720,Math.max(...data.rows.map(r=>flowStages(r.label).length))*300);
        h=Math.max(h,340,86+data.rows.length*26);
      }
      if(type==='ishikawa'){
        const groups=causeGroups(data.rows);
        w=Math.max(w,720,Math.ceil(groups.length/2)*190+36);
        h=Math.max(h,340,150+Math.max(...groups.map(g=>g.causes.length))*42);
      }
    }
    if(!id&&!$('advanced').open&&data.rows){if(type==='table')h=Math.max(h,58+22*data.rows.length);if(['pie','donut'].includes(type)){h=Math.max(h,72+18*data.rows.length);w=Math.max(w,520);}if(['line','bar'].includes(type))w=Math.max(w,Math.min(1800,56+46*data.rows.length));}
    if(!id&&!$('advanced').open){const frames=api.sheet().elements.map(e=>e.geometry).filter(g=>g&&Number.isFinite(g.w)&&Number.isFinite(g.h));for(let i=0;i<100&&frames.some(g=>x<g.x+g.w+18&&x+w+18>g.x&&y<g.y+g.h+18&&y+h+18>g.y);i++){x+=w+30;if(x>1600){x=100;y+=h+30;}}}

    const agg=type==='kpi'?{aggregate:v('aggregate'),...(v('aggregate')==='percent'?{denominator:Number(v('denominator'))}:{})}:{};
    const visual={type,unit:v('unit'),color:v('color'),fill:v('fill'),...data,...agg};
    const key=putVisual(api.history(),{...req(),id,label:v('label').trim()||types[type][0],geometry:{x,y,w,h},visual});
    api.changed([key]);editing={id:key,sheet:api.sheet().id};$('update').disabled=false;if(!id)api.fit();result.textContent='Компонент збережено';
  }
  $('add').onclick=run(()=>put());
  $('update').onclick=run(()=>{const e=selected();if(e)put(e.id);});
  $('read').onclick=run(()=>{
    const e=selected();if(!e)return;
    editing={id:e.id,sheet:api.sheet().id};const p=e.visual,g=e.geometry;
    for(const [k,val] of Object.entries({label:e.label,box:[g.x,g.y,g.w,g.h].join(','),color:p.color,fill:p.fill,unit:p.unit,aggregate:p.aggregate??'sum',denominator:p.denominator??''}))$(k).value=val;
    if(p.points)$('points').value=coordinateRows(p.points);else setRows(p.rows);
    setType(p.type);
    if(p.points)$('points').value=coordinateRows(p.points);
    $('data').value=JSON.stringify(p.points??p.rows,null,2);$('update').disabled=false;
  });
  setRows([{label:'',value:''},{label:'',value:''}]);
  const sync=()=>{
    const next=api.sheet().module;
    panel.hidden=!['INFO','FREE','FLOW','PLAN','LINK','STRUCTURE'].includes(next);
    if(activeSheet!==api.sheet().id||module!==next){
      activeSheet=api.sheet().id;editing=null;module=next;$('label').value='';$('unit').value='';$('box').value='100,100,460,280';$('data').value='';$('result').textContent='';setRows([{label:'',value:''},{label:'',value:''}]);
      setType(next==='FREE'?'polygon':'bar',{defaults:true});
      $('choose').textContent=next==='FREE'?'Обрати діаграму або контур…':'Обрати діаграму…';
    }
    $('edit').hidden=!selected();$('update').disabled=!selected()||editing?.id!==selected().id||editing.sheet!==api.sheet().id;
  };
  sync.choose=key=>{editing=null;$('update').disabled=true;setType(key,{defaults:true});$('label').value='';if(!paths.has(key))setRows(key==='kpi'?[{label:'',value:''}]:[{label:'',value:''},{label:'',value:''}]);$('label').focus();};return sync;
}
