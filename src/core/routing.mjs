import { routeOrthogonal } from './canvas.mjs';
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
