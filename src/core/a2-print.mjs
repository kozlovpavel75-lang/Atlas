import {buildGraph} from './graph-intelligence.mjs';
import {resolvedLabel} from './project.mjs';
import {wrapText} from './text-fit.mjs';

const pw=594*72/25.4,ph=420*72/25.4;
const ink='#142f46',teal='#086861',muted='#455f70';
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const text=(x,y,s,size=11,color=ink,bold=false,anchor='start')=>
 '<text x="'+x+'" y="'+y+'" font-family="Arial, Liberation Sans, sans-serif" font-size="'+size+'" font-weight="'+(bold?700:400)+'" fill="'+color+'" text-anchor="'+anchor+'">'+esc(s)+'</text>';
const rect=(x,y,w,h,fill,stroke='none',r=0)=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+r+'" fill="'+fill+'" stroke="'+stroke+'"/>';
const number=i=>String(i).padStart(3,'0');
const status={confirmed:'Підтверджено',hypothesis:'Гіпотеза',disputed:'Спірне',unverified:'Не перевірено'};

// Only the visible graph, never embedded photos, private fields or hidden layers.
export function a2Request(project,sheet){
 const {nodes,edges}=buildGraph(sheet);
 const relations=new Map(project.relations.map(r=>[r.id,r]));
 const facts=new Map(project.entities.map(e=>[e.id,e]));
 const elements=[...nodes.values(),...edges.values()].map(e=>{
  const fact=e.fact?.kind==='entity'?facts.get(e.fact.id):relations.get(e.fact?.id);
  return {id:e.id,layerId:e.layerId,kind:e.kind,shape:'rect',from:e.from,to:e.to,
   label:resolvedLabel(project,e).trim()||(e.kind==='shape'?'Без назви':'Без підпису'),
   status:status[fact?.confidence??e.card?.confidence]??'Без оцінки',
   arrow:e.connection?.arrow??(e.legacy?.arrow===false||fact?.direction==='undirected'?'none':'end')};
 });
 if(sheet.module!=='LINK'||!nodes.size||nodes.size>121||edges.size>500)
  throw Error('Огляд А2 доступний для мереж із 1–121 карткою та до 500 зв’язків.');
 return {mode:'overviewA2',sheet:{layers:sheet.layers,elements}};
}
export function a2Pages(job,{boxes,paths},measure){
 const {nodes,edges}=buildGraph(job.sheet);
 const ordered=[...nodes.values()].sort((a,b)=>boxes.get(a.id).y-boxes.get(b.id).y||boxes.get(a.id).x-boxes.get(b.id).x);
 const ids=new Map(ordered.map((n,i)=>[n.id,i+1]));
 const rows=[...edges.values()].sort((a,b)=>ids.get(a.from)-ids.get(b.from)||ids.get(a.to)-ids.get(b.to));
 const uniform=new Set(job.sheet.elements.map(e=>e.status)).size===1;
 const note=uniform?'Усі записи • '+ordered[0].status:'Статус вказано біля кожного запису';
 const x0=pw/2-boxes.get(ordered[0].id).w/8,y0=582-boxes.get(ordered[0].id).h/8;
 const pages=[];
 function add(title,info,body){
  const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+pw+' '+ph+'">'+
   rect(0,0,pw,ph,'#fff')+text(39,51,'ATLAS',17,teal,true)+text(128,51,title,21,ink,true)+
   text(pw-39,50,info,12,muted,false,'end')+rect(39,64,pw-78,1.4,teal)+body+
   rect(39,1116,pw-78,1,muted)+text(39,1142,note,11,teal,true)+
   text(pw-39,1142,'А2     /     '+number(pages.length+1),11,ink,true,'end')+'</svg>';
  pages.push({pw,ph,x:0,y:0,w:pw,h:ph,svg});
 }
 const fit=(s,w,size,bold)=>wrapText(s,w,t=>measure(t,size,bold));
 let diagram='';
 for(const e of rows){
  const points=paths.get(e.id).points.map(p=>[x0+p.x/4,y0+p.y/4]);
  const d=points.map(p=>p.join(',')).join(' ');
  for(const [color,width] of [['white',2.3],['#436680',.85]])
   diagram+='<polyline points="'+d+'" fill="none" stroke="'+color+'" stroke-width="'+width+'"/>';
  function tip([x,y],[a,b]){
   const angle=Math.atan2(y-b,x-a)*180/Math.PI;
   return '<path transform="translate('+x+' '+y+') rotate('+angle+')" d="M0 0L-5 -2.1V2.1Z" fill="#234c68"/>';
  }
  if(['start','both'].includes(e.arrow))diagram+=tip(points[0],points[1]);
  if(['end','both'].includes(e.arrow))diagram+=tip(points.at(-1),points.at(-2));
 }
 for(const n of ordered){
  const b=boxes.get(n.id),x=x0+b.x/4,y=y0+b.y/4,w=b.w/4,h=b.h/4;
  let size=12,lines;
  for(;size>=10;size-=.5){
   lines=fit(n.label,w-10,size,true);
   if(lines.length*size*1.1<=h-18)break;
  }
  if(size<10)throw Error('Назва № '+ids.get(n.id)+' задовга для огляду А2. Скоротіть підпис картки.');
  const hub=rows.filter(e=>e.from===n.id||e.to===n.id).length>=5;
  diagram+=rect(x,y,w,h,hub?'#d9f0eb':'#f0f5fa',hub?teal:'#7994aa',4)+
   text(x+6,y+13,number(ids.get(n.id)),10.5,teal,true);
  if(!uniform)diagram+=text(x+w-5,y+13,n.status,10,muted,false,'end');
  const start=y+16+(h-16-lines.length*size*1.1)/2+size*.85;
  lines.forEach((s,i)=>diagram+=text(x+w/2,start+i*size*1.1,s,size,ink,true,'middle'));
 }
 add('Мережа зв’язків',nodes.size+' карток    /    '+edges.size+' зв’язків     •     Зелений фон — від 5 зв’язків     •     Номери відповідають покажчику',diagram);
 let body='',col=0,y=0;
 const flush=()=>{add('Покажчик зв’язків','Номери карток на першій сторінці     •     Читайте згори вниз за першим номером',body);body='';col=0;y=0;};
 for(const e of rows){
  const dir={none:'—',both:'↔',start:'←',end:'→'}[e.arrow];
  const short=id=>{
   const label=nodes.get(id).label;
   const first=label.split(/\s+/)[0];
   const name=measure(label,10.5,true)<=92?label:measure(first,10.5,true)<=92?first:'';
   return number(ids.get(id))+'  '+name;
  };
  const lines=fit(e.label+(uniform?'':'  ·  '+e.status),245,11,false);
  const h=Math.max(17.4,lines.length*12+5);
  if(h>1030)throw Error('Підпис зв’язку завеликий для А2');
  if(y+h>1030){y=0;if(++col===3)flush();}
  const x=39+col*541;
  body+=rect(x,76+y,523,h-.8,'#f0f5f8')+text(x+6,77+y+h/2+3,short(e.from),10.5,teal,true)+
   text(x+127,77+y+h/2+3,dir,11,ink,true)+text(x+146,77+y+h/2+3,short(e.to),10.5,teal,true);
  lines.forEach((s,i)=>body+=text(x+267,77+y+h/2+3+(i-(lines.length-1)/2)*12,s));
  y+=h;
 }
 if(body)flush();
 return pages;
}
