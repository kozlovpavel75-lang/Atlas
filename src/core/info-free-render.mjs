import {boundedText} from './text-fit.mjs';
import {kpiValue,causeGroups,flowStages} from './info-free.mjs';
const esc=v=>String(v).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g,'�').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
const palette=['#246b87','#bc8846','#71659e','#44836e','#b65d70','#6e8296'];
const aggregateLabel={sum:'Сума',mean:'Середнє',percent:'Частка'};
const num=n=>Number(n.toPrecision(5)).toString();
const fit=(s,width,size)=>boundedText(String(s),Math.max(1,width),v=>Array.from(v).length*size*.61,1);
const small=(v,w,h)=>w<120||h<(['bar','line'].includes(v.type)?120:85);
const capacity=(type,h)=>Math.max(0,Math.floor((h-(type==='table'?46:48)-18)/(type==='table'?22:18)));
const pieLayout=(w,h)=>{const radius=Math.max(1,Math.min(w*.24,(h-64)/2)),cx=radius+14,cy=(h+40)/2;return {radius,cx,cy,legendWidth:w-cx-radius-34,legendCapacity:w-cx-radius-34>=60?capacity('pie',h):0};};
const sliceColor=i=>palette[i]??`hsl(${Math.round((i*137.508)%360)} 43% 44%)`;
const axisLayout=(rows,w)=>{const min=Math.min(0,...rows.map(r=>r.value)),max=Math.max(0,...rows.map(r=>r.value))||(min===0?1:0),span=max-min,ticks=Array.from({length:5},(_,j)=>num(min+span*j/4));const left=Math.min(w*.45,Math.max(44,...ticks.map(t=>t.length*6.2+10)));return {min,max,span,left,step:(w-left-12)/rows.length,ticks};};


function analyticalDiagram(v,w,h,t){
 const short=(s,width)=>fit(s,width,11).lines[0]??'';
 let out='';
 if(v.type==='ishikawa'){
  const groups=causeGroups(v.rows),mid=44+(h-44)/2,step=(w-36)/Math.ceil(groups.length/2);
  const depth=Math.max(...groups.map(g=>g.causes.length));
  if(step<42||mid-44<32+depth*17)return t(12,65,'Збільште блок',12);
  out+='<path d="M12 '+mid+' H'+(w-12)+' l-10 -6 v12 l10 -6" fill="'+v.color+'" stroke="'+v.color+'" stroke-width="2"/>';
  groups.forEach(({name,causes},i)=>{
   const x=14+Math.floor(i/2)*step,sign=i%2?-1:1,y=sign>0?64:h-14;
   const start=y+sign*10,dx=step*.3,c=sliceColor(i);
   out+='<g><title>'+esc(name)+'</title><path d="M'+(x+step*.6)+' '+start+' l'+dx+' '+(mid-start)+'" stroke="'+c+'" stroke-width="2"/>';
   out+=t(x,y,short(name,step-6),11,'#1c344b',650);
   causes.forEach((label,j)=>{
    const f=(j+1)/(causes.length+1),yy=start+(mid-start)*f,xx=x+step*.6+dx*f;
    out+='<g><title>'+esc(label)+'</title><path d="M'+(xx-12)+' '+yy+' h12" stroke="'+c+'"/>'+t(x,yy+4,short(label,xx-x-16),11)+'</g>';
   });
   out+='</g>';
  });
  return out;
 }
 const columns=[],links=[];
 for(const {label,value} of v.rows){
  let prev;
  for(const [i,name] of flowStages(label).entries()){
   const col=columns[i]??=new Map();
   if(!col.has(name))col.set(name,{name,sum:0});
   const node=col.get(name);
   node.sum+=value;
   if(prev)links.push({a:prev,b:node,value});
   prev=node;
  }
 }
 const total=v.rows.reduce((s,r)=>s+r.value,0);
 const count=Math.max(...columns.map(m=>m.size)),gap=18,k=(h-74-gap*(count-1))/total;
 const stride=w/columns.length;
 if(k<=0||stride<48)return t(12,65,'Збільште блок',12);
 columns.forEach((col,i)=>{
  let y=56+(count-col.size)*gap/2;
  for(const n of col.values()){
   n.x=(i+.5)*stride;n.y=n.input=n.output=y;y+=n.sum*k+gap;
  }
 });
 for(const [i,{a,b,value}] of links.entries()){
  const dy=value*k,u=a.output+dy/2,z=b.input+dy/2,m=(a.x+b.x)/2;
  out+='<path d="M'+a.x+' '+u+' C'+m+' '+u+' '+m+' '+z+' '+b.x+' '+z+'" fill="none" stroke="'+sliceColor(i)+'" stroke-opacity=".48" stroke-width="'+dy+'"><title>'+esc(a.name+' → '+b.name+' · '+num(value))+'</title></path>';
  a.output+=dy;b.input+=dy;
 }
 columns.forEach((col,i)=>{
  for(const n of col.values()){
   const y=n.y+n.sum*k/2,last=i===columns.length-1,x=n.x+(last?10:-10);
   const label=n.name+' · '+num(n.sum),width=stride*.5-14;
   out+='<g><title>'+esc(label)+'</title><rect x="'+(n.x-4)+'" y="'+n.y+'" width="8" height="'+n.sum*k+'" rx="1" fill="'+v.color+'"/>';
   out+='<g stroke="#fff" stroke-width="3" paint-order="stroke">'+t(x,y+4,short(label,width),11,'#183648',600,last?'start':'end')+'</g></g>';
  }
 });
 return out;
}
export function renderVisual(e,editor,selected,clipId){const {x,y,w,h}=e.geometry,v=e.visual;const t=(a,b,s,size=13,fill='#20384b',weight=400,anchor='start')=>`<text x="${a}" y="${b}" font-family="Segoe UI, Arial, sans-serif" font-size="${size}" fill="${fill}" font-weight="${weight}" text-anchor="${anchor}">${esc(s)}</text>`;const rect=(a,b,c,d,f)=>`<rect x="${a}" y="${b}" width="${c}" height="${d}" fill="${f}"/>`;let out='';
  if(['polyline','polygon','bezier'].includes(v.type)){const p=v.points.map(([a,b])=>[a*w,b*h]);let d='M '+p[0].join(' ');if(v.type==='bezier')for(let i=1;i<p.length;i+=3)d+=' C '+p.slice(i,i+3).map(q=>q.join(' ')).join(' ');else d+=' '+p.slice(1).map(q=>'L '+q.join(' ')).join(' ')+(v.type==='polygon'?' Z':'');out+=`<path d="${d}" fill="${v.type==='polygon'?v.fill:'none'}" stroke="${v.color}" stroke-width="3"/>`;if(editor&&v.type!=='polygon')out+=`<path d="${d}" fill="none" stroke="transparent" stroke-width="14" pointer-events="stroke" vector-effect="non-scaling-stroke"/>`;}
  else{out+=`<rect x=".5" y=".5" width="${w-1}" height="${h-1}" rx="10" fill="#ffffff" stroke="#cdd9e1"/><path d="M 13 1 H ${Math.min(w-13,75)}" stroke="${v.color}" stroke-width="3" stroke-linecap="round"/>`+t(16,23,fit(e.label,w-32,16).lines[0],16,'#172d3f',650)+t(16,40,fit(v.unit,w-32,11).lines[0],11,'#627687');const rows=v.rows;
    if(small(v,w,h)){out+=t(12,Math.min(h-8,58),fit('Збільште блок',w-24,11).lines[0],11,'#627687');}
    else if(['sankey','ishikawa'].includes(v.type))out+=analyticalDiagram(v,w,h,t);
    else if(v.type==='kpi'){const value=num(kpiValue(v))+(v.aggregate==='percent'?'%':' '+v.unit),size=Math.max(8,Math.min(52,h*.27,(w-24)/Math.max(1,Array.from(value).length)*1.5));out+=t(12,Math.min(h-23,Math.max(55,h*.64)),fit(value,w-24,size).lines[0],size,v.color,700)+t(12,h-8,fit(aggregateLabel[v.aggregate]+(v.aggregate==='percent'?' · ціле: '+num(v.denominator):''),w-24,11).lines[0],11);}
    else if(v.type==='pie'||v.type==='donut'){const total=rows.reduce((n,r)=>n+r.value,0),{radius,cx,cy,legendWidth,legendCapacity}=pieLayout(w,h);let angle=-Math.PI/2;for(const [i,r] of rows.entries()){const sweep=2*Math.PI*r.value/total,c=sliceColor(i);if(sweep>0){out+='<g><title>'+esc(r.label+' · '+num(r.value/total*100)+'%')+'</title>';if(sweep>=2*Math.PI-1e-10)out+=`<circle cx="${cx}" cy="${cy}" r="${radius}" fill="${c}"/>`;else{const b=angle+sweep,pt=a=>`${cx+radius*Math.cos(a)} ${cy+radius*Math.sin(a)}`;out+=`<path d="M ${cx} ${cy} L ${pt(angle)} A ${radius} ${radius} 0 ${sweep>Math.PI?1:0} 1 ${pt(b)} Z" fill="${c}"/>`;}angle+=sweep;out+='</g>';}if(i<legendCapacity)out+=rect(cx+radius+12,48+i*18,9,9,c)+t(cx+radius+26,57+i*18,fit(r.label+' · '+num(r.value/total*100)+'%',legendWidth,11).lines[0],11);}if(v.type==='donut')out+=`<circle cx="${cx}" cy="${cy}" r="${radius*.55}" fill="#ffffff"/><text x="${cx}" y="${cy}" font-family="Arial" text-anchor="middle" dominant-baseline="central" font-size="${Math.min(18,radius*.42)}" fill="#20384b">${num(total)}</text>`;}
    else if(v.type==='table'){const max=Math.max(1,...rows.map(r=>Math.abs(r.value)));rows.slice(0,capacity(v.type,h)).forEach((r,i)=>{const yy=46+i*22;out+=rect(w*.55,yy,Math.abs(r.value)/max*w*.4,18,r.value<0?'#f2c6c6':'#cde4df')+t(12,yy+14,fit(r.label,w*.55-20,12).lines[0],12)+t(w*.57,yy+14,fit(num(r.value),w*.43-8,12).lines[0],12);});}
    else{const {min,max,span,left,step}=axisLayout(rows,w),plotH=Math.max(1,h-82),yy=n=>50+(max-n)/span*plotH,zero=yy(0);for(let j=0;j<=4;j++){const val=min+span*j/4,y=yy(val);out+=`<path d="M ${left} ${y} H ${w-12}" stroke="${Math.abs(val)<1e-10?'#8196a6':'#e1e8ed'}" stroke-width="1"/>`+t(left-5,y+3,fit(num(val),left-8,10).lines[0],10,'#617687',400,'end');}out+=`<path d="M ${left} ${zero} H ${w-12}" stroke="#8798a5"/>`;const pts=[];rows.forEach((r,i)=>{const xx=left+step*(i+.5),y=yy(r.value);pts.push([xx,y]);if(v.type==='bar')out+=`<rect x="${xx-step*.32}" y="${Math.min(y,zero)}" width="${step*.64}" height="${Math.abs(y-zero)}" rx="${Math.min(4,step*.14,Math.abs(y-zero)/2)}" fill="${v.color}"/>`;else out+=`<circle cx="${xx}" cy="${y}" r="3" fill="${v.color}"/>`;if(rows.length<=12){out+=t(xx,h-10,fit(r.label,step-4,10).lines[0],10,'#526879',400,'middle');if(rows.length<=8&&step>42&&Math.abs(y-zero)>16)out+=t(xx,r.value>=0?Math.max(48,y-5):Math.min(h-22,y+13),fit(num(r.value),step-4,10).lines[0],10,'#20384b',600,'middle');}});if(v.type==='line')out+=`<polyline points="${pts.map(p=>p.join(',')).join(' ')}" fill="none" stroke="${v.color}" stroke-width="2.8" stroke-linejoin="round" stroke-linecap="round"/>`;}
    if(!small(v,w,h)&&['table','pie','donut'].includes(v.type)){const count=v.type==='table'?capacity(v.type,h):pieLayout(w,h).legendCapacity;if(rows.length>count)out+=t(12,h-5,'… +'+(rows.length-count),10,'#627687');}
  }
  return `<g transform="translate(${x} ${y})"${editor?` data-element="${esc(e.id)}" data-kind="visual"`:''}><defs><clipPath id="${clipId}"><rect width="${w}" height="${h}"/></clipPath></defs><g clip-path="url(#${clipId})">${out}</g>${editor&&selected?`<rect width="${w}" height="${h}" fill="none" stroke="#0d9b9f" stroke-dasharray="4 3" pointer-events="none"/>`:''}</g>`;
}
export function visualWarnings(e){const v=e.visual,h=e.geometry.h,w=e.geometry.w;if(!v.rows)return [];if(small(v,w,h)||fit(e.label,w-32,16).overflow||fit(v.unit,w-32,11).overflow||v.type==='table'&&(v.rows.length>capacity(v.type,h)||v.rows.some(r=>fit(r.label,w*.55-20,12).overflow))||['pie','donut'].includes(v.type)&&(v.rows.length>pieLayout(w,h).legendCapacity||v.rows.some(r=>fit(r.label+' · '+num(r.value/v.rows.reduce((n,q)=>n+q.value,0)*100)+'%',pieLayout(w,h).legendWidth,11).overflow))||['bar','line'].includes(v.type)&&(v.rows.length>12||v.rows.some(r=>fit(r.label,axisLayout(v.rows,w).step-4,10).overflow)))return ['Chart labels may be clipped or omitted: '+e.id];return [];}

