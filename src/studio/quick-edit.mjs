import {textOps,textParts} from '../core/text-selection.mjs';

export function mountQuickEdit({ui,sheet,chosen,editable,apply,selectTool,notify}){
 const $=id=>document.getElementById(id),bar=$('selectionActions'),button=$('textMarquee');
 const panel=document.createElement('div');panel.id='quickType';
 panel.innerHTML=`<select id="textScope" aria-label="Що змінити">
 <option value="picked">Обведений текст</option><option value="all">Увесь текст</option>
 <option value="title">Заголовки</option><option value="summary">Описи</option>
 <option value="fields">Поля</option><option value="category">Категорії</option>
 <option value="edge">Підписи зв’язків</option><option value="badge">Статуси</option><option value="sources">Джерела</option></select>
 <input type="number" min="8" max="96" step="1" aria-label="Розмір тексту" placeholder="Аа" list="fontSteps" id="quickSize">
 <datalist id="fontSteps">${[8,10,11,12,14,16,18,20,22,24,28,32,36,48,64,72,96].map(n=>'<option value="'+n+'"></option>').join('')}</datalist>
 <button id="smallerType" aria-label="Зменшити текст">А−</button><button id="largerType" aria-label="Збільшити текст">А+</button>
 <input type="color" id="quickInk" value="#20384b" aria-label="Колір тексту">
 <button id="typeMore" aria-expanded="false">Шрифт ▾</button>
 <span id="typeOptions" hidden><select id="quickFont" aria-label="Шрифт"><option value="">Шрифт</option>${['Segoe UI','Arial','Calibri','Times New Roman','Georgia','Verdana','Consolas'].map(n=>'<option>'+n+'</option>').join('')}</select>
 <button id="quickBold" aria-label="Жирний"><b>Ж</b></button><button id="quickItalic" aria-label="Курсив"><em>К</em></button><button id="quickUnderline" aria-label="Підкреслений"><u>П</u></button></span>`;
 $('selectionCount').after(panel);
 const cards=document.createElement('details');cards.id='batchCards';
 cards.innerHTML='<summary>Картки</summary><div><label>Заливка <input type="color" value="#dbe8f0" data-prop="fill"></label><label>Контур <input type="color" value="#315b71" data-prop="stroke"></label><label>Ширина <input type="number" min="1" max="10000" data-prop="w"></label><label>Висота <input type="number" min="1" max="10000" data-prop="h"></label></div>';
 panel.after(cards);
 cards.onchange=({target})=>{
  const prop=target.dataset.prop;
  if(!prop||!target.value||!target.validity.valid)return;
  const ops=chosen().filter(e=>editable(e)&&e.kind==='shape').map(e=>{
   const record=target.type==='color'?{...e,style:{...e.style,[prop]:target.value}}:{...e,geometry:{...e.geometry,[prop]:Number(target.value)}};
   return {action:'replace',collection:'elements',sheetId:sheet().id,id:e.id,record};
  });
  if(ops.length)apply(ops);
 };
 const scope=$('textScope'),size=$('quickSize');
 let mode=false,hits=new Map(),key='',sheetKey;
 function reset(){mode=false;hits.clear();button.setAttribute('aria-pressed','false');ui.classList.remove('select-text');}
 button.onclick=()=>{
  if(mode){reset();selectTool();return;}
  selectTool();mode=true;button.setAttribute('aria-pressed','true');ui.classList.add('select-text');
  notify('Обведіть потрібні написи або клацніть текст. Ctrl додає до вибору. Esc завершує.');
 };
 function collect(start,end,add){
  const x=Math.min(start.clientX,end.clientX),y=Math.min(start.clientY,end.clientY);
  const right=Math.max(start.clientX,end.clientX),bottom=Math.max(start.clientY,end.clientY);
  if(!add)hits.clear();
  const ids=new Set(),visible=new Map(sheet().elements.filter(e=>editable(e)&&e.style?.opacity!==0).map(e=>[e.id,e]));
  for(const n of ui.querySelectorAll(mode?'[data-element] text':'[data-element][data-kind]')){
   const owner=n.closest('[data-element]'),id=owner.dataset.element,e=visible.get(id);
   if(!e||n.closest('defs,[display="none"],[opacity="0"]'))continue;
   const b=n.getBoundingClientRect();
   if(!b.width&&!b.height||b.left>right||b.right<x||b.top>bottom||b.bottom<y)continue;
   if(mode){
    const part=e.kind==='connector'?'edge':n.dataset.textPart;
    if(!part||!textParts(e).includes(part))continue;
    if(!hits.has(id))hits.set(id,new Set());
    hits.get(id).add(part);
   }else if(!['group','flowLane'].includes(e.kind)||b.left>=x&&b.top>=y&&b.right<=right&&b.bottom<=bottom)ids.add(id);
  }
  return mode?[...hits.keys()]:[...ids];
 }
 function refresh(items){
  if(sheetKey!==sheet().id){sheetKey=sheet().id;key='';}
  button.hidden=['GEO'].includes(sheet().module)||['compare','density'].includes(sheet().timelineView);
  const next=JSON.stringify([sheetKey,items.map(e=>e.id),[...hits].map(([id,s])=>[id,...s])]);
  const parts=new Set(items.filter(editable).flatMap(textParts));
  panel.hidden=!parts.size;
  cards.hidden=mode||items.filter(e=>e.kind==='shape'&&editable(e)).length<2;
  if(next!==key){
   cards.open=false;
   for(const c of cards.querySelectorAll('input')){
    const k=c.dataset.prop,values=new Set(items.filter(e=>e.kind==='shape').map(e=>e[c.type==='color'?'style':'geometry']?.[k]));
    c.value=values.size===1&&[...values][0]!=null?[...values][0]:c.defaultValue;
   }
  }
  if(next!==key){
   key=next;scope.value=hits.size?'picked':'all';$('typeOptions').hidden=true;$('typeMore').setAttribute('aria-expanded','false');
   $('quickFont').value='';
  }
  const time=sheet().module==='TIME';
  for(const o of scope.options){
   o.hidden=o.value==='picked'?!hits.size:o.value==='fields'?![...parts].some(p=>p.startsWith('field:')):o.value!=='all'&&!parts.has(o.value);
   if(o.value==='summary')o.textContent=time?'Учасники':'Описи';
   if(o.value==='fields')o.textContent=time?'Дати':'Поля';
  }
  const sizes=new Set(),weights=new Set(),italics=new Set(),underlines=new Set(),colors=new Set();
  const ids=new Set(items.map(e=>e.id));
  for(const n of ui.querySelectorAll('[data-element] text')){
   const owner=n.closest('[data-element]'),id=owner.dataset.element,p=owner.dataset.kind==='connector'?'edge':n.dataset.textPart;
   if(!ids.has(id)||!p)continue;
   const picked=hits.get(id)?.has(p);
   n.classList.toggle('text-hit',!!picked&&scope.value==='picked');
   if(scope.value==='picked'?!picked:scope.value!=='all'&&scope.value!==p&&!(scope.value==='fields'&&p.startsWith('field:')))continue;
   sizes.add(n.getAttribute('font-size'));weights.add(n.getAttribute('font-weight'));colors.add(n.getAttribute('fill'));
   italics.add(n.getAttribute('font-style'));underlines.add(n.getAttribute('text-decoration'));
  }
  size.value=sizes.size===1?[...sizes][0]:'';
  if(colors.size===1&&/^#[0-9a-f]{6}$/i.test([...colors][0]))$('quickInk').value=[...colors][0];
  for(const [id,values,on] of [['quickBold',weights,'700'],['quickItalic',italics,'italic'],['quickUnderline',underlines,'underline']])
   $(id).setAttribute('aria-pressed',String(values.size===1&&values.has(on)));
 }
 function change(patch){
  const ops=textOps(sheet(),chosen().map(e=>e.id),scope.value,patch,hits);
  if(ops.length)apply(ops);else notify('У виборі немає такого тексту');
 }
 scope.onchange=()=>refresh(chosen());
 size.onfocus=()=>size.select();
 size.onchange=()=>{if(size.value&&size.validity.valid)change({size:size.valueAsNumber});else refresh(chosen());};
 size.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();size.blur();ui.focus();}if(e.key==='Escape'){refresh(chosen());ui.focus();}};
 $('quickInk').onchange=e=>change({ink:e.target.value});
 $('quickFont').onchange=e=>{if(e.target.value)change({fontFamily:e.target.value});};
 $('typeMore').onclick=()=>{const el=$('typeOptions');el.hidden=!el.hidden;$('typeMore').setAttribute('aria-expanded',String(!el.hidden));};
 for(const [id,k] of [['quickBold','weight'],['quickItalic','italic'],['quickUnderline','underline']])
  $(id).onclick=()=>{const on=$(id).getAttribute('aria-pressed')!=='true';change({[k]:k==='weight'?(on?700:400):on});};
 for(const [id,d] of [['smallerType',-1],['largerType',1]])$(id).onclick=()=>change({size:Math.min(96,Math.max(8,(size.valueAsNumber||14)+d))});
 return {collect,reset,refresh,get mode(){return mode;},get picked(){return hits.size>0;}};
}
