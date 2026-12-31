import {buildGraph} from './graph-intelligence.mjs';
import {detectCommunities} from './graph-layout.mjs';
import {resolvedLabel} from './project.mjs';
import {dimensions,papers} from './composition.mjs';
import {wrapText} from './text-fit.mjs';

const status={unverified:'Не перевірено',confirmed:'Підтверджено',disputed:'Спірне',hypothesis:'Гіпотеза'};
const colors=['#155984','#70408A','#00665F','#964427','#40598B','#755218'];
const esc=s=>String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,' ').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const order=(a,b)=>b.degree-a.degree||a.index-b.index;

// Exact reciprocal captions only. Do not treat a phrase mentioning a
// friend, a specific family role or a business as a reciprocal relation.
const reciprocal=new Set([
 "дружній зв'язок","дружеская связь",'друзі','друзья','friendship',
 "родинний зв'язок","родинні зв'язки",'спорідненість','родство','родственники','родичі','kinship',
 'бізнес-партнери','ділові партнери','бизнес-партнеры','бизнес-партнёры','партнерство','партнёрство','партнери','business partners','partnership',
 "підтримують зв'язок","близький зв'язок"
]);
const isReciprocal=label=>reciprocal.has(label.toLocaleLowerCase('uk').replace(/[’ʼ]/g,"'").replace(/[–‑]/g,'-').replace(/\s+/g,' '));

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
  links.push(link);
  // One canonical record, two independent card-relative references.
  const symbol=isReciprocal(link.label)?'↔':link.arrow;
  a.links.push({...link,arrow:symbol});
  b.links.push({...link,from:b.id,to:a.id,arrow:symbol==='→'?'←':symbol});
  if(link.arrow==='→')b.incoming.add(a.id);
 }
 const groups=new Map(),assignment=new Map();
 const make=(root,label)=>groups.set(root,{id:root,label,members:[]});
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
 }
 return {nodes,links,groups:[...groups.values()],uniform};
}

// Search with the actual line wrapping, without generating SVG or copying photos.
export function groupPaper(model,measure){
 let fallback;
 for(const paper of papers){
  for(const landscape of [true,false]){
   const count=groupPages(model,{paper,landscape,measure,countOnly:true});
   if(count===1)return {paper,landscape,count};
   if(count<=48&&(!fallback||count<fallback.count))fallback={paper,landscape,count};
  }
 }
 return fallback;
}
export function groupPages(model,{paper='A2',landscape=true,measure,photos=new Map(),countOnly=false}){
 const [mmW,mmH]=dimensions({paper,landscape,margin:10}),pw=mmW*72/25.4,ph=mmH*72/25.4;
 const {nodes,links,groups,uniform}=model;
 const margin=29,top=pw>680?66:76,bottom=ph-36,gap=10,available=pw-2*margin;
 const text=(x,y,s,size=10,bold=false,color='#17344b')=>'<text x="'+x+'" y="'+y+'" font-size="'+size+'" font-weight="'+(bold?700:400)+'" fill="'+color+'">'+esc(s)+'</text>';
 const rect=(x,y,w,h,fill)=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="2" fill="'+fill+'"/>';
 const wrap=(s,w,size,bold=false)=>wrapText(s,w,t=>measure(t,size,bold));
 const headers=groups.filter(g=>g.members.length);
 const index=new Map(headers.map((g,i)=>[g.id,colors[i%colors.length]]));
 function plan(cols,compact=false){
  const step=compact?10.8:11.6,nameStep=compact?12:13,nameSize=compact?11:11.5;
  const width=(available-(cols-1)*gap)/cols,columns=[];
  let column,y;
  function next(){column=[];columns.push(column);y=top;}
  next();
  for(const group of headers){
   const color=index.get(group.id);
   const title=wrap(group.label,width-14,11.5,true);
   const hh=9+title.length*13;
   let start=true;
   for(const n of group.members){
    const x=n.photo?38:8;
    const codeWidth=Math.max(27,measure(n.code,10,true)+6);
    const names=wrap(n.label,width-x-codeWidth-3,nameSize,true);
    const details=[];
    if(!uniform)details.push({value:n.status,color});
    const inset=compact&&names.length>=2?8:x;
    const buckets=new Map(),space=width-inset-9;
    for(const e of n.links){
     const key=JSON.stringify([e.arrow,e.label,e.status]);
     if(!buckets.has(key))buckets.set(key,[]);
     buckets.get(key).push(e);
    }
    for(const list of buckets.values()){
     const edge=list[0],label=edge.label+(uniform?'':' · '+edge.status);
     // Repeated labels may share a line, but never omit the other card,
     // the arrow or a parallel record. Keep the surname when it fits.
     const lines=wrap(label,space,10);
     if(list.length>=6){
      for(const value of lines)details.push({value});
      let row='';
      for(const e of list){
       const target=nodes.get(e.to),ref=e.arrow+' '+target.code;
       const joined=row?row+'   '+ref:ref;
       if(row&&measure(joined,10,true)>space){details.push({value:row,bold:true,color,repeat:lines});row=ref;}
       else row=joined;
      }
      details.push({value:row,bold:true,color,repeat:lines});
      continue;
     }
     for(const e of list){
      const target=nodes.get(e.to),short=target.label.split(/\s+/)[0];
      const full=e.arrow+' '+short+' '+target.code,code=e.arrow+' '+target.code;
      const remaining=space-measure(lines.at(-1),10,false)-8;
      const useCode=compact&&e.arrow!=='↔'&&measure(full,10,true)>remaining&&measure(code,10,true)<=remaining;
      const ref=!useCode&&measure(full,10,true)<=space?full:code;
      const parts=[...lines];
      if(measure(parts.at(-1),10,false)+measure(ref,10,true)+8>space)parts.push('');
      parts.forEach((value,i)=>details.push({value,ref:i===parts.length-1?ref:null,ink:index.get(target.group)}));
     }
    }
    // A hub can exceed a whole column. Repeat its number and name on
    // continuations rather than dropping contacts or shrinking the font.
    let offset=0;
    do{
     const head=(compact?4:8)+names.length*nameStep;
     const capacity=Math.floor((bottom-top-hh-head)/step);
     if(capacity<1||hh+Math.max(n.photo?32:23,head)>bottom-top)return null;
     const repeat=offset&&details[offset]?.repeat===details[offset-1]?.repeat?details[offset]?.repeat:null;
     const prefix=repeat?.length<capacity?repeat.map(value=>({value})):[];
     const rows=details.slice(offset,offset+capacity-prefix.length);
     const part=prefix.concat(rows);
     const h=Math.max(n.photo?32:23,head+part.length*step);
     if(y+h+(start?hh:0)>bottom){next();start=true;}
     if(start){column.push({group,color,title,y,h:hh});y+=hh;start=false;}
     column.push({group,n,color,y,h,x,names,inset,nameSize,nameStep,step,codeWidth,compact,details:part});y+=h;
     offset+=rows.length;
    }while(offset<details.length);
   }
   y+=compact?3:5;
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
 if(!options.some(p=>p.pages===1)){
  for(let i=1;i<=Math.max(1,Math.floor(available/200));i++){
   const p=plan(i,true);if(p)options.push({...p,compact:true});
  }
 }
 const best=options.sort((a,b)=>a.pages-b.pages||Number(!!a.compact)-Number(!!b.compact)||Math.abs(a.width-308)-Math.abs(b.width-308))[0];
 if(countOnly)return best?.pages??Infinity;
 if(!best)throw Error('Картка з усіма підписами не вміщується. Виберіть більший формат.');
 if(best.pages>48)throw Error('Понад 48 сторінок. Виберіть більший формат або приховайте зайві шари.');
 const {columns,width,cols}=best,pages=[];
 for(let i=0;i<best.pages;i++){
  const hits=[];
  let body=rect(0,0,pw,ph,'#eef3f6')+text(margin,42,'Аналітичні групи',17,true)+
   text(margin,59,'Карток '+nodes.size+'   /   Зв’язків '+links.length+'   /   Сторінка '+(i+1)+' з '+best.pages,10);
  body+=text(pw>680?260:margin,pw>680?42:70,'→ вихідний   ← вхідний   ↔ взаємний   — без напрямку',10);
  columns.slice(i*cols,(i+1)*cols).forEach((column,k)=>{
   const x=margin+k*(width+gap);
   for(const r of column){
    const {n,color,y,h,group}=r;
    hits.push({x,y,w:width,h,id:n?.id,group:group.id});
    if(!n){
     body+=rect(x,y,width,h,color);
     r.title.forEach((s,j)=>body+=text(x+7,y+14+j*13,s,11.5,true,'white'));
     continue;
    }
    body+=rect(x,y,width,h-.8,'white')+rect(x,y,2,h,color);
    const photo=photos.get(n.id),side=r.compact&&r.names.length===2?23:26;
    if(photo&&/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(photo))
     body+='<image x="'+(x+6)+'" y="'+(y+3)+'" width="'+side+'" height="'+side+'" preserveAspectRatio="xMidYMid meet" href="'+photo+'"/>';
    const left=x+r.x;
    let line=y+(r.compact?11.5:14);
    body+=text(x+width-r.codeWidth,line,n.code,10,true,color);
    for(const s of r.names){body+=text(left,line,s,r.nameSize,true);line+=r.nameStep;}
    for(const d of r.details){
     body+=text(x+r.inset,line,d.value,10,d.bold,d.color);
     if(d.ref)body+=text(x+width-6-measure(d.ref,10,true),line,d.ref,10,true,d.ink);
     line+=r.step;
    }
   }
  });
  const footer=uniform?'Статус усіх записів · '+nodes.values().next().value.status:'Статус зазначено в картках';
  body+=text(margin,ph-20,footer,10,true);
  if(pw>=700)body+=text(267,ph-20,'Номер після стрілки вказує на іншу картку. Кожен зв’язок враховано один раз.',10);
  const svg='<svg xmlns="http://www.w3.org/2000/svg" width="'+mmW+'mm" height="'+mmH+'mm" viewBox="0 0 '+pw+' '+ph+'" font-family="Arial, sans-serif">'+body+'</svg>';
  pages.push({pw,ph,x:0,y:0,w:pw,h:ph,svg,hits,cols});
 }
 return pages;
}
