import {uuid} from './ids.mjs';
const fail=m=>{throw Error(m);};
const named=value=>{if(typeof value!=='string'||!value.trim()||value.trim().length>200)fail('Назва має містити від 1 до 200 символів');return value.trim();};
const editable=l=>l.visible&&!l.locked&&l.opacity>0;
const replace=(collection,record,sheetId)=>({action:'replace',collection,id:record.id,record,...(sheetId?{sheetId}:{})});
const insert=(collection,record,at,sheetId)=>({action:'insert',collection,record,at,...(sheetId?{sheetId}:{})});
const remove=(collection,id,sheetId)=>({action:'remove',collection,id,...(sheetId?{sheetId}:{})});
const copyName=(name,records)=>{const base=name.slice(0,175)+' — копія';let result=base,i=2;while(records.some(r=>r.name===result))result=base+' '+i++;return result;};
function reorder(items,id,step,collection,sheetId){
 if(![-1,1].includes(step))fail('Некоректний напрямок');
 const at=items.findIndex(e=>e.id===id),to=at+step;if(to<0||to>=items.length)return [];
 return [remove(collection,id,sheetId),insert(collection,items[at],to,sheetId)];
}
function cloneViews(elements,layerIds){
 const ids=new Map(elements.map(e=>[e.id,uuid()]));
 return elements.map(e=>{const copy=structuredClone(e);copy.id=ids.get(e.id);copy.layerId=layerIds.get(e.layerId)??e.layerId;if(e.parentGroupId)copy.parentGroupId=ids.get(e.parentGroupId)??e.parentGroupId;
  if(e.kind==='connector'){copy.from=ids.get(e.from)??e.from;copy.to=ids.get(e.to)??e.to;}
  return copy;
 });
}
export function sheetDependencies(project,sheetId){
 const live=[],subprocess=[];for(const sheet of project.sheets)if(sheet.id!==sheetId)for(const e of sheet.elements){
  if(e.kind==='component'&&e.mode==='live'&&e.sheetId===sheetId)live.push({sheet,element:e});
  if(e.process?.targetSheetId===sheetId)subprocess.push({sheet,element:e});
 }
 const steps=(project.presentations?.[0]?.steps??[]).filter(s=>s.sheetId===sheetId).length;
 return {live,subprocess,steps};
}
export function executeSheetOperation(h,{revision,sheetId,type,name,step}){
 const p=h.project;if(p.revision!==revision)fail('Проєкт змінився');const s=p.sheets.find(s=>s.id===sheetId);if(!s)fail('Аркуш не знайдено');
 let ops=[],activeId=s.id;
 if(type==='rename')ops=[replace('sheets',{...s,name:named(name)})];
 else if(type==='move')ops=reorder(p.sheets,s.id,step,'sheets');
 else if(type==='duplicate'){
  const copy=structuredClone(s);copy.id=uuid();copy.name=copyName(s.name,p.sheets);
  const layers=new Map(s.layers.map(l=>[l.id,uuid()]));copy.layers=s.layers.map(l=>({...l,id:layers.get(l.id)}));copy.elements=cloneViews(s.elements,layers);
  // Facts, resources and links to other sheets remain shared by design.
  activeId=copy.id;ops=[insert('sheets',copy,p.sheets.indexOf(s)+1)];
 }else if(type==='delete'){
  if(p.sheets.length<2)fail('Не можна видалити останній аркуш');
  const deps=sheetDependencies(p,s.id);if(deps.live.length)fail('Аркуш використовується у живих компонентах: '+[...new Set(deps.live.map(d=>d.sheet.name))].join(', ')+'. Спочатку видаліть або перетворіть компоненти на знімки.');
  if(deps.subprocess.some(({sheet,element})=>sheet.layers.find(l=>l.id===element.layerId).locked))fail('Розблокуйте шари із посиланнями на цей підпроцес');
  for(const {sheet,element} of deps.subprocess){const {targetSheetId,...process}=element.process;ops.push(replace('elements',{...element,process},sheet.id));}
  const show=p.presentations?.[0];if(deps.steps)ops.push(replace('presentations',{...show,steps:show.steps.filter(step=>step.sheetId!==s.id)}));
  const at=p.sheets.indexOf(s);activeId=(p.sheets[at+1]??p.sheets[at-1]).id;ops.push(remove('sheets',s.id));
 }else fail('Невідома операція аркуша');
 return {changed:h.commit('Аркуш: '+type,ops),activeId};
}
export function executeLayerOperation(h,{revision,sheetId,layerId,type,name,step,opacity,targetId}){
 const p=h.project;if(p.revision!==revision)fail('Проєкт змінився');const s=p.sheets.find(s=>s.id===sheetId),l=s?.layers.find(l=>l.id===layerId);if(!l)fail('Шар не знайдено');
 let ops=[],activeId=l.id;
 if(type==='rename'){if(opacity!==undefined&&(!Number.isFinite(opacity)||opacity<0||opacity>1))fail('Некоректна прозорість');ops=[replace('layers',{...l,name:named(name),...(opacity===undefined?{}:{opacity})},s.id)];}
 else if(type==='opacity'){if(!Number.isFinite(opacity)||opacity<0||opacity>1)fail('Некоректна прозорість');ops=[replace('layers',{...l,opacity},s.id)];}
 else if(type==='move')ops=reorder(s.layers,l.id,step,'layers',s.id);
 else if(type==='duplicate'){
  const copy={...l,id:uuid(),name:copyName(l.name,s.layers)},elements=cloneViews(s.elements.filter(e=>e.layerId===l.id),new Map([[l.id,copy.id]]));activeId=copy.id;
  ops=[insert('layers',copy,s.layers.indexOf(l)+1,s.id),...elements.map(record=>({action:'insert',collection:'elements',sheetId:s.id,record}))];
 }else if(type==='delete'){
  if(s.layers.length<2)fail('Не можна видалити останній шар');
  if(l.locked)fail('Спочатку розблокуйте шар');
  const items=s.elements.filter(e=>e.layerId===l.id),target=s.layers.find(x=>x.id===targetId&&x.id!==l.id);
  if(items.length&&(!target||!editable(target)))fail('Виберіть видимий розблокований шар для перенесення об’єктів');
  for(const e of items)ops.push(replace('elements',{...e,layerId:target.id},s.id));
  activeId=target?.id??s.layers.find(x=>x.id!==l.id).id;ops.push(remove('layers',l.id,s.id));
 }else fail('Невідома операція шару');
 return {changed:h.commit('Шар: '+type,ops),activeId};
}
