import { routeOrthogonal,perimeter } from './canvas.mjs';
// Preserve mandatory waypoints, including collinear points, and fail explicitly.
export function routeVia(start,end,obstacles=[],waypoints=[],options={}){
  if(!Array.isArray(waypoints)||waypoints.length>16)throw new Error('Invalid waypoints');
  const stops=[start,...waypoints,end],points=[];let length=0;
  for(let i=1;i<stops.length;i++){
    const r=routeOrthogonal(stops[i-1],stops[i],obstacles,options);
    if(!r.ok)return {ok:false,reason:r.reason,segment:i-1,points:[]};
    points.push(...(i===1?r.points:r.points.slice(1)));length+=r.length;
  }
  return {ok:true,points,length};
}
// Check axis-aligned segments against the complete supplied obstacle set.
// The graph search is bounded, but a route is never reported clear solely
// because an obstacle was omitted from its search budget.
const inflated=(o,c)=>({x:o.x-c,y:o.y-c,w:o.w+2*c,h:o.h+2*c});
const inside=(p,o)=>p.x>o.x&&p.x<o.x+o.w&&p.y>o.y&&p.y<o.y+o.h;
function blocked(a,b,o){
 if(a.x===b.x)return a.x>o.x&&a.x<o.x+o.w&&Math.max(a.y,b.y)>o.y&&Math.min(a.y,b.y)<o.y+o.h;
 if(a.y===b.y)return a.y>o.y&&a.y<o.y+o.h&&Math.max(a.x,b.x)>o.x&&Math.min(a.x,b.x)<o.x+o.w;
 // Manual/straight routes are not orthogonal. Liang–Barsky, using the
 // open obstacle interior: touching its clearance boundary is permitted.
 let lo=0,hi=1;const eps=1e-8;
 for(const [v,d,min,max] of [[a.x,b.x-a.x,o.x+eps,o.x+o.w-eps],[a.y,b.y-a.y,o.y+eps,o.y+o.h-eps]]){
  if(min>=max)return false;
  if(!d){if(v<min||v>max)return false;continue;}
  const u=(min-v)/d,w=(max-v)/d;lo=Math.max(lo,Math.min(u,w));hi=Math.min(hi,Math.max(u,w));if(lo>hi)return false;
 }
 return true;
}
export function routeClear(points,obstacles,clearance=0){
 const boxes=obstacles.map(o=>inflated(o,clearance));
 return points.every((p,i)=>!i||!boxes.some(o=>blocked(points[i-1],p,o)));
}
export function routeForEditor(start,end,obstacles,{clearance=8,maxObstacles=8}={}){
 const boxes=obstacles.map(o=>inflated(o,clearance));
 if(boxes.some(o=>inside(start,o)||inside(end,o)))return {ok:false,reason:'blocked-endpoint',points:[]};
 const clear=points=>points.every((p,i)=>!i||!boxes.some(o=>blocked(points[i-1],p,o)));
 const path=points=>{const p=simplify(points);return {ok:true,points:p,length:p.reduce((n,v,i)=>n+(i?Math.abs(v.x-p[i-1].x)+Math.abs(v.y-p[i-1].y):0),0)};};
 const simple=[[start,{x:end.x,y:start.y},end],[start,{x:start.x,y:end.y},end]];
 for(const p of simple)if(clear(p))return path(p);
 if(!maxObstacles)return {ok:false,reason:'routing-budget',points:[]};
 // First select actual blockers, not distant cards that happen to occur
 // earlier in the document. Try bounded corridor detours before graph search.
 const hit=boxes.map((o,i)=>({o,i})).filter(({o})=>simple.some(p=>p.some((v,i)=>i&&blocked(p[i-1],v,o))));
 const options=new Map();
 for(const {o} of hit)for(const [axis,v] of [['x',o.x],['x',o.x+o.w],['y',o.y],['y',o.y+o.h]])options.set(axis+':'+v,{axis,v,cost:Math.abs(start[axis]-v)+Math.abs(end[axis]-v)});
 const candidates=[...options.values()].sort((a,b)=>a.cost-b.cost||a.axis.localeCompare(b.axis)||a.v-b.v).slice(0,24);
 let best=null;
 for(const {axis,v} of candidates){
  const p=axis==='x'?[start,{x:v,y:start.y},{x:v,y:end.y},end]:[start,{x:start.x,y:v},{x:end.x,y:v},end];
  if(clear(p)){const r=path(p);if(!best||r.length<best.length)best=r;}
 }
 if(best)return best;
 // When several staggered rows obstruct both L paths, connect two open
 // gutters through a third one. Rank lanes by detour and bound the work.
 if(boxes.length<=256){
  for(const [u,v,du,dv] of [['x','y','w','h'],['y','x','h','w']]){
   const point=(x,y)=>({[u]:x,[v]:y});
   const lanes=(axis,size)=>[...new Set(boxes.flatMap(b=>[b[axis]-0.1,b[axis]+b[size]+0.1]))];
   const cross=lanes(v,dv).sort((a,b)=>Math.abs(a-start[v])+Math.abs(a-end[v])-Math.abs(b-start[v])-Math.abs(b-end[v]));
   const exits=p=>lanes(u,du).sort((a,b)=>Math.abs(a-p[u])-Math.abs(b-p[u])).slice(0,24)
    .map(t=>point(t,p[v])).filter(q=>clear([p,q])).slice(0,4);
   const starts=exits(start),ends=exits(end);
   for(const y of cross.slice(0,32)){
    for(const a of starts)for(const b of ends){
     const middle=[a,point(a[u],y),point(b[u],y),b];
     if(clear(middle)){
      const r=path([start,...middle,end]);
      if(!best||r.length<best.length)best=r;
     }
    }
   }
  }
  if(best)return best;
 }
 // A subset search adds newly encountered blockers and validates every trial.
 const active=new Set(hit.slice(0,maxObstacles).map(h=>h.i));
 for(let attempt=0;attempt<3&&active.size<=maxObstacles;attempt++){
  const r=routeOrthogonal(start,end,[...active].map(i=>obstacles[i]),{clearance,maxObstacles});
  if(!r.ok)return r;
  if(clear(r.points))return r;
  const missing=boxes.map((o,i)=>({o,i})).filter(({o,i})=>!active.has(i)&&r.points.some((v,j)=>j&&blocked(r.points[j-1],v,o)));
  if(!missing.length||active.size+missing.length>maxObstacles)break;
  for(const {i} of missing)active.add(i);
 }
 return {ok:false,reason:'routing-budget',points:[]};
}
export const CONNECTION_MODES=['auto','straight','orthogonal','manual','curve'];
const bounded=(n,min,max)=>Number.isFinite(n)&&n>=min&&n<=max;
export function validateConnection(c){
 if(!c||typeof c!=='object'||Array.isArray(c)||Object.keys(c).some(k=>!['mode','start','end','waypoints','arrow'].includes(k))||!CONNECTION_MODES.includes(c.mode)||!Array.isArray(c.waypoints)||c.waypoints.length>32||c.waypoints.some(p=>!p||typeof p!=='object'||Array.isArray(p)||Object.keys(p).some(k=>!['x','y'].includes(k))||!bounded(p.x,-1e7,1e7)||!bounded(p.y,-1e7,1e7))||['start','end'].some(k=>c[k]!==undefined&&!bounded(c[k],-Math.PI,Math.PI))||c.arrow!==undefined&&!['none','start','end','both'].includes(c.arrow))throw Error('Invalid connector routing');
 return c;
}
// Store an angle in normalized coordinates, not a screen pixel. Resizing or moving the
// block keeps its attachment on the same relative outline, including non-rectangular shapes.
const center=g=>({x:g.x+g.w/2,y:g.y+g.h/2});
export function anchorAngle(g,p){
 const x=(p.x-g.x-g.w/2)/g.w,y=(p.y-g.y-g.h/2)/g.h;
 return Math.hypot(x,y)<1e-9?undefined:Math.atan2(y,x);
}
export function anchorPoint(g,kind,angle,toward){
 const o=center(g);return perimeter(g,kind,angle===undefined?toward:{x:o.x+Math.cos(angle)*g.w,y:o.y+Math.sin(angle)*g.h});
}
const simplify=p=>p.filter((v,i)=>i===0||v.x!==p[i-1].x||v.y!==p[i-1].y);
function lead(g,p){
 const o=center(g),dx=p.x-o.x,dy=p.y-o.y;
 return Math.abs(dx/g.w)>=Math.abs(dy/g.h)?{x:dx<0?g.x-12:g.x+g.w+12,y:p.y}:{x:p.x,y:dy<0?g.y-12:g.y+g.h+12};
}
export function connectionRoute(a,ak,b,bk,connection,obstacles){
 const c=connection??{mode:'auto',waypoints:[]},mode=c.mode,stops=mode==='straight'?[]:c.waypoints??[];
 const start=anchorPoint(a,ak,c.start,stops[0]??center(b)),end=anchorPoint(b,bk,c.end,stops.at(-1)??center(a));
 if(mode==='straight')return {ok:true,points:[start,end],start,end};
 if(mode==='manual'||mode==='curve')return {ok:true,points:simplify([start,...stops,end]),start,end};
 // An aligned direct segment may be shorter than two opposing exit leads.
 // Otherwise route out of each endpoint before turning, and treat both
 // endpoint rectangles as obstacles for the intervening segments.
 if(!stops.length&&obstacles&&(start.x===end.x||start.y===end.y)&&routeClear([start,end],obstacles,8)&&routeClear([start,end],[a,b]))return {ok:true,points:simplify([start,end]),start,end};
 const first=lead(a,start),last=lead(b,end),chain=[first,...stops,last],points=[start,first];
 const blockers=obstacles?[...obstacles,a,b]:null;
 let ok=!!blockers&&routeClear([start,first],[...obstacles,b],8)&&routeClear([last,end],[...obstacles,a],8);
 for(let i=1;i<chain.length;i++){const x=chain[i-1],y=chain[i];const r=blockers?routeForEditor(x,y,blockers):{ok:false};if(r.ok)points.push(...r.points.slice(1));else{ok=false;points.push({x:y.x,y:x.y},y);}}
 return {ok,points:simplify([...points,end]),start,end};
}
export function connectionPath(points,curved=false,radius=28){
 if(!points.length)return '';
 const fmt=p=>p.x+' '+p.y;
 if(!curved||points.length<3)return points.map((p,i)=>(i?'L ':'M ')+fmt(p)).join(' ');
 let d='M '+fmt(points[0]);
 for(let i=1;i<points.length-1;i++){const p=points[i],a=points[i-1],b=points[i+1],da=Math.hypot(a.x-p.x,a.y-p.y),db=Math.hypot(b.x-p.x,b.y-p.y);if(!da||!db)continue;const r=Math.min(radius,da/3,db/3),u={x:p.x+(a.x-p.x)*r/da,y:p.y+(a.y-p.y)*r/da},v={x:p.x+(b.x-p.x)*r/db,y:p.y+(b.y-p.y)*r/db};d+=' L '+fmt(u)+' Q '+fmt(p)+' '+fmt(v);}
 return d+' L '+fmt(points.at(-1));
}
export function nearestSegment(points,p){let best=Infinity,index=0;for(let i=1;i<points.length;i++){const a=points[i-1],b=points[i],dx=b.x-a.x,dy=b.y-a.y,len=dx*dx+dy*dy,t=len?Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/len)):0,d=(p.x-a.x-t*dx)**2+(p.y-a.y-t*dy)**2;if(d<best){best=d;index=i-1;}}return index;}


// Explicit routes are part of the same atomic translation when both endpoints
// move together. Locked and hidden connector layers are never modified.
export function movingRoutes(sheet,items){
 const ids=new Set(items.map(e=>e.id)),layers=new Map(sheet.layers.map(l=>[l.id,l]));
 return sheet.elements.filter(e=>{const l=layers.get(e.layerId);return e.kind==='connector'&&ids.has(e.from)&&ids.has(e.to)&&e.connection?.waypoints?.length&&l?.visible&&!l.locked&&l.opacity;});
}
export function translatedRoutes(sheet,items,dx,dy){
 return movingRoutes(sheet,items).map(e=>({...e,connection:validateConnection({...e.connection,waypoints:e.connection.waypoints.map(p=>({x:p.x+dx,y:p.y+dy}))})}));
}


// Transform an automatic/orthogonal displayed path into a free editable
// route. Keep all distinct bends, or reject rather than silently losing them.
export function editableRoute(connection,points){
 const c=connection??{mode:'auto',waypoints:[]};
 if(['manual','curve'].includes(c.mode))return structuredClone(c);
 const path=simplify(points),bends=path.slice(1,-1);
 if(path.length<2||bends.length>32)throw Error('Маршрут не можна перетворити без втрати точок');
 return {...c,mode:'manual',waypoints:bends};
}
export function moveRouteHandle(connection,key,position,origin,nodeGeometry){
 const route=structuredClone(connection),clamp=v=>Math.max(-1e7,Math.min(1e7,v)),p={x:clamp(position.x),y:clamp(position.y)};
 if(key==='start'||key==='end'){if(!nodeGeometry)return null;const angle=anchorAngle(nodeGeometry,p);if(angle===undefined)delete route[key];else route[key]=angle;}
 else if(key.startsWith('bend:')){const i=Number(key.split(':')[1]);if(!route.waypoints[i])return null;const q=route.waypoints[i];route.waypoints[i]={x:clamp(q.x+p.x-origin.x),y:clamp(q.y+p.y-origin.y)};}
 else if(key.startsWith('segment:')){
  const i=Number(key.split(':')[1]),a=route.waypoints[i],b=route.waypoints[i+1];if(!a||!b)return null;
  const dx=Math.max(-1e7-Math.min(a.x,b.x),Math.min(1e7-Math.max(a.x,b.x),p.x-origin.x)),dy=Math.max(-1e7-Math.min(a.y,b.y),Math.min(1e7-Math.max(a.y,b.y),p.y-origin.y));
  for(const j of [i,i+1])route.waypoints[j]={x:route.waypoints[j].x+dx,y:route.waypoints[j].y+dy};
 }else return null;
 return validateConnection(route);
}
// Spread only implicit ports for parallel links, leaving authored ports and
// freehand routes completely untouched. The canonical direction is stable.
export function parallelConnection(a,b,c,index,count,reverse=false){
 const route=c??{mode:'auto',waypoints:[]};
 if(count<2||!['auto','orthogonal'].includes(route.mode)||route.waypoints.length)return route;
 const d=Math.max(-.42,Math.min(.42,((index-(count-1)/2)/Math.max(1,count-1))*.7))*(reverse?-1:1);
 const ac=center(a),bc=center(b),dx=bc.x-ac.x,dy=bc.y-ac.y,len=Math.hypot(dx,dy)||1,nx=-dy/len,ny=dx/len;
 // Offset on the local outline, not at the far endpoint (which would
 // become negligible for long edges).
 const at=(g,x,y)=>anchorAngle(g,{x:g.x+g.w/2+x*g.w+nx*g.w*d,y:g.y+g.h/2+y*g.h+ny*g.h*d});
 return {...route,start:route.start??at(a,dx/len,dy/len),end:route.end??at(b,-dx/len,-dy/len)};
}

const overlapArea=(a,b)=>Math.max(0,Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x))*Math.max(0,Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y));
function visibleSegment(a,b,v){
 if(!v)return [a,b];let lo=0,hi=1;
 for(const [p,d,min,max] of [[a.x,b.x-a.x,v.x,v.x+v.w],[a.y,b.y-a.y,v.y,v.y+v.h]]){
  if(!d){if(p<min||p>max)return null;continue;}
  const t=(min-p)/d,u=(max-p)/d;lo=Math.max(lo,Math.min(t,u));hi=Math.min(hi,Math.max(t,u));if(lo>hi)return null;
 }
 const at=t=>({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t});return [at(lo),at(hi)];
}
// Place a caption near a usable segment, preferring free space, then the
// smallest overlap. Query only nearby obstacles/previous captions.
export function routeLabelPosition(points,size,{viewport,obstacles=()=>[],extended=false}={}){
 const segments=[];
 for(let i=1;i<points.length;i++){const s=visibleSegment(points[i-1],points[i],viewport);if(s)segments.push({a:s[0],b:s[1],length:Math.hypot(s[1].x-s[0].x,s[1].y-s[0].y),i});}
 if(!segments.length){const p=points[0];return p?{x:p.x+8,y:p.y+8,...size}:null;}
 let best=null;
 for(const s of segments.sort((a,b)=>b.length-a.length||a.i-b.i).slice(0,6)){
  const {a,b,length}=s,nx=length?-(b.y-a.y)/length:0,ny=length?(b.x-a.x)/length:1;
  const offset=Math.abs(nx)*size.w/2+Math.abs(ny)*size.h/2+8;
  for(const t of [.5,.28,.72,.12,.88])for(const side of [-1,1,0,-2,2]){
   const x=a.x+(b.x-a.x)*t+nx*offset*side-size.w/2,y=a.y+(b.y-a.y)*t+ny*offset*side-size.h/2;
   const box={x,y,...size};
   const loss=obstacles(box).reduce((n,o)=>n+overlapArea(box,o),0);
   const outside=viewport?size.w*size.h-overlapArea(box,viewport):0;
   const score=loss*10+outside*20+Math.abs(t-.5)*20+(side===0?14:Math.abs(side)>1?24:0)+Math.min(20,200/(length||1));
   if(!best||score<best.score)best={box,score};
   if(!loss&&!outside&&t===.5&&Math.abs(side)===1)return box;
  }
 }
 // For crowded routes, search nearby free rectangles and tie the label
 // to its actual segment with a short leader instead of covering other ink.
 if(extended&&best&&obstacles(best.box).some(o=>overlapArea(best.box,o)>.01)){
  const inside=b=>!viewport||b.x>=viewport.x&&b.y>=viewport.y&&b.x+b.w<=viewport.x+viewport.w&&b.y+b.h<=viewport.y+viewport.h;
  const clear=b=>inside(b)&&!obstacles(b).some(o=>overlapArea(b,o)>0);
  // Before sending a label off its line, try the exact free intervals
  // between neighbouring cards. Preserve every previously clear placement.
  for(const {a,b,length} of segments.slice(0,6)){
   if(length<2||a.x!==b.x&&a.y!==b.y)continue;
   const horizontal=a.y===b.y,key=horizontal?'x':'y',dim=horizontal?'w':'h';
   const lo=Math.min(a[key],b[key]),hi=lo+length,mid=(lo+hi)/2;
   for(const side of [-1,1]){
    const start={...size,x:horizontal?lo-size.w/2:a.x+(side>0?8:-8-size.w),
     y:horizontal?a.y+(side>0?8:-8-size.h):lo-size.h/2};
    const band={...start,[dim]:length+size[dim]};
    const slots=new Set();
    for(const obstacle of obstacles(band).slice(0,80)){
     slots.add(obstacle[key]-size[dim]-2);
     slots.add(obstacle[key]+obstacle[dim]+2);
    }
    const distance=t=>Math.abs(t+size[dim]/2-mid);
    for(const v of [...slots].sort((u,v)=>distance(u)-distance(v)).slice(0,24)){
     if(distance(v)>length/2)continue;
     const candidate={...start,[key]:v};
     if(clear(candidate))return candidate;
    }
   }
  }
  for(let ring=1;ring<=10;ring++)for(const {a,b,length} of segments.slice(0,5)){
   if(length<2)continue;
   for(const t of [.5,.2,.8,.05,.95,.35,.65]){
    const ax=a.x+(b.x-a.x)*t,ay=a.y+(b.y-a.y)*t;
    for(const [dx,dy] of [[0,1],[0,-1],[1,0],[-1,0],[-1,-1],[1,1],[-1,1],[1,-1]]){
     const x=ax-size.w/2+dx*(size.w/2+ring*22),y=ay-size.h/2+dy*(size.h/2+ring*22);
     const candidate={x,y,...size};
     if(!clear(candidate))continue;
     const tx=Math.max(x,Math.min(x+size.w,ax)),ty=Math.max(y,Math.min(y+size.h,ay));
     const line={x:Math.min(ax,tx)-1,y:Math.min(ay,ty)-1,w:Math.abs(ax-tx)+2,h:Math.abs(ay-ty)+2};
     if(obstacles(line).some(o=>!o.lane&&blocked({x:ax,y:ay},{x:tx,y:ty},o)))continue;
     return {...candidate,leader:{ax,ay,tx,ty}};
    }
   }
  }
  // Narrow remaining slots often lie between the regular samples above.
  // Snap to a nearby object's free side without shifting the connector.
  for(const {a,b,length} of segments.slice(0,4)){
   if(length<5)continue;
   const ax=(a.x+b.x)/2,ay=(a.y+b.y)/2;
   const near=obstacles({x:ax-300,y:ay-220,w:600,h:440}).slice(0,70);
   const xs=new Set([ax-size.w/2]),ys=new Set([ay-size.h/2]);
   for(const o of near){xs.add(o.x-size.w-4);xs.add(o.x+o.w+4);ys.add(o.y-size.h-4);ys.add(o.y+o.h+4);}
   const nearest=(set,m)=>[...set].sort((u,v)=>Math.abs(u-m)-Math.abs(v-m)).slice(0,20);
   const columns=nearest(xs,ax-size.w/2),rows=nearest(ys,ay-size.h/2);
   for(const x of columns)for(const y of rows){
    const candidate={x,y,...size};
    if(!clear(candidate))continue;
    const tx=Math.max(x,Math.min(x+size.w,ax)),ty=Math.max(y,Math.min(y+size.h,ay));
    if(Math.hypot(ax-tx,ay-ty)>250)continue;
    const line={x:Math.min(ax,tx)-1,y:Math.min(ay,ty)-1,w:Math.abs(ax-tx)+2,h:Math.abs(ay-ty)+2};
    if(obstacles(line).some(o=>!o.lane&&blocked({x:ax,y:ay},{x:tx,y:ty},o)))continue;
    return {...candidate,leader:{ax,ay,tx,ty}};
   }
  }
 }
 return best?.box??null;
}

// Computed points are a cache, never manual waypoints. Discard a route as
// soon as an endpoint changes, a card moves across it or the user edits it.
export function layoutStamp(a,b){
 return [a,b].map(g=>[g.x,g.y,g.w,g.h].join(',')).join('|');
}
export function validateLayoutRoute(e){
 const r=e.layoutRoute;
 if(e.kind!=='connector'||!r||typeof r.stamp!=='string'||r.stamp.length>256||
  !Array.isArray(r.points)||r.points.length<2||r.points.length>34||
  r.points.some(p=>!p||!bounded(p.x,-1e7,1e7)||!bounded(p.y,-1e7,1e7)))throw Error('Invalid computed route');
}
export function activeLayoutPath(e,a,b,query){
 const r=e.layoutRoute,c=e.connection;
 if(!r||!a||!b||c?.mode!=='auto'||c.waypoints.length||c.start!=null||c.end!=null||r.stamp!==layoutStamp(a,b))return;
 const p=r.points;
 for(let i=1;i<p.length;i++){
  const u=p[i-1],v=p[i];
  if(!routeClear([u,v],query(Math.min(u.x,v.x)-4,Math.min(u.y,v.y)-4,Math.max(u.x,v.x)+4,Math.max(u.y,v.y)+4,e.from,e.to),4))return;
 }
 return p;
}
// Draw short hops at proper perpendicular crossings only. Touching ends,
// closely spaced crossings and corners stay untouched.
export function bridgePath(points,hops){
 if(!hops)return connectionPath(points);
 let d='M '+points[0].x+' '+points[0].y;
 for(let i=1;i<points.length;i++){
  const a=points[i-1],b=points[i],dir=Math.sign(b.x-a.x);
  let last=a.x;
  for(const x of (hops.get(i)??[]).sort((u,v)=>dir*(u-v))){
   if(Math.abs(x-last)<16||Math.abs(x-b.x)<10)continue;
   d+=' L '+(x-dir*7)+' '+a.y+' Q '+x+' '+(a.y-14)+' '+(x+dir*7)+' '+a.y;
   last=x;
  }
  d+=' L '+b.x+' '+b.y;
 }
 return d;
}
