// Read-only graph analysis for existing ATLAS sheet records.
import {groupDescendants} from './groups.mjs';
export function buildGraph(sheet,{includeCollapsed=false}={}) {
  const layers=new Set(sheet.layers.filter(l=>l.visible&&l.opacity!==0).map(l=>l.id));
  const hidden=includeCollapsed?new Set():groupDescendants(sheet,sheet.elements.filter(e=>e.kind==='group'&&e.collapsed).map(e=>e.id));
  const shown=e=>layers.has(e.layerId)&&e.style?.opacity!==0&&!hidden.has(e.id);
  const nodes=new Map(sheet.elements.filter(e=>e.kind==='shape'&&shown(e)).map(e=>[e.id,e]));
  const edges=new Map();
  const adjacency=new Map([...nodes.keys()].map(id=>[id,new Set()]));
  for(const e of sheet.elements) if(e.kind==='connector'&&shown(e)&&nodes.has(e.from)&&nodes.has(e.to)&&e.from!==e.to){
    if(e.id)edges.set(e.id,e);
    adjacency.get(e.from).add(e.to);adjacency.get(e.to).add(e.from);
  }
  return {nodes,adjacency,edges};
}
export function neighborhood(graph,start,depth=1){
  if(!graph.nodes.has(start)||!Number.isInteger(depth)||depth<0)throw new Error('Invalid neighborhood');
  const distances=new Map([[start,0]]),queue=[start];
  for(let i=0;i<queue.length;i++){
    const id=queue[i],d=distances.get(id);if(d>=depth)continue;
    for(const next of graph.adjacency.get(id))if(!distances.has(next)){distances.set(next,d+1);queue.push(next);}
  }
  return distances;
}
export function shortestPath(graph,start,end){
  if(!graph.nodes.has(start)||!graph.nodes.has(end))throw new Error('Unknown graph node');
  const parent=new Map([[start,null]]),queue=[start];
  for(let i=0;i<queue.length;i++){
    const id=queue[i];if(id===end){const path=[];for(let p=id;p!==null;p=parent.get(p))path.push(p);return path.reverse();}
    for(const next of graph.adjacency.get(id))if(!parent.has(next)){parent.set(next,id);queue.push(next);}
  }
  return null;
}
export function analyzeGraph(graph){
  const {nodes,adjacency}=graph,seen=new Set(),components=[];
  for(const id of nodes.keys())if(!seen.has(id)){
    const members=[id];seen.add(id);
    for(let i=0;i<members.length;i++)for(const next of adjacency.get(members[i]))if(!seen.has(next)){seen.add(next);members.push(next);}
    components.push(members);
  }
  const ranking=[...nodes.keys()].map(id=>({id,degree:adjacency.get(id).size})).sort((a,b)=>b.degree-a.degree||a.id.localeCompare(b.id));
  return {ranking,components,isolated:ranking.filter(n=>n.degree===0).map(n=>n.id)};
}

// Iterative Tarjan traversal: articulation points and bridges, O(V+E).
// No recursion, so long chains and large graphs do not exhaust the call stack.
export function graphBrokers(graph){
 const discovery=new Map(),low=new Map(),parents=new Map(),children=new Map(),articulation=new Set(),bridges=[];let tick=0;
 for(const root of graph.nodes.keys()){
  if(discovery.has(root))continue;
  discovery.set(root,++tick);low.set(root,tick);children.set(root,0);
  const stack=[{id:root,iter:graph.adjacency.get(root).values()}];
  while(stack.length){
   const f=stack.at(-1),v=f.id,next=f.iter.next();
   if(!next.done){
    const w=next.value;
    if(!discovery.has(w)){
     parents.set(w,v);children.set(v,children.get(v)+1);children.set(w,0);
     discovery.set(w,++tick);low.set(w,tick);stack.push({id:w,iter:graph.adjacency.get(w).values()});
    }else if(w!==parents.get(v))low.set(v,Math.min(low.get(v),discovery.get(w)));
    continue;
   }
   stack.pop();const p=parents.get(v);
   if(p===undefined){if(children.get(v)>1)articulation.add(v);continue;}
   low.set(p,Math.min(low.get(p),low.get(v)));
   if(parents.has(p)&&low.get(v)>=discovery.get(p))articulation.add(p);
   if(low.get(v)>discovery.get(p))bridges.push([p,v]);
  }
 }
 return {articulation,bridges};
}
const normalize=value=>String(value??'').normalize('NFKC').toLocaleLowerCase().trim();
// Filters are read-only and can be combined. An edge is shown only when
// both endpoints match, and its own relation type matches.
export function filterGraph(graph,{query='',category='',relation='',field='',value='',confidence='',asOf='',minimumDegree=0,mode='all',nodeInfo=e=>({label:e.label,category:e.shape}),edgeInfo=e=>({type:e.label})}={}){
 const key=normalize(field),needle=normalize(value);
 const words=normalize(query).split(/\s+/).filter(Boolean);
 const brokers=mode==='brokers'?graphBrokers(graph).articulation:null;
 const matches=new Set(),edges=new Set();
 for(const [id,e] of graph.nodes){
  const info=nodeInfo(e)??{},degree=graph.adjacency.get(id).size;
  if(degree<minimumDegree||(mode==='isolated'&&degree!==0)||(brokers&&!brokers.has(id)))continue;
  if(category&&info.category!==category)continue;
  if((key||needle)&&!(info.fields??[]).some(f=>(!key||normalize(f.name)===key)&&normalize(f.value).includes(needle)))continue;
  const hay=normalize([info.label,info.category,...(info.tags??[])].join(' '));
  if(words.every(w=>hay.includes(w)))matches.add(id);
 }
 if(relation||confidence||asOf){
  const linked=new Set();
  for(const [id,e] of graph.edges??[])if(matches.has(e.from)&&matches.has(e.to)){
   const r=edgeInfo(e)??{};
   if(relation&&r.type!==relation||confidence&&r.confidence!==confidence)continue;
   if(asOf&&((!r.validFrom&&!r.validTo)||r.validFrom&&r.validFrom>asOf||r.validTo&&r.validTo<asOf))continue;
   edges.add(id);linked.add(e.from);linked.add(e.to);
  }
  for(const id of matches)if(!linked.has(id))matches.delete(id);
 }else for(const [id,e] of graph.edges??[])if(matches.has(e.from)&&matches.has(e.to))edges.add(id);
 return {nodes:matches,edges};
}


// Merge the underlying facts, retaining every view and its local styling.
// Reject ambiguous combinations before producing any edit.
export function planEntityMerge(p,keep,drop){
 const a=p.entities.find(f=>f.id===keep),b=p.entities.find(f=>f.id===drop);
 if(!a||!b||a===b)throw Error('Потрібні дві різні сутності');
 const merged={...a},ops=[];
 const union=(a=[],b=[])=>[...new Set([...a,...b])];
 for(const k of ['sourceIds','resourceIds','tags'])merged[k]=union(a[k],b[k]);
 const fields=new Map();
 for(const f of [...(a.cardFields??[]),...(b.cardFields??[])]){
  const key=normalize(f.name),old=fields.get(key);
  if(old&&old.value!==f.value)throw Error('Різні значення поля «'+f.name+'». Узгодьте їх перед об’єднанням.');
  if(!old)fields.set(key,f);
 }
 if(fields.size)merged.cardFields=[...fields.values()];
 merged.description=union([a.description],[b.description]).filter(Boolean).join('\n\n');
 if(a.label!==b.label)merged.description=[merged.description,'Інша назва: '+b.label].filter(Boolean).join('\n');
 if(merged.description.length>20000||fields.size>100||merged.tags.length>100)throw Error('Перевищено обсяг картки');
 for(const [k,v] of Object.entries(b)){
  if(['id','label','sourceIds','resourceIds','tags','cardFields','description'].includes(k))continue;
  const empty=x=>x==null||x===''||Array.isArray(x)&&!x.length;
  if(empty(merged[k]))merged[k]=v;
  else if(!empty(v)&&JSON.stringify(merged[k])!==JSON.stringify(v))throw Error('Узгодьте дані перед об’єднанням: '+k);
 }
 const put=(collection,record)=>ops.push({action:'replace',collection,id:record.id,record});
 put('entities',merged);
 let links=0,events=0,views=0;
 const redirect=id=>id===drop?keep:id;
 for(const r of p.relations)if(r.from===drop||r.to===drop){
  const from=redirect(r.from),to=redirect(r.to);
  if(from===to&&r.from!==r.to)throw Error('Між картками є прямий зв’язок. Перевірте його перед об’єднанням.');
  put('relations',{...r,from,to});links++;
 }
 for(const e of p.events)if(e.participantIds?.includes(drop)){
  put('events',{...e,participantIds:union(e.participantIds.map(redirect))});events++;
 }
 for(const s of p.sheets)for(const e of s.elements)if(e.fact?.kind==='entity'&&e.fact.id===drop){
  if(s.layers.find(l=>l.id===e.layerId)?.locked)throw Error('Заблокований шар на аркуші «'+s.name+'»');
  ops.push({action:'replace',collection:'elements',sheetId:s.id,id:e.id,record:{...e,fact:{...e.fact,id:keep}}});views++;
 }
 ops.push({action:'remove',collection:'entities',id:drop});
 return {ops,merged,links,events,views};
}
