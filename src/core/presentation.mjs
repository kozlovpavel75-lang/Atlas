import {SHAPE_NAMES} from './canvas.mjs';
import {validateAppearance} from './appearance.mjs';
import {groupBounds,groupDescendants} from './groups.mjs';
const fail=m=>{throw new Error(m);};
const fields=(o,keys)=>{if(!o||typeof o!=='object'||Array.isArray(o)||Object.keys(o).some(k=>!keys.includes(k)))fail('Invalid presentation fields');};
const text=(v,max=200)=>{if(typeof v!=='string'||!v.trim()||v.length>max)fail('Invalid presentation text');return v;};
const number=(v,min,max)=>{if(!Number.isFinite(v)||v<min||v>max)fail('Invalid presentation number');};
const color=v=>{if(typeof v!=='string'||!/^#[0-9a-f]{6}$/i.test(v))fail('Invalid presentation color');return v;};
const id=v=>{if(typeof v!=='string'||!(/^[A-Za-z0-9_-]{1,128}$/).test(v))fail('Invalid presentation ID');};
const symbols=[...Object.keys(SHAPE_NAMES),'line','image','connector'];
const dimensions=['category','confidence','symbol','color'];
export function builtinStyles(){return [
  ['analytical','Аналітичний','#dbe8f0','#315b71','#172d3f',2],
  ['official','Офіційний світлий','#ffffff','#34465c','#142033',1],
  ['mono','Монохромний','#eeeeee','#222222','#111111',2],
  ['graphite','Графіт / метал','#353e49','#a6b4c3','#ffffff',2],
  ['technology','Технологічний','#142c42','#56c5dd','#e6f7ff',2],
  ['editorial','Редакційний','#f4eadb','#926c4d','#302219',1.5],
  ['studio-paper','Studio · Папір','#ffffff','#a2b4c0','#172d3f',1.25],
  ['studio-steel','Studio · Сталь','#e8eff3','#627e92','#172d3f',1.5],
  ['studio-brass','Studio · Латунь','#f7eedc','#af8b4c','#3c3020',1.5],
  ['studio-ink','Studio · Чорнило','#182c40','#536d83','#f7fafc',1.25],
  ['studio-jade','Studio · Нефрит','#e4f0eb','#5c8a79','#234a40',1.5],
].map(([key,name,fill,stroke,ink,strokeWidth])=>({id:key,name,style:{fill,stroke,ink,opacity:1},appearance:{strokeWidth}}));}
export function validateStyle(s){fields(s,['id','name','style','appearance']);id(s.id);text(s.name);fields(s.style,['fill','stroke','ink','opacity']);for(const k of ['fill','stroke','ink'])color(s.style[k]);number(s.style.opacity,0,1);validateAppearance(s.appearance);return s;}
export function validateStyleLibrary(list){if(!Array.isArray(list)||list.length>200)fail('Invalid style library');const seen=new Set(builtinStyles().map(s=>s.id));for(const s of list){validateStyle(s);if(seen.has(s.id))fail('Duplicate style ID');seen.add(s.id);}return list;}
export function validateContainer(c){fields(c,['fill','stroke','opacity','padding','headerHeight','radius']);color(c.fill);color(c.stroke);number(c.opacity,0,1);number(c.padding,0,200);number(c.headerHeight,0,100);number(c.radius,0,80);return c;}
export function containerBounds(sheet,groupId){const g=sheet.elements.find(e=>e.id===groupId&&e.kind==='group');if(!g?.container)fail('Missing visual container');const c=validateContainer(g.container),b=groupBounds(sheet,groupId,c.padding);return b?{...b,y:b.y-c.headerHeight,h:b.h+c.headerHeight}:null;}
export function validateLegend(l){fields(l,['mode','scope','ids','dimensions','rows','position','visible','pinned']);if(!['auto','manual'].includes(l.mode)||!['sheet','selection'].includes(l.scope)||typeof l.visible!=='boolean'||typeof l.pinned!=='boolean')fail('Invalid legend settings');fields(l.position,['x','y']);number(l.position.x,-1e7,1e7);number(l.position.y,-1e7,1e7);if(!Array.isArray(l.ids)||l.ids.length>10000||new Set(l.ids).size!==l.ids.length||l.scope==='sheet'&&l.ids.length)fail('Invalid legend selection');l.ids.forEach(id);if(!Array.isArray(l.dimensions)||!l.dimensions.length||new Set(l.dimensions).size!==l.dimensions.length||l.dimensions.some(d=>!dimensions.includes(d)))fail('Invalid legend dimensions');if(!Array.isArray(l.rows)||l.rows.length>200)fail('Invalid legend rows');for(const r of l.rows){fields(r,['label','color','symbol']);text(r.label);color(r.color);if(!symbols.includes(r.symbol))fail('Invalid legend symbol');}return l;}
// Counts refer to displayed representations, never to unique persons or facts.
export function legendRows(project,sheet,legend=sheet.legendConfig){validateLegend(legend);if(!legend.visible)return [];if(legend.mode==='manual')return structuredClone(legend.rows);const layers=new Map(sheet.layers.map(l=>[l.id,l])),selected=legend.scope==='selection'?groupDescendants(sheet,legend.ids):null,hidden=groupDescendants(sheet,sheet.elements.filter(e=>e.kind==='group'&&e.collapsed).map(e=>e.id));const facts={entity:new Map(project.entities.map(e=>[e.id,e])),relation:new Map(project.relations.map(e=>[e.id,e])),event:new Map(project.events.map(e=>[e.id,e]))};const rows=new Map();for(const e of sheet.elements){const layer=layers.get(e.layerId);if(!layer?.visible||layer.opacity===0||e.style?.opacity===0||hidden.has(e.id)||selected&&!selected.has(e.id)||!['shape','connector'].includes(e.kind))continue;const fact=e.fact?facts[e.fact.kind]?.get(e.fact.id):null;const symbol=e.kind==='connector'?'connector':e.shape??e.legacy?.kind??'rect';const swatch=e.appearance?.gradient?.from??e.style?.[e.kind==='connector'?'stroke':'fill']??e.legacy?.stroke??'#dbe8f0';const values={category:fact?.category,confidence:fact?.confidence??e.legacy?.meta?.confidence,symbol,color:swatch};for(const d of legend.dimensions){const v=values[d];if(typeof v!=='string'||!v.trim())continue;const key=JSON.stringify([d,v]);const row=rows.get(key)??{dimension:d,label:v,count:0};row.count++;rows.set(key,row);}}return [...rows.values()].sort((a,b)=>a.dimension.localeCompare(b.dimension)||a.label.localeCompare(b.label));}
export function executePresentationCommand(session,cmd){const allowed={saveStyle:['preset'],applyStyle:['styleId','ids'],container:['groupId','container'],legend:['legend']};if(!cmd||!Object.hasOwn(allowed,cmd.type)||Object.keys(cmd).some(k=>!['type','sheetId','revision',...allowed[cmd.type]].includes(k)))fail('Unknown presentation command');const p=session.project;if(p.revision!==cmd.revision)fail('Stale project revision');const s=p.sheets.find(s=>s.id===cmd.sheetId);if(!s)fail('Unknown sheet');const edit=id=>{const e=s.elements.find(e=>e.id===id),l=s.layers.find(l=>l.id===e?.layerId);if(!e||!l?.visible||l.locked||l.opacity===0)fail('Element is not editable');return e;};const sheet=record=>({action:'replace',collection:'sheets',id:s.id,record});const element=record=>({action:'replace',collection:'elements',sheetId:s.id,id:record.id,record});let ops;
  if(cmd.type==='saveStyle'){const preset=structuredClone(validateStyle(cmd.preset));const styles=[...(s.styles??[]).filter(v=>v.id!==preset.id),preset];validateStyleLibrary(styles);ops=[sheet({...s,styles})];}
  else if(cmd.type==='applyStyle'){const preset=[...builtinStyles(),...(s.styles??[])].find(v=>v.id===cmd.styleId);if(!preset||!Array.isArray(cmd.ids)||!cmd.ids.length||new Set(cmd.ids).size!==cmd.ids.length)fail('Invalid style selection');ops=cmd.ids.map(id=>{const e=edit(id);if(e.kind!=='shape')fail('Style requires a shape');return element({...e,style:structuredClone(preset.style),appearance:structuredClone(preset.appearance)});});}
  else if(cmd.type==='container'){const e=edit(cmd.groupId);if(e.kind!=='group')fail('Container requires a group');const {container,...rest}=e;ops=[element(cmd.container===null?rest:{...rest,container:structuredClone(validateContainer(cmd.container))})];}
  else ops=[sheet({...s,legendConfig:structuredClone(validateLegend(cmd.legend))})];
  return {changed:session.commit(cmd.type,ops),revision:session.project.revision};
}
