// Node worker only. No web requests, file names or callbacks from project data.
import {parentPort,workerData} from 'node:worker_threads';
import path from 'node:path';
import ELK from 'elkjs/lib/elk.bundled.js';
import cytoscape from 'cytoscape';
import fcose from 'cytoscape-fcose';
import {AvoidLib} from 'libavoid-js';
import RBush from 'rbush';
import {openSync} from 'fontkit';
import {arrangeGraph,dimensions,frameBounds,modes,screens} from '../src/core/composition.mjs';
import {graphLayoutPins} from '../src/core/graph-layout.mjs';
import {buildGraph,analyzeGraph} from '../src/core/graph-intelligence.mjs';
import {perimeter,boundsOf} from '../src/core/canvas.mjs';
import {routeClear,routeLabelPosition,layoutStamp} from '../src/core/routing.mjs';
import {cardSizer} from '../src/core/render.mjs';
import {boundedText} from '../src/core/text-fit.mjs';
cytoscape.use(fcose);
let loading;
const box=(g,p=0)=>({minX:g.x-p,minY:g.y-p,maxX:g.x+g.w+p,maxY:g.y+g.h+p,g});
const cx=g=>g.x+g.w/2,cy=g=>g.y+g.h/2;
const rect=(a,b)=>({x:Math.min(a.x,b.x),y:Math.min(a.y,b.y),w:Math.abs(a.x-b.x),h:Math.abs(a.y-b.y)});
const editable=e=>!e.connection?.waypoints?.length&&!['manual','curve'].includes(e.connection?.mode)&&e.connection?.start==null&&e.connection?.end==null;
function metric(){
 const paths=process.platform==='win32'?[path.join(process.env.SystemRoot||'C:/Windows','Fonts','segoeui.ttf'),path.join(process.env.SystemRoot||'C:/Windows','Fonts','arial.ttf')]:['/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf','/System/Library/Fonts/Supplemental/Arial.ttf'];
 for(const file of paths)try{
  const font=openSync(file),cache=new Map();
  return text=>{
   if(!cache.has(text))cache.set(text,font.layout(text).advanceWidth*15/font.unitsPerEm);
   return cache.get(text);
  };
 }catch{}
 return null;
}
function deconflict(nodes,fixed,positions,gap){
 const tree=new RBush(),out=new Map(fixed);
 for(const g of fixed.values())tree.insert(box(g,gap/2));
 for(const n of nodes){
  const b={...n.geometry,...positions.get(n.id)};
  const origin={...b};
  for(let i=0;i<500;i++){
   const hits=tree.search(box(b,gap/2-.1));if(!hits.length)break;
   const candidates=hits.flatMap(({g})=>[{x:g.x+g.w+gap,y:b.y},{x:g.x-b.w-gap,y:b.y},{x:b.x,y:g.y+g.h+gap},{x:b.x,y:g.y-b.h-gap}]);
   const cost=p=>Math.hypot(p.x-origin.x,p.y-origin.y);
   const free=candidates.filter(p=>!tree.collides(box({...b,...p},gap/2-.1))).sort((a,b)=>cost(a)-cost(b));
   if(free.length){Object.assign(b,free[0]);break;}
   b.y=Math.max(...hits.map(({g})=>g.y+g.h+gap));
  }
  if(tree.collides(box(b,gap/2-.1)))throw Error('Не вдалося розвести картки');
  tree.insert(box(b,gap/2));out.set(n.id,b);
 }
 return out;
}
function hubLayout(graph,nodes,gap,ratio,refine,groups,columns){
 const w=Math.max(...nodes.map(n=>n.geometry.w))+gap;
 const h=Math.max(...nodes.map(n=>n.geometry.h))+gap;
 const cols=columns??Math.max(1,Math.round(Math.sqrt(nodes.length*h*ratio/w))),rows=Math.ceil(nodes.length/cols);
 const slots=Array.from({length:rows*cols},(_,i)=>({x:(i%cols-(cols-1)/2)*w,y:(Math.floor(i/cols)-(rows-1)/2)*h}));
 const pos=new Map(),remaining=new Set(nodes.map(n=>n.id));
 const neighbors=id=>[...graph.adjacency.get(id)].map(k=>pos.get(k)).filter(Boolean);
 while(remaining.size){
  let id,best=-1;
  for(const key of remaining){
   const rank=neighbors(key).length*6+Math.sqrt(graph.adjacency.get(key).size);
   if(rank>best){best=rank;id=key;}
  }
  const near=neighbors(id);
  const cost=p=>Math.hypot(p.x,p.y)*(near.length ? .2 : 1)+near.reduce((a,b)=>a+Math.hypot(b.x-p.x,b.y-p.y),0);
  let k=0,min=Infinity;
  slots.forEach((p,i)=>{const d=cost(p);if(d<min){min=d;k=i;}});
  pos.set(id,slots.splice(k,1)[0]);remaining.delete(id);
 }
 // Keep the same footprint. Exchange two occupied cells only when
 // the total cost of their incident links falls. Count a mutual link zero times.
 if(refine){
  const ids=[...pos.keys()];
  const cost=(id,p,other)=>{
   let total=0;
   for(const k of graph.adjacency.get(id)){
    const q=pos.get(k);
    if(!q||k===other||k===id)continue;
    const x=Math.abs(q.x-p.x)/w,y=Math.abs(q.y-p.y)/h;
    total+=(x+y+.35*(x*x+y*y)+(x&&y ? .6 : 0))*(groups&&groups.get(id)===groups.get(k)?2:1);
   }
   return total;
  };
  for(let pass=0;pass<4;pass++){
   let changed=false;
   for(const [i,a] of ids.entries()){
    const p=pos.get(a);
    let swap,gain=1e-6;
    for(let j=i+1;j<ids.length;j++){
     const b=ids[j],q=pos.get(b);
     const saving=cost(a,p,b)+cost(b,q,a)-cost(a,q,b)-cost(b,p,a);
     if(saving>gain){gain=saving;swap=b;}
    }
    if(swap){pos.set(a,pos.get(swap));pos.set(swap,p);changed=true;}
   }
   if(!changed)break;
  }
 }
 return pos;
}
// Measure the whole set at a common width before routing. Reflow the
// longest entry at the winning width instead of combining unrelated maxima.
function equalize(nodes,size,eligible,widthFactor=1){
 const cards=nodes.filter(eligible);
 if(!cards.length)return;
 const em=Math.max(...cards.map(n=>n.appearance.fontSize));
 const detailed=cards.some(n=>n.cardDisplay?.mode==='detailed');
 let best;
 for(const units of detailed?[14,18,22,26,840/em/widthFactor]:[9,12,15,18,840/em/widthFactor]){
  const w=Math.min(840,Math.max(detailed?300:160,Math.round(em*units*widthFactor)));
  // Keep width fixed while testing height. Otherwise a short starting
  // box makes the title fitter widen every card before it can wrap.
  let h=Math.max(detailed?150:68,Math.ceil(w*.44));
  for(const n of cards){
   while(h<960){
    const need=size({...n,geometry:{...n.geometry,w,h}});
    if(need.w<=w&&need.h<=h)break;
    h=Math.min(960,Math.ceil(h*1.16));
   }
   if(h===960)break;
  }
  if(h===960&&w<840)continue;
  const cost=w*h*(1+.18*Math.abs(Math.log(w/h/1.8)));
  if(!best||cost<best.cost)best={w,h,cost};
 }
 best??={w:840,h:960};
 for(const n of cards)n.geometry={...n.geometry,w:best.w,h:best.h};
}
// Try several line lengths. Keep the neighbour ordering, but do not let
// one unusually tall card set the height of every row on the sheet.
function adaptiveGrid(graph,seed,size,canStyle,ratio,widthFactor,space,tracks,print=false,uniform=false){
 const {nodes,styled,factor}=seed;
 // For the print candidate reserve three drawing units per point before
 // measuring and packing. The final physical size is checked after render.
 const body=print?30:Math.max(21,Math.round(16*factor));
 const gap=Math.round(body*space);
 const resize=(n,scale=1)=>{
  if(!canStyle(n))return n;
  const detailed=n.cardDisplay?.mode==='detailed';
  const a={...n.appearance,fontSize:Math.round(body*scale*(print?1.2:uniform||detailed?1.32:1.15))};
  if(detailed)a.cardText=a.cardText.map(t=>({...t,size:Math.round(body*scale)}));
  return {...n,appearance:a};
 };
 const cards=nodes.map(n=>{
  if(!canStyle(n))return n;
  const card=resize(n),detailed=n.cardDisplay?.mode==='detailed';
  const width=Math.round(body*widthFactor*(detailed?17:9)+(n.photo?92:0));
  card.geometry={...n.geometry,w:Math.min(840,width),h:detailed?150:n.photo?112:60};
  card.geometry=size(card);
  return card;
 });
 if(uniform)equalize(cards,size,canStyle,widthFactor);
 const avgH=cards.reduce((v,c)=>v+c.geometry.h,0)/cards.length;
 const maxW=Math.max(...cards.map(n=>n.geometry.w));
 const meanW=cards.reduce((v,c)=>v+c.geometry.w,0)/cards.length;
 const count=tracks==null?Math.sqrt(cards.length*(avgH+gap)*ratio/(maxW+gap)):
  Math.sqrt(cards.length*(avgH*1.25+gap)*ratio/(meanW+gap))+tracks;
 const cols=Math.max(1,Math.min(cards.length,Math.round(count)));
 const pos=hubLayout(graph,cards,gap,ratio,true,null,cols);
 const rows=new Map();
 for(const n of cards){
  const {y}=pos.get(n.id);
  if(!rows.has(y))rows.set(y,[]);
  rows.get(y).push(n);
 }
 const lines=[...rows].sort(([a],[b])=>a-b).map(([,row])=>{
  row.sort((a,b)=>pos.get(a.id).x-pos.get(b.id).x);
  return {row,h:Math.max(...row.map(n=>n.geometry.h)),w:row.reduce((w,n)=>w+n.geometry.w+gap,-gap)};
 });
 const w=Math.max(...lines.map(r=>r.w)),h=lines.reduce((h,r)=>h+r.h+gap,-gap);
 const targetW=Math.max(w,Math.min(w*1.45,h*ratio));
 const targetH=Math.max(h,Math.min(h*1.45,w/ratio));
 const boxes=new Map(),adjusted=[];
 let y=0;
 for(const line of lines){
  const extraH=(targetH-h)/lines.length;
  const extraW=Math.min((targetW-line.w)/line.row.length,maxW*.45);
  let x=(targetW-line.w-extraW*line.row.length)/2;
  for(const n of line.row){
   const b=n.geometry;
   const flexible=!uniform&&canStyle(n);
   const width=flexible?Math.min(10000,b.w+extraW):b.w;
   const height=flexible?Math.min(line.h+extraH,b.h*1.45):b.h;
   const g={...b,x:x+(b.w+extraW-width)/2,y:y+(line.h+extraH-height)/2,w:width,h:height};
   let fitted={...n,geometry:g};
   if(flexible){
    for(const scale of [1.28,1.14,1.06]){
     const bigger=resize(fitted,scale),needed=size(bigger);
     if(needed.w<=width&&needed.h<=height){fitted=bigger;break;}
    }
   }
   adjusted.push(fitted);boxes.set(n.id,g);
   x+=b.w+extraW+gap;
  }
  y+=line.h+extraH+gap;
 }
 // The renderer scales arrowheads with stroke width already.
 const links=styled.map(e=>canStyle(e)?{...e,appearance:{...e.appearance,
  fontSize:print?27:body,strokeWidth:Math.round(body*1.45)/10,tipSize:100}}:e);
 return {boxes,links,adjusted,gap,scale:body/14};
}

async function layout(type,nodes,links,gap,ratio){
 const ids=new Map(nodes.map((e,i)=>[e.id,'n'+i]));
 const edges=links.filter(e=>ids.has(e.from)&&ids.has(e.to)).map((e,i)=>({id:'e'+i,source:ids.get(e.from),target:ids.get(e.to)}));
 if(type==='force'){
  const cy=cytoscape({headless:true,styleEnabled:true,layout:{name:'preset'},
   elements:[...nodes.map(n=>({data:{id:ids.get(n.id),w:n.geometry.w,h:n.geometry.h}})),...edges.map(data=>({data}))],
   style:[{selector:'node',style:{width:'data(w)',height:'data(h)'}}]});
  try{
   cy.layout({name:'fcose',animate:false,fit:false,randomize:true,quality:'default',nodeSeparation:gap,idealEdgeLength:()=>gap*1.7,numIter:800,packComponents:false}).run();
   return new Map(nodes.map(n=>{const p=cy.getElementById(ids.get(n.id)).position();return [n.id,{x:p.x-n.geometry.w/2,y:p.y-n.geometry.h/2}];}));
  }finally{cy.destroy();}
 }
 const elk=new ELK();
 const graph=await elk.layout({id:'graph',layoutOptions:{'elk.algorithm':'layered','elk.direction':type==='side'?'RIGHT':'DOWN',
  'elk.spacing.nodeNode':String(gap),'elk.layered.spacing.nodeNodeBetweenLayers':String(gap*1.45),
  'elk.layered.crossingMinimization.strategy':'LAYER_SWEEP','elk.aspectRatio':String(ratio)},
  children:nodes.map(n=>({id:ids.get(n.id),width:n.geometry.w,height:n.geometry.h})),
  edges:edges.map(e=>({id:e.id,sources:[e.source],targets:[e.target]}))});
 return new Map(graph.children.map(n=>[nodes[Number(n.id.slice(1))].id,{x:n.x,y:n.y}]));
}
function routeAll(boxes,links,graph,spacing){
 // Large irregular visibility graphs get expensive. Partition links by
 // corridor, but always test the resulting path against the whole sheet.
 const paths=new Map(),tree=new RBush(),ports=new Map();
 for(const [id,g] of boxes){tree.insert({...box(g),id});ports.set(id,[[],[],[],[]]);}
 const slots=new Map();
 for(const e of links)for(const source of [true,false]){
  const id=source?e.from:e.to,a=boxes.get(id),b=boxes.get(source?e.to:e.from);
  const dx=cx(b)-cx(a),dy=cy(b)-cy(a),horizontal=Math.abs(dx)/a.w>Math.abs(dy)/a.h;
  const side=horizontal?(dx>0?1:3):(dy>0?2:0);
  ports.get(id)[side].push({key:(source?'s':'t')+e.id,rank:horizontal?cy(b):cx(b)});
 }
 for(const groups of ports.values())groups.forEach((group,i)=>group.sort((a,b)=>a.rank-b.rank).forEach(({key},j)=>{
  slots.set(key,{side:i,f:.1+.8*(j+.5)/group.length});
 }));
 // Align a free endpoint with the opposite port without collapsing
 // individually spaced ports on a busy side or touching a corner.
 for(const e of links){
  const s=slots.get('s'+e.id),t=slots.get('t'+e.id);
  if(Math.abs(s.side-t.side)!==2)continue;
  const freeS=ports.get(e.from)[s.side].length===1,freeT=ports.get(e.to)[t.side].length===1;
  if(!freeS&&!freeT)continue;
  const a=boxes.get(e.from),b=boxes.get(e.to),[axis,size]=s.side%2?['y','h']:['x','w'];
  const u=a[axis]+s.f*a[size],v=b[axis]+t.f*b[size];
  const at=!freeS?u:!freeT?v:(u+v)/2;
  const f=(at-a[axis])/a[size],g=(at-b[axis])/b[size];
  if(f<.13||f>.87||g<.13||g>.87)continue;
  if(freeS)s.f=f;
  if(freeT)t.f=g;
 }
 const sorted=links.slice().sort((a,b)=>cx(boxes.get(a.from))-cx(boxes.get(b.from))||cy(boxes.get(a.to))-cy(boxes.get(b.to)));
 const count=links.length<=40&&boxes.size<=34?40:12;
 for(let i=0;i<sorted.length;i+=count){
  const batch=sorted.slice(i,i+count),local=new Map();
  for(const e of batch){
   const a=boxes.get(e.from),b=boxes.get(e.to);
   for(const v of tree.search(box(boundsOf([a,b]),spacing)))local.set(v.id,v.g);
  }
  for(const [id,r] of routeBatch(local,batch,graph,spacing,slots)){
   const e=batch.find(link=>link.id===id);
   if(routeClear(r.points,[...boxes].filter(([k])=>k!==e.from&&k!==e.to).map(([,g])=>g),4))paths.set(id,r);
  }
 }
 separateTracks(paths,boxes,tree,graph);
 return paths;
}
// Routes from separate batches can share a corridor. Offset a straight run
// only if both turns still fit and the complete revised path stays clear.
function separateTracks(paths,boxes,tree,graph){
 const lanes=[new RBush(),new RBush()];
 for(const [id,r] of paths){
  const edge=graph.edges.get(id),p=r.points,source=boxes.get(edge.from),target=boxes.get(edge.to);
  for(let i=1;i<p.length;i++){
   const a=p[i-1],b=p[i],horizontal=a.y===b.y;
   if(!horizontal&&a.x!==b.x)continue;
   const fixed=horizontal?'y':'x',along=horizontal?'x':'y',size=horizontal?'h':'w';
   if(Math.abs(a[along]-b[along])<12)continue;
   const taken=lanes[Number(horizontal)];
   const overlap=(v,u)=>Math.min(Math.max(v[along],u[along]),Math.max(a[along],b[along]))-Math.max(Math.min(v[along],u[along]),Math.min(a[along],b[along]));
   const penalty=()=>taken.search(box(rect(a,b),7)).reduce((n,o)=>n+Math.max(0,overlap(o.a,o.b)),0);
   let score=penalty();
   if(!score)continue;
   const start=a[fixed],end=i===p.length-1;
   if(i===1&&!['rect','round','person'].includes(graph.nodes.get(edge.from).shape??'rect')||
      end&&!['rect','round','person'].includes(graph.nodes.get(edge.to).shape??'rect'))continue;
   const prev=p[i-2],next=p[i+1];
   if(prev&&prev[along]!==a[along]||next&&next[along]!==b[along])continue;
   let best=start;
   for(let k=1;k<=12&&score>0;k++)for(const sign of [1,-1]){
    const x=start+sign*k*10;
    if(prev&&(start-prev[fixed])*(x-prev[fixed])<=0||next&&(start-next[fixed])*(x-next[fixed])<=0)continue;
    if(i===1&&(x<source[fixed]+20||x>source[fixed]+source[size]-20))continue;
    if(end&&(x<target[fixed]+20||x>target[fixed]+target[size]-20))continue;
    if(prev&&Math.abs(prev[fixed]-x)<10||next&&Math.abs(next[fixed]-x)<10)continue;
    a[fixed]=b[fixed]=x;
    const cost=penalty();if(cost>=score)continue;
    let clear=true;
    for(let j=Math.max(1,i-1);j<=Math.min(i+1,p.length-1);j++){
     const u=p[j-1],v=p[j];
     const obstacles=tree.search(box(rect(u,v),9)).filter(o=>!(j===1&&o.id===edge.from||j===p.length-1&&o.id===edge.to));
     if(!routeClear([u,v],obstacles.map(o=>o.g),8)){clear=false;break;}
    }
    if(clear){best=x;score=cost;}
   }
   a[fixed]=b[fixed]=best;
  }
  for(let i=1;i<p.length;i++){
   const a=p[i-1],b=p[i];
   if(a.y===b.y||a.x===b.x)lanes[Number(a.y===b.y)].insert({...box(rect(a,b)),a,b});
  }
 }
}
function routeBatch(boxes,links,graph,spacing,slots){
 const A=AvoidLib.getInstance(),router=new A.Router(A.RouterFlag.OrthogonalRouting);
 try{
  router.setRoutingParameter(A.RoutingParameter.shapeBufferDistance,Math.min(16,spacing/4));
  router.setRoutingParameter(A.RoutingParameter.idealNudgingDistance,12);
  router.setRoutingParameter(A.RoutingParameter.segmentPenalty,35);
  router.setRoutingOption(A.RoutingOption.nudgeOrthogonalSegmentsConnectedToShapes,true);
  router.setRoutingOption(A.RoutingOption.nudgeSharedPathsWithCommonEndPoint,true);
  router.setRoutingOption(A.RoutingOption.performUnifyingNudgingPreprocessingStep,false);
  const shapes=new Map(),pins=new Map();
  for(const [id,g] of boxes)shapes.set(id,router.addShape({x:g.x,y:g.y,width:g.w,height:g.h}));
  const dirs=['Up','Right','Down','Left'];
  let pin=0;
  for(const e of links)for(const source of [true,false]){
   const key=(source?'s':'t')+e.id,shape=shapes.get(source?e.from:e.to);
   const {side:i,f}=slots.get(key);
   shape.addPin({classId:++pin,x:[f,1,f,0][i],y:[0,f,1,f][i],directions:A.ConnDirFlag['ConnDir'+dirs[i]]});
   pins.set(key,{shape,pin});
  }
  const conns=links.map(e=>router.addConnector(pins.get('s'+e.id),pins.get('t'+e.id)));
  router.processTransaction();
  const paths=new Map();
  conns.forEach((conn,i)=>{
   const e=links[i],a=boxes.get(e.from),b=boxes.get(e.to);
   const points=conn.displayRoute().map(p=>({x:p.x,y:p.y}));
   if(points.length<2||points.length>34||points.some(p=>!Number.isFinite(p.x+p.y)))return;
   for(const [id,g,k] of [[e.from,a,0],[e.to,b,points.length-1]]){
    const node=graph.nodes.get(id),p=points[k],q=perimeter(g,node.shape??node.legacy?.kind??'rect',p);
    if(Math.hypot(p.x-q.x,p.y-q.y)>.01)points[k]=q;
   }
   if(!routeClear(points,[...boxes.values()].filter(g=>g!==a&&g!==b),4))return;
   paths.set(e.id,{points,stamp:layoutStamp(a,b)});
  });
  return paths;
 }finally{router.delete();}
}
// Replace one orthogonal run at a time. Count interactions with the rest
// of the drawing, reject new shared tracks and respect every obstacle.
function polishRoutes(paths,boxes,graph){
 const tracks=new RBush(),byId=new Map();
 function segments(id,points){
  return points.slice(1).map((p,i)=>({...box(rect(points[i],p),3),id,horizontal:Math.abs(points[i].x-p.x)>Math.abs(points[i].y-p.y)}));
 }
 function add(id,points){
  const entries=segments(id,points);byId.set(id,entries);
  for(const entry of entries)tracks.insert(entry);
 }
 for(const [id,r] of paths)add(id,r.points);
 function cost(id,pts){
  let crossings=0,shared=0,len=0;
  for(const seg of segments(id,pts)){
   len+=seg.maxX-seg.minX+seg.maxY-seg.minY;
   for(const other of tracks.search(seg)){
    if(id===other.id)continue;
    if(seg.horizontal!==other.horizontal)crossings++;
    else if(Math.min(seg.maxX,other.maxX)-Math.max(seg.minX,other.minX)>12||
            Math.min(seg.maxY,other.maxY)-Math.max(seg.minY,other.minY)>12)shared++;
   }
  }
  return {crossings,shared,len};
 }
 for(const [id,route] of paths){
  const e=graph.edges.get(id),a=boxes.get(e.from),b=boxes.get(e.to);
  if(![e.from,e.to].every(k=>['rect','round'].includes(graph.nodes.get(k).shape)))continue;
  const pts=route.points;
  let best=cost(id,pts);
  if(!best.crossings&&!best.shared)continue;
  const obstacles=[...boxes].filter(([k])=>k!==e.from&&k!==e.to).map(([,g])=>g);
  for(let i=1;i<pts.length;i++){
   const u=pts[i-1],v=pts[i],prev=pts[i-2],next=pts[i+1];
   const axis=u.x===v.x?'x':u.y===v.y?'y':null;
   if(!axis||!prev&&!next)continue;
   const dim=axis==='x'?'w':'h',start=u[axis];
   let chosen=start;
   for(const dx of [-16,16,-38,38,-74,74,-120,120,-180,180]){
    const x=start+dx;
    if(prev?(x-prev[axis])*Math.sign(start-prev[axis])<16:x<a[axis]+24||x>a[axis]+a[dim]-24)continue;
    if(next?(x-next[axis])*Math.sign(start-next[axis])<16:x<b[axis]+24||x>b[axis]+b[dim]-24)continue;
    u[axis]=v[axis]=x;
    const q=cost(id,pts);
    if(q.shared>best.shared||q.crossings>best.crossings||q.len>best.len+250)continue;
    if(q.shared===best.shared&&q.crossings===best.crossings&&q.len>=best.len-1)continue;
    if(!routeClear(pts,obstacles,10)||!routeClear(pts.slice(1),[a],5)||!routeClear(pts.slice(0,-1),[b],5))continue;
    best=q;chosen=x;
   }
   u[axis]=v[axis]=chosen;
  }
  for(const entry of byId.get(id))tracks.remove(entry);
  add(id,pts);
 }
}

// Lay out the community graph first, then use its slots for local grids.
// Membership is temporary; no diagram objects or facts are merged.
function districts(graph,nodes,groups,ratio,gap){
 const bins=new Map();
 for(const n of nodes){
  const group=groups.get(n.id);
  if(!bins.has(group))bins.set(group,[]);
  bins.get(group).push(n);
 }
 const adjacency=new Map([...bins.keys()].map(k=>[k,new Set()]));
 for(const e of graph.edges.values()){
  const a=groups.get(e.from),b=groups.get(e.to);
  if(a!==b){adjacency.get(a).add(b);adjacency.get(b).add(a);}
 }
 const blocks=[...bins].map(([id,members])=>{
  const local=hubLayout(graph,members,gap,1.25,true);
  const extent=boundsOf(members.map(n=>({...n.geometry,...local.get(n.id)})));
  return {id,members,local,extent,geometry:extent};
 });
 const centers=hubLayout({adjacency},blocks,gap*1.3,ratio,true);
 const ordered=blocks.sort((a,b)=>centers.get(a.id).y-centers.get(b.id).y||centers.get(a.id).x-centers.get(b.id).x);
 const target=Math.sqrt(blocks.reduce((s,b)=>s+(b.extent.w+gap)*(b.extent.h+gap),0)*ratio);
 let x=0,y=0,h=0;
 const out=new Map();
 for(const b of ordered){
  if(x&&x+b.extent.w>target){x=0;y+=h+gap;h=0;}
  for(const [id,p] of b.local)out.set(id,{x:x+p.x-b.extent.x,y:y+p.y-b.extent.y});
  x+=b.extent.w+gap;h=Math.max(h,b.extent.h);
 }
 return out;
}

// Compact one axis at a time. Only rectangles sharing the perpendicular
// corridor constrain each other. Average the earliest and latest legal
// positions to keep short rows centred without changing their order.
function tighten(boxes,pad,vertical){
 const result=new Map([...boxes].map(([id,g])=>[id,{...g}]));
 const rows=[...result.values()];
 for(const y of [vertical,!vertical]){
  const [x,w,t,h]=y?['y','h','x','w']:['x','w','y','h'];
  rows.sort((a,b)=>a[x]+a[w]/2-b[x]-b[w]/2);
  const left=[],right=[],after=rows.map(()=>[]);
  let end=0;
  for(const [i,a] of rows.entries()){
   left[i]=0;
   for(let j=0;j<i;j++){
    const b=rows[j];
    if(b[t]+b[h]+pad<=a[t]||a[t]+a[h]+pad<=b[t])continue;
    after[j].push(i);
    left[i]=Math.max(left[i],left[j]+b[w]+pad);
   }
   end=Math.max(end,left[i]+a[w]);
  }
  for(let i=rows.length-1;i>=0;i--){
   const a=rows[i];
   right[i]=Math.min(end,...after[i].map(j=>right[j]-pad))-a[w];
   a[x]=(left[i]+right[i]-end)/2;
  }
 }
 return result;
}

function grade(boxes,paths,edges,measure,ratio){
 const tree=new RBush(),area=boundsOf([...boxes.values()]);
 let crossings=0,shared=0,length=0,bends=0,collisions=0;
 for(const [id,r] of paths){
  const p=r.points;bends+=p.length-2;
  for(let i=1;i<p.length;i++){
   const g=rect(p[i-1],p[i]),s=box(g,3);length+=g.w+g.h;
   for(const v of tree.search(s)){
    if(id===v.id)continue;
    const h=v.g;
    if((g.w>g.h)!==(h.w>h.h))crossings++;
    else if(Math.min(s.maxX,v.maxX)-Math.max(s.minX,v.minX)>12||Math.min(s.maxY,v.maxY)-Math.max(s.minY,v.minY)>12)shared++;
   }
   tree.insert({...s,id,g:{lane:true,x:g.x-3,y:g.y-3,w:g.w+6,h:g.h+6}});
  }
 }
 for(const g of boxes.values())tree.insert(box(g));

 for(const e of edges){
  const p=paths.get(e.id)?.points;if(!p||!e.label)continue;
  const fs=e.appearance?.fontSize??12,metric=s=>measure(s)*fs/14;
  const lines=boundedText(e.label,Math.min(340,Math.max(176,fs*12)),metric,8).lines;
  const pos=routeLabelPosition(p,{w:Math.max(86,...lines.map(t=>metric(t)+18)),h:fs*1.25*lines.length+25},{obstacles:b=>tree.search(box(b)).filter(o=>o.id!==e.id).map(o=>o.g),extended:true});
  if(tree.search(box(pos)).some(o=>o.id!==e.id))collisions++;
  tree.insert(box(pos));
 }
 const span=Math.max(area.w/ratio,area.h);
 const score=span+(length*.45+span*(crossings*.26+shared*.65+bends*.09))/Math.max(1,edges.length)+
  (edges.length-paths.size)*1e7+collisions*1100;
 return {score,area,crossings,shared,collisions};
}
// Fixed physical grid for a separate A2 print copy. Four routing units per point.
async function overviewA2(sheet){
 const graph=buildGraph(sheet),nodes=[...graph.nodes.values()],edges=[...graph.edges.values()];
 if(!nodes.length||nodes.length>121||edges.length>500)throw Error('Огляд А2 підтримує до 121 картки та 500 зв’язків.');
 await (loading??=AvoidLib.load());
 const cols=Math.ceil(Math.sqrt(nodes.length)),rows=Math.ceil(nodes.length/cols);
 const dx=1606/cols,dy=1034/rows,gap=28;
 for(const n of nodes)n.geometry={w:(dx-gap)*4,h:(dy-gap)*4};
 const pos=hubLayout(graph,nodes,gap*4,cols*dx/(rows*dy),true);
 const boxes=new Map(nodes.map(n=>[n.id,{...n.geometry,...pos.get(n.id)}]));
 const paths=routeAll(boxes,edges,graph,gap*4);
 if(paths.size!==edges.length)throw Error('Не вдалося прокласти всі зв’язки. Розділіть схему на частини.');
 return {boxes,paths};
}
export async function optimize(input){
 if(input.mode==='overviewA2')return overviewA2(input.sheet);
 const {sheet,frame,mode,root,angle,ids,keepCustom,autoOrientation}=input;
 if(!Object.hasOwn(modes,mode)||!Array.isArray(sheet?.elements)||sheet.elements.length>6000)throw Error('Перевірте аркуш');
 const graph=buildGraph(sheet),pins=graphLayoutPins(sheet,graph),scope=ids&&new Set(ids);
 if(graph.nodes.size>500||graph.edges.size>1200)throw Error('Оптимізація доступна до 500 карток і 1200 зв’язків. Скористайтеся звичайним розміщенням.');
 if(scope)for(const id of graph.nodes.keys())if(!scope.has(id))pins.add(id);
 const locked=new Set(sheet.layers.filter(l=>l.locked).map(l=>l.id));
 const edges=[...graph.edges.values()].filter(e=>!locked.has(e.layerId)&&editable(e)&&!(pins.has(e.from)&&pins.has(e.to)));
 const fixed=new Map([...pins].map(id=>[id,graph.nodes.get(id).geometry]));
 for(const e of sheet.elements)if(['visual','component','rasterImage'].includes(e.kind)&&e.geometry?.w)fixed.set(e.id,e.geometry);
 const imported=new Set((input.entities??[]).filter(e=>e.category==='Особа'&&e.tags?.includes('type:14')).map(e=>e.id));
 const converted=new Set();
 for(const [id,n] of graph.nodes){
  if(n.shape!=='person'||pins.has(id)||n.designCustom||n.designLocked||n.fact?.kind!=='entity'||!imported.has(n.fact.id))continue;
  graph.nodes.set(id,{...n,shape:'round'});
  converted.add(id);
 }
 const moving=[...graph.nodes.values()].filter(n=>!pins.has(n.id)).map(n=>({...n}));
 if(!moving.length)throw Error('Немає вільних карток для оптимізації');
 const font=metric(),measure=font??(s=>Array.from(s).length*7.5);
 const [w,h]=frame?dimensions(frame):[16,10],margin=frame?.margin??0;
 const target=frame&&/^A[0-5]$/.test(frame.paper)?9:8;
 const ratio=(w-2*margin)/(h-2*margin);
 const size=cardSizer({entities:input.entities},measure);
 const canStyle=e=>!e.designLocked&&!(keepCustom&&e.designCustom);
 const uniform=input.uniform===true&&mode==='auto'&&!scope;
 const accepts=n=>canStyle(n)&&['rect','round','person','document'].includes(n.shape??'rect');
 if(uniform)for(const n of moving)if(accepts(n)){
  converted.add(n.id);
  n.shape='round';
  graph.nodes.set(n.id,n);
 }
 const variants=mode==='auto'?['hub',...(moving.length>=4&&moving.length<=200?['neighbors']:[]),'tree','side','force','grid','cluster','wrapped']:mode==='tree'||mode==='side'?[mode,'wrapped']:[mode];
 await (loading??=AvoidLib.load());
 function assess(boxes,styled,nodes,gap,factor,type,polish=false){
    let candidate;
    const paths=routeAll(boxes,styled,graph,gap);
    if(polish)polishRoutes(paths,boxes,graph);
    const frames=frame&&autoOrientation?[frame,{...frame,landscape:!frame.landscape}]:[frame];
    const grade0=grade(boxes,paths,styled,measure,ratio);
    attempts++;
    for(const f of frames){
     const {area,score}=grade0;
     const page=f?frameBounds(area,f):area;
     const pt=f&&screens[f.paper]?14*factor*screens[f.paper][f.landscape?1:2]/page.w*8/12:
      f&&/^A[0-5]$/.test(f.paper)?14*factor*dimensions(f)[0]*72/(25.4*page.w):Infinity;
     const cost=score/factor+Math.max(0,target-pt)*4500+Math.sqrt(page.w*page.h)/factor+Math.max(page.w,page.h)*2/factor;
     if(candidate&&candidate.cost<=cost)continue;
     const changes=nodes.map(n=>({id:n.id,geometry:boxes.get(n.id),...(converted.has(n.id)?{shape:'round'}:{}),...(n.appearance?{appearance:n.appearance}:{})}));
     for(const e of styled){
      const patch={id:e.id,connection:{...e.connection,mode:'auto',waypoints:[]},layoutRoute:paths.get(e.id)??null};
      if(e.appearance)patch.appearance=e.appearance;
      changes.push(patch);
     }
     candidate={cost,type,frame:f,pt,changes,crossings:grade0.crossings,shared:grade0.shared,missing:edges.length-paths.size,routed:paths.size};
    }
    return candidate;
 }
 let best,seed,attempts=0;
 const errors=[];
 if(input.refine){
  const changes=new Map(input.refine.map(p=>[p.id,p]));
  const alternatives=[];
  if(mode!=='auto'||scope||fixed.size||edges.length!==graph.edges.size||moving.length>200||
    edges.length>450||!edges.length||!moving.every(n=>changes.get(n.id)?.geometry))return {alternatives,attempts,errors};
  const nodes=moving.map(n=>({...n,...changes.get(n.id)}));
  const styled=edges.map(e=>({...e,...changes.get(e.id)}));
  const boxes=new Map(nodes.map(n=>[n.id,n.geometry]));
  const {communityLabels,improvePlacement}=await import('./layout-options.mjs');
  const groups=await communityLabels(graph,nodes);
  const factor=Math.max(1,Math.min(1.8,(styled[0].appearance?.fontSize??14)/14));
  const gap=Math.round(Math.max(50,input.gap||48)*factor);
  // Preserve room for the current label height while exchanging cards.
  let reserve=Math.max(gap,Math.round(6.8*(styled[0].appearance?.fontSize??14)));
  for(const a of boxes.values())for(const b of boxes.values())if(a!==b){
   const distance=Math.max(a.x-b.x-b.w,b.x-a.x-a.w,a.y-b.y-b.h,b.y-a.y-a.h);
   reserve=Math.min(reserve,Math.max(4,Math.floor(distance-.01)));
  }
  const refined=improvePlacement(graph,boxes,groups,reserve);
  const propose=(positions,method)=>{
   try{
    const candidate=assess(positions,styled,nodes,gap,factor,'auto',true);
    alternatives.push({...candidate,method});
   }catch{errors.push(method);}
  };
  propose(boxes,'tracks');
  propose(refined.boxes,'local');
  // Uniformly compress only while keeping cards and label corridors apart.
  for(const scale of [.97,.93]){
   const positions=new Map([...refined.boxes].map(([id,b])=>[id,{...b,x:cx(b)*scale-b.w/2,y:cy(b)*scale-b.h/2}]));
   const array=[...positions.values()];
   if(array.some((a,i)=>array.slice(i+1).some(b=>Math.max(a.x-b.x-b.w,b.x-a.x-a.w,a.y-b.y-b.h,b.y-a.y-a.h)<gap*.65)))continue;
   propose(positions,'local');
  }
  if(groups)propose(deconflict(nodes,fixed,districts(graph,nodes,groups,ratio,gap*1.65),gap),'districts');
  let tested=refined.tested;
  if(nodes.length>=12){
   const font=Math.max(14,styled[0].appearance?.fontSize??14);
   const pad=Math.round(Math.max(56,Math.min(reserve,font*3.6)));
   for(const vertical of [false,true])propose(tighten(boxes,pad,vertical),'tight');
   propose(tighten(refined.boxes,pad,true),'tight');
   if(groups){
    const slots=hubLayout(graph,nodes,pad,ratio,true,groups);
    const grouped=deconflict(nodes,fixed,slots,pad);
    const trial=improvePlacement(graph,grouped,groups,pad-.1);
    tested+=trial.tested;
    propose(tighten(trial.boxes,pad,false),'neighbourhoods');
    propose(tighten(trial.boxes,pad,true),'neighbourhoods');
   }
  }
  return {alternatives,attempts,errors,tested};
 }
 for(let pass=0;pass<2;pass++){
  const factor=pass?Math.min(1.8,Math.max(1.13,(target===9?9:8.5)/best.pt)):1;
  const gap=Math.round((Math.max(60,input.gap||48)+28)*factor);
  const nodes=moving.map(e=>{
   if(!canStyle(e))return e;
   const detailed=e.cardDisplay?.mode==='detailed';
   const a={...e.appearance,fontSize:Math.round((uniform||detailed?19:17)*factor)};
   if(detailed){
    const styles=new Map((a.cardText??[]).map(t=>[t.part,t]));
    for(const part of ['summary','category','badge','sources',...(e.cardDisplay.fields??[]).map(k=>'field:'+k)]){
     if(styles.size>=105&&!styles.has(part))continue;
     const base=styles.get(part)??{part,weight:part==='category'?600:400,ink:e.photo?.layout==='background'&&part!=='badge'?'#ffffff':'#20384b'};
     styles.set(part,{...base,size:Math.round(14*factor)});
    }
    a.cardText=[...styles.values()];
   }
   const b={...e.geometry};
   if(detailed){b.w=Math.round((e.photo?344:302)*(1+(factor-1)*.55));b.h=150;}
   else if(e.cardDisplay?.mode!=='minimal'&&['rect','round','person','document'].includes(e.shape??'rect')){
    b.w=Math.round((e.photo?244:194)*factor);b.h=Math.round((e.photo?104:68)*factor);
   }
   const card={...e,geometry:b,appearance:a};
   card.geometry=size(card);return card;
  });
  if(uniform)equalize(nodes,size,accepts);
  const styled=edges.map(e=>canStyle(e)&&(!scope||scope.has(e.id)||scope.has(e.from)&&scope.has(e.to))?
   {...e,appearance:{...e.appearance,fontSize:Math.round(14*factor),strokeWidth:Math.round(22*factor)/10,tipSize:100}}:e);
  const map=new Map(nodes.map(n=>[n.id,n]));
  for(const type of pass?[best.type]:variants){
   try{
    let pos;
    if(type==='hub'||type==='neighbors')pos=hubLayout(graph,nodes,type==='neighbors'&&nodes.length>34?gap+54:gap,ratio,type==='neighbors');
    else if(['tree','side','force'].includes(type)&&nodes.length>1)pos=await layout(type,nodes,[...graph.edges.values()],gap,ratio);
    else{
     const arr=arrangeGraph({...sheet,elements:sheet.elements.map(e=>map.get(e.id)??e)},{mode:type==='wrapped'?(mode==='side'?'side':'tree'):type,ratio,gap,angle,root,ids:new Set(map.keys())});
     pos=new Map(arr.elements.filter(e=>map.has(e.id)).map(e=>[e.id,e.geometry]));
    }
    if(nodes.some(n=>!Number.isFinite(pos.get(n.id)?.x+pos.get(n.id)?.y)))throw Error('Некоректна геометрія');
    const boxes=deconflict(nodes,fixed,pos,gap);
    const candidate=assess(boxes,styled,nodes,gap,factor,type);
    if(!best||candidate.cost<best.cost){
     best=candidate;
     seed={boxes,styled,nodes,gap,factor};
    }
   }catch(err){errors.push(type+' · '+err.message);if(mode!=='auto'&&!best)throw err;}
  }
  if(!best)throw Error(errors[0]??'Оптимізація недоступна');
  if(best.pt>=target)break;
 }
 // Only compare whole-sheet automatic layouts. A manual route, locked
 // obstacle or partial selection stays with the existing constrained engine.
 const alternatives=[];
 if(input.compare&&mode==='auto'&&!scope&&!fixed.size&&edges.length===graph.edges.size&&
    moving.length>=8&&moving.length<=200&&edges.length&&edges.length<=450){
  const {boxes,styled,nodes,gap,factor}=seed;
  for(const method of ['communities','compact']){
   try{
    const {compactBoxes,communityLabels}=await import('./layout-options.mjs');
    let pos;
    if(method==='communities'){
     const groups=await communityLabels(graph,nodes);
     if(!groups)continue;
     pos=hubLayout(graph,nodes,nodes.length>34?gap+54:gap,ratio,true,groups);
    }else{
     pos=await compactBoxes(boxes,styled,gap,ratio);
     if(!pos)continue;
    }
    const option=assess(deconflict(nodes,fixed,pos,gap),styled,nodes,gap,factor,'auto');
    alternatives.push({...option,method});
    if(method==='compact'&&nodes.length>=35){
     // Interpolation preserves the seed's separating inequalities while
     // leaving wider channels for labels than the minimum-distance solution.
     for(const t of [.25,.5,.75,.85,.95]){
      const blend=new Map([...boxes].map(([id,b])=>{
       const q=pos.get(id);
       return [id,{x:b.x+t*(q.x-b.x),y:b.y+t*(q.y-b.y)}];
      }));
      alternatives.push({...assess(deconflict(nodes,fixed,blend,gap),styled,nodes,gap,factor,'auto'),method,t});
     }
    }
   }catch{errors.push(method);}
  }
 }
 // Compare independent candidates, never run one engine on another's output.
 if(input.portfolio&&mode==='auto'&&!scope&&!fixed.size&&edges.length===graph.edges.size&&
    moving.length>=3&&moving.length<=200&&edges.length<=450){
  const {nodes,styled,gap,factor}=seed;
  const {components}=analyzeGraph(graph);
  // Probe nearby row counts independently of the tallest card. A single
  // long description otherwise forces a very wide grid for a large graph.
  if(nodes.length>=24&&edges.length){
   const cols=Math.round(Math.sqrt(nodes.length*ratio*.65));
   for(const k of [cols-1,cols,cols+1]){
    try{
     const pos=hubLayout(graph,nodes,gap,ratio,true,null,k);
     const boxes=deconflict(nodes,fixed,pos,gap);
     alternatives.push({...assess(boxes,styled,nodes,gap,factor,'auto'),method:'rows'});
    }catch{errors.push('rows');}
   }
  }
  const engines=edges.length?['dot','sfdp','cola']:[];
  if(components.length>1)engines.push('pack');
  for(const method of engines){
   try{
    const lib=await import('./layout-options.mjs');
    let pos;
    if(method==='cola')pos=await lib.colaPositions(nodes,styled,gap,ratio,await lib.communityLabels(graph,nodes));
    else if(method==='pack'){
     const map=new Map(nodes.map(n=>[n.id,n]));
     const positions=new Map();
     for(const members of components){
      const group=members.map(id=>map.get(id));
      for(const [id,p] of hubLayout(graph,group,gap,ratio,true))positions.set(id,p);
     }
     pos=await lib.packBlocks(nodes,styled,positions,components,gap,ratio);
    }else pos=await lib.graphvizPositions(nodes,styled,gap,method);
    if(nodes.some(n=>!Number.isFinite(pos.get(n.id)?.x+pos.get(n.id)?.y)))throw Error('Invalid position');
    const boxes=deconflict(nodes,fixed,pos,gap);
    alternatives.push({...assess(boxes,styled,nodes,gap,factor,'auto'),method});
   }catch{errors.push(method);}
  }
 }
 if(input.adaptive&&mode==='auto'&&!scope&&!fixed.size&&edges.length===graph.edges.size&&
    moving.length<=200&&edges.length<=450&&moving.every(n=>['rect','round','person','document'].includes(n.shape??'rect'))){
  const aspect=!frame&&Number.isFinite(input.canvasRatio)?Math.min(4,Math.max(.25,input.canvasRatio)):ratio;
  const density=Math.max(0.7,Math.min(1.6,(input.gap||48)/48));
  const plans=[[.85,3.5],[1,4.5],[1.22,5.5]];
  if(input.portfolio&&target===9)plans.push([1.06,6.5,0,true]);
  if(input.portfolio&&edges.length&&moving.length>=24)plans.push([.95,5.2,0],[1.1,6,1],[1,7.2,0],[.9,8.4,1]);
  for(const ratioHint of frame&&autoOrientation?[aspect,1/aspect]:[aspect])for(const [width,space,tracks,print] of plans){
   try{
    const r=adaptiveGrid(graph,seed,size,canStyle,ratioHint,width,(edges.length?space:1.3)*density,tracks,print,uniform);
    const alt=assess(r.boxes,r.links,r.adjusted,r.gap,r.scale,'auto');
    alternatives.push({...alt,method:'adaptive',print:!!print});
   }catch{errors.push('adaptive');}
  }
 }
 return {...best,alternatives,type:['hub','neighbors'].includes(best.type)?'auto':best.type==='wrapped'?(mode==='side'?'side':'tree'):best.type,attempts,errors,fonts:!!font};
}
if(parentPort&&workerData?.atlasLayout)optimize(workerData.input).then(result=>parentPort.postMessage({result}),err=>parentPort.postMessage({error:err.message}));
