import {layoutObstacles,routedEndpoints} from './graph-layout.mjs';
import {uuid} from './ids.mjs';
import {linkGraph,validateLinkRelation} from './link.mjs';
const fail=m=>{throw Error(m);};
const txt=(v,max)=>{if(typeof v!=='string'||v.length>max)fail('Invalid card text');return v;};
const cert=['confirmed','unverified','hypothesis','disputed'];
const overlap=(a,b,gap=24)=>a.x<b.x+b.w+gap&&a.x+a.w+gap>b.x&&a.y<b.y+b.h+gap&&a.y+a.h+gap>b.y;
const box=e=>e.geometry&&[e.geometry.x,e.geometry.y,e.geometry.w,e.geometry.h].every(Number.isFinite)&&e.geometry.w>0&&e.geometry.h>0;
function sheetOf(h,revision,id){if(h.project.revision!==revision)fail('Stale project revision');const s=h.project.sheets.find(s=>s.id===id);if(s?.module!=='LINK')fail('LINK sheet required');return s;}
const replace=(collection,record,sheetId)=>({action:'replace',collection,id:record.id,record,...(sheetId?{sheetId}:{})});
export function setPinned(h,{revision,sheetId,ids,pinned}){const s=sheetOf(h,revision,sheetId);if(typeof pinned!=='boolean'||!Array.isArray(ids)||!ids.length||new Set(ids).size!==ids.length)fail('Invalid pin request');return h.commit('LINK pin',ids.map(id=>{const e=s.elements.find(e=>e.id===id),l=s.layers.find(l=>l.id===e?.layerId);if(e?.kind!=='shape'||!l?.visible||l.locked||l.opacity===0)fail('Shape not editable');return replace('elements',{...e,pinned},s.id);}));}
// Local weak-component and BFS layout uses only displayed connectors; fixed objects stay put.
export function layoutLink(h,{revision,sheetId,mode='component',rootId,ids}){
  const s=sheetOf(h,revision,sheetId);if(!['grid','radial','component','category','levels'].includes(mode))fail('Invalid layout mode');
  const layers=new Map(s.layers.map(l=>[l.id,l])),shown=e=>layers.get(e.layerId)?.visible&&layers.get(e.layerId).opacity>0&&e.style?.opacity!==0;
  const all=s.elements.filter(e=>e.kind==='shape'&&shown(e)&&box(e));if(all.length>10000)fail('Layout limited to 10000 visible shapes');
  const map=new Map(all.map(e=>[e.id,e])),adj=new Map(all.map(e=>[e.id,[]]));
  for(const e of s.elements)if(e.kind==='connector'&&shown(e)&&map.has(e.from)&&map.has(e.to)){adj.get(e.from).push(e.to);adj.get(e.to).push(e.from);}
  const chosen=ids===undefined?new Set(map.keys()):new Set(ids);if(ids!==undefined&&(!Array.isArray(ids)||chosen.size!==ids.length||ids.some(id=>!map.has(id))))fail('Invalid layout selection');
  const anchors=routedEndpoints(s);const moving=all.filter(e=>chosen.has(e.id)&&!anchors.has(e.id)&&!e.layoutPinned&&!e.pinned&&!e.parentGroupId&&!layers.get(e.layerId).locked),movingIds=new Set(moving.map(e=>e.id));if(!moving.length)return false;
  const fixed=all.filter(e=>!movingIds.has(e.id)).map(e=>e.geometry);const occupied=[...fixed],ops=[];
  const w=Math.max(...moving.map(e=>e.geometry.w))+60,H=Math.max(...moving.map(e=>e.geometry.h))+60;
  const index=layoutObstacles(fixed,w,H,overlap);
  const place=(e,x,y)=>{let g={...e.geometry,x:Math.round(x),y:Math.round(y)};let steps=0;while(index.intersects(g)){if(++steps>600)fail('Unable to place without overlap');g={...g,y:g.y+H};}if(Math.abs(g.x)>1e7||Math.abs(g.y)>1e7)fail('Layout outside limits');index.add(g);occupied.push(g);ops.push(replace('elements',{...e,geometry:g},s.id));};
  const bfs=start=>{const d=new Map([[start,0]]),q=[start];for(let i=0;i<q.length;i++)for(const n of adj.get(q[i]))if(!d.has(n)){d.set(n,d.get(q[i])+1);q.push(n);}return d;};
  const bands=[];if(mode==='category'){const facts=new Map(h.project.entities.map(e=>[e.id,e.category||''])),groups=new Map();for(const e of moving){const key=facts.get(e.fact?.id)||'';if(!groups.has(key))groups.set(key,[]);groups.get(key).push(e);}bands.push(...[...groups].sort(([a],[b])=>a.localeCompare(b)).map(([,v])=>v));}
  else if(mode==='component'){const done=new Set();for(const e of moving){if(done.has(e.id))continue;const component=[...bfs(e.id).keys()];component.forEach(id=>done.add(id));bands.push(component.filter(id=>movingIds.has(id)).map(id=>map.get(id)));}}
  else if(mode==='levels'){if(rootId!==undefined&&!map.has(rootId))fail('Unknown layout root');const d=bfs(rootId??moving[0].id),groups=new Map();for(const e of moving){const level=d.get(e.id)??Infinity;if(!groups.has(level))groups.set(level,[]);groups.get(level).push(e);}bands.push(...[...groups].sort(([a],[b])=>a-b).map(([,v])=>v));}
  else bands.push(moving);
  if(mode==='radial'){const root=map.get(rootId)??moving[0],cx=100+Math.max(w,H)*moving.length/Math.PI,cy=cx;const rest=moving.filter(e=>e.id!==root.id),radius=Math.max(w,H,Math.max(w,H)*rest.length/(2*Math.PI));if(movingIds.has(root.id))place(root,cx,cy);rest.forEach((e,i)=>place(e,cx+radius*Math.cos(2*Math.PI*i/rest.length),cy+radius*Math.sin(2*Math.PI*i/rest.length)));}
  else {let y=100;for(const band of bands){const cols=mode==='levels'?band.length:Math.min(all.length>500?100:8,Math.ceil(Math.sqrt(band.length)));band.forEach((e,i)=>place(e,100+(i%cols)*w,y+Math.floor(i/cols)*H));y=Math.max(y+Math.ceil(band.length/cols)*H,...occupied.slice(-band.length).map(b=>b.y+b.h))+H;}}
  return h.commit('LINK layout '+mode,ops);
}
// Connectivity is not social affiliation; categories are user-assigned, not inferred.
export function graphClusters(project,filters={}){const g=linkGraph(project,filters),seen=new Set(),out=[];const a=new Map([...g.entities.keys()].map(id=>[id,[]]));for(const r of g.edges){a.get(r.from).push(r.to);a.get(r.to).push(r.from);}for(const id of a.keys()){if(seen.has(id))continue;const q=[id];seen.add(id);for(let i=0;i<q.length;i++)for(const n of a.get(q[i]))if(!seen.has(n)){seen.add(n);q.push(n);}out.push(q);}return out.sort((a,b)=>b.length-a.length);}
export function updateLinkCard(h,{revision,kind,id,patch,source}){
  const p=h.project;if(p.revision!==revision)fail('Stale project revision');if(!['entity','relation'].includes(kind))fail('Invalid card kind');const collection=kind==='entity'?'entities':'relations',old=p[collection].find(e=>e.id===id);if(!old||!patch||typeof patch!=='object'||Array.isArray(patch))fail('Invalid card');
  const allowed=['label','description','tags','confidence',...(kind==='entity'?['category']:['type','direction','validFrom','validTo','weight','weightUnit'])];if(Object.keys(patch).some(k=>!allowed.includes(k)))fail('Unknown card field');const next={...old,...structuredClone(patch)};
  if(!txt(next.label,500).trim())fail('Empty label');if(next.description!==undefined)txt(next.description,10000);if(next.category!==undefined)txt(next.category,200);if(next.confidence!==undefined&&!cert.includes(next.confidence))fail('Invalid confidence');if(next.tags!==undefined&&(!Array.isArray(next.tags)||next.tags.length>100||next.tags.some(v=>typeof v!=='string'||v.length>100)))fail('Invalid tags');
  if(kind==='relation'){for(const k of ['validFrom','validTo','weight','weightUnit'])if(next[k]===null||next[k]==='')delete next[k];if(next.weight!==undefined&&!Number.isFinite(next.weight))fail('Invalid weight');if(next.weightUnit!==undefined)txt(next.weightUnit,100);validateLinkRelation(next);}
  const ops=[];if(source!==undefined){if(!source||Object.keys(source).some(k=>!['title','url','note'].includes(k)))fail('Invalid source');const title=txt(source.title,500).trim();if(!title)fail('Source title required');const url=txt(source.url??'',2000).trim();if(url&&!['https:','http:'].includes(new URL(url).protocol))fail('Invalid source URL');const note=txt(source.note??'',10000),existing=p.sources.find(s=>s.title===title&&s.url===url&&s.note===note);const r=existing??{id:uuid(),title,url,note};if(!existing)ops.push({action:'insert',collection:'sources',record:r});next.sourceIds=[...new Set([...old.sourceIds,r.id])];}
  ops.push(replace(collection,next));return h.commit('LINK card',ops);
}
