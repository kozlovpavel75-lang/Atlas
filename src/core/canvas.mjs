// Renderer-independent 2D geometry; no DOM, Node API or external dependencies.
const finite = n => typeof n==='number' && Number.isFinite(n);
const point = p => { if(!p||!finite(p.x)||!finite(p.y))throw new Error('Invalid point');return p; };
const rect = r => { point(r);if(!finite(r.w)||!finite(r.h)||r.w<=0||r.h<=0)throw new Error('Invalid rectangle');return r; };
const view = v => {point(v);if(!finite(v.zoom)||v.zoom<=0)throw new Error('Invalid zoom');return v;};
export const worldToScreen = (p,v) => {point(p);view(v);return {x:p.x*v.zoom+v.x,y:p.y*v.zoom+v.y};};
export const screenToWorld = (p,v) => {point(p);view(v);return {x:(p.x-v.x)/v.zoom,y:(p.y-v.y)/v.zoom};};
export function zoomAt(v,cursor,factor,{min=.05,max=16}={}){
  const p=screenToWorld(cursor,v);if(!finite(factor)||factor<=0||!finite(min)||!finite(max)||min<=0||max<min)throw new Error('Invalid zoom range');
  const zoom=Math.max(min,Math.min(max,v.zoom*factor));return {x:cursor.x-p.x*zoom,y:cursor.y-p.y*zoom,zoom};
}
export function snapPoint(p,step){point(p);if(!finite(step)||step<=0)throw new Error('Invalid grid');return {x:Math.round(p.x/step)*step,y:Math.round(p.y/step)*step};}
export function boundsOf(items){if(!items.length)return null;let x=Infinity,y=Infinity,r=-Infinity,b=-Infinity;for(const item of items){const g=rect(item);x=Math.min(x,g.x);y=Math.min(y,g.y);r=Math.max(r,g.x+g.w);b=Math.max(b,g.y+g.h);}return {x,y,w:r-x,h:b-y};}
// Overview uses the bounds of every visible object, even when painting a
// bounded sample. Sampling the first N cards produced misleading navigation.
export function overviewSample(items,limit=800){
 if(!Number.isInteger(limit)||limit<2||!Array.isArray(items))throw Error('Invalid overview limit');
 const bounds=boundsOf(items.map(item=>item.g));
 const sample=items.length<=limit?items: Array.from({length:limit},(_,i)=>items[Math.floor(i*(items.length-1)/(limit-1))]);
 return {bounds,sample};
}
export function fitView(bounds,width,height,padding=32){rect(bounds);if(!finite(width)||!finite(height)||!finite(padding)||padding<0||width<=2*padding||height<=2*padding)throw new Error('Invalid viewport');const zoom=Math.min((width-2*padding)/bounds.w,(height-2*padding)/bounds.h,16);return {zoom,x:(width-bounds.w*zoom)/2-bounds.x*zoom,y:(height-bounds.h*zoom)/2-bounds.y*zoom};}
// Shared shape catalogue. Normalized outlines keep attachment geometry and SVG in agreement.
export const SHAPE_NAMES=Object.freeze({rect:'Прямокутник',round:'Картка',ellipse:'Еліпс',circle:'Коло',diamond:'Ромб',triangle:'Трикутник',hexagon:'Шестикутник',octagon:'Восьмикутник',parallelogram:'Паралелограм',trapezoid:'Трапеція',document:'Документ',database:'База даних',cloud:'Хмара',star:'Зірка',shield:'Щит',pin:'Мітка',person:'Особа',text:'Текст'});
const regular=(count,offset=-Math.PI/2,inner=1)=>Array.from({length:count},(_,i)=>{const a=offset+i*Math.PI*2/count,r=i%2?inner:1;return [.5+.5*r*Math.cos(a),.5+.5*r*Math.sin(a)];});
const poly={
 diamond:[[.5,0],[1,.5],[.5,1],[0,.5]],triangle:[[.5,0],[1,1],[0,1]],
 hexagon:[[.25,0],[.75,0],[1,.5],[.75,1],[.25,1],[0,.5]],
 octagon:[[.28,0],[.72,0],[1,.28],[1,.72],[.72,1],[.28,1],[0,.72],[0,.28]],
 parallelogram:[[.2,0],[1,0],[.8,1],[0,1]],trapezoid:[[.2,0],[.8,0],[1,1],[0,1]],
 document:[[0,0],[1,0],[1,.85],[.8,.94],[.55,.98],[.25,.88],[0,.96]],
 database:[[0,.17],[.07,.07],[.25,.015],[.5,0],[.75,.015],[.93,.07],[1,.17],[1,.83],[.93,.93],[.75,.985],[.5,1],[.25,.985],[.07,.93],[0,.83]],
 cloud:[[.02,.48],[.08,.31],[.22,.27],[.29,.1],[.45,.02],[.59,.08],[.7,.2],[.84,.19],[.96,.32],[1,.5],[.94,.68],[.85,.75],[.79,.9],[.61,.98],[.44,.91],[.29,.96],[.13,.83],[.04,.67]],
 star:regular(10,-Math.PI/2,.47),shield:[[0,0],[1,0],[.95,.56],[.8,.78],[.5,1],[.2,.78],[.05,.56]],
 pin:[[.5,1],[.13,.52],[.06,.35],[.13,.15],[.29,.035],[.5,0],[.71,.035],[.87,.15],[.94,.35],[.87,.52]],
 person:[[.09,1],[.09,.13],[.18,0],[.82,0],[.91,.13],[.91,1]],
};
export function shapePolygon(g,kind){
 if(kind==='round'){const r=Math.min(20,g.w/2,g.h/2);return [[g.x+g.w-r,g.y+r,-Math.PI/2],[g.x+g.w-r,g.y+g.h-r,0],[g.x+r,g.y+g.h-r,Math.PI/2],[g.x+r,g.y+r,Math.PI]].flatMap(([x,y,a])=>Array.from({length:9},(_,i)=>({x:x+r*Math.cos(a+i*Math.PI/16),y:y+r*Math.sin(a+i*Math.PI/16)})));}
 const points=Object.hasOwn(poly,kind)?poly[kind]:null;return points?.map(([x,y])=>({x:g.x+x*g.w,y:g.y+y*g.h}))??null;
}
export function shapeContains(g,kind,p){
 rect(g);point(p);const x=Math.abs((p.x-g.x-g.w/2)/(g.w/2)),y=Math.abs((p.y-g.y-g.h/2)/(g.h/2));
 if(kind==='ellipse'||kind==='circle')return x*x+y*y<=1;
 if(kind==='diamond')return x+y<=1;
 const polygon=shapePolygon(g,kind);if(!polygon)return x<=1&&y<=1;
 let inside=false;for(let i=0,j=polygon.length-1;i<polygon.length;j=i++){const a=polygon[i],b=polygon[j];const dx=b.x-a.x,dy=b.y-a.y,px=p.x-a.x,py=p.y-a.y;if(dx*dx+dy*dy>1e-16&&Math.abs(dx*py-dy*px)<=1e-8*Math.max(1,Math.hypot(dx,dy))&&px*dx+py*dy>=-1e-8&&px*dx+py*dy<=dx*dx+dy*dy+1e-8)return true;if((a.y>p.y)!==(b.y>p.y)&&p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x)inside=!inside;}return inside;
}
export function perimeter(g,kind,toward){
 rect(g);point(toward);const cx=g.x+g.w/2,cy=g.y+g.h/2;let dx=toward.x-cx,dy=toward.y-cy;if(dx===0&&dy===0)dx=1;
 const nx=Math.abs(dx)/(g.w/2),ny=Math.abs(dy)/(g.h/2);
 if(kind==='ellipse'||kind==='circle'){const scale=Math.hypot(nx,ny);return {x:cx+dx/scale,y:cy+dy/scale};}
 const polygon=shapePolygon(g,kind);if(polygon){let t=Infinity;for(let i=0;i<polygon.length;i++){const a=polygon[i],b=polygon[(i+1)%polygon.length],ex=b.x-a.x,ey=b.y-a.y,ax=a.x-cx,ay=a.y-cy,det=dx*ey-dy*ex;if(Math.abs(det)<1e-10)continue;const u=(ax*ey-ay*ex)/det,v=(ax*dy-ay*dx)/det;if(u>=0&&v>=-1e-9&&v<=1+1e-9)t=Math.min(t,u);}if(Number.isFinite(t))return {x:cx+dx*t,y:cy+dy*t};}
 const scale=Math.max(nx,ny),x=cx+dx/scale,y=cy+dy/scale;
 // The renderer uses a radius of at most 20 for rounded rectangles.
 // Intersect the actual corner arc rather than the empty bounding-box corner.
 if(kind==='round'){
  const r=Math.min(20,g.w/2,g.h/2),ux=Math.abs(x-cx),uy=Math.abs(y-cy),qx=g.w/2-r,qy=g.h/2-r;
  if(ux>qx&&uy>qy){
   const vx=Math.abs(dx),vy=Math.abs(dy),aa=vx*vx+vy*vy,bb=vx*qx+vy*qy,cc=qx*qx+qy*qy-r*r;
   const t=(bb+Math.sqrt(Math.max(0,bb*bb-aa*cc)))/aa;
   return {x:cx+dx*t,y:cy+dy*t};
  }
 }
 return {x,y};
}
export const shapeTextFraction=k=>['diamond','triangle','star','pin'].includes(k)?.50:['ellipse','circle','shield','cloud','hexagon','octagon','trapezoid','parallelogram'].includes(k)?.7:1;
const visible = (s,layers) => {const l=layers.get(s.layerId);return l?.visible&&l.opacity>0&&s.style?.opacity!==0;};
function shapes(sheet){const layers=new Map(sheet.layers.map(l=>[l.id,l]));return sheet.elements.filter(e=>e.kind==='shape'&&visible(e,layers)).map(e=>({e,l:layers.get(e.layerId)}));}
export function hitShape(sheet,p,{editableOnly=false}={}){const order=new Map(sheet.layers.map((l,i)=>[l.id,i]));const items=shapes(sheet).sort((a,b)=>order.get(a.e.layerId)-order.get(b.e.layerId));for(let i=items.length-1;i>=0;i--){const {e,l}=items[i];if((!editableOnly||!l.locked)&&shapeContains(e.geometry,e.shape??e.legacy?.kind,p))return e.id;}return null;}
export function marquee(sheet,a,b,{contained=true,editableOnly=false}={}){point(a);point(b);const x=Math.min(a.x,b.x),y=Math.min(a.y,b.y),r=Math.max(a.x,b.x),t=Math.max(a.y,b.y);return shapes(sheet).filter(({e,l})=>{if(editableOnly&&l.locked)return false;const g=rect(e.geometry);return contained?g.x>=x&&g.y>=y&&g.x+g.w<=r&&g.y+g.h<=t:g.x<=r&&g.y<=t&&g.x+g.w>=x&&g.y+g.h>=y;}).map(({e})=>e.id);}
// Axis-aligned routing on a bounded visibility grid. Only visible non-endpoint
// obstacles are supplied by the caller. A failed route is explicit, never a fake success.
function clear(a,b,boxes){if(a.x!==b.x&&a.y!==b.y)return false;return !boxes.some(o=>a.x===b.x?a.x>o.x&&a.x<o.x+o.w&&Math.max(a.y,b.y)>o.y&&Math.min(a.y,b.y)<o.y+o.h:a.y>o.y&&a.y<o.y+o.h&&Math.max(a.x,b.x)>o.x&&Math.min(a.x,b.x)<o.x+o.w);}
const inside=(p,o)=>p.x>o.x&&p.x<o.x+o.w&&p.y>o.y&&p.y<o.y+o.h;
function compact(points){const out=[];for(const p of points){const b=out.at(-1),a=out.at(-2);if(b&&p.x===b.x&&p.y===b.y)continue;if(a&&((a.x===b.x&&b.x===p.x)||(a.y===b.y&&b.y===p.y)))out.pop();out.push(p);}return out;}
export function routeOrthogonal(start,end,obstacles=[],{clearance=12,maxObstacles=24}={}){
  point(start);point(end);if(!finite(clearance)||clearance<0||!Number.isInteger(maxObstacles)||maxObstacles<0||maxObstacles>40)throw new Error('Invalid routing budget');
  if(obstacles.length>maxObstacles)return {ok:false,reason:'routing-budget',points:[]};
  const boxes=obstacles.map(o=>{rect(o);return {x:o.x-clearance,y:o.y-clearance,w:o.w+2*clearance,h:o.h+2*clearance};});
  if(boxes.some(o=>inside(start,o)||inside(end,o)))return {ok:false,reason:'blocked-endpoint',points:[]};
  const xs=[...new Set([start.x,end.x,...boxes.flatMap(o=>[o.x,o.x+o.w])])].sort((a,b)=>a-b),ys=[...new Set([start.y,end.y,...boxes.flatMap(o=>[o.y,o.y+o.h])])].sort((a,b)=>a-b);
  const w=xs.length,n=w*ys.length,at=(x,y)=>y*w+x,pos=i=>({x:xs[i%w],y:ys[Math.floor(i/w)]});
  const valid=Array.from({length:n},(_,i)=>!boxes.some(o=>inside(pos(i),o))),a=at(xs.indexOf(start.x),ys.indexOf(start.y)),b=at(xs.indexOf(end.x),ys.indexOf(end.y));
  // Dijkstra over adjacent grid intersections. Bounded by maxObstacles.
  const dist=new Float64Array(n).fill(Infinity),prev=new Int32Array(n).fill(-1),seen=new Uint8Array(n);dist[a]=0;
  for(let k=0;k<n;k++){let u=-1,best=Infinity;for(let i=0;i<n;i++)if(!seen[i]&&dist[i]<best){u=i;best=dist[i];}if(u<0||u===b)break;seen[u]=1;const x=u%w,y=Math.floor(u/w),p=pos(u);for(const [nx,ny] of [[x-1,y],[x+1,y],[x,y-1],[x,y+1]]){if(nx<0||nx>=w||ny<0||ny>=ys.length)continue;const v=at(nx,ny),q=pos(v);if(!valid[v]||seen[v]||!clear(p,q,boxes))continue;const cost=best+Math.abs(p.x-q.x)+Math.abs(p.y-q.y);if(cost<dist[v]){dist[v]=cost;prev[v]=u;}}}
  if(!Number.isFinite(dist[b]))return {ok:false,reason:'no-route',points:[]};const points=[];for(let i=b;i!==-1;i=prev[i])points.push(pos(i));return {ok:true,points:compact(points.reverse()),length:dist[b]};
}

