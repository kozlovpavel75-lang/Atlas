// Pure graph layout; returns proposed positions without mutating the project.
// Manual waypoint coordinates are absolute. Preserve both endpoints during
// automatic layout, even when their connector is currently hidden.
export function graphLayoutPins(sheet,graph){
 const locked=new Set(sheet.layers.filter(l=>l.locked).map(l=>l.id));
 const pins=new Set([...graph.nodes.values()].filter(e=>e.pinned||e.layoutPinned||e.parentGroupId!==undefined||locked.has(e.layerId)).map(e=>e.id));
 for(const e of sheet.elements)if(e.kind==='connector'&&e.connection?.waypoints?.length&&['manual','curve','orthogonal'].includes(e.connection.mode)){
   if(graph.nodes.has(e.from))pins.add(e.from);if(graph.nodes.has(e.to))pins.add(e.to);
 }
 return pins;
}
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
  // Greedy weighted ordering: keep communities with many shared edges nearby.
  const owner=new Map(groups.flatMap((ids,i)=>ids.map(id=>[id,i])));
  const links=groups.map(()=>new Map());
  for(const [id,neighbors] of graph.adjacency)for(const other of neighbors){
    const a=owner.get(id),b=owner.get(other);if(a!==b)links[a].set(b,(links[a].get(b)||0)+1);
  }
  const remaining=new Set(groups.map((_,i)=>i)),ordered=[];
  let previous=0,first=0;
  while(remaining.size){
    let best=-1,score=0;
    if(ordered.length)for(const [i,weight] of links[previous])if(remaining.has(i)&&(weight>score||weight===score&&(best<0||i<best))){best=i;score=weight;}
    if(best<0){while(!remaining.has(first))first++;best=first;}
    ordered.push(groups[best]);remaining.delete(best);previous=best;
  }
  for(const group of ordered){
    const ids=group.filter(id=>!pinned.has(id)).sort((a,b)=>graph.adjacency.get(b).size-graph.adjacency.get(a).size||a.localeCompare(b));
    if(!ids.length)continue;
    // Lay out each community using its induced graph, not an arbitrary grid.
    const members=new Set(ids),sub={nodes:new Map(ids.map(id=>[id,graph.nodes.get(id)])),adjacency:new Map(ids.map(id=>[id,new Set([...graph.adjacency.get(id)].filter(other=>members.has(other)))]))};
    const local=forceLayout(sub,{gap,iterations:Math.min(100,Math.max(30,Math.ceil(2000/ids.length)))});
    const boxes=ids.map(id=>({...graph.nodes.get(id).geometry,...local.positions.get(id),id}));
    const minX=Math.min(...boxes.map(b=>b.x)),minY=Math.min(...boxes.map(b=>b.y));
    const width=Math.max(...boxes.map(b=>b.x+b.w))-minX,height=Math.max(...boxes.map(b=>b.y+b.h))-minY;
    if(x>originX&&x+width>originX+targetWidth){x=originX;y+=rowHeight+clusterGap;rowHeight=0;}
    for(const b of boxes)positions.set(b.id,{x:x+b.x-minX,y:y+b.y-minY});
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
  if(root!==undefined){const index=ids.indexOf(root);ids.splice(index,1);ids.unshift(root);}
  const positions=new Map(),seen=new Set(),bounds=[];
  const origin=Math.max(0,...[...pinned].filter(id=>graph.nodes.has(id)).map(id=>{const g=graph.nodes.get(id).geometry;return g.x+g.w+gap;}));
  const target=Math.max(800,Math.sqrt([...graph.nodes.values()].reduce((total,e)=>total+(e.geometry.w+gap*2)*(e.geometry.h+gap*2),0))*1.8);
  let offset=origin,rowY=0,rowHeight=0;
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
    const width=maxX-minX,height=maxY-minY;
    if(offset>origin&&offset+width>origin+target){offset=origin;rowY+=rowHeight+gap*2;rowHeight=0;}
    for(const p of local)positions.set(p.id,{x:p.x-minX+offset,y:p.y-minY+rowY});
    bounds.push({ids:local.map(p=>p.id),x:offset,y:rowY,w:width,h:height});offset+=width+gap*2;rowHeight=Math.max(rowHeight,height);
  }
  return {positions,bounds};
}

// Bounded deterministic force layout using spatial buckets for local repulsion.
export function forceLayout(graph,{gap=48,pinned=new Set(),iterations=100}={}){
  if(!Number.isFinite(gap)||gap<0||gap>10000||!Number.isInteger(iterations)||iterations<1||iterations>300)throw Error('Invalid layout options');
  const ids=[...graph.nodes.keys()].sort((a,b)=>graph.adjacency.get(b).size-graph.adjacency.get(a).size||a.localeCompare(b)),n=ids.length,positions=new Map();
  if(!n)return {positions};
  const nodes=ids.map(id=>{const g=graph.nodes.get(id).geometry;return {id,w:g.w,h:g.h,x:g.x+g.w/2,y:g.y+g.h/2,fixed:pinned.has(id)};});
  const index=new Map(nodes.map((p,i)=>[p.id,i]));
  const k=Math.max(80,...nodes.map(p=>Math.hypot(p.w,p.h)+gap));
  const edges=[];for(const [id,neighbors] of graph.adjacency)for(const other of neighbors)if(id<other)edges.push([index.get(id),index.get(other)]);
  nodes.forEach((p,i)=>{if(!p.fixed){const a=i*2.399963229728653,r=k*Math.sqrt(i);p.x=r*Math.cos(a);p.y=r*Math.sin(a);}});
  for(let t=0;t<iterations;t++){
    const buckets=new Map(),forces=nodes.map(()=>({x:0,y:0}));
    nodes.forEach((p,i)=>{const key=Math.floor(p.x/k)+','+Math.floor(p.y/k);if(!buckets.has(key))buckets.set(key,[]);buckets.get(key).push(i);});
    nodes.forEach((p,i)=>{
      const bx=Math.floor(p.x/k),by=Math.floor(p.y/k);
      for(let x=bx-2;x<=bx+2;x++)for(let y=by-2;y<=by+2;y++)for(const j of buckets.get(x+','+y)??[]){
        if(j<=i)continue;const q=nodes[j],dx=p.x-q.x||.001,dy=p.y-q.y,d=Math.max(1,Math.hypot(dx,dy)),f=k*k/d;
        forces[i].x+=dx/d*f;forces[i].y+=dy/d*f;forces[j].x-=dx/d*f;forces[j].y-=dy/d*f;
      }
    });
    for(const [i,j] of edges){const p=nodes[i],q=nodes[j],dx=q.x-p.x,dy=q.y-p.y,d=Math.max(1,Math.hypot(dx,dy)),f=(d-k)*.25;forces[i].x+=dx/d*f;forces[i].y+=dy/d*f;forces[j].x-=dx/d*f;forces[j].y-=dy/d*f;}
    const step=k*.3*(1-t/iterations)+1;
    nodes.forEach((p,i)=>{if(p.fixed)return;const f=forces[i];const gravity=.015+.008*Math.log1p(graph.adjacency.get(p.id).size);f.x-=p.x*gravity;f.y-=p.y*gravity;const d=Math.max(step,Math.hypot(f.x,f.y));p.x+=f.x/d*step;p.y+=f.y/d*step;});
  }
  // Bound crossing reduction by edge count and total pair evaluations. Keep this
  // optional at large scale: precise pairwise tests can otherwise freeze the UI.
  if(n<=160&&edges.length<=400){
    const incident=nodes.map(()=>[]);edges.forEach(([i,j],k)=>{incident[i].push(k);incident[j].push(k);});
    const cross=(a,b,c,d)=>{
      const orient=(p,q,r)=>(q.x-p.x)*(r.y-p.y)-(q.y-p.y)*(r.x-p.x);
      const ab1=orient(a,b,c),ab2=orient(a,b,d),cd1=orient(c,d,a),cd2=orient(c,d,b);
      return ab1*ab2<0&&cd1*cd2<0;
    };
    const score=(i,j)=>{
      const affected=new Set([...incident[i],...incident[j]]);let total=0;
      for(const e of affected){const [a,b]=edges[e];for(let f=0;f<edges.length;f++){
        if(f===e||(affected.has(f)&&f<e))continue;
        const [c,d]=edges[f];if(a===c||a===d||b===c||b===d)continue;
        if(cross(nodes[a],nodes[b],nodes[c],nodes[d]))total++;
      }}return total;
    };
    for(let pass=0;pass<2;pass++)for(let i=0;i<n;i++){
      const p=nodes[i];if(p.fixed)continue;
      const candidates=nodes.map((q,j)=>({q,j,d:Math.hypot(p.x-q.x,p.y-q.y)}))
        .filter(({q,j})=>j>i&&!q.fixed&&q.w===p.w&&q.h===p.h)
        .sort((a,b)=>a.d-b.d).slice(0,2);
      for(const {q} of candidates){
        const j=nodes.indexOf(q),before=score(i,j);if(!before)continue;
        const px=p.x,py=p.y;p.x=q.x;p.y=q.y;q.x=px;q.y=py;
        if(score(i,j)>=before){q.x=p.x;q.y=p.y;p.x=px;p.y=py;}
      }
    }
  }
  // Final rectangle collision pass. Fixed nodes are obstacles, never moved.
  const placed=new Map();let right=-Infinity;
  function place(p){
    const key=Math.floor(p.x/k)+','+Math.floor(p.y/k),bucket=placed.get(key)??[];
    bucket.push(p);placed.set(key,bucket);right=Math.max(right,p.x+p.w/2);
  }
  function collides(p){
    const bx=Math.floor(p.x/k),by=Math.floor(p.y/k);
    // A center farther than one cell cannot overlap: k covers the maximum diagonal plus gap.
    for(let x=bx-1;x<=bx+1;x++)for(let y=by-1;y<=by+1;y++)for(const q of placed.get(x+','+y)??[])
      if(Math.abs(p.x-q.x)<(p.w+q.w)/2+gap&&Math.abs(p.y-q.y)<(p.h+q.h)/2+gap)return true;
    return false;
  }
  for(const p of nodes)if(p.fixed)place(p);
  for(const p of nodes.filter(p=>!p.fixed)){
    const x=p.x,y=p.y;let attempt=0;
    while(collides(p)){
      attempt++;const a=attempt*2.399963229728653,r=k*Math.sqrt(attempt);p.x=x+r*Math.cos(a);p.y=y+r*Math.sin(a);
      if(attempt>10000){p.x=right+p.w/2+gap;break;}
    }
    place(p);positions.set(p.id,{x:p.x-p.w/2,y:p.y-p.h/2});
  }
  return {positions};
}

// Layered BFS layout with barycentric ordering. Suitable for networks with a
// selected focal node; levels describe graph distance, not command authority.
export function layeredLayout(graph,{root,gap=48,levelGap=100,pinned=new Set()}={}){
 if(![gap,levelGap].every(n=>Number.isFinite(n)&&n>=0&&n<=10000))throw Error('Invalid spacing');
 if(root!==undefined&&!graph.nodes.has(root))throw Error('Unknown root');
 const order=[...graph.nodes.keys()].sort((a,b)=>graph.adjacency.get(b).size-graph.adjacency.get(a).size||a.localeCompare(b));
 if(root!==undefined){order.splice(order.indexOf(root),1);order.unshift(root);}
 const positions=new Map(),seen=new Set(),bounds=[];
 const origin=Math.max(0,...[...pinned].filter(id=>graph.nodes.has(id)).map(id=>{const g=graph.nodes.get(id).geometry;return g.x+g.w+gap;}));
 let x=origin,y=0,rowHeight=0;const target=Math.max(800,Math.sqrt([...graph.nodes.values()].reduce((sum,e)=>sum+(e.geometry.w+gap)*(e.geometry.h+levelGap),0))*1.8);
 for(const hub of order){
  if(seen.has(hub))continue;
  const layers=[[hub]],depth=new Map([[hub,0]]),queue=[hub];seen.add(hub);
  for(let i=0;i<queue.length;i++)for(const id of graph.adjacency.get(queue[i]))if(!seen.has(id)){seen.add(id);const d=depth.get(queue[i])+1;depth.set(id,d);(layers[d]??=[]).push(id);queue.push(id);}
  const rank=new Map([[hub,0]]);
  for(let i=1;i<layers.length;i++){
   const bary=new Map(layers[i].map(id=>{const prev=[...graph.adjacency.get(id)].filter(n=>depth.get(n)===i-1);return [id,prev.reduce((sum,n)=>sum+rank.get(n),0)/Math.max(1,prev.length)];}));
   layers[i].sort((a,b)=>bary.get(a)-bary.get(b)||graph.adjacency.get(b).size-graph.adjacency.get(a).size||a.localeCompare(b));layers[i].forEach((id,j)=>rank.set(id,j));
  }
  const rows=layers.map(ids=>ids.filter(id=>!pinned.has(id))).filter(ids=>ids.length);if(!rows.length)continue;
  const sizes=rows.map(ids=>({w:ids.reduce((sum,id)=>sum+graph.nodes.get(id).geometry.w,0)+gap*(ids.length-1),h:Math.max(...ids.map(id=>graph.nodes.get(id).geometry.h))}));
  const w=Math.max(...sizes.map(s=>s.w)),h=sizes.reduce((sum,s)=>sum+s.h,0)+levelGap*(rows.length-1);
  if(x>origin&&x+w>origin+target){x=origin;y+=rowHeight+levelGap;rowHeight=0;}
  let dy=y;rows.forEach((ids,i)=>{let dx=x+(w-sizes[i].w)/2;for(const id of ids){const g=graph.nodes.get(id).geometry;positions.set(id,{x:dx,y:dy+(sizes[i].h-g.h)/2});dx+=g.w+gap;}dy+=sizes[i].h+levelGap;});
  bounds.push({ids:rows.flat(),x,y,w,h});x+=w+levelGap;rowHeight=Math.max(rowHeight,h);
 }
 return {positions,bounds};
}


// Index occupied rectangles by cell. Giant backgrounds stay in a short
// overflow list rather than allocating a cell for every pixel of the plan.
export function layoutObstacles(fixed,width,height,overlaps){
 const cells=new Map(),large=[],all=[];
 function visit(b,fn){
  const x0=Math.floor((b.x-24)/width),x1=Math.floor((b.x+b.w+24)/width);
  const y0=Math.floor((b.y-24)/height),y1=Math.floor((b.y+b.h+24)/height);
  if(![x0,x1,y0,y1].every(Number.isSafeInteger)||(x1-x0+1)*(y1-y0+1)>256)return null;
  for(let x=x0;x<=x1;x++)for(let y=y0;y<=y1;y++)if(fn(x+','+y))return true;
  return false;
 }
 function add(b){
  all.push(b);
  if(visit(b,key=>{
   if(!cells.has(key))cells.set(key,[]);
   cells.get(key).push(b);
  })===null)large.push(b);
 }
 fixed.forEach(add);
 return {add,intersects(b){
  const hit=other=>overlaps(b,other);
  return large.some(hit)||(visit(b,key=>cells.get(key)?.some(hit))??all.some(hit));
 }};
}
export function routedEndpoints(sheet){
 const ids=new Set();
 for(const e of sheet.elements)if(e.kind==='connector'&&e.connection?.waypoints?.length){
  ids.add(e.from);ids.add(e.to);
 }
 return ids;
}
