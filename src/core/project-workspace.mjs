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
function cloneViews(elements,layerIds,ids=new Map(elements.map(e=>[e.id,uuid()]))){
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
  const layers=new Map(s.layers.map(l=>[l.id,uuid()]));copy.layers=s.layers.map(l=>({...l,id:layers.get(l.id)}));const ids=new Map(s.elements.map(e=>[e.id,uuid()]));
  copy.elements=cloneViews(s.elements,layers,ids);
  if(copy.analyticalView)copy.analyticalView.moves=copy.analyticalView.moves
    .filter(([id,target])=>ids.has(id)&&(target===null||ids.has(target)))
    .map(([id,target])=>[ids.get(id),target===null?null:ids.get(target)]);
  if(copy.legendConfig)copy.legendConfig.ids=copy.legendConfig.ids.filter(id=>ids.has(id)).map(id=>ids.get(id));
  for(const variant of copy.designVariants??[]){
   variant.entries=variant.entries.filter(e=>ids.has(e.id));
   for(const e of variant.entries){
    e.id=ids.get(e.id);
    if(e.kind==='connector'&&e.route){
     if(ids.has(e.from)&&ids.has(e.to)){e.from=ids.get(e.from);e.to=ids.get(e.to);}
     else{delete e.route;delete e.from;delete e.to;}
    }
   }
  }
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

// A transfer is a detached, one-shot subset. Element and layer IDs are scoped
// to their sheet. Project-wide IDs must be fresh even for related projects.
export function collectSheets(project,sheetId){
 const sheets=new Map(project.sheets.map(s=>[s.id,s]));
 const records={sheets:[],entities:[],relations:[],events:[],sources:[],resources:[]};
 const wanted=Object.fromEntries(Object.keys(records).map(k=>[k,new Set()]));
 const kinds={entity:'entities',relation:'relations',event:'events'};
 const refs=r=>{
  for(const id of r.sourceIds??[])wanted.sources.add(id);
  for(const id of r.resourceIds??[])wanted.resources.add(id);
 };
 wanted.sheets.add(sheetId);
 for(const id of wanted.sheets){
  const s=sheets.get(id);if(!s)fail('Відсутній залежний аркуш');
  records.sheets.push(s);
  for(const e of s.elements){
   if(e.kind==='component'&&e.mode==='live')wanted.sheets.add(e.sheetId);
   if(e.jumpSheetId&&sheets.has(e.jumpSheetId))wanted.sheets.add(e.jumpSheetId);
   if(e.process?.targetSheetId)wanted.sheets.add(e.process.targetSheetId);
   if(e.fact)wanted[kinds[e.fact.kind]].add(e.fact.id);
   refs(e);
  }
 }
 const events=new Map(project.events.map(e=>[e.id,e]));
 for(const id of wanted.events){
  const e=events.get(id);
  for(const other of e.relatedEventIds??[])wanted.events.add(other);
  for(const person of e.participantIds??[])wanted.entities.add(person);
 }
 for(const r of project.relations)if(wanted.relations.has(r.id)){
  wanted.entities.add(r.from);wanted.entities.add(r.to);
 }
 for(const key of ['relations','events','entities','sources','resources']){
  records[key]=project[key].filter(r=>wanted[key].has(r.id));
  if(key!=='resources')records[key].forEach(refs);
 }
 if(records.resources.some(r=>r.storage==='binary'))fail('Аркуш має зовнішні бінарні ресурси. Використайте «Зберегти як».');
 return structuredClone(records);
}
export function pasteSheets(h,records,revision){
 if(h.project.revision!==revision)fail('Проєкт змінився');
 const data=structuredClone(records),ids={};
 for(const [key,list] of Object.entries(data))ids[key]=new Map(list.map(r=>[r.id,uuid()]));
 const kinds={entity:'entities',relation:'relations',event:'events'};
 function refs(r){
  if(r.sourceIds)r.sourceIds=r.sourceIds.map(id=>ids.sources.get(id));
  if(r.resourceIds)r.resourceIds=r.resourceIds.map(id=>ids.resources.get(id));
 }
 for(const r of data.relations){r.from=ids.entities.get(r.from);r.to=ids.entities.get(r.to);}
 for(const e of data.events){
  if(e.participantIds)e.participantIds=e.participantIds.map(id=>ids.entities.get(id));
  if(e.relatedEventIds)e.relatedEventIds=e.relatedEventIds.map(id=>ids.events.get(id));
 }
 const names=h.project.sheets.slice();
 for(const s of data.sheets){
  if(names.some(t=>t.name===s.name))s.name=copyName(s.name,names);
  names.push(s);
  for(const e of s.elements){
   refs(e);
   if(e.fact)e.fact.id=ids[kinds[e.fact.kind]].get(e.fact.id);
   if(e.kind==='component'&&e.mode==='live')e.sheetId=ids.sheets.get(e.sheetId);
   if(e.jumpSheetId){if(ids.sheets.has(e.jumpSheetId))e.jumpSheetId=ids.sheets.get(e.jumpSheetId);else delete e.jumpSheetId;}
   if(e.process?.targetSheetId)e.process.targetSheetId=ids.sheets.get(e.process.targetSheetId);
  }
 }
 const ops=[];
 for(const key of ['resources','sources','entities','events','relations','sheets'])for(const r of data[key]){
  refs(r);r.id=ids[key].get(r.id);ops.push(insert(key,r));
 }
 return {changed:h.commit('Перенесення аркушів',ops),activeId:data.sheets[0].id};
}
