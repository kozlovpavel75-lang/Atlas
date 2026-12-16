// Pure graph layout; returns proposed positions without mutating the project.
export function detectCommunities(graph,maxPasses=20){
  if(!Number.isInteger(maxPasses)||maxPasses<1||maxPasses>100)throw new Error('Invalid pass limit');
  const ids=[...graph.nodes.keys()].sort(), labels=new Map(ids.map(id=>[id,id]));
  // Deterministic asynchronous label propagation. Communities are heuristic.
  const order=[...ids].sort((a,b)=>graph.adjacency.get(b).size-graph.adjacency.get(a).size||a.localeCompare(b));
  for(let pass=0;pass<maxPasses;pass++){
    let changed=false;
    for(const id of order){
      const counts=new Map(),current=labels.get(id);
      for(const neighbor of graph.adjacency.get(id)){const label=labels.get(neighbor);counts.set(label,(counts.get(label)||0)+1);}
      let best=current,score=counts.get(current)||0;
      for(const [label,count] of counts)if(count>score){best=label;score=count;}
      if(best!==current){labels.set(id,best);changed=true;}
    }
    if(!changed)break;
  }
  const groups=new Map();
  for(const id of ids){const label=labels.get(id);if(!groups.has(label))groups.set(label,[]);groups.get(label).push(id);}
  return [...groups.values()].sort((a,b)=>b.length-a.length||a[0].localeCompare(b[0]));
}
export function clusterLayout(graph,{gap=48,clusterGap=120,pinned=new Set()}={}){
  if(![gap,clusterGap].every(v=>Number.isFinite(v)&&v>=0&&v<=10000))throw new Error('Invalid spacing');
  const groups=detectCommunities(graph),positions=new Map(),bounds=[];
  const fixed=[...pinned].filter(id=>graph.nodes.has(id)).map(id=>graph.nodes.get(id).geometry);
  // Place movable groups beyond the rightmost fixed node to avoid collisions.
  const originX=Math.max(0,...fixed.map(g=>g.x+g.w+clusterGap));
  let x=originX,y=0,rowHeight=0;
  const totalArea=[...graph.nodes.values()].reduce((s,n)=>s+(n.geometry.w+gap)*(n.geometry.h+gap),0);
  const targetWidth=Math.max(600,Math.sqrt(totalArea)*1.5);
  for(const group of groups){
    const ids=group.filter(id=>!pinned.has(id)).sort((a,b)=>graph.adjacency.get(b).size-graph.adjacency.get(a).size||a.localeCompare(b));
    if(!ids.length)continue;
    const w=Math.max(...ids.map(id=>graph.nodes.get(id).geometry.w))+gap;
    const h=Math.max(...ids.map(id=>graph.nodes.get(id).geometry.h))+gap;
    const cols=Math.ceil(Math.sqrt(ids.length)),width=cols*w,height=Math.ceil(ids.length/cols)*h;
    if(x>originX&&x+width>originX+targetWidth){x=originX;y+=rowHeight+clusterGap;rowHeight=0;}
    ids.forEach((id,i)=>positions.set(id,{x:x+(i%cols)*w,y:y+Math.floor(i/cols)*h}));
    bounds.push({ids,x,y,w:width,h:height});x+=width+clusterGap;rowHeight=Math.max(rowHeight,height);
  }
  return {positions,groups,bounds};
}
