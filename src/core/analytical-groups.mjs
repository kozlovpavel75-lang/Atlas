import {buildGraph} from './graph-intelligence.mjs';
import {detectCommunities} from './graph-layout.mjs';
import {resolvedLabel} from './project.mjs';
import {dimensions} from './composition.mjs';
import {wrapText} from './text-fit.mjs';

const status={unverified:'Не перевірено',confirmed:'Підтверджено',disputed:'Спірне',hypothesis:'Гіпотеза'};
const colors=['#155984','#70408A','#00665F','#964427','#40598B','#755218'];
const esc=s=>String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,' ').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const order=(a,b)=>b.degree-a.degree||a.index-b.index;

// Membership is a display choice. Never infer a new fact from proximity.
export function analyticalGroups(project,sheet,moves=[]){
 const graph=buildGraph(sheet),nodes=new Map(),links=[];
 const facts=new Map([...project.entities,...project.relations].map(r=>[r.id,r]));
 const confidence=e=>status[facts.get(e.fact?.id)?.confidence??e.card?.confidence]??'Без оцінки';
 if(!graph.nodes.size)throw Error('Немає видимих карток.');
 for(const [id,e] of graph.nodes){
  nodes.set(id,{id,index:nodes.size,label:resolvedLabel(project,e).trim()||'Без назви',degree:graph.adjacency.get(id).size,
   photo:e.photo?.data,status:confidence(e),incoming:new Set(),links:[]});
 }
 for(const e of graph.edges.values()){
  const fact=facts.get(e.fact?.id);
  const arrow=e.connection?.arrow??(e.legacy?.arrow===false||fact?.direction==='undirected'?'none':'end');
  const a=nodes.get(arrow==='start'?e.to:e.from),b=nodes.get(arrow==='start'?e.from:e.to);
  const link={id:e.id,from:a.id,to:b.id,label:resolvedLabel(project,e).trim()||'Без підпису',
   arrow:arrow==='none'?'—':arrow==='both'?'↔':'→',status:confidence(e)};
  links.push(link);a.links.push(link);
  if(link.arrow==='→')b.incoming.add(a.id);
 }
 const groups=new Map(),assignment=new Map();
 const make=(root,label)=>groups.set(root,{id:root,label,members:[]});
 // Distribute a large outgoing fan across its leaf cards. The arrow
 // points back to the row owner, preserving the original direction.
 for(const n of nodes.values()){
  if(n.links.length<15)continue;
  n.links=n.links.filter(e=>{
   const target=nodes.get(e.to);
   if(target.degree!==1||target.links.length||e.arrow!=='→')return true;
   target.links.push({...e,from:e.to,to:e.from,arrow:'←'});
   return false;
  });
 }
 // Repeated destinations make useful headings even if a hub links several communities.
 const candidates=[...nodes.values()].filter(n=>n.incoming.size>=3);
 const density=n=>n.incoming.size/Math.max(1,n.degree);
 const hubs=candidates.sort((a,b)=>density(b)-density(a)||b.incoming.size-a.incoming.size||order(a,b));
 const roots=new Set(hubs.filter(n=>density(n)>=.65).map(n=>n.id));
 for(const n of hubs){
  if(assignment.has(n.id))continue;
  const free=[...n.incoming].filter(id=>!assignment.has(id)&&!roots.has(id));
  if(free.length<2)continue;
  make(n.id,n.label);
  for(const id of [n.id,...free])assignment.set(id,n.id);
 }
 for(const ids of detectCommunities(graph)){
  const rest=ids.filter(id=>!assignment.has(id)).map(id=>nodes.get(id)).sort(order);
  if(rest.length<3)continue;
  const root=rest[0];
  make(root.id,root.label);
  for(const n of rest)assignment.set(n.id,root.id);
 }
 const other=null;
 make(other,'Інші картки');
 for(const [id,target] of moves)if(nodes.has(id)&&groups.has(target))assignment.set(id,target);
 for(const n of nodes.values())groups.get(assignment.get(n.id)??other).members.push(n);
 const uniform=new Set([...nodes.values(),...links].map(n=>n.status)).size===1;
 let number=0;
 for(const g of groups.values()){
  if(g.id!==null&&assignment.get(g.id)!==g.id)g.label='Контакти · '+g.label;
  g.members.sort((a,b)=>Number(b.id===g.id)-Number(a.id===g.id)||order(a,b));
  for(const n of g.members){
   n.code=String(++number).padStart(3,'0');
   n.group=g.id;
  }
  // Suppress only one exact repeated directed edge per marked row.
  const counts=new Map();
  if(uniform&&nodes.get(g.id)?.group===g.id){
   for(const n of g.members){
    const labels=new Set(n.links.filter(e=>e.to===g.id&&e.arrow==='→').map(e=>e.label));
    for(const label of labels)counts.set(label,(counts.get(label)??0)+1);
   }
   const common=[...counts].sort((a,b)=>b[1]-a[1])[0];
   if(common?.[1]>=3){
    g.common=common[0];
    for(const n of g.members)n.common=n.links.find(e=>e.to===g.id&&e.arrow==='→'&&e.label===g.common);
   }
  }
 }
 return {nodes,links,groups:[...groups.values()],uniform};
}

export function groupPages(model,{paper='A2',landscape=true,measure,photos=new Map()}){
 const [mmW,mmH]=dimensions({paper,landscape,margin:10}),pw=mmW*72/25.4,ph=mmH*72/25.4;
 const {nodes,links,groups,uniform}=model;
 const margin=29,top=76,bottom=ph-36,gap=10,available=pw-2*margin;
 const text=(x,y,s,size=10,bold=false,color='#17344b')=>'<text x="'+x+'" y="'+y+'" font-size="'+size+'" font-weight="'+(bold?700:400)+'" fill="'+color+'">'+esc(s)+'</text>';
 const rect=(x,y,w,h,fill)=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="2" fill="'+fill+'"/>';
 const wrap=(s,w,size,bold=false)=>wrapText(s,w,t=>measure(t,size,bold));
 const headers=groups.filter(g=>g.members.length);
 const index=new Map(headers.map((g,i)=>[g.id,colors[i%colors.length]]));
 function plan(cols){
  const width=(available-(cols-1)*gap)/cols,columns=[];
  let column,y;
  function next(){column=[];columns.push(column);y=top;}
  next();
  for(const group of headers){
   const color=index.get(group.id);
   const title=wrap(group.label,width-14,11.5,true);
   const common=group.common?wrap('●  '+group.common+' → '+nodes.get(group.id).code,width-14,10):[];
   const hh=9+title.length*13+common.length*12;
   let start=true;
   for(const n of group.members){
    const x=n.photo?38:8;
    const names=wrap(n.label,width-x-38,11.5,true);
    const details=[];
    if(!uniform)details.push({value:n.status,color});
    for(const e of n.links){
     if(e===n.common)continue;
     const target=nodes.get(e.to),short=target.label.split(/\s+/)[0];
     const ref=e.arrow+' '+(measure(short,10,true)<width*.32?short+' ':'')+target.code;
     const label=e.label+(uniform?'':' · '+e.status),space=width-x-9;
     const lines=wrap(label,space,10);
     if(measure(lines.at(-1),10,false)+measure(ref,10,true)+8>space)lines.push('');
     lines.forEach((value,i)=>details.push({value,ref:i===lines.length-1?ref:null,ink:index.get(target.group),color:'#354f60'}));
    }
    const h=Math.max(n.photo?32:23,8+names.length*13+details.length*11.6);
    if(h+hh>bottom-top)return null;
    if(y+h+(start?hh:0)>bottom){next();start=true;}
    if(start){column.push({group,color,title,common,y,h:hh});y+=hh;start=false;}
    column.push({group,n,color,y,h,x,names,details});y+=h;
   }
   y+=5;
  }
  // Try whole groups first if this does not add pages. A sequential
  // split remains available for groups taller than the printed page.
  const blocks=new Map();
  for(const item of columns.flat()){
   if(!blocks.has(item.group))blocks.set(item.group,{items:[],height:5});
   const block=blocks.get(item.group);
   if(!item.n&&block.items.length)continue;
   block.items.push(item);block.height+=item.h;
  }
  const packed=[];
  for(const block of [...blocks.values()].sort((a,b)=>b.height-a.height)){
   if(block.height>bottom-top){packed.length=0;break;}
   let bin=packed.filter(b=>b.y+block.height<=bottom).sort((a,b)=>b.y-a.y)[0];
   if(!bin){bin={y:top,items:[]};packed.push(bin);}
   for(const item of block.items){bin.items.push({...item,y:bin.y});bin.y+=item.h;}
   bin.y+=5;
  }
  const pages=Math.ceil(columns.length/cols);
  if(packed.length&&packed.length<=pages*cols)return {columns:packed.map(b=>b.items),width,cols,pages:Math.ceil(packed.length/cols)};
  return {columns,width,cols,pages};
 }
 const options=[];
 for(let i=1;i<=Math.max(1,Math.floor(available/218));i++){
  const p=plan(i);if(p)options.push(p);
 }
 const best=options.sort((a,b)=>a.pages-b.pages||Math.abs(a.width-308)-Math.abs(b.width-308))[0];
 if(!best)throw Error('Картка з усіма підписами не вміщується. Виберіть більший формат.');
 if(best.pages>48)throw Error('Понад 48 сторінок. Виберіть більший формат або приховайте зайві шари.');
 const {columns,width,cols}=best,pages=[];
 for(let i=0;i<best.pages;i++){
  const hits=[];
  let body=rect(0,0,pw,ph,'#eef3f6')+text(margin,42,'Аналітичні групи',17,true)+
   text(margin,59,'Карток '+nodes.size+'   /   Зв’язків '+links.length+'   /   Сторінка '+(i+1)+' з '+best.pages,10);
  body+=text(pw>680?260:margin,pw>680?42:70,'Групи за зв’язками.  ●  Спільний зв’язок у заголовку.',10);
  columns.slice(i*cols,(i+1)*cols).forEach((column,k)=>{
   const x=margin+k*(width+gap);
   for(const r of column){
    const {n,color,y,h,group}=r;
    hits.push({x,y,w:width,h,id:n?.id,group:group.id});
    if(!n){
     body+=rect(x,y,width,h,color);
     r.title.forEach((s,j)=>body+=text(x+7,y+14+j*13,s,11.5,true,'white'));
     r.common.forEach((s,j)=>body+=text(x+7,y+14+r.title.length*13+j*12,s,10,false,'white'));
     continue;
    }
    body+=rect(x,y,width,h-.8,'white')+rect(x,y,2,h,color);
    const photo=photos.get(n.id);
    if(photo&&/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(photo))
     body+='<image x="'+(x+6)+'" y="'+(y+3)+'" width="26" height="26" preserveAspectRatio="xMidYMid meet" href="'+photo+'"/>';
    const left=x+r.x;
    let line=y+14;
    body+=text(x+width-35,line,(n.common?'● ':'')+n.code,10,true,color);
    for(const s of r.names){body+=text(left,line,s,11.5,true);line+=13;}
    for(const d of r.details){
     body+=text(left,line,d.value,10,false,d.color);
     if(d.ref)body+=text(x+width-6-measure(d.ref,10,true),line,d.ref,10,true,d.ink);
     line+=11.6;
    }
   }
  });
  const footer=uniform?'Статус усіх записів · '+nodes.values().next().value.status:'Статус зазначено в картках';
  body+=text(margin,ph-20,footer,10,true);
  if(pw>=700)body+=text(267,ph-20,'Колір стрілки відповідає групі адресата. Групування не підтверджує членства.',10);
  const svg='<svg xmlns="http://www.w3.org/2000/svg" width="'+mmW+'mm" height="'+mmH+'mm" viewBox="0 0 '+pw+' '+ph+'" font-family="Arial, sans-serif">'+body+'</svg>';
  pages.push({pw,ph,x:0,y:0,w:pw,h:ph,svg,hits,cols});
 }
 return pages;
}
