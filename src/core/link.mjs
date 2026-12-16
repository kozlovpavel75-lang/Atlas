import {uuid} from './ids.mjs';
const fail=m=>{throw Error(m);};
const confidence=['confirmed','unverified','hypothesis','disputed'];
const text=(v,max=500)=>{if(typeof v!=='string'||!v.trim()||v.length>max)fail('Invalid LINK text');return v.trim();};
function day(v){if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v)||!Number.isFinite(Date.parse(v))||new Date(v).toISOString().slice(0,10)!==v)fail('Invalid LINK date');return v;}
function integer(n,min,max){if(!Number.isInteger(n)||n<min||n>max)fail('Invalid graph limit');return n;}
export function validateLinkRelation(r){
  if(r.direction!==undefined&&!['directed','undirected'].includes(r.direction))fail('Invalid relation direction');
  if(r.confidenceScore!==undefined&&(!Number.isFinite(r.confidenceScore)||r.confidenceScore<0||r.confidenceScore>1))fail('Invalid confidence score');
  if(r.confidence!==undefined&&!confidence.includes(r.confidence))fail('Invalid relation confidence');
  if(r.type!==undefined)text(r.type,200);
  if(r.validFrom!==undefined)day(r.validFrom);if(r.validTo!==undefined)day(r.validTo);
  if(r.validFrom&&r.validTo&&r.validFrom>r.validTo)fail('Invalid relation interval');
  if(r.tags!==undefined&&(!Array.isArray(r.tags)||r.tags.length>100||r.tags.some(t=>typeof t!=='string'||t.length>100)))fail('Invalid relation tags');
  return r;
}
// Undated relations are not silently included in an as-of-date slice.
export function linkGraph(project,{direction='both',types=[],confidences=[],tags=[],asOf,includeUndated=false}={}){
  if(!['both','out','in'].includes(direction))fail('Invalid graph direction');if(asOf!==undefined)day(asOf);
  const entities=new Map(project.entities.map(e=>[e.id,e])), adjacency=new Map([...entities.keys()].map(id=>[id,[]])),edges=[];
  for(const r of project.relations){validateLinkRelation(r);if(types.length&&!types.includes(r.type??r.label)||confidences.length&&!confidences.includes(r.confidence??'unverified')||tags.length&&!tags.every(t=>r.tags?.includes(t)))continue;
    if(asOf&&((!r.validFrom&&!r.validTo&&!includeUndated)||(r.validFrom&&r.validFrom>asOf)||(r.validTo&&r.validTo<asOf)))continue;
    edges.push(r);const add=(a,b)=>adjacency.get(a).push({to:b,id:r.id});
    if(direction!=='in'||r.direction==='undirected')add(r.from,r.to);if(direction!=='out'||r.direction==='undirected')if(r.from!==r.to)add(r.to,r.from);
  }return {entities,adjacency,edges,direction};
}
export function neighborhood(g,start,depth=1){integer(depth,0,20);if(!g.entities.has(start))fail('Unknown entity');const distance=new Map([[start,0]]),queue=[start];for(let i=0;i<queue.length;i++){const id=queue[i],d=distance.get(id);if(d===depth)continue;for(const e of g.adjacency.get(id))if(!distance.has(e.to)){distance.set(e.to,d+1);queue.push(e.to);}}return distance;}
export function commonNeighbors(g,a,b){if(!g.entities.has(b))fail('Unknown entity');const other=new Set(g.adjacency.get(b).map(e=>e.to));return [...neighborhood(g,a,1).keys()].filter(id=>id!==a&&id!==b&&other.has(id));}
// Enumerate simple paths in increasing hop count with an explicit work bound.
export function linkPaths(g,start,end,{maxDepth=8,maxPaths=5,maxWork=20000}={}){integer(maxDepth,0,20);integer(maxPaths,1,100);integer(maxWork,1,200000);if(!g.entities.has(start)||!g.entities.has(end))fail('Unknown entity');const queue=[{nodes:[start],relations:[]}],paths=[];let work=0,i=0;for(;i<queue.length&&paths.length<maxPaths;i++){const p=queue[i],last=p.nodes.at(-1);if(last===end){paths.push(p);continue;}if(p.relations.length>=maxDepth)continue;for(const e of g.adjacency.get(last)){if(++work>maxWork)return {paths,truncated:true,work:maxWork};if(!p.nodes.includes(e.to))queue.push({nodes:[...p.nodes,e.to],relations:[...p.relations,e.id]});}}return {paths,truncated:i<queue.length,work};}
export function weakComponents(g){const adj=new Map([...g.entities.keys()].map(id=>[id,[]]));for(const e of g.edges){adj.get(e.from).push(e.to);adj.get(e.to).push(e.from);}const seen=new Set(),out=[];for(const id of adj.keys()){if(seen.has(id))continue;const q=[id];seen.add(id);for(let i=0;i<q.length;i++)for(const n of adj.get(q[i]))if(!seen.has(n)){seen.add(n);q.push(n);}out.push(q);}return out.sort((a,b)=>b.length-a.length);}
export function degreeRanking(g){return [...g.adjacency].map(([id,edges])=>({id,degree:new Set(edges.map(e=>e.to).filter(x=>x!==id)).size})).sort((a,b)=>b.degree-a.degree||a.id.localeCompare(b.id));}
const op=(action,collection,record,sheetId)=>({action,collection,...(action==='insert'?{record}:{id:record.id,record}),...(sheetId?{sheetId}:{})});
function visibleLayer(s,id){const l=s.layers.find(l=>l.id===id);if(!l?.visible||l.locked||l.opacity===0)fail('Layer is not editable');return l;}
export function createRelation(session,{revision,sheetId,layerId,from,to,label,type,direction='directed',confidence:certainty='unverified',confidenceScore,validFrom,validTo,tags=[],sourceIds=[],connection}){
  const p=session.project;if(p.revision!==revision)fail('Stale project revision');const s=p.sheets.find(s=>s.id===sheetId);if(!s||s.module!=='LINK')fail('LINK sheet required');visibleLayer(s,layerId);
  const a=s.elements.find(e=>e.id===from),b=s.elements.find(e=>e.id===to);if(a?.fact?.kind!=='entity'||b?.fact?.kind!=='entity'||a.fact.id===b.fact.id)fail('Select two different entity views');
  const r=validateLinkRelation({id:uuid(),from:a.fact.id,to:b.fact.id,label:text(label),type:text(type??label,200),direction,confidence:certainty,...(confidenceScore!==undefined?{confidenceScore}:{}),tags,sourceIds,resourceIds:[],...(validFrom?{validFrom}:{}),...(validTo?{validTo}:{})});
  const e={id:uuid(),kind:'connector',layerId,from,to,fact:{kind:'relation',id:r.id},...(connection!==undefined?{connection}:{}),resourceIds:[],style:{stroke:'#315b71',opacity:1}};
  session.commit('LINK relation',[op('insert','relations',r),op('insert','elements',e,s.id)]);return {relationId:r.id,elementId:e.id};
}
export function expandNeighborhood(session,{revision,sheetId,layerId,root,depth=1,filters={},maxNodes=100}){
  const p=session.project;if(p.revision!==revision)fail('Stale project revision');const s=p.sheets.find(s=>s.id===sheetId);if(!s||s.module!=='LINK')fail('LINK sheet required');visibleLayer(s,layerId);integer(maxNodes,1,500);
  const g=linkGraph(p,filters),dist=neighborhood(g,root,depth);if(dist.size>maxNodes)fail('Neighborhood exceeds node limit');const views=new Map();for(const e of s.elements)if(e.kind==='shape'&&e.fact?.kind==='entity'&&s.layers.some(l=>l.id===e.layerId&&l.visible&&l.opacity>0)&&!views.has(e.fact.id))views.set(e.fact.id,e.id);
  const ops=[];let i=0;for(const id of dist.keys())if(!views.has(id)){const e={id:uuid(),kind:'shape',layerId,fact:{kind:'entity',id},geometry:{x:100+(i%5)*240,y:150+Math.floor(i/5)*130,w:190,h:75},style:{fill:'#dbe8f0',stroke:'#315b71',ink:'#172d3f',opacity:1},resourceIds:[],shape:'round'};i++;views.set(id,e.id);ops.push(op('insert','elements',e,s.id));}
  const existing=new Set(s.elements.filter(e=>e.kind==='connector'&&e.fact?.kind==='relation').map(e=>e.fact.id));for(const r of g.edges)if(dist.has(r.from)&&dist.has(r.to)&&!existing.has(r.id)){ops.push(op('insert','elements',{id:uuid(),kind:'connector',layerId,from:views.get(r.from),to:views.get(r.to),fact:{kind:'relation',id:r.id},resourceIds:[],style:{stroke:'#315b71',opacity:1}},s.id));}
  session.commit('LINK neighborhood',ops);return [...dist.keys()].map(id=>views.get(id));
}
