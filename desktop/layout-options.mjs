// Optional worker-only alternatives. Never pass user text or IDs to the LP parser.


export async function communityLabels(graph,nodes){
 const [{UndirectedGraph},{default:louvain}]=await Promise.all([import('graphology'),import('graphology-communities-louvain')]);
 const network=new UndirectedGraph(),index=new Map(nodes.map(({id},i)=>[id,i]));
 for(const i of index.values())network.addNode(i);
 // A repeated relation must not drown out distinct neighbours.
 for(const {from,to} of graph.edges.values()){
  const a=index.get(from),b=index.get(to);
  if(!network.hasEdge(a,b))network.addEdge(a,b);
 }
 if(!network.size)return null;
 const labels=louvain(network,{randomWalk:false});
 const count=new Set(Object.values(labels)).size;
 if(count<2||count===nodes.length)return null;
 return new Map([...index].map(([id,i])=>[id,labels[i]]));
}

let runtime;
export async function compactBoxes(boxes,edges,gap,ratio){
 // Keep one separating axis per pair from the feasible seed. Continuous LP
 // avoids a combinatorial search and preserves the original card sizes.
 const entries=[...boxes],index=new Map(entries.map(([id],i)=>[id,i]));
 const constraints=[],terms=['1000 span'];
 for(const [i,[,a]] of entries.entries()){
  constraints.push(ratio+' span - x'+i+' >= '+a.w,'span - y'+i+' >= '+a.h);
  for(let j=0;j<i;j++){
   const b=entries[j][1],dx=a.x-b.x,dy=a.y-b.y;
   const w=dx>=0?b.w:a.w,h=dy>=0?b.h:a.h;
   const sx=Math.abs(dx)-w,sy=Math.abs(dy)-h;
   if(Math.max(sx,sy)<gap-.1)return null;
   const horizontal=sx>=sy,k=horizontal?'x':'y',forward=(horizontal?dx:dy)>=0;
   constraints.push(k+(forward?i:j)+' - '+k+(forward?j:i)+' >= '+((horizontal?w:h)+gap));
  }
 }
 for(const [t,e] of edges.entries()){
  const i=index.get(e.from),j=index.get(e.to);
  if(i===undefined||j===undefined)continue;
  for(const k of ['x','y']){
   const dim=k==='x'?'w':'h',delta=(entries[i][1][dim]-entries[j][1][dim])/2;
   const d='d'+k+t;
   terms.push(d);
   constraints.push(d+' - '+k+i+' + '+k+j+' >= '+delta,d+' + '+k+i+' - '+k+j+' >= '+(-delta));
  }
 }
 const lp=['Minimize',' cost: '+terms.join(' + '),'Subject To',...constraints,'End'].join('\n');
 const solver=await(runtime??=import('highs').then(m=>m.default()));
 const result=solver.solve(lp,{output_flag:false,time_limit:2});
 if(result.Status!=='Optimal')return null;
 const x0=Math.min(...entries.map(([,a])=>a.x)),y0=Math.min(...entries.map(([,a])=>a.y));
 const out=new Map();
 for(const [i,[id,a]] of entries.entries()){
  const x=x0+result.Columns['x'+i].Primal,y=y0+result.Columns['y'+i].Primal;
  if(!Number.isFinite(x+y))return null;
  const b={...a,x,y};
  for(const c of out.values())if(Math.max(c.x-x-a.w,x-c.x-c.w,c.y-y-a.h,y-c.y-c.h)<gap-.1)return null;
  out.set(id,b);
 }
 return out;
}

// Alternative engines receive only synthetic indexes, rectangles and topology.
// All engines return top-left positions. ATLAS still owns routes and labels.
let vizRuntime;
export async function graphvizPositions(nodes,edges,gap,engine){
 if(!['dot','sfdp'].includes(engine))throw Error('Invalid engine');
 const viz=await (vizRuntime??=import('@viz-js/viz').then(m=>m.instance()));
 const index=new Map(nodes.map((n,i)=>[n.id,i]));
 const lines=['digraph G {','graph [start=42,overlap=false,splines=false,nodesep='+gap/72+',ranksep='+gap/72+'];','node [shape=box,label="",fixedsize=true];'];
 for(const [i,n] of nodes.entries()){
  const {w,h}=n.geometry;
  lines.push('n'+i+' [width='+((w+gap/2)/72).toFixed(5)+',height='+((h+gap/2)/72).toFixed(5)+'];');
 }
 for(const e of edges)lines.push('n'+index.get(e.from)+' -> n'+index.get(e.to)+';');
 const data=viz.renderJSON(lines.join('\n')+'}',{engine});
 return new Map(data.objects.map(o=>{
  const n=nodes[Number(o.name.slice(1))],[x,y]=o.pos.split(',').map(Number);
  return [n.id,{x:x-n.geometry.w/2,y:-y-n.geometry.h/2}];
 }));
}

export async function colaPositions(nodes,edges,gap,ratio,groups){
 const {Layout}= (await import('webcola')).default;
 const index=new Map(nodes.map((n,i)=>[n.id,i])),bins=new Map();
 const items=nodes.map((n,i)=>{
  const key=groups?.get(n.id);
  if(key!=null){if(!bins.has(key))bins.set(key,[]);bins.get(key).push(i);}
  return {width:n.geometry.w+gap,height:n.geometry.h+gap};
 });
 const links=edges.map(e=>({source:index.get(e.from),target:index.get(e.to)}));
 const width=Math.sqrt(items.reduce((s,b)=>s+b.width*b.height,0)*ratio);
 const solver=new Layout().size([width,width/ratio]).nodes(items).links(links)
  .linkDistance(e=>(items[e.source.index??e.source].width+items[e.target.index??e.target].width)/2)
  .avoidOverlaps(true).handleDisconnected(false);
 const clusters=[...bins.values()].filter(ids=>ids.length>1).map(leaves=>({leaves,padding:gap/2}));
 if(clusters.length>1)solver.groups(clusters);
 solver.start(12,12,18,0,false);
 return new Map(nodes.map((n,i)=>[n.id,{x:items[i].x-n.geometry.w/2,y:items[i].y-n.geometry.h/2}]));
}

let registered=false;
export async function packBlocks(nodes,edges,positions,components,gap,ratio){
 const {default:cytoscape}=await import('cytoscape');
 if(!registered){
  // The bundled UMD loader references window even for its CommonJS branch.
  const {createRequire}=await import('node:module');
  const stub=!('window' in globalThis);
  if(stub)globalThis.window={};
  try{cytoscape.use(createRequire(import.meta.url)('cytoscape-layout-utilities'));registered=true;}
  finally{if(stub)delete globalThis.window;}
 }
 const rects=new Map(nodes.map(n=>[n.id,{...positions.get(n.id),width:n.geometry.w,height:n.geometry.h}]));
 const blocks=components.map(ids=>{
  const members=new Set(ids);
  const links=edges.filter(e=>members.has(e.from)&&members.has(e.to)).map(e=>{
   const a=rects.get(e.from),b=rects.get(e.to);
   return {startX:a.x+a.width/2,startY:a.y+a.height/2,endX:b.x+b.width/2,endY:b.y+b.height/2};
  });
  return {nodes:ids.map(id=>({...rects.get(id)})),edges:links};
 });
 const cy=cytoscape({headless:true});
 try{
  const api=cy.layoutUtilities({desiredAspectRatio:ratio,componentSpacing:gap,polyominoGridSizeFactor:.6});
  const {shifts}=api.packComponents(blocks,true),out=new Map();
  components.forEach((ids,i)=>{
   for(const id of ids){
    const p=positions.get(id);
    out.set(id,{x:p.x+shifts[i].dx,y:p.y+shifts[i].dy});
   }
  });
  return out;
 }finally{cy.destroy();}
}
