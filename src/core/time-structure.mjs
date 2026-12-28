import {validateMedia} from './media.mjs';
import {uuid} from './ids.mjs';
const fail=m=>{throw Error(m);};
const day=86400000;
// All calculations use UTC. Retain original date strings and precision in the fact.
export function dateBounds(d){
  if(!d||!['unknown','exact','approximate','interval'].includes(d.kind))fail('Invalid date precision');
  if(d.kind==='unknown'){if(d.start!==undefined||d.end!==undefined)fail('Unknown date must not contain a timestamp');return null;}
  function value(s){
    if(typeof s!=='string')fail('Date required');
    const m=s.match(/^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/);
    if(m){const y=+m[1],mo=+(m[2]??1),dd=+(m[3]??1);if(y<1000||y>9998||mo<1||mo>12||dd<1||dd>31)fail('Invalid date');const a=Date.UTC(y,mo-1,dd);if(new Date(a).getUTCDate()!==dd)fail('Invalid date');return [a,m[3]?a+day-1:m[2]?Date.UTC(y,mo,1)-1:Date.UTC(y+1,0,1)-1];}
    const t=s.match(/^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?(Z|[+-]\d{2}:\d{2})$/);if(!t)fail('Use ISO date or timestamp with timezone');value(t[1]);if(+t[2]>23||+t[3]>59||+(t[4]??0)>59||!Number.isFinite(Date.parse(s)))fail('Invalid timestamp');const a=Date.parse(s);return [a,a+(t[4]===undefined?59999:t[5]?10**(3-t[5].length)-1:999)];
  }
  const a=value(d.start);if(d.kind==='exact'){if(d.end!==undefined)fail('Exact date has no end');return a;}if(d.kind==='approximate'&&d.end===undefined)return a;const b=value(d.end);if(b[1]<a[0])fail('Reversed interval');return [a[0],b[1]];
}
// Split an existing fact without changing its precision or original offset.
export function splitEventInstant(value=''){
  const m=value.match(/^(\d{4}-\d{2}-\d{2})(?:T(\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?)(Z|[+-]\d{2}:\d{2}))?$/);
  return m?{date:m[1],time:m[2]??'',zone:m[3]??'',raw:''}:{date:'',time:'',zone:'',raw:value};
}
export function localEventOffset(date,time){
  const d=new Date(date+'T'+time);
  if(!Number.isFinite(d.getTime()))return '';
  // A local time in a DST gap is normalized by Date. Do not silently
  // assign an offset to a nonexistent local clock reading.
  const parts=time.match(/^(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,3})?)?$/);
  if(!parts||d.getHours()!==+parts[1]||d.getMinutes()!==+parts[2]||d.getSeconds()!==+(parts[3]??0))return '';
  const offset=-d.getTimezoneOffset(),abs=Math.abs(offset);
  return (offset<0?'-':'+')+String(Math.floor(abs/60)).padStart(2,'0')+':'+String(abs%60).padStart(2,'0');
}
export function composeEventInstant({date='',time='',zone='',raw=''}){
  const clock=time.trim(),offset=zone.trim(),partial=raw.trim();
  if(clock&&!partial&&(!date||!offset))fail('Вкажіть дату та часовий пояс для часу');
  const value=partial||(clock?date+'T'+clock+(offset.toUpperCase()==='UTC'?'Z':offset):date);
  dateBounds({kind:'exact',start:value});
  return value;
}
function sheetOf(h,revision,id,module){if(h.project.revision!==revision)fail('Stale revision');const s=h.project.sheets.find(s=>s.id===id);if(s?.module!==module)fail(module+' sheet required');return s;}
function editable(s,id){const l=s.layers.find(l=>l.id===id);if(!l?.visible||l.locked||l.opacity===0)fail('Layer not editable');}
const insert=(collection,record,sheetId)=>({action:'insert',collection,record,...(sheetId?{sheetId}:{})});
const replace=(collection,record,sheetId)=>({action:'replace',collection,id:record.id,record,...(sheetId?{sheetId}:{})});
export function addEvent(h,{revision,sheetId,layerId,label,date,participantIds=[],sourceIds=[],eventId,description='',category='',color='#29758a',photoData,confidence,relatedEventIds}){
  const s=sheetOf(h,revision,sheetId,'TIME');editable(s,layerId);let event,ops=[];
  if(eventId!==undefined){event=h.project.events.find(e=>e.id===eventId);if(!event)fail('Unknown event');dateBounds(event.date);}else{if(typeof label!=='string'||!label.trim()||label.length>500)fail('Invalid event label');dateBounds(date);validateEventDetails({description,category,color,photoData,confidence,relatedEventIds});event={id:uuid(),label,date,description,category,color,...(photoData?{photoData}:{}),...(confidence?{confidence}:{}),...(relatedEventIds?.length?{relatedEventIds:[...new Set(relatedEventIds)]}:{}),participantIds:[...new Set(participantIds)],sourceIds,resourceIds:[]};ops.push(insert('events',event));}
  const view={id:uuid(),kind:'time',layerId,fact:{kind:'event',id:event.id},resourceIds:[]};ops.push(insert('elements',view,s.id));h.commit('TIME event',ops);return view.id;
}
export function timeline(p,s,{participantId,from,to,category,confidence,minSources=0,includeUnknown=false}={}){
  const a=from?dateBounds({kind:'exact',start:from})[0]:-Infinity,b=to?dateBounds({kind:'exact',start:to})[1]:Infinity;if(a>b)fail('Reversed filter');const facts=new Map(p.events.map(e=>[e.id,e])),layers=new Map(s.layers.map(l=>[l.id,l]));const rows=[];
  for(const e of s.elements){const l=layers.get(e.layerId),f=facts.get(e.fact?.kind==='event'?e.fact.id:null);if(e.kind!=='time'||!l?.visible||l.opacity===0||e.style?.opacity===0||!f||participantId&&!f.participantIds.includes(participantId))continue;const bounds=dateBounds(f.date);if(category&&f.category!==category||confidence&&(f.confidence??'unverified')!==confidence||(f.sourceIds?.length??0)<minSources)continue;if(bounds?(bounds[1]<a||bounds[0]>b):(!includeUnknown&&(from||to)))continue;rows.push({id:e.id,event:f,bounds,opacity:l.opacity*(e.style?.opacity??1)});}return rows.sort((a,b)=>(a.bounds?.[0]??Infinity)-(b.bounds?.[0]??Infinity));
}
export function temporalOverlaps(rows,limit=200){const out=[],seen=new Set(),dated=rows.filter(r=>{if(!r.bounds||seen.has(r.event.id))return false;seen.add(r.event.id);return true;}).sort((a,b)=>a.bounds[0]-b.bounds[0]);for(let i=0;i<dated.length;i++){for(let j=i+1;j<dated.length&&dated[j].bounds[0]<=dated[i].bounds[1];j++){if(dated[i].event.id===dated[j].event.id)continue;if(out.length>=limit)return {pairs:out,truncated:true};out.push([dated[i].id,dated[j].id]);}}return {pairs:out,truncated:false};}
const types=['direct','functional','temporary','ownership','appointment'];
export function structureRelationRecords(project,{layerId,from,to,type,validFrom,validTo,weight}){
  if(from?.fact?.kind!=='entity'||to?.fact?.kind!=='entity'||from.fact.id===to.fact.id||!types.includes(type))fail('Invalid structure endpoints or type');
  if(type==='ownership'&&weight!==undefined&&(!Number.isFinite(weight)||weight<0||weight>100))fail('Invalid ownership share');
  const labels={direct:'Пряме підпорядкування',functional:'Функціональне',temporary:'Тимчасове',ownership:'Власність',appointment:'Призначення'};
  const relation={
    id:uuid(),from:from.fact.id,to:to.fact.id,type:'structure:'+type,label:labels[type],
    direction:'directed',confidence:'unverified',sourceIds:[],resourceIds:[],
    ...(validFrom?{validFrom}:{}),...(validTo?{validTo}:{}),
    ...(type==='ownership'&&weight!==undefined?{weight,weightUnit:'%'}:{}),
  };
  if(type==='direct'&&directLevels([...project.relations,relation]).cyclic)fail('Direct hierarchy cycle');
  const connector={id:uuid(),kind:'connector',layerId,from:from.id,to:to.id,fact:{kind:'relation',id:relation.id},resourceIds:[],style:{stroke:'#315b71',opacity:1}};
  return {relation,connector};
}

export function structureRelation(h,{revision,sheetId,layerId,from,to,type,validFrom,validTo,weight,connection}){
  const s=sheetOf(h,revision,sheetId,'STRUCTURE');
  editable(s,layerId);
  const a=s.elements.find(e=>e.id===from),b=s.elements.find(e=>e.id===to);
  const {relation,connector}=structureRelationRecords(h.project,{layerId,from:a,to:b,type,validFrom,validTo,weight});
  h.commit('STRUCTURE relation',[insert('relations',relation),insert('elements',connection===undefined?connector:{...connector,connection},s.id)]);
  return connector.id;
}
export function directLevels(relations,ids=[]){const nodes=new Set(ids),edges=relations.filter(r=>r.type==='structure:direct');for(const r of edges){nodes.add(r.from);nodes.add(r.to);}const degree=new Map([...nodes].map(id=>[id,0])),adj=new Map([...nodes].map(id=>[id,[]])),levels=new Map([...nodes].map(id=>[id,0]));for(const r of edges){degree.set(r.to,degree.get(r.to)+1);adj.get(r.from).push(r.to);}const q=[...nodes].filter(id=>degree.get(id)===0);for(let i=0;i<q.length;i++){for(const n of adj.get(q[i])){levels.set(n,Math.max(levels.get(n),levels.get(q[i])+1));degree.set(n,degree.get(n)-1);if(!degree.get(n))q.push(n);}}return {levels,cyclic:q.length!==nodes.size};}
export function layoutStructure(h,{revision,sheetId,horizontal=false}){const s=sheetOf(h,revision,sheetId,'STRUCTURE'),nodes=s.elements.filter(e=>e.kind==='shape'&&e.fact?.kind==='entity'&&e.style?.opacity!==0&&s.layers.some(l=>l.id===e.layerId&&l.visible&&l.opacity>0));if(!nodes.length)return false;if(nodes.length>500)fail('Layout limit');if(nodes.some(e=>e.parentGroupId||e.pinned||e.layoutPinned||s.layers.find(l=>l.id===e.layerId).locked))fail('Unlock or ungroup before structure layout');const ids=new Set(nodes.map(e=>e.id)),facts=new Map(h.project.relations.map(r=>[r.id,r]));const rel=s.elements.filter(e=>e.kind==='connector'&&e.style?.opacity!==0&&s.layers.some(l=>l.id===e.layerId&&l.visible&&l.opacity>0)&&ids.has(e.from)&&ids.has(e.to)&&facts.get(e.fact?.id)?.type==='structure:direct').map(e=>({from:e.from,to:e.to,type:'structure:direct'}));const {levels,cyclic}=directLevels(rel,[...ids]);if(cyclic)fail('Direct hierarchy cycle');const groups=new Map(),parents=new Map(nodes.map(e=>[e.id,[]]));for(const r of rel)parents.get(r.to).push(r.from);for(const e of nodes){const level=levels.get(e.id);if(!groups.has(level))groups.set(level,[]);groups.get(level).push(e);}
  // Group children by parent position; center each rank and use real dimensions.
  const crossSize=e=>horizontal?e.geometry.h:e.geometry.w,mainSize=e=>horizontal?e.geometry.w:e.geometry.h,gap=horizontal?80:70,mainGap=horizontal?70:80;
  const widths=[...groups.values()].map(row=>row.reduce((n,e)=>n+crossSize(e),0)+Math.max(0,row.length-1)*gap),maxWidth=Math.max(...widths),cross=new Map(),ops=[];let main=100;
  for(const level of [...groups.keys()].sort((a,b)=>a-b)){const row=groups.get(level);const center=e=>{const known=parents.get(e.id).filter(id=>cross.has(id));return known.length?known.reduce((sum,id)=>sum+cross.get(id),0)/known.length:Infinity;};row.sort((a,b)=>{const d=center(a)-center(b);return Number.isNaN(d)||d===0?(horizontal?a.geometry.y-b.geometry.y:a.geometry.x-b.geometry.x)||a.id.localeCompare(b.id):d;});const width=row.reduce((n,e)=>n+crossSize(e),0)+(row.length-1)*gap;let cursor=100+(maxWidth-width)/2;for(const e of row){cross.set(e.id,cursor+crossSize(e)/2);ops.push(replace('elements',{...e,geometry:{...e.geometry,x:horizontal?main:cursor,y:horizontal?cursor:main}},s.id));cursor+=crossSize(e)+gap;}main+=Math.max(...row.map(mainSize))+mainGap;}return h.commit('STRUCTURE layout',ops);}
// Known path products only, never a claim of complete beneficial ownership.
export function knownOwnership(p,owner,target,asOf){
  if(!p.entities.some(e=>e.id===owner)||!p.entities.some(e=>e.id===target)||owner===target)fail('Invalid ownership endpoints');dateBounds({kind:'exact',start:asOf});if(!/^\d{4}-\d{2}-\d{2}$/.test(asOf))fail('Use exact calendar date');
  const edges=p.relations.filter(r=>r.type==='structure:ownership'&&(!r.validFrom||r.validFrom<=asOf)&&(!r.validTo||r.validTo>=asOf));const adj=new Map(),incoming=new Map(),seen=new Set();
  for(const r of edges){const key=r.from+'|'+r.to;if(seen.has(key)||!r.validFrom||r.confidence!=='confirmed'||r.weightUnit!=='%'||!Number.isFinite(r.weight)||r.weight<0||r.weight>100)return {status:'insufficient',reason:'Unconfirmed, undated, duplicate or missing share'};seen.add(key);if(!adj.has(r.from))adj.set(r.from,[]);adj.get(r.from).push(r);incoming.set(r.to,(incoming.get(r.to)??0)+r.weight);if(incoming.get(r.to)>100+1e-8)return {status:'insufficient',reason:'Incoming shares exceed 100%'};}
  const {levels,cyclic}=directLevels(edges.map(r=>({...r,type:'structure:direct'})),p.entities.map(e=>e.id));if(cyclic)return {status:'insufficient',reason:'Cyclic ownership'};const shares=new Map([[owner,1]]);for(const [id] of [...levels].sort((a,b)=>a[1]-b[1]))for(const r of adj.get(id)??[])shares.set(r.to,(shares.get(r.to)??0)+(shares.get(id)??0)*r.weight/100);return {status:'partial',knownPercent:(shares.get(target)??0)*100,reason:'Sum of products of recorded shares; completeness and common denominator not established'};
}

export function validateEventDetails(e){for(const [key,max] of [['description',20000],['category',200]])if(e[key]!==undefined&&(typeof e[key]!=='string'||e[key].length>max))fail('Invalid event details');if(e.color!==undefined&&(typeof e.color!=='string'||!/^#[0-9a-f]{6}$/i.test(e.color)))fail('Invalid event color');if(e.confidence!==undefined&&!['confirmed','hypothesis','disputed','unverified'].includes(e.confidence))fail('Invalid event confidence');if(e.relatedEventIds!==undefined&&(!Array.isArray(e.relatedEventIds)||e.relatedEventIds.length>100||e.relatedEventIds.some(id=>typeof id!=='string'||! /^[A-Za-z0-9_-]{1,128}$/.test(id))||new Set(e.relatedEventIds).size!==e.relatedEventIds.length))fail('Invalid event links');if(e.photoData!==undefined){if(typeof e.photoData!=='string'||e.photoData.length>950000)fail('Event photo limit');validateMedia({kind:'rasterImage',geometry:{x:0,y:0,w:100,h:100},label:'Photo',image:{data:e.photoData,fit:'cover',rotation:0,opacity:1}},{module:'FREE'});}return e;}
export function updateEvent(h,{revision,sheetId,id,label,date,description='',category='',color='#29758a',participantIds,sourceIds,photoData,confidence,relatedEventIds}){
 const s=sheetOf(h,revision,sheetId,'TIME'),v=s.elements.find(e=>e.id===id&&e.kind==='time');if(!v)fail('Select an event');editable(s,v.layerId);
 const e=h.project.events.find(e=>e.id===v.fact?.id);if(!e||typeof label!=='string'||!label.trim()||label.length>500)fail('Invalid event label');dateBounds(date);const next={...e,label,date,description,category,color,...(participantIds?{participantIds:[...new Set(participantIds)]}:{}),...(sourceIds?{sourceIds:[...new Set(sourceIds)]}:{}),...(confidence!==undefined?{confidence}:{}),...(relatedEventIds!==undefined?{relatedEventIds:[...new Set(relatedEventIds)]}:{})};if(photoData===null)delete next.photoData;else if(photoData!==undefined)next.photoData=photoData;validateEventDetails(next);return h.commit('Edit event',[replace('events',next)]);
}
export function setTimelineView(h,{revision,sheetId,mode}){const s=sheetOf(h,revision,sheetId,'TIME');if(!['cards','scale','lanes','density','compare'].includes(mode))fail('Invalid timeline view');return h.commit('Timeline view',[replace('sheets',{...s,timelineView:mode})]);}

export function validateTimelineSettings(v){if(!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).some(k=>!['from','to','category','confidence','minSources','participantId','includeUnknown','group','links','compact','compareFrom','compareTo'].includes(k)))fail('Invalid timeline settings');for(const k of ['from','to','compareFrom','compareTo'])if(v[k]!==undefined)dateBounds({kind:'exact',start:v[k]});for(const [a,b] of [['from','to'],['compareFrom','compareTo']])if(v[a]&&v[b]&&dateBounds({kind:'exact',start:v[a]})[0]>dateBounds({kind:'exact',start:v[b]})[1])fail('Reversed period');for(const k of ['category','participantId'])if(v[k]!==undefined&&(typeof v[k]!=='string'||v[k].length>200))fail('Invalid timeline filter');if(v.confidence!==undefined&&!['confirmed','hypothesis','disputed','unverified'].includes(v.confidence))fail('Invalid confidence');if(v.minSources!==undefined&&(!Number.isInteger(v.minSources)||v.minSources<0||v.minSources>10000))fail('Invalid source count');if(v.group!==undefined&&!['category','confidence','none'].includes(v.group))fail('Invalid lanes');for(const k of ['includeUnknown','links','compact'])if(v[k]!==undefined&&typeof v[k]!=='boolean')fail('Invalid timeline option');return v;}
export function setTimelineSettings(h,{revision,sheetId,settings}){const s=sheetOf(h,revision,sheetId,'TIME');validateTimelineSettings(settings);return h.commit('Timeline settings',[replace('sheets',{...s,timelineSettings:structuredClone(settings)})]);}
// An explicit filter defines the visible UTC scale, not just inclusion.
// Long events spanning the filter are clipped only for drawing; facts stay intact.
export function timelineRange(rows,settings={}){
 let min=Infinity,max=-Infinity;
 for(const r of rows)if(r.bounds){min=Math.min(min,r.bounds[0]);max=Math.max(max,r.bounds[1]);}
 const from=settings.from?dateBounds({kind:'exact',start:settings.from})[0]:undefined,to=settings.to?dateBounds({kind:'exact',start:settings.to})[1]:undefined;
 if(!Number.isFinite(min)&&from===undefined&&to===undefined)return null;
 const start=from??(Number.isFinite(min)?min:to),end=to??(Number.isFinite(max)?max:from);
 return {start,end:Math.max(start,end),span:Math.max(1,end-start)};
}
export function clipTimelineBounds(bounds,range){
 if(!bounds||!range||bounds[1]<range.start||bounds[0]>range.end)return null;
 return {start:Math.max(bounds[0],range.start),end:Math.min(bounds[1],range.end),before:bounds[0]<range.start,after:bounds[1]>range.end};
}
export function formatTimelineTick(value,step){
 const iso=new Date(value).toISOString();
 return iso.slice(0,step>=day?10:step>=60000?16:step>=1000?19:23).replace('T',' ');
}
export function timelineTicks(range,count=5){
 if(!range)return [];
 const span=range.end-range.start,n=Math.min(Math.max(1,count-1),Math.max(1,span)),step=span/n;
 return Array.from({length:span===0?1:n+1},(_,i)=>{const value=Math.round(range.start+step*i);return {value,label:formatTimelineTick(value,step)};});
}
export function timelineDensity(rows,count=12,settings={}){
 if(!Number.isInteger(count)||count<1||count>60)fail('Invalid bins');
 const dated=rows.filter(r=>r.bounds),unknown=rows.length-dated.length;
 const range=timelineRange(settings.from||settings.to?dated:dated.map(r=>({...r,bounds:[r.bounds[0],r.bounds[0]]})),settings);
 if(!range)return {bins:[],unknown,carriedIn:0};
 const {start,end}=range,step=Math.max(1,Math.ceil((end-start+1)/count)),bins=Array.from({length:Math.min(count,Math.floor((end-start)/step)+1)},(_,i)=>({start:start+i*step,end:Math.min(end,start+(i+1)*step-1),count:0}));
 let carriedIn=0;
 for(const r of dated){const t=r.bounds[0];if(t<start){carriedIn++;continue;}if(t>end)continue;bins[Math.min(bins.length-1,Math.floor((t-start)/step))].count++;}
 return {bins,unknown,carriedIn};
}
export function compareTimelinePeriods(p,s,settings=s.timelineSettings??{}){const {from,to,compareFrom,compareTo}=settings;if(!from||!to||!compareFrom||!compareTo)return null;const filters={...settings,includeUnknown:false},a=timeline(p,s,filters),b=timeline(p,s,{...filters,from:compareFrom,to:compareTo}),counts=new Map();for(const [key,items] of [['a',a],['b',b]])for(const r of items){const category=r.event.category||'Інші події',row=counts.get(category)??{category,a:0,b:0};row[key]++;counts.set(category,row);}return {a:a.length,b:b.length,rows:[...counts.values()].sort((a,b)=>a.category<b.category?-1:a.category>b.category?1:0)};}


// Compare only the represented positions and assignments. Missing records
// are not proof that a position is vacant.
export function compareStaffing(p,s,from,to){
 if(s.module!=='STRUCTURE'||![from,to].every(v=>/^\d{4}-\d{2}-\d{2}$/.test(v))||from>to)fail('Виберіть дві дати у хронологічному порядку');
 for(const start of [from,to])dateBounds({kind:'exact',start});
 const layers=new Set(s.layers.filter(l=>l.visible&&l.opacity>0).map(l=>l.id));
 const visible=s.elements.filter(e=>layers.has(e.layerId)&&e.style?.opacity!==0);
 const facts=new Map(p.entities.map(f=>[f.id,f.label]));
 const nodes=new Map(visible.filter(e=>e.fact?.kind==='entity').map(e=>[e.id,e.fact.id]));
 const relations=new Map(p.relations.filter(r=>r.type==='structure:appointment').map(r=>[r.id,r]));
 const positions=new Map(),ignored=new Set();
 for(const e of visible){
  if(e.kind!=='connector'||e.fact?.kind!=='relation')continue;
  const r=relations.get(e.fact.id);
  if(!r||nodes.get(e.from)!==r.from||nodes.get(e.to)!==r.to)continue;
  if(!positions.has(r.from))positions.set(r.from,[new Set(),new Set()]);
  if(!r.validFrom&&!r.validTo){ignored.add(r.id);continue;}
  [from,to].forEach((date,i)=>{
   if((!r.validFrom||r.validFrom<=date)&&(!r.validTo||r.validTo>=date))positions.get(r.from)[i].add(r.to);
  });
 }
 const rows=[...positions].map(([id,[a,b]])=>({
  name:facts.get(id),before:[...a].map(x=>facts.get(x)),after:[...b].map(x=>facts.get(x)),
  changed:a.size!==b.size||[...a].some(x=>!b.has(x))
 }));
 return {rows,undated:ignored.size,filled:positions.size?rows.filter(r=>r.after.length).length:0};
}

// Intervals refer to coverage in the supplied records, not inactivity.
export function timelineGaps(rows,minDays=1){
 if(!Number.isFinite(minDays)||minDays<0)fail('Задайте невід’ємну кількість днів');
 const ordered=rows.filter(r=>r.bounds).sort((a,b)=>a.bounds[0]-b.bounds[0]);
 const result=[];let last;
 for(const row of ordered){
  if(last){
   const start=last.bounds[1]+1,end=row.bounds[0]-1,duration=end-start+1;
   if(duration>0&&duration>=minDays*86400000)result.push({start,end,days:duration/86400000,from:last.event.label,to:row.event.label});
  }
  if(!last||last.bounds[1]<row.bounds[1])last=row;
 }
 return result;
}
