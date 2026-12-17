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
// Prefer simple paths to avoid running a graph search for every visible edge.
export function routeForEditor(start,end,obstacles,{clearance=8,maxObstacles=8}={}){
  const boxes=obstacles.map(o=>({x:o.x-clearance,y:o.y-clearance,w:o.w+clearance*2,h:o.h+clearance*2}));
  const inside=(p,o)=>p.x>o.x&&p.x<o.x+o.w&&p.y>o.y&&p.y<o.y+o.h;
  if(boxes.some(o=>inside(start,o)||inside(end,o)))return {ok:false,reason:'blocked-endpoint',points:[]};
  const clear=(a,b)=>!boxes.some(o=>a.x===b.x?a.x>o.x&&a.x<o.x+o.w&&Math.max(a.y,b.y)>o.y&&Math.min(a.y,b.y)<o.y+o.h:a.y>o.y&&a.y<o.y+o.h&&Math.max(a.x,b.x)>o.x&&Math.min(a.x,b.x)<o.x+o.w);
  for(const middle of [{x:end.x,y:start.y},{x:start.x,y:end.y}])if(clear(start,middle)&&clear(middle,end)){
    const points=[start,middle,end].filter((p,i,a)=>i===0||p.x!==a[i-1].x||p.y!==a[i-1].y);
    return {ok:true,points,length:Math.abs(start.x-end.x)+Math.abs(start.y-end.y)};
  }
  return routeOrthogonal(start,end,obstacles,{clearance,maxObstacles});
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
 // Legacy automatic route is unchanged unless a user has chosen a custom anchor.
 if(mode==='auto'&&c.start===undefined&&c.end===undefined&&!stops.length){const r=obstacles?routeForEditor(start,end,obstacles):{ok:false};return {ok:r.ok,points:r.ok?r.points:[start,end],start,end};}
 const first=lead(a,start),last=lead(b,end),chain=[first,...stops,last],points=[start,first];let ok=true;
 const blockers=obstacles?[...obstacles,a,b]:null;
 for(let i=1;i<chain.length;i++){const x=chain[i-1],y=chain[i];const r=blockers?routeForEditor(x,y,blockers):{ok:false};if(r.ok)points.push(...r.points.slice(1));else{ok=false;points.push({x:y.x,y:x.y},y);}}
 return {ok,points:simplify([...points,end]),start,end};
}
export function connectionPath(points,curved=false){
 if(!points.length)return '';
 const fmt=p=>p.x+' '+p.y;
 if(!curved||points.length<3)return points.map((p,i)=>(i?'L ':'M ')+fmt(p)).join(' ');
 let d='M '+fmt(points[0]);
 for(let i=1;i<points.length-1;i++){const p=points[i],a=points[i-1],b=points[i+1],da=Math.hypot(a.x-p.x,a.y-p.y),db=Math.hypot(b.x-p.x,b.y-p.y);if(!da||!db)continue;const r=Math.min(28,da/3,db/3),u={x:p.x+(a.x-p.x)*r/da,y:p.y+(a.y-p.y)*r/da},v={x:p.x+(b.x-p.x)*r/db,y:p.y+(b.y-p.y)*r/db};d+=' L '+fmt(u)+' Q '+fmt(p)+' '+fmt(v);}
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
