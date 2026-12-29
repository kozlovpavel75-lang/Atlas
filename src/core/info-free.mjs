import {uuid} from './ids.mjs';
const fail=m=>{throw Error(m);};
const finite=(v,min,max)=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max;
const text=(v,max=500)=>typeof v==='string'&&v.length<=max;
const color=v=>typeof v==='string'&&/^#[0-9a-f]{6}$/i.test(v);
export const pageSizes=Object.freeze({A4:[794,1123],A3:[1123,1587],'16:9':[1600,900],'4:3':[1200,900]});
export function validateInfoFree(s){
  if(s.page!==undefined){const p=s.page;if(!p||!finite(p.w,100,10000)||!finite(p.h,100,10000)||Object.keys(p).some(k=>!['w','h'].includes(k)))fail('Invalid page');}
  for(const e of s.elements){if(e.kind!=='visual')continue;const g=e.geometry,v=e.visual;
    if(!g||!finite(g.x,-1e6,1e6)||!finite(g.y,-1e6,1e6)||!finite(g.w,80,10000)||!finite(g.h,60,10000)||!v||!text(e.label)||!['sankey','ishikawa','bar','line','pie','donut','table','kpi','polyline','polygon','bezier'].includes(v.type))fail('Invalid visual');
    if(Object.keys(v).some(k=>!['type','unit','rows','aggregate','denominator','points','color','fill'].includes(k))||!color(v.color)||!color(v.fill)||!text(v.unit,80))fail('Invalid visual style');
    if(['polyline','polygon','bezier'].includes(v.type)){if(!Array.isArray(v.points)||v.points.length<2||v.points.length>1000||v.type==='polygon'&&v.points.length<3||v.type==='bezier'&&(v.points.length<4||(v.points.length-1)%3!==0)||v.points.some(p=>!Array.isArray(p)||p.length!==2||p.some(n=>!finite(n,0,1))))fail('Invalid path points');}
    else {if(!Array.isArray(v.rows)||!v.rows.length||v.rows.length>100||v.rows.some(r=>!r||!text(r.label,200)||!finite(r.value,-1e12,1e12)))fail('Invalid chart rows');if(v.type==='sankey'&&v.rows.some(r=>{const pair=flowStages(r.label);return pair.length<2||pair.length>12||pair.some(x=>!x.trim())||r.value<1e-8;}))fail('Для кожного потоку вкажіть від 2 до 12 етапів та додатну величину');if(v.type==='ishikawa'&&(v.rows.some(r=>!r.label.trim())))fail('Заповніть усі причини');if(['pie','donut'].includes(v.type)&&(v.rows.some(r=>r.value<0)||!v.rows.some(r=>r.value>0)))fail('Pie requires nonnegative values and positive total');if(v.type==='kpi'&&!['sum','mean','percent'].includes(v.aggregate))fail('Invalid KPI aggregate');if(v.aggregate==='percent'&&!finite(v.denominator,1e-12,1e12))fail('Positive denominator required');}
  }
}
function sheetOf(h,r,id){if(h.project.revision!==r)fail('Stale revision');const s=h.project.sheets.find(s=>s.id===id);if(!s||!['INFO','FREE','PLAN','FLOW','LINK','STRUCTURE'].includes(s.module))fail('Visual sheet required');return s;}
export function setPage(h,{revision,sheetId,page}){const s=sheetOf(h,revision,sheetId),{page:old,...rest}=s;return h.commit('Page size',[{action:'replace',collection:'sheets',id:s.id,record:page===null?rest:{...rest,page}}]);}
export function putVisual(h,{revision,sheetId,layerId,id,label,geometry,visual}){const s=sheetOf(h,revision,sheetId),old=id===undefined?null:s.elements.find(e=>e.id===id);if(id!==undefined&&old?.kind!=='visual')fail('Unknown visual');const l=s.layers.find(l=>l.id===(old?.layerId??layerId));if(!l?.visible||l.locked||l.opacity===0)fail('Layer not editable');const e={...old,id:old?.id??uuid(),kind:'visual',layerId:l.id,label,geometry,visual,resourceIds:old?.resourceIds??[]};h.commit('Visual edit',[{action:old?'replace':'insert',collection:'elements',sheetId,...(old?{id:old.id}:{}),record:e}]);return e.id;}
export function kpiValue(v){const sum=v.rows.reduce((n,r)=>n+r.value,0);return v.aggregate==='mean'?sum/v.rows.length:v.aggregate==='percent'?sum/v.denominator*100:sum;}


// Keep an exact final sample even when the last pointermove was coalesced.
export function appendFreePoint(points,p,zoom,{final=false}={}){
 if(!Array.isArray(p)||p.length!==2||p.some(n=>!Number.isFinite(n))||!Number.isFinite(zoom)||zoom<=0)fail('Invalid drawing point');
 const last=points.at(-1);if(last){const distance=Math.hypot(p[0]-last[0],p[1]-last[1])*zoom;if(distance===0||distance<2&&(!final||points.length<2))return points;}
 const next=points.length>=498?points.filter((_,i)=>i%2===0||i===points.length-1):points;return [...next,p];
}

export const flowStages=label=>label.split(/→|->/).map(s=>s.trim());
export function causeGroups(rows){
 const groups=[],categories=new Map();
 for(const {label} of rows){
  const match=label.match(/^(.+?)\s*::\s*(.+)$/);
  if(!match||!match[1].trim()||!match[2].trim()){
   groups.push({name:label,causes:[]});continue;
  }
  const name=match[1].trim();
  if(!categories.has(name)){
   const group={name,causes:[]};categories.set(name,group);groups.push(group);
  }
  categories.get(name).causes.push(match[2].trim());
 }
 return groups;
}
