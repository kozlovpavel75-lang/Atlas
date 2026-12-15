import {uuid} from './ids.mjs';
import {validateProject} from './project.mjs';
const fail=m=>{throw Error(m);};
export const componentHosts=['LINK','STRUCTURE','FLOW','PLAN','INFO','FREE'];
const validBox=g=>g&&[g.x,g.y,g.w,g.h].every(Number.isFinite)&&Math.abs(g.x)<=1e6&&Math.abs(g.y)<=1e6&&g.w>=100&&g.w<=10000&&g.h>=100&&g.h<=10000;
export function validateComponent(e,s){
  // Preserve legacy placeholders without geometry; renderer explicitly warns.
  if(e.geometry===undefined)return;
  if(!componentHosts.includes(s.module)||!validBox(e.geometry)||typeof e.label!=='string'||e.label.length>200||!['contain','cover'].includes(e.fit)||!/^#[0-9a-f]{6}$/i.test(e.border??''))fail('Invalid component frame');
  if(e.mode==='snapshot'){
    const p=e.snapshot?.project;if(!p||!Array.isArray(p.sheets)||p.sheets.length!==1||!Array.isArray(p.sheets[0].elements)||p.sheets[0].elements.some(x=>x?.kind==='component')||JSON.stringify(p).length>3000000)fail('Invalid frozen component');
    validateProject(p);
  }
}
// Freeze a leaf sheet and just the facts it displays. No private source/resource records copied.
export function freezeSheet(p,id){
  const source=p.sheets.find(s=>s.id===id);if(!source||source.elements.some(e=>e.kind==='component'))fail('Snapshot requires a sheet without embedded components');
  const s=structuredClone(source),ids={entity:new Set(),relation:new Set(),event:new Set()};
  for(const e of s.elements){e.resourceIds=[];if(e.fact)ids[e.fact.kind].add(e.fact.id);if(e.process?.targetSheetId)delete e.process.targetSheetId;}
  const facts=(items,kind)=>items.filter(e=>ids[kind].has(e.id));
  const relations=facts(p.relations,'relation'),events=facts(p.events,'event');for(const r of relations){ids.entity.add(r.from);ids.entity.add(r.to);}for(const e of events)for(const id of e.participantIds)ids.entity.add(id);
  const copy=f=>({...structuredClone(f),sourceIds:[],resourceIds:[]});
  const q={version:2,id:uuid(),title:'Snapshot',revision:0,sheets:[s],entities:facts(p.entities,'entity').map(copy),relations:relations.map(copy),events:events.map(copy),sources:[],resources:[]};
  validateProject(q);if(JSON.stringify(q).length>3000000)fail('Snapshot exceeds size limit');return {project:q};
}
export function putComponent(h,{revision,sheetId,layerId,id,sourceId,mode,label,geometry,fit='contain',border='#829bad'}){
  const p=h.project;if(p.revision!==revision)fail('Stale revision');const s=p.sheets.find(s=>s.id===sheetId);if(!s||!componentHosts.includes(s.module))fail('Component host unavailable');const old=id===undefined?null:s.elements.find(e=>e.id===id);if(id!==undefined&&old?.kind!=='component')fail('Unknown component');const l=s.layers.find(l=>l.id===(old?.layerId??layerId));if(!l?.visible||l.locked||l.opacity===0)fail('Layer not editable');
  if(!['live','snapshot'].includes(mode))fail('Invalid component mode');const src=p.sheets.find(s=>s.id===sourceId);if(!src||src.id===s.id)fail('Choose another source sheet');
  const e={id:old?.id??uuid(),kind:'component',mode,layerId:l.id,label,geometry,fit,border,resourceIds:[],...(mode==='live'?{sheetId:src.id}:{snapshot:freezeSheet(p,src.id)})};
  h.commit('Component edit',[{action:old?'replace':'insert',collection:'elements',sheetId,...(old?{id:old.id}:{}),record:e}]);return e.id;
}
export function updateFrame(h,{revision,sheetId,id,label,geometry,fit,border}){
  const p=h.project;if(p.revision!==revision)fail('Stale revision');const s=p.sheets.find(s=>s.id===sheetId),e=s?.elements.find(e=>e.id===id),l=s?.layers.find(l=>l.id===e?.layerId);if(e?.kind!=='component'||!l?.visible||l.locked||l.opacity===0)fail('Component not editable');
  return h.commit('Component frame',[{action:'replace',collection:'elements',sheetId,id,record:{...e,label,geometry,fit,border}}]);
}
