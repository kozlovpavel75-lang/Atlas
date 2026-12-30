import {uuid} from './ids.mjs';
import {makeEntity,entityView} from './project.mjs';
import {dateBounds} from './time-structure.mjs';
import {parseCoordinate,validateGeo} from './geo.mjs';
const fail=m=>{throw Error(m);};
const norm=s=>s.normalize('NFKC').trim().replace(/\s+/g,' ').toLocaleLowerCase('uk');
const categories=['person','organization','entity','email','phone','identifier','address','date','coordinate'];
const clean=s=>s.trim().replace(/^[«“"]|[»”"]$/g,'').trim();
const predicates=[[/\s+(володіє|владеет|owns)\s+/iu,'ownership'],[/\s+(керує|руководит|manages)\s+/iu,'management'],[/\s+(працює у|працює в|работает в|works at|works for)\s+/iu,'employment'],[/\s+(підпорядковується|подчиняется|reports to)\s+/iu,'reports-to'],[/\s+(співпрацює з|сотрудничает с|cooperates with)\s+/iu,'cooperation'],[/\s+(заснував|заснувала|основал|основала|founded)\s+/iu,'founding']];
// A narrow grammar: quoted names, explicit company prefix, or title-case names.
const endpoint=s=>s.length<=180&&(/^[«“"][^«»“”"\n]{1,160}[»”"]$/u.test(s)||/^(?:ТОВ|ООО|ПП|АТ|ПАТ|LLC|Ltd|Inc)\s+[^\n.!?;]{1,150}$/iu.test(s)||/^\p{Lu}[\p{L}'’.-]*(?:\s+\p{Lu}[\p{L}'’.-]*){0,5}$/u.test(s));
export function parseBrief(text){
  if(typeof text!=='string'||text.length>200000)fail('Text limit: 200000 characters');const rows=[],warnings=[];let offset=0,line=0;
  for(const raw of text.split('\n')){line++;const excerpt=raw.replace(/\r$/,'');const s=excerpt.trim();const start=offset;offset+=raw.length+1;if(!s)continue;if(s.length>2000){warnings.push('Line '+line+': too long, skipped');continue;}
    let count=0;const add=(kind,fields,rule)=>{if(rows.length>=500)fail('Candidate limit: 500; split the document');rows.push({id:'c'+(rows.length+1),kind,...fields,rule,line,start,end:start+excerpt.length,excerpt,accepted:false});count++;};
    const explicit=s.match(/^(особа|людина|лицо|человек|person|організація|организация|organization|company|компанія|компания|entity|сутність|сущность|адреса|адрес|address|ідентифікатор|идентификатор|identifier|єдрпоу|егрпоу|edrpou)\s*:\s*(.{1,500})$/iu);
    const event=s.match(/^(\d{4}-\d{2}-\d{2})\s*:\s*(.{1,500})$/u);
    if(explicit){const k=norm(explicit[1]),category=/^(особа|людина|лицо|человек|person)$/u.test(k)?'person':/^(організація|организация|organization|company|компанія|компания)$/u.test(k)?'organization':/^(адреса|адрес|address)$/u.test(k)?'address':/^(ідентифікатор|идентификатор|identifier|єдрпоу|егрпоу|edrpou)$/u.test(k)?'identifier':'entity';add('entity',{label:clean(explicit[2]),category},'explicit-label');}
    else if(event){try{dateBounds({kind:'exact',start:event[1]});add('event',{label:event[2],date:event[1]},'date-colon-event');}catch{warnings.push('Line '+line+': invalid event date');}}
    else{
      const coord=s.replace(/^(?:координати|координаты|coordinates)\s*:\s*/iu,'');try{const p=parseCoordinate(coord);validateGeo({type:'Point',coordinates:p});add('coordinate',{label:coord,category:'coordinate',coordinate:p},'coordinate-line');}catch{}
      if(!count){const arrow=s.match(/^(.{1,180}?)\s*->\s*(.{1,180}?)\s*\|\s*(.{1,100})$/u);if(arrow)add('relation',{from:clean(arrow[1]),to:clean(arrow[2]),label:arrow[3].trim()},'explicit-arrow');
        else for(const [pattern,type] of predicates){const m=pattern.exec(s);if(!m)continue;const a=s.slice(0,m.index).trim(),b=s.slice(m.index+m[0].length).trim().replace(/\.$/,'');if(endpoint(a)&&endpoint(b))add('relation',{from:clean(a),to:clean(b),label:m[1],relationType:type},'predicate-'+type);break;}
        if(!count){for(const m of s.matchAll(/(?:ТОВ|ООО|ПП|АТ|ПАТ|LLC)\s+[«“"]([^«»“”"\n]{1,150})[»”"]/gu))add('entity',{label:m[0],category:'organization'},'quoted-organization');}
      }
    }
    for(const m of s.matchAll(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,24}/giu))add('entity',{label:m[0],category:'email'},'email');
    for(const m of s.matchAll(/(?<![\p{L}\d])\+\d(?:[ ()-]*\d){7,14}(?!\d)/gu))add('entity',{label:m[0],category:'phone'},'international-phone');
    if(!event)for(const m of s.matchAll(/\b\d{4}-\d{2}-\d{2}\b/g)){try{dateBounds({kind:'exact',start:m[0]});add('entity',{label:m[0],category:'date'},'iso-date');}catch{}}
    if(!count)warnings.push('Line '+line+': no supported pattern');
  }
  return {rows,warnings};
}
// A single edit or adjacent transposition. Never infer matches for codes,
// phone numbers, emails or dates. Suggestions cannot trigger a merge.
export function similarName(a,b){
 if(a===b||Math.min(a.length,b.length)<5||Math.max(a.length,b.length)>140||
  Math.abs(a.length-b.length)>1||/[0-9@]/.test(a+b))return false;
 if(a.length>b.length)[a,b]=[b,a];
 let i=0;
 while(i<a.length&&a[i]===b[i])i++;
 if(a.length<b.length)return a.slice(i)===b.slice(i+1);
 return a.slice(i+1)===b.slice(i+1)||
  (a[i]===b[i+1]&&a[i+1]===b[i]&&a.slice(i+2)===b.slice(i+2));
}
export function similarSuggestions(p,rows){
 const buckets=new Map(),out=[],seen=new Set();
 for(const e of p.entities){
  const k=norm(e.label);
  if(k.length<5||k.length>140)continue;
  if(!buckets.has(k.length))buckets.set(k.length,new Map());
  buckets.get(k.length).set(k,e.label);
 }
 let budget=50000;
 for(const r of rows){
  for(const label of r.kind==='relation'?[r.from,r.to]:[r.label]){
   if(typeof label!=='string')continue;
   const k=norm(label);
   if(seen.has(k)||buckets.get(k.length)?.has(k))continue;
   seen.add(k);
   for(const length of [k.length,k.length-1,k.length+1]){
    for(const [key,existing] of buckets.get(length)??[]){
     if(--budget<0)return out;
     if(similarName(k,key))out.push({label,existing});
     if(out.length===8)return out;
    }
   }
  }
 }
 return out;
}
export function duplicateSuggestions(p,rows){const by=new Map();for(const e of p.entities){const k=norm(e.label);if(!by.has(k))by.set(k,[]);by.get(k).push(e.id);}return rows.flatMap(r=>[r.label,...(r.kind==='relation'?[r.from,r.to]:[])].filter(v=>typeof v==='string').flatMap(label=>by.has(norm(label))?[{candidateId:r.id,label,existingIds:by.get(norm(label))}]:[]));}
// No match against existing facts. The optional exact-name grouping is explicit and limited to this import.
export function applyBrief(h,{revision,rows,mergeNames=false,sourceTitle='Текстова довідка'}){
  const p=h.project;if(p.revision!==revision)fail('Stale revision');if(!Array.isArray(rows)||rows.length>500||typeof mergeNames!=='boolean'||typeof sourceTitle!=='string'||!sourceTitle.trim()||sourceTitle.length>500)fail('Invalid review');const approved=rows.filter(r=>r.accepted===true);if(!approved.length)fail('No approved candidates');
  const ops=[],sheets=new Map(),facts=new Map(),entities=new Map(),views=new Map();const style={fill:'#dbe8f0',stroke:'#315b71',ink:'#172d3f',opacity:1};
  const sheet=module=>{if(!sheets.has(module))sheets.set(module,{id:uuid(),module,name:'Імпорт · '+module,layers:[{id:uuid(),name:'Імпортовані дані',visible:true,locked:false,opacity:1}],elements:[]});return sheets.get(module);};
  const validText=(v,max=500)=>{if(typeof v!=='string'||!v.trim()||v.length>max)fail('Invalid candidate text');return v.trim();};
  function source(r){if(!Number.isInteger(r.line)||r.line<1||!Number.isInteger(r.start)||r.start<0||!Number.isInteger(r.end)||r.end-r.start!==r.excerpt?.length||typeof r.excerpt!=='string'||r.excerpt.length>2000)fail('Invalid excerpt');const id=uuid();ops.push({action:'insert',collection:'sources',record:{id,title:sourceTitle,excerpt:r.excerpt,line:r.line,start:r.start,end:r.end,note:'Rule: '+validText(r.rule,100)+'; candidate reviewed, not independently verified'}});return id;}
  function entity(label,category,sid){label=validText(label);if(!categories.includes(category))fail('Invalid category');const key=norm(label);let e=mergeNames?entities.get(key):undefined;if(e){e.sourceIds=[...new Set([...e.sourceIds,sid])];if(e.category==='entity'&&category!=='entity')e.category=category;}else{e=makeEntity(label,category);e.sourceIds=[sid];facts.set(e.id,e);if(mergeNames)entities.set(key,e);}return e;}
  function view(e){if(views.has(e.id))return views.get(e.id);const s=sheet('LINK'),i=views.size,v=entityView(e.id,s.layers[0].id,{x:80+i%5*240,y:80+Math.floor(i/5)*130,w:200,h:84},style);v.shape='round';s.elements.push(v);views.set(e.id,v);return v;}
  for(const r of approved){const sid=source(r);if(r.kind==='entity'){view(entity(r.label,r.category,sid));}else if(r.kind==='relation'){const a=entity(r.from,'entity',sid),b=entity(r.to,'entity',sid);if(a.id===b.id)fail('Same endpoint after grouping; edit candidate or disable grouping');const v=view(a),w=view(b),s=sheet('LINK'),label=validText(r.label);const f={id:uuid(),from:a.id,to:b.id,label,type:label.slice(0,200),direction:'directed',confidence:'unverified',sourceIds:[sid],resourceIds:[]};ops.push({action:'insert',collection:'relations',record:f});s.elements.push({id:uuid(),kind:'connector',layerId:s.layers[0].id,from:v.id,to:w.id,fact:{kind:'relation',id:f.id},resourceIds:[],style:{stroke:'#315b71',opacity:1}});}
    else if(r.kind==='event'){const date={kind:'exact',start:r.date};dateBounds(date);const f={id:uuid(),label:validText(r.label),date,participantIds:[],sourceIds:[sid],resourceIds:[]};ops.push({action:'insert',collection:'events',record:f});const s=sheet('TIME');s.elements.push({id:uuid(),kind:'time',layerId:s.layers[0].id,fact:{kind:'event',id:f.id},resourceIds:[]});}
    else if(r.kind==='coordinate'){const geometry=validateGeo({type:'Point',coordinates:parseCoordinate(r.label)}),e=entity(r.label,'coordinate',sid),s=sheet('GEO');s.elements.push({id:uuid(),kind:'geo',layerId:s.layers[0].id,fact:{kind:'entity',id:e.id},geometry,resourceIds:[],style:{fill:'#5fa8b5',stroke:'#24566c',opacity:1}});}else fail('Unsupported candidate');}
  // Facts and referenced records are validated together in a single history transaction.
  for(const e of facts.values())ops.push({action:'insert',collection:'entities',record:e});for(const s of sheets.values())ops.push({action:'insert',collection:'sheets',record:s});h.commit('Reviewed text import',ops);return [...sheets.values()].map(s=>s.id);
}
