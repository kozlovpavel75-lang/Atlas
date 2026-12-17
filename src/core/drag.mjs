import { boundsOf } from './canvas.mjs';
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
const axes=['x','y'];
const size={x:'w',y:'h'};
const anchors=(g,a)=>[g[a],g[a]+g[size[a]]/2,g[a]+g[size[a]]];
// Compute one shared delta: selected objects never drift apart. Guides take
// precedence over the grid on each axis; all tolerances are in screen pixels.
export function dragGeometry(moving, stationary, delta, {zoom=1,grid=0,guides=true,tolerance=6,limit=100000,deltaLimits=[]}={}){
  if(!moving.length||![delta.x,delta.y,zoom,grid,tolerance,limit].every(Number.isFinite)||zoom<=0||grid<0||tolerance<0||limit<=0)throw new Error('Invalid drag');
  const box=boundsOf(moving), result={x:delta.x,y:delta.y}, lines=[];
  for(const a of axes){
    const suffix=a==='x'?'X':'Y';let low=deltaLimits.length?-limit:-Infinity,high=deltaLimits.length?limit:Infinity;
    if(deltaLimits.length){for(const g of deltaLimits){low=Math.max(low,g['min'+suffix]);high=Math.min(high,g['max'+suffix]);}}
    else for(const g of moving){low=Math.max(low,-limit-g[a]);high=Math.min(high,limit-g[a]);}
    if(!Number.isFinite(low)||!Number.isFinite(high)||low>high)throw new Error('Selection exceeds drag bounds');
    const raw=clamp(delta[a],low,high);let best=null;
    if(guides)for(const other of stationary){for(const source of anchors(box,a)){for(const target of anchors(other,a)){
      const correction=target-source-raw, value=raw+correction;
      if(Math.abs(correction)<=tolerance/zoom&&value>=low&&value<=high&&(!best||Math.abs(correction)<Math.abs(best.correction)))best={correction,value,target};
    }}}
    if(best){result[a]=best.value;lines.push({axis:a,position:best.target});}
    else result[a]=clamp(grid?Math.round((box[a]+raw)/grid)*grid-box[a]:raw,low,high);
  }
  return {delta:result,guides:lines};
}
// Left-to-right requires full containment; right-to-left selects intersections.
export function selectRectangle(items,start,end){
  if(![start.x,start.y,end.x,end.y].every(Number.isFinite))throw new Error('Invalid selection rectangle');
  const x=Math.min(start.x,end.x),y=Math.min(start.y,end.y),r=Math.max(start.x,end.x),b=Math.max(start.y,end.y),contained=end.x>=start.x;
  return items.filter(g=>contained?g.x>=x&&g.y>=y&&g.x+g.w<=r&&g.y+g.h<=b:g.x<=r&&g.y<=b&&g.x+g.w>=x&&g.y+g.h>=y).map(g=>g.id);
}

