// Read-only graph analysis for existing ATLAS sheet records.
export function buildGraph(sheet) {
  const layers=new Set(sheet.layers.filter(l=>l.visible&&l.opacity!==0).map(l=>l.id));
  const nodes=new Map(sheet.elements.filter(e=>e.kind==='shape'&&layers.has(e.layerId)).map(e=>[e.id,e]));
  const adjacency=new Map([...nodes.keys()].map(id=>[id,new Set()]));
  for(const e of sheet.elements) if(e.kind==='connector'&&layers.has(e.layerId)&&nodes.has(e.from)&&nodes.has(e.to)&&e.from!==e.to){
    adjacency.get(e.from).add(e.to);adjacency.get(e.to).add(e.from);
  }
  return {nodes,adjacency};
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
