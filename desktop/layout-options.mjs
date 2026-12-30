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
