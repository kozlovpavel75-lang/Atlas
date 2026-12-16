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

// Breadth-first rings around a selected hub. Circumference is sized by
// the largest card diagonal, so cards in the same or adjacent rings cannot overlap.
export function radialLayout(graph,{root,gap=48,pinned=new Set()}={}){
  if(!Number.isFinite(gap)||gap<0||gap>10000)throw new Error('Invalid spacing');
  const ids=[...graph.nodes.keys()].sort((a,b)=>graph.adjacency.get(b).size-graph.adjacency.get(a).size||a.localeCompare(b));
  if(root!==undefined&&!graph.nodes.has(root))throw new Error('Unknown root');
  if(root!==undefined)ids.unshift(root);
  const positions=new Map(),seen=new Set(),bounds=[];
  let offset=Math.max(0,...[...pinned].filter(id=>graph.nodes.has(id)).map(id=>{const g=graph.nodes.get(id).geometry;return g.x+g.w+gap;}));
  for(const hub of ids){
    if(seen.has(hub))continue;
    const rings=[[hub]],queue=[hub],depth=new Map([[hub,0]]);seen.add(hub);
    for(let i=0;i<queue.length;i++)for(const next of [...graph.adjacency.get(queue[i])].sort())if(!seen.has(next)){
      const d=depth.get(queue[i])+1;seen.add(next);depth.set(next,d);queue.push(next);(rings[d]??=[]).push(next);
    }
    const spacing=Math.max(...queue.map(id=>{const g=graph.nodes.get(id).geometry;return Math.hypot(g.w,g.h); }))+gap;
    let radius=0;const local=[];
    for(const ring of rings){
      if(ring!==rings[0])radius=Math.max(radius+spacing,ring.length>1?spacing/(2*Math.sin(Math.PI/ring.length)):spacing);
      ring.forEach((id,i)=>{if(pinned.has(id))return;const g=graph.nodes.get(id).geometry,angle=2*Math.PI*i/ring.length-Math.PI/2;local.push({id,x:radius*Math.cos(angle)-g.w/2,y:radius*Math.sin(angle)-g.h/2,w:g.w,h:g.h});});
    }
    if(!local.length)continue;
    const minX=Math.min(...local.map(p=>p.x)),minY=Math.min(...local.map(p=>p.y)),maxX=Math.max(...local.map(p=>p.x+p.w)),maxY=Math.max(...local.map(p=>p.y+p.h));
    for(const p of local)positions.set(p.id,{x:p.x-minX+offset,y:p.y-minY});
    bounds.push({ids:local.map(p=>p.id),x:offset,y:0,w:maxX-minX,h:maxY-minY});offset+=maxX-minX+gap*2;
  }
  return {positions,bounds};
}
