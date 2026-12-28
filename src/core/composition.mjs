import {buildGraph} from './graph-intelligence.mjs';
import {graphLayoutPins,clusterLayout,radialLayout,layeredLayout,forceLayout} from './graph-layout.mjs';
export const formats={A5:[148,210],A4:[210,297],A3:[297,420],A2:[420,594],A1:[594,841],A0:[841,1189],'16:9':[180,320],'16:10':[200,320],'4:3':[240,320]};
export const modes={keep:'Поточне',auto:'Автоматично',circle:'Коло',ellipse:'Еліпс',star:'Центр і коло',radial:'Кільця',tree:'Ієрархія ↓',side:'Ієрархія →',layered:'За відстанню',cluster:'Спільноти',force:'Органічне',grid:'Сітка',line:'Рядок',column:'Стовпець'};
export function dimensions(f){
 if(!f||!Object.hasOwn(formats,f.paper)||typeof f.landscape!=='boolean'||!Number.isFinite(f.margin)||f.margin<0||f.margin>50)throw Error('Перевірте формат і поля (0–50 мм)');
 const [a,b]=formats[f.paper];return f.landscape?[b,a]:[a,b];
}
export function frameBounds(area,f){
 const [w,h]=dimensions(f),k=Math.max((area.w+48)/(w-2*f.margin),(area.h+48)/(h-2*f.margin));
 return {x:area.x+(area.w-w*k)/2,y:area.y+(area.h-h*k)/2,w:w*k,h:h*k};
}
const center=b=>[b.x+b.w/2,b.y+b.h/2];
function hierarchy(g,ids,gap,side){
 const next=new Map(ids.map(id=>[id,new Set()])),degree=new Map(ids.map(id=>[id,0]));
 for(const {from,to} of g.edges.values())if(next.has(from)&&next.has(to)&&!next.get(from).has(to)){
  next.get(from).add(to);degree.set(to,degree.get(to)+1);
 }
 const pending=new Set(ids),out=new Map(),rows=[];
 let ready=ids.filter(id=>!degree.get(id));
 while(pending.size){
  // Break cycles deterministically without sorting the whole remainder per row.
  if(!ready.length){
   let seed=pending.values().next().value;
   if(ids.length<=500)for(const id of pending)if(degree.get(id)<degree.get(seed))seed=id;
   ready=[seed];
  }
  const row=ready;ready=[];
  for(const id of row){
   pending.delete(id);
   for(const child of next.get(id))if(pending.has(child)){
    degree.set(child,degree.get(child)-1);
    if(!degree.get(child))ready.push(child);
   }
  }
  rows.push(row);
 }
 const size=id=>g.nodes.get(id).geometry,u=side?'h':'w',v=side?'w':'h';
 let y=0;
 for(const row of rows){
  const avg=id=>{const near=[...g.adjacency.get(id)].filter(k=>out.has(k));return near.reduce((sum,k)=>sum+out.get(k)[side?'y':'x']+size(k)[u]/2,0)/(near.length||1)};
  const ranks=new Map(row.map(id=>[id,avg(id)]));row.sort((a,b)=>ranks.get(a)-ranks.get(b));
  const height=Math.max(...row.map(id=>size(id)[v]));
  let x=-(row.reduce((s,id)=>s+size(id)[u]+gap,0)-gap)/2;
  for(const id of row){const b=size(id),dy=y+(height-b[v])/2;out.set(id,side?{x:dy,y:x}:{x,y:dy});x+=b[u]+gap;}
  y+=height+gap*1.7;
 }
 return out;
}
// Preserve logical neighborhoods while reducing straight-line crossings.
function neighborhoodOrder(g,items,root){
 const left=new Set(items),out=[];
 const seeds=[root,...items.slice().sort((a,b)=>g.adjacency.get(b).size-g.adjacency.get(a).size)];
 for(const seed of seeds){
  const stack=[seed];
  while(stack.length){
   const id=stack.pop();
   if(!left.delete(id))continue;
   out.push(id);
   for(const other of g.adjacency.get(id))if(left.has(other))stack.push(other);
  }
 }
 return out;
}
function translateLayout(rects,fixed,gap,ratio){
 const bounds=rs=>({l:Math.min(...rs.map(b=>b.x)),r:Math.max(...rs.map(b=>b.x+b.w)),t:Math.min(...rs.map(b=>b.y)),b:Math.max(...rs.map(b=>b.y+b.h))});
 const m=bounds(rects);
 if(!fixed.length)return [-m.l,-m.t];
 const f=bounds(fixed),cx=(f.l+f.r-m.l-m.r)/2,cy=(f.t+f.b-m.t-m.b)/2;
 const choices=[[f.r+gap-m.l,cy],[f.l-gap-m.r,cy],[cx,f.b+gap-m.t],[cx,f.t-gap-m.b]];
 const score=([x,y])=>Math.max((Math.max(f.r,m.r+x)-Math.min(f.l,m.l+x))/ratio,Math.max(f.b,m.b+y)-Math.min(f.t,m.t+y));
 if(rects.length*fixed.length<=250000&&rects.every(r=>fixed.every(b=>r.x+cx+r.w+gap<=b.x||r.x+cx>=b.x+b.w+gap||r.y+cy+r.h+gap<=b.y||r.y+cy>=b.y+b.h+gap)))choices.unshift([cx,cy]);
 return choices.sort((a,b)=>score(a)-score(b))[0];
}
export function arrangeGraph(sheet,{mode,root,ratio=1,gap=48,ids,angle=0}){
 const g=buildGraph(sheet,{includeCollapsed:true}),pins=graphLayoutPins(sheet,g);
 if(g.nodes.size>10000)throw Error('Компонування доступне до 10 000 видимих карток');
 if(!Number.isFinite(ratio)||ratio<=0||!Number.isFinite(gap)||gap<0||!Number.isFinite(angle))throw Error('Перевірте пропорції та відступи');
 for(const [id,e] of g.nodes)if(e.pinned||(ids&&!ids.has(id)))pins.add(id);
 const moving=[...g.nodes.keys()].filter(id=>!pins.has(id)),n=moving.length;
 if(!n)throw Error('Немає вільних карток. Перевірте групи, закріплення й ручні маршрути.');
 if(!moving.includes(root))root=moving.reduce((a,b)=>g.adjacency.get(a).size>=g.adjacency.get(b).size?a:b);
 const box=id=>g.nodes.get(id).geometry,W=Math.max(...moving.map(id=>box(id).w))+gap,H=Math.max(...moving.map(id=>box(id).h))+gap;
 const fixed=[...pins].map(box);
 for(const e of sheet.elements)if(['visual','rasterImage','component'].includes(e.kind)&&e.geometry?.w)fixed.push(e.geometry);
 const edges=[...g.edges.values()],sampled=edges.length>600;
 const sample=sampled?Array.from({length:360},(_,i)=>edges[Math.floor((i+.5)*edges.length/360)]):edges;
 function solve(type,order=moving){
  let p=new Map();
  const place=(id,x,y)=>p.set(id,{x:x-box(id).w/2,y:y-box(id).h/2});
  if(['circle','ellipse','star'].includes(type)){
   const ring=order.filter(id=>type!=='star'||id!==root),m=ring.length;
   if(type==='star')place(root,0,0);
   const points=ring.map((id,i)=>{const t=i*2*Math.PI/m-Math.PI/2+angle*Math.PI/180;return [id,Math.cos(t)*(type==='circle'?1:ratio),Math.sin(t)]});
   let radius=0;
   const all=type==='star'?[...points,[root,0,0]]:points;
   // The shortest chord bounds every pair. Account for the ellipse's minor axis
   // and the optional central node without comparing all pairs.
   if(m>500){
    const chord=2*Math.sin(Math.PI/m);
    radius=Math.hypot(W,H)/(Math.min(1,type==='circle'?1:ratio)*chord);
   }else for(let i=0;i<all.length;i++)for(let j=0;j<i;j++){
    const [a,x,y]=all[i],[b,u,v]=all[j];
    radius=Math.max(radius,Math.min(((box(a).w+box(b).w)/2+gap)/Math.abs(x-u),((box(a).h+box(b).h)/2+gap)/Math.abs(y-v)));
   }
   for(const [id,x,y] of points)place(id,x*radius,y*radius);
  }else if(['tree','side'].includes(type))p=hierarchy(g,moving,gap,type==='side');
  else if(['grid','line','column'].includes(type)){
   const cols=type==='column'?1:type==='line'?n:Math.max(1,Math.round(Math.sqrt(n*ratio*H/W)));
   order.forEach((id,i)=>place(id,(i%cols-(Math.min(cols,n-Math.floor(i/cols)*cols)-1)/2)*W,Math.floor(i/cols)*H));
  }else{
   const fn={layered:layeredLayout,cluster:clusterLayout,radial:radialLayout,force:forceLayout}[type];
   p=fn(g,{pinned:pins,root,gap,levelGap:gap*2,...(type==='force'&&g.nodes.size>500?{iterations:24}:{})}).positions;
  }
  const rects=moving.map(id=>({...box(id),...p.get(id)}));
  const [dx,dy]=translateLayout(rects,fixed,gap,ratio);
  for(const b of rects){b.x+=dx;b.y+=dy;}
  const boxes=new Map([...pins].map(id=>[id,box(id)]));
  moving.forEach((id,i)=>boxes.set(id,rects[i]));
  const all=[...rects,...fixed],w=Math.max(...all.map(b=>b.x+b.w))-Math.min(...all.map(b=>b.x)),h=Math.max(...all.map(b=>b.y+b.h))-Math.min(...all.map(b=>b.y));
  const segments=sample.map(e=>[center(boxes.get(e.from)),center(boxes.get(e.to))]);
  const orient=([x,y],[u,v],[a,b])=>(u-x)*(b-y)-(v-y)*(a-x);
  let crossings=0;
  for(let i=0;i<segments.length;i++)for(let j=0;j<i;j++){
   const [a,b]=segments[i],[c,d]=segments[j];
   if(orient(a,b,c)*orient(a,b,d)<0&&orient(c,d,a)*orient(c,d,b)<0)crossings++;
  }
  const avgLength=segments.reduce((t,[[x,y],[a,b]])=>t+Math.hypot(x-a,y-b),0)/Math.max(1,segments.length);
  const score=Math.max(w/ratio,h)*(1+Math.log1p(crossings/Math.max(1,segments.length)))+.25*avgLength;
  return {type,boxes,score,crossings};
 }
 const order=neighborhoodOrder(g,moving,root);
 const variants=mode==='auto'?['tree','side','grid','ellipse','star','layered']:[mode];
 // Keep only the best candidate alive across the automatic search.
 let best;
 function consider(type,ids){
  const option=solve(type,ids);
  if(!best||option.score<best.score)best=option;
 }
 for(const type of variants)consider(type);
 if(n>3&&moving.some((id,i)=>id!==order[i])){
  for(const type of variants)if(['grid','circle','star','ellipse'].includes(type))consider(type,order);
 }

 return {type:best.type,crossings:best.crossings,sampleSize:sampled?sample.length:null,elements:sheet.elements.map(e=>best.boxes.has(e.id)&&!pins.has(e.id)?{...e,geometry:best.boxes.get(e.id)}:e)};
}
