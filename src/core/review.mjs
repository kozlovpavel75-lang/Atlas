import {SHAPE_NAMES} from './canvas.mjs';
import {uuid} from './ids.mjs';
import {validateProject} from './project.mjs';
import {renderSheet} from './render.mjs';
import {groupDescendants} from './groups.mjs';
const fail=m=>{throw Error(m);};
const equal=(a,b)=>JSON.stringify(a,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b))):v)===JSON.stringify(b,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b))):v);
const fact=(p,e)=>e.fact?p[{entity:'entities',relation:'relations',event:'events'}[e.fact.kind]]?.find(f=>f.id===e.fact.id):undefined;
export function compareSheets(a,aid,b,bid,{pairs=[]}={}){
 const l=a.sheets.find(s=>s.id===aid),r=b.sheets.find(s=>s.id===bid);if(!l||!r||l.module!==r.module)fail('Compare sheets of the same module');if(l.elements.length+r.elements.length>4000)fail('Comparison limit: 4000 elements');
 const left=new Map(l.elements.map(e=>[e.id,e])),right=new Map(r.elements.map(e=>[e.id,e])),match=new Map(),used=new Set();
 const bind=(x,y)=>{if(!left.has(x)||!right.has(y)||match.has(x)||used.has(y)||left.get(x).kind!==right.get(y).kind)fail('Invalid manual pair');match.set(x,y);used.add(y);};
 if(!Array.isArray(pairs)||pairs.length>2000)fail('Invalid pairs');for(const pair of pairs){if(!Array.isArray(pair)||pair.length!==2)fail('Invalid manual pair');bind(...pair);}
 if(a.id===b.id){for(const [id,e] of left)if(!match.has(id)&&!used.has(id)&&right.get(id)?.kind===e.kind)bind(id,id);
 const key=e=>e.fact?e.kind+':'+e.fact.kind+':'+e.fact.id:null;const index=(items,skip)=>{const m=new Map();for(const e of items.values()){const k=key(e);if(!k||skip.has(e.id))continue;if(!m.has(k))m.set(k,[]);m.get(k).push(e.id);}return m;};const li=index(left,match),ri=index(right,used);for(const [k,ids] of li)if(ids.length===1&&ri.get(k)?.length===1)bind(ids[0],ri.get(k)[0]);}
 const appearance=e=>Object.fromEntries(Object.entries(e).filter(([k])=>!['id','fact','layerId','from','to','parentGroupId'].includes(k)));
 const rows=[];for(const [id,e] of left){const rid=match.get(id);if(!rid){rows.push({status:'removed',left:id});continue;}const f=right.get(rid),layerL=l.layers.find(x=>x.id===e.layerId),layerR=r.layers.find(x=>x.id===f.layerId);const factsChanged=!equal(fact(a,e),fact(b,f))||!equal(e.fact,f.fact),appearanceChanged=!equal(appearance(e),appearance(f))||!equal(layerL,layerR)||['from','to','parentGroupId'].some(k=>(e[k]===undefined?undefined:match.get(e[k])??e[k])!==f[k]);rows.push({status:factsChanged||appearanceChanged?'changed':'unchanged',left:id,right:rid,factsChanged,appearanceChanged});}
 for(const id of right.keys())if(!used.has(id))rows.push({status:'added',right:id});return {rows,sheetChanged:!equal(Object.fromEntries(Object.entries(l).filter(([k])=>!['id','elements','layers'].includes(k))),Object.fromEntries(Object.entries(r).filter(([k])=>!['id','elements','layers'].includes(k))))};
}
const box=g=>g&&[g.x,g.y,g.w,g.h].every(Number.isFinite)&&g.w>0&&g.h>0&&g.w<=10000&&g.h<=10000&&Math.abs(g.x)<=1e6&&Math.abs(g.y)<=1e6;
const hex=(x,d)=>typeof x==='string'&&/^#[a-f0-9]{6}$/i.test(x)?x:d;
const shapes=[...Object.keys(SHAPE_NAMES),'line'];
// Geometry-only reusable template: never carry original IDs, names, facts, references or attachments.
export function makeTemplate(p,id){const s=p.sheets.find(s=>s.id===id);if(!s||!['LINK','STRUCTURE','FLOW','INFO','FREE','PLAN'].includes(s.module)||s.elements.length>500)fail('Unsupported template sheet');if(s.elements.some(e=>!['shape','connector'].includes(e.kind)||e.parentGroupId||e.kind==='shape'&&(!box(e.geometry)||!shapes.includes(e.shape??'rect'))))fail('Template supports ungrouped basic shapes and connectors only');const nodes=s.elements.filter(e=>e.kind==='shape'),ids=new Map(nodes.map((e,i)=>[e.id,i]));return {format:'atlas-template',version:1,module:s.module,nodes:nodes.map(e=>({shape:e.shape??'rect',geometry:{x:e.geometry.x,y:e.geometry.y,w:e.geometry.w,h:e.geometry.h},style:{fill:hex(e.style?.fill,'#dbe8f0'),stroke:hex(e.style?.stroke,'#315b71'),ink:hex(e.style?.ink,'#172d3f')}})),edges:s.elements.filter(e=>e.kind==='connector').map(e=>{if(!ids.has(e.from)||!ids.has(e.to))fail('Unsupported connector');return {from:ids.get(e.from),to:ids.get(e.to),stroke:hex(e.style?.stroke,'#315b71')};})};}
export function insertTemplate(h,{revision,template:t,name='Новий шаблон'}){if(h.project.revision!==revision)fail('Stale revision');if(!t||t.format!=='atlas-template'||t.version!==1||!['LINK','STRUCTURE','FLOW','INFO','FREE','PLAN'].includes(t.module)||!Array.isArray(t.nodes)||!Array.isArray(t.edges)||t.nodes.length+t.edges.length>500||typeof name!=='string'||!name.trim()||name.length>200)fail('Invalid template');const layerId=uuid(),nodes=t.nodes.map((e,i)=>{if(!e||!box(e.geometry)||!shapes.includes(e.shape))fail('Invalid template node');const {x,y,w,h}=e.geometry;return {id:uuid(),kind:'shape',layerId,shape:e.shape,label:'Заповніть '+(i+1),geometry:{x,y,w,h},style:{fill:hex(e.style?.fill,'#dbe8f0'),stroke:hex(e.style?.stroke,'#315b71'),ink:hex(e.style?.ink,'#172d3f'),opacity:1},resourceIds:[]};});const edges=t.edges.map(e=>{if(!e||!Number.isInteger(e.from)||!Number.isInteger(e.to)||!nodes[e.from]||!nodes[e.to])fail('Invalid template edge');return {id:uuid(),kind:'connector',layerId,from:nodes[e.from].id,to:nodes[e.to].id,label:'',style:{stroke:hex(e.stroke,'#315b71'),opacity:1},resourceIds:[]};});const s={id:uuid(),name:name.trim(),module:t.module,layers:[{id:layerId,name:'Шаблон',visible:true,locked:false,opacity:1}],elements:[...nodes,...edges]};h.commit('Import template',[{action:'insert',collection:'sheets',record:s}]);return s.id;}
// Template limits are narrower than the working canvas limits. Preflight
// should not report valid large objects or collapsed group descendants as errors.
const renderBox=g=>g&&[g.x,g.y,g.w,g.h].every(Number.isFinite)&&g.w>0&&g.h>0&&g.w<=1e6&&g.h<=1e6&&Math.abs(g.x)<=1e7&&Math.abs(g.y)<=1e7;
export function preflight(p,id,{rendered:prepared}={}){
 validateProject(p);const s=p.sheets.find(s=>s.id===id);if(!s)fail('Unknown sheet');
 const findings=[],add=(code,message,elementId)=>findings.push({code,message,...(elementId?{elementId}:{})});
 const rendered=prepared??renderSheet(p,id,{target:'export'});
 for(const w of rendered.warnings)add('render',w);
 const layers=new Map(s.layers.map(l=>[l.id,l])),hidden=groupDescendants(s,s.elements.filter(e=>e.kind==='group'&&e.collapsed).map(e=>e.id));
 const visible=s.elements.filter(e=>layers.get(e.layerId)?.visible&&layers.get(e.layerId).opacity>0&&e.style?.opacity!==0&&!hidden.has(e.parentGroupId));
 if(visible.length!==s.elements.length)add('hidden','Hidden elements remain in the project file, even if omitted from SVG');
 if(p.sources.length||p.resources.length||p.entities.length||p.events.length||p.relations.length||s.elements.some(e=>e.card||e.photo))add('privacy','Project file may contain private facts, source records, resources and history. SVG is not a redaction tool.');
 for(const e of visible){
  if(e.resourceIds?.length)add('resource','Resource rendering may be incomplete',e.id);
  if(e.kind==='component'&&e.mode==='snapshot')add('privacy','Snapshot contains copied source content',e.id);
  if(e.kind==='shape'){
   if(!renderBox(e.geometry)){add('geometry','Invalid or unsupported geometry',e.id);continue;}
   const g=e.geometry;if(g.w<90||g.h<32)add('readability','Small object: check legibility at presentation scale',e.id);
   // The renderer already reports measured text/card overflow. Do not add
   // contradictory character-count heuristics using a fixed font size.
   if(e.cardDisplay?.mode==='detailed'&&(g.w<230||g.h<140))add('card-fit','Detailed card too small',e.id);
  }
 }
 const items=visible.filter(e=>['shape','visual','component'].includes(e.kind)&&renderBox(e.geometry));let work=0,collisions=0;
 // Sweep by left edge; most sparse diagrams need only local comparisons.
 items.sort((a,b)=>a.geometry.x-b.geometry.x||a.id.localeCompare(b.id));
 outer:for(let i=0;i<items.length;i++)for(let j=i+1;j<items.length;j++){
  const a=items[i],b=items[j],x=a.geometry,y=b.geometry;
  if(y.x>=x.x+x.w)break;
  if(++work>50000||collisions>=100){add('limit','Overlap check truncated');break outer;}
  if(a.layerId===b.layerId&&x.y<y.y+y.h&&x.y+x.h>y.y){collisions++;add('overlap','Possible overlap: '+b.id,a.id);}
 }
 return findings;
}
