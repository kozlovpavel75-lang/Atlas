import {uuid} from './ids.mjs';
const fail=m=>{throw Error(m);};
const kinds=['wall','room','dimension','callout','door','window','furniture','stairs','column','route','marker'];
export const PLAN_NAMES=Object.freeze({wall:'Стіна',room:'Кімната',door:'Двері',window:'Вікно',dimension:'Розмір',callout:'Виноска',furniture:'Меблі',stairs:'Сходи',column:'Колона',route:'Маршрут',marker:'Позначка'});
export const PLAN_SYMBOLS=Object.freeze({generic:'Меблі',monitor:'Монітор',printer:'Принтер',projector:'Проєктор',screen:'Екран',ups:'ДБЖ',board:'Дошка',desk:'Робоче місце',meeting:'Переговорний стіл',sofa:'Диван',cabinet:'Шафа',plant:'Рослина',server:'Стелаж / сервер',bed:'Ліжко',chair:'Крісло',sink:'Мийка',toilet:'Санвузол',counter:'Стійка',rack:'Стелаж',appliance:'Техніка'});
export const PLAN_ZONES=Object.freeze({neutral:['Нейтральна','#e9f0f2'],admin:['Адміністративна','#f4ead2'],work:['Робоча','#e4eee0'],storage:['Складська','#dceaf4'],technical:['Технічна','#e9e0f1'],public:['Громадська','#f4e1dc']});
function validatePlanAppearance(e){if(e.rotation!==undefined&&(e.mark!=='furniture'||!Number.isFinite(e.rotation)||Math.abs(e.rotation)>360))fail('Invalid furniture rotation');if(e.symbol!==undefined&&(e.mark!=='furniture'||!Object.hasOwn(PLAN_SYMBOLS,e.symbol)))fail('Invalid furniture symbol');if(e.zone!==undefined&&(e.mark!=='room'||!Object.hasOwn(PLAN_ZONES,e.zone)))fail('Invalid room zone');if(e.routeColor!==undefined&&(e.mark!=='route'||typeof e.routeColor!=='string'||!/^#[0-9a-f]{6}$/i.test(e.routeColor)))fail('Invalid route color');}
const point=p=>{if(!Array.isArray(p)||p.length!==2||p.some(n=>!Number.isFinite(n)||Math.abs(n)>1e6))fail('Invalid plan point');return p;};
const label=v=>{if(typeof v!=='string'||v.length>500)fail('Invalid label');return v;};
const pos=n=>Number.isFinite(n)&&n>0&&n<=1e6;
export function validateFlowPlan(s,sheets){
  if(s.planScale!==undefined&&(s.module!=='PLAN'||!pos(s.planScale)))fail('Invalid plan scale');
  for(const e of s.elements){
    if(e.kind==='flowLane'){if(s.module!=='FLOW'||!e.geometry||!pos(e.geometry.w)||!pos(e.geometry.h)||![e.geometry.x,e.geometry.y].every(n=>Number.isFinite(n)&&Math.abs(n)<=1e6))fail('Invalid swimlane');label(e.label);}
    if(e.process!==undefined){const p=e.process;if(s.module!=='FLOW'||e.kind!=='shape'||!p||Object.keys(p).some(k=>!['role','assignee','description','duration','targetSheetId'].includes(k))||!['start','end','step','decision','subprocess'].includes(p.role))fail('Invalid process card');for(const k of ['assignee','description'])if(typeof p[k]!=='string'||p[k].length>10000)fail('Invalid process field');if(p.duration!==undefined&&(!Number.isFinite(p.duration)||p.duration<0))fail('Invalid duration');if(p.targetSheetId!==undefined&&(p.role!=='subprocess'||p.targetSheetId===s.id||!sheets.has(p.targetSheetId)))fail('Invalid subprocess sheet');}
    if(e.kind==='planMark'){if(s.module!=='PLAN'||!kinds.includes(e.mark)||!Array.isArray(e.points)||e.points.length<(e.mark==='marker'?1:2)||e.points.length>500||e.mark==='room'&&e.points.length<3||!['room','route'].includes(e.mark)&&e.points.length!==(e.mark==='marker'?1:2))fail('Invalid plan mark');e.points.forEach(point);label(e.label);if(e.thickness!==undefined&&(!Number.isFinite(e.thickness)||e.thickness<1||e.thickness>100))fail('Invalid wall thickness');if(e.flip!==undefined&&typeof e.flip!=='boolean')fail('Invalid door direction');validatePlanAppearance(e);}
  }
}
function get(h,r,id,module){if(h.project.revision!==r)fail('Stale revision');const s=h.project.sheets.find(s=>s.id===id);if(s?.module!==module)fail(module+' sheet required');return s;}
function layer(s,id){const l=s.layers.find(l=>l.id===id);if(!l?.visible||l.locked||l.opacity===0)fail('Layer not editable');}
const insert=(s,e)=>({action:'insert',collection:'elements',sheetId:s.id,record:e});
export function addLane(h,{revision,sheetId,layerId,label:name,geometry}){const s=get(h,revision,sheetId,'FLOW');layer(s,layerId);const e={id:uuid(),kind:'flowLane',layerId,label:name,geometry,resourceIds:[]};h.commit('FLOW lane',[insert(s,e)]);return e.id;}
export function setProcess(h,{revision,sheetId,id,process}){const s=get(h,revision,sheetId,'FLOW'),e=s.elements.find(e=>e.id===id);if(e?.kind!=='shape')fail('Select process shape');layer(s,e.layerId);return h.commit('FLOW card',[{action:'replace',collection:'elements',sheetId,id,record:{...e,process}}]);}
// Graph checks describe diagram structure, not whether a real process is correct.
export function checkFlow(s){const layers=new Map((s.layers??[]).map(l=>[l.id,l])),visible=e=>(!s.layers||layers.get(e.layerId)?.visible&&layers.get(e.layerId)?.opacity>0)&&e.style?.opacity!==0,all=new Map(s.elements.map(e=>[e.id,e])),nodes=s.elements.filter(e=>e.kind==='shape'&&visible(e)),ids=new Set(nodes.map(e=>e.id)),out=new Map(nodes.map(e=>[e.id,new Set()])),incoming=new Map(nodes.map(e=>[e.id,0])),warnings=[];for(const e of s.elements.filter(e=>e.kind==='connector'&&visible(e))){if([e.from,e.to].some(id=>all.has(id)&&!visible(all.get(id))))continue;if(!ids.has(e.from)||!ids.has(e.to)){warnings.push('Unsupported endpoint: '+e.id);continue;}if(out.get(e.from).has(e.to))continue;out.get(e.from).add(e.to);incoming.set(e.to,incoming.get(e.to)+1);}
  for(const e of nodes){const role=e.process?.role,a=incoming.get(e.id),b=out.get(e.id).size;if(!a&&!b)warnings.push('Isolated: '+e.id);else if(!b&&role!=='end')warnings.push('Dead end: '+e.id);if(role==='decision'&&b<2)warnings.push('Decision needs branches: '+e.id);if(role==='start'&&a||role==='end'&&b)warnings.push('Unexpected direction: '+e.id);}
  // Report disconnected branches only when the author explicitly marks endpoints.
  const walk=(seeds,adj)=>{const seen=new Set(seeds),queue=[...seeds];for(let i=0;i<queue.length;i++)for(const id of adj.get(queue[i]))if(!seen.has(id)){seen.add(id);queue.push(id);}return seen;};
  const starts=nodes.filter(e=>e.process?.role==='start').map(e=>e.id),ends=nodes.filter(e=>e.process?.role==='end').map(e=>e.id);
  if(starts.length){const seen=walk(starts,out);for(const e of nodes)if(!seen.has(e.id))warnings.push('Unreachable from start: '+e.id);}
  if(ends.length){const reverse=new Map(nodes.map(e=>[e.id,new Set()]));for(const [id,targets] of out)for(const target of targets)reverse.get(target).add(id);const seen=walk(ends,reverse);for(const e of nodes)if(!seen.has(e.id))warnings.push('No path to end: '+e.id);}
  const q=nodes.filter(e=>incoming.get(e.id)===0).map(e=>e.id);for(let i=0;i<q.length;i++)for(const n of out.get(q[i])){incoming.set(n,incoming.get(n)-1);if(!incoming.get(n))q.push(n);}if(q.length!==nodes.length)warnings.push('Cycle present (may be intentional)');return warnings;}
export function calibratePlan(h,{revision,sheetId,a,b,meters}){const s=get(h,revision,sheetId,'PLAN'),d=Math.hypot(point(a)[0]-point(b)[0],a[1]-b[1]);if(!pos(meters)||!d||!pos(meters/d))fail('Invalid calibration');return h.commit('PLAN scale',[{action:'replace',collection:'sheets',id:s.id,record:{...s,planScale:meters/d}}]);}
export function addPlanMark(h,{revision,sheetId,layerId,mark,points,label:name,thickness,flip,symbol,zone,routeColor,rotation}){const s=get(h,revision,sheetId,'PLAN');layer(s,layerId);validatePlanDrawing(mark,points);const e={id:uuid(),kind:'planMark',layerId,mark,points,label:name,...(thickness!==undefined?{thickness}:{}),...(flip!==undefined?{flip}:{}),...(symbol!==undefined?{symbol}:{}),...(zone!==undefined?{zone}:{}),...(routeColor!==undefined?{routeColor}:{}),...(rotation!==undefined?{rotation}:{}),resourceIds:[]};validatePlanAppearance(e);h.commit('PLAN mark',[insert(s,e)]);return e.id;}
export function planMeasure(points,scale,closed=false){if(!pos(scale)||!Array.isArray(points)||points.length<2)fail('Calibrate plan first');points.forEach(point);let length=0,area=0;const n=closed?points.length:points.length-1;for(let i=0;i<n;i++){const [x,y]=points[i],[u,v]=points[(i+1)%points.length];length+=Math.hypot(u-x,v-y);const [ox,oy]=points[0];area+=(x-ox)*(v-oy)-(u-ox)*(y-oy);}return {meters:length*scale,...(closed?{squareMeters:Math.abs(area)*scale*scale/2}:{})};}
// Deliberately small, editable Mermaid profile. Reject anything outside it.
export function importFlow(h,{revision,sheetId,layerId,text}){const s=get(h,revision,sheetId,'FLOW');layer(s,layerId);if(typeof text!=='string'||text.length>50000)fail('Import size limit');const lines=text.trim().split(/\r?\n/).map(x=>x.trim()).filter(Boolean);if(lines[0]==='@startuml'){
    if(lines.at(-1)!=='@enduml')fail('Очікується @enduml');
    const flow=['flowchart TD'];
    for(const stmt of lines.slice(1,-1)){
      if(stmt==='left to right direction'){flow[0]='flowchart LR';continue;}
      const n=stmt.match(/^(?:rectangle|component|usecase)\s+"([^"\[\]]{1,500})"\s+as\s+([A-Za-z][A-Za-z0-9_]{0,63})$/);
      if(n){flow.push(n[2]+'['+n[1]+']');continue;}
      if(/^[A-Za-z]\w*\s*-->\s*[A-Za-z]\w*$/.test(stmt)){flow.push(stmt);continue;}
      fail('Непідтримана інструкція PlantUML: '+stmt.slice(0,100));
    }
    lines.splice(0,lines.length,...flow);
  }
  const header=lines.shift()??'';if(!/^flowchart (TD|TB|LR)$/.test(header))fail('Expected flowchart TD, TB or LR');const nodes=new Map(),edges=[],edgeKeys=new Set();
  for(const line of lines){const n=line.match(/^([A-Za-z][A-Za-z0-9_]{0,63})\[([^\[\]\r\n]{1,500})\]$/),e=line.match(/^([A-Za-z][A-Za-z0-9_]{0,63})\s*-->\s*([A-Za-z][A-Za-z0-9_]{0,63})$/);if(n){if(nodes.has(n[1]))fail('Duplicate node');nodes.set(n[1],n[2]);}else if(e){const key=e[1]+'>'+e[2];if(!edgeKeys.has(key)){edgeKeys.add(key);edges.push(e.slice(1));}}else fail('Unsupported Mermaid statement: '+line.slice(0,100));}
  if(!nodes.size||nodes.size>200||edges.length>500||edges.some(([a,b])=>!nodes.has(a)||!nodes.has(b)||a===b))fail('Invalid graph or unsupported self-loop');const views=new Map(),ops=[];const degree=new Map([...nodes.keys()].map(k=>[k,0])),next=new Map([...nodes.keys()].map(k=>[k,[]])),levels=new Map([...nodes.keys()].map(k=>[k,0]));for(const [a,b] of edges){degree.set(b,degree.get(b)+1);next.get(a).push(b);}const q=[...nodes.keys()].filter(k=>degree.get(k)===0);for(let i=0;i<q.length;i++)for(const b of next.get(q[i])){levels.set(b,Math.max(levels.get(b),levels.get(q[i])+1));degree.set(b,degree.get(b)-1);if(!degree.get(b))q.push(b);}const resolved=new Set(q),lastLevel=Math.max(0,...q.map(k=>levels.get(k))),counts=new Map(),lr=header.endsWith('LR');let i=0;for(const [key,name] of nodes){const id=uuid();views.set(key,id);const level=resolved.has(key)?levels.get(key):lastLevel+1+Math.floor(i++/5),slot=counts.get(level)??0;counts.set(level,slot+1);ops.push(insert(s,{id,kind:'shape',shape:'rect',layerId,label:name,geometry:{x:100+(lr?level:slot)*240,y:100+(lr?slot:level)*130,w:190,h:75},resourceIds:[]}));}for(const [a,b] of edges)ops.push(insert(s,{id:uuid(),kind:'connector',layerId,from:views.get(a),to:views.get(b),resourceIds:[],label:''}));h.commit('FLOW import Mermaid',ops);return [...views.values()];}

export function validatePlanDrawing(mark,points){if(!kinds.includes(mark))fail('Invalid plan mark');if(mark==='marker'){if(!Array.isArray(points)||points.length!==1)fail('One marker point required');points.forEach(point);return points;}if(!Array.isArray(points)||points.length<2||points.length>500||!['room','route'].includes(mark)&&points.length!==2)fail('Invalid plan points');points.forEach(point);if(points.some((p,i)=>i>0&&p[0]===points[i-1][0]&&p[1]===points[i-1][1]))fail('Точки збігаються');if(['furniture','stairs','column'].includes(mark)&&(points[0][0]===points[1][0]||points[0][1]===points[1][1]))fail('Потрібні два протилежні кути');if(mark==='room'){if(points.length<3)fail('Потрібні три вершини');if(new Set(points.map(p=>p.join(','))).size!==points.length)fail('Вершини кімнати збігаються');const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);const on=(a,b,c)=>Math.abs(cross(a,b,c))<1e-8&&c[0]>=Math.min(a[0],b[0])&&c[0]<=Math.max(a[0],b[0])&&c[1]>=Math.min(a[1],b[1])&&c[1]<=Math.max(a[1],b[1]);const intersects=(a,b,c,d)=>cross(a,b,c)*cross(a,b,d)<0&&cross(c,d,a)*cross(c,d,b)<0||on(a,b,c)||on(a,b,d)||on(c,d,a)||on(c,d,b);let area=0;for(let i=0;i<points.length;i++){const a=points[i],b=points[(i+1)%points.length];area+=a[0]*b[1]-a[1]*b[0];for(let j=i+2;j<points.length;j++){if(i===0&&j===points.length-1)continue;if(intersects(a,b,points[j],points[(j+1)%points.length]))fail('Контур кімнати перетинає сам себе');}}if(Math.abs(area)<1e-8)fail('Кімната має нульову площу');}return points;}
export function planDrawPoints(mode,points){if(!Array.isArray(points)||!points.length||points.length>500)fail('Invalid plan points');points.forEach(point);
 if(mode==='room-rect'){if(points.length!==2)fail('Вкажіть два кути');const [a,b]=points;if(a[0]===b[0]||a[1]===b[1])fail('Занадто мала кімната');return {mark:'room',points:validatePlanDrawing('room',[a,[b[0],a[1]],b,[a[0],b[1]]])};}
 if(mode==='marker')return {mark:mode,points:validatePlanDrawing(mode,points)};
 if(!kinds.includes(mode))fail('Invalid plan tool');if(mode==='room'&&points.length<3||mode==='route'&&points.length<2||!['room','route'].includes(mode)&&points.length!==2)fail('Недостатньо точок');
 if(points.every(p=>p[0]===points[0][0]&&p[1]===points[0][1]))fail('Занадто малий об’єкт');return {mark:mode,points:validatePlanDrawing(mode,points)};
}
export function updatePlanMark(h,{revision,sheetId,id,points,label:name,thickness,flip,symbol,zone,routeColor,rotation}){const s=get(h,revision,sheetId,'PLAN'),e=s.elements.find(e=>e.id===id&&e.kind==='planMark');if(!e)fail('Select plan object');layer(s,e.layerId);if(points!==undefined)validatePlanDrawing(e.mark,points);return h.commit('Edit plan object',[{action:'replace',collection:'elements',sheetId,id,record:{...e,...(points!==undefined?{points}:{}),...(name!==undefined?{label:name}:{}),...(thickness!==undefined?{thickness}:{}),...(flip!==undefined?{flip}:{}),...(symbol!==undefined?{symbol}:{}),...(zone!==undefined?{zone}:{}),...(routeColor!==undefined?{routeColor}:{}),...(rotation!==undefined?{rotation}:{})}}]);}
export function planSnap(p,elements,tolerance=10){point(p);if(!Number.isFinite(tolerance)||tolerance<0)fail('Invalid snap tolerance');let best=p,dist=tolerance;for(const e of elements){if(e.kind!=='planMark'||!['wall','room'].includes(e.mark))continue;for(const q of e.points){const d=Math.hypot(q[0]-p[0],q[1]-p[1]);if(d<=dist){best=q;dist=d;}}for(let i=0;i<(e.mark==='wall'?1:e.points.length);i++){const a=e.points[i],b=e.points[(i+1)%e.points.length],dx=b[0]-a[0],dy=b[1]-a[1],n=dx*dx+dy*dy;if(n){const t=Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/n)),q=[a[0]+dx*t,a[1]+dy*t],d=Math.hypot(q[0]-p[0],q[1]-p[1]);if(d<dist){best=q;dist=d;}}}}return [...best];}

const rectangleBounds=points=>{validatePlanDrawing('room',points);if(points.length!==4)fail('Потрібна прямокутна кімната');const x=points.map(p=>p[0]),y=points.map(p=>p[1]),a=Math.min(...x),b=Math.min(...y),c=Math.max(...x),d=Math.max(...y);if(c<=a||d<=b||new Set(points.map(p=>p.join(','))).size!==4||points.some(q=>![a,c].includes(q[0])||![b,d].includes(q[1])))fail('Потрібна прямокутна кімната');return [a,b,c,d];};
const rectPoints=([a,b,c,d])=>[[a,b],[c,b],[c,d],[a,d]];
export function splitPlanRoom(h,{revision,sheetId,id,axis='x',ratio=.5}){const s=get(h,revision,sheetId,'PLAN'),e=s.elements.find(e=>e.id===id&&e.mark==='room');if(!e)fail('Виберіть кімнату');layer(s,e.layerId);if(!['x','y'].includes(axis)||!Number.isFinite(ratio)||ratio<.05||ratio>.95)fail('Invalid division');const [a,b,c,d]=rectangleBounds(e.points),z=axis==='x'?a+(c-a)*ratio:b+(d-b)*ratio,parts=axis==='x'?[[a,b,z,d],[z,b,c,d]]:[[a,b,c,z],[a,z,c,d]],newId=uuid();h.commit('Split room',[{action:'replace',collection:'elements',sheetId,id,record:{...e,points:rectPoints(parts[0])}},{action:'insert',collection:'elements',sheetId,record:{id:newId,kind:'planMark',mark:'room',layerId:e.layerId,label:'Кімната',points:rectPoints(parts[1]),resourceIds:[],...(e.zone?{zone:e.zone}:{})}}]);return [id,newId];}
export function mergePlanRooms(h,{revision,sheetId,ids}){const s=get(h,revision,sheetId,'PLAN');if(!Array.isArray(ids)||ids.length!==2||ids[0]===ids[1])fail('Виберіть дві кімнати');const [a,b]=ids.map(id=>s.elements.find(e=>e.id===id&&e.kind==='planMark'&&e.mark==='room'));if(!a||!b||a.layerId!==b.layerId||b.resourceIds?.length||b.fact||b.parentGroupId||a.parentGroupId)fail('Потрібні дві суміжні кімнати одного шару без зв’язків');layer(s,a.layerId);const x=rectangleBounds(a.points),y=rectangleBounds(b.points),horizontal=x[1]===y[1]&&x[3]===y[3]&&(x[2]===y[0]||y[2]===x[0]),vertical=x[0]===y[0]&&x[2]===y[2]&&(x[3]===y[1]||y[3]===x[1]);if(!horizontal&&!vertical)fail('Кімнати мають утворювати прямокутник');const points=rectPoints([Math.min(x[0],y[0]),Math.min(x[1],y[1]),Math.max(x[2],y[2]),Math.max(x[3],y[3])]);h.commit('Merge rooms',[{action:'replace',collection:'elements',sheetId,id:a.id,record:{...a,points}},{action:'remove',collection:'elements',sheetId,id:b.id}]);return a.id;}
export function dimensionPlanRoom(h,{revision,sheetId,id,offset=26}){const s=get(h,revision,sheetId,'PLAN'),e=s.elements.find(e=>e.id===id&&e.mark==='room');if(!e)fail('Виберіть кімнату');layer(s,e.layerId);if(!s.planScale)fail('Спочатку встановіть масштаб');if(!Number.isFinite(offset)||offset<8||offset>500)fail('Invalid offset');const [a,b,c,d]=rectangleBounds(e.points),lines=[[[a,b-offset],[c,b-offset]],[[c+offset,b],[c+offset,d]]],records=lines.map(points=>({id:uuid(),kind:'planMark',mark:'dimension',layerId:e.layerId,label:'',points,resourceIds:[]}));h.commit('Room dimensions',records.map(record=>insert(s,record)));return records.map(e=>e.id);}

// Place a standard-width opening on the closest visible wall or room edge.
export function openingOnWall(elements,p,{width=45,tolerance=14}={}){
 point(p);if(!pos(width)||!Number.isFinite(tolerance)||tolerance<0)fail('Invalid opening placement');
 let best=null,nearest=tolerance;
 for(const e of elements){
  if(e.kind!=='planMark'||!['wall','room'].includes(e.mark))continue;
  for(let i=0;i<(e.mark==='wall'?1:e.points.length);i++){
   const a=e.points[i],b=e.points[(i+1)%e.points.length],dx=b[0]-a[0],dy=b[1]-a[1],length=Math.hypot(dx,dy);
   if(length<width+2)continue;
   const t=Math.max(width/2/length,Math.min(1-width/2/length,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/(length*length)));
   const c=[a[0]+dx*t,a[1]+dy*t],distance=Math.hypot(p[0]-c[0],p[1]-c[1]);
   if(distance>nearest)continue;
   const points=[[-1],[1]].map(([sign])=>[c[0]+sign*dx*width/2/length,c[1]+sign*dy*width/2/length]);
   const u=[dx/length,dy/length],project=q=>(q[0]-c[0])*u[0]+(q[1]-c[1])*u[1],offset=q=>Math.abs((q[0]-c[0])*u[1]-(q[1]-c[1])*u[0]);
   if(elements.some(o=>{if(o.kind!=='planMark'||!['door','window'].includes(o.mark))return false;const [a,b]=o.points;if(offset(a)>1e-4||offset(b)>1e-4)return false;const lo=Math.min(project(a),project(b)),hi=Math.max(project(a),project(b));return lo<width/2+4&&hi>-width/2-4;}))continue;
   best={points,thickness:e.thickness??6};nearest=distance;
  }
 }
 return best;
}


export function roomSchedule(s){
 if(s.module!=='PLAN'||!pos(s.planScale))fail('Спочатку задайте масштаб плану');
 const layers=new Set(s.layers.filter(l=>l.visible&&l.opacity>0).map(l=>l.id));
 const rooms=s.elements.filter(e=>e.kind==='planMark'&&e.mark==='room'&&layers.has(e.layerId)&&e.style?.opacity!==0)
  .map((e,i)=>({name:e.label||'Кімната '+(i+1),...planMeasure(e.points,s.planScale,true)}));
 return {rooms,area:rooms.reduce((sum,r)=>sum+r.squareMeters,0)};
}

// Import a single process as graphics. Never evaluate expressions or scripts.
export function bpmnGraph(text,parse){
 if(typeof text!=='string'||text.length>2000000||/<!DOCTYPE|<!ENTITY/i.test(text))fail('Непідтримуваний документ BPMN');
 const doc=parse(text),model='http://www.omg.org/spec/BPMN/20100524/MODEL';
 if(doc.querySelector('parsererror')||doc.documentElement.namespaceURI!==model||doc.documentElement.localName!=='definitions')fail('Очікується BPMN 2.0 XML');
 const processes=doc.getElementsByTagNameNS(model,'process');
 if(processes.length!==1)fail('Виберіть файл з одним процесом');
 const bounds=new Map();
 for(const shape of doc.getElementsByTagNameNS('http://www.omg.org/spec/BPMN/20100524/DI','BPMNShape')){
  const b=shape.getElementsByTagNameNS('http://www.omg.org/spec/DD/20100524/DC','Bounds')[0];if(!b)continue;
  const [x,y,w,h]=['x','y','width','height'].map(k=>Number(b.getAttribute(k)));
  if([x,y,w,h].every(Number.isFinite)&&w>0&&h>0)bounds.set(shape.getAttribute('bpmnElement'),{x,y,w,h});
 }
 const nodes=[],edges=[],ids=new Set(),omitted=new Set();
 const lanes=[],owners=new Map();
 for(const set of processes[0].children){
  if(set.namespaceURI!==model||set.localName!=='laneSet')continue;
  for(const lane of set.children){
   if(lane.namespaceURI!==model||lane.localName!=='lane')continue;
   const id=lane.getAttribute('id');
   const entry={label:lane.getAttribute('name')||id||'Доріжка',geometry:bounds.get(id)};
   lanes.push(entry);
   for(const ref of lane.children){
    if(ref.namespaceURI!==model)continue;
    if(ref.localName==='childLaneSet')omitted.add('вкладені доріжки');
    if(ref.localName==='flowNodeRef')owners.set(ref.textContent.trim(),entry);
   }
  }
 }
 for(const item of processes[0].children){
  if(item.namespaceURI!==model)continue;
  const kind=item.localName,id=item.getAttribute('id'),name=item.getAttribute('name')??'';
  if(kind==='laneSet')continue;
  if(kind==='sequenceFlow'){
   const condition=Array.from(item.children??[]).find(c=>c.namespaceURI===model&&c.localName==='conditionExpression')?.textContent.trim();
   const caption=[name,condition&&'['+condition+']'].filter(Boolean).join(' ');
   if(caption.length>1000)fail('Скоротіть підпис та умову переходу до 1000 символів');
   edges.push({from:item.getAttribute('sourceRef'),to:item.getAttribute('targetRef'),label:caption,directed:true});continue;
  }
  let shape;
  if(['startEvent','endEvent','intermediateCatchEvent','intermediateThrowEvent'].includes(kind))shape='ellipse';
  else if(['exclusiveGateway','inclusiveGateway','parallelGateway','complexGateway','eventBasedGateway'].includes(kind))shape='diamond';
  else if(['task','userTask','serviceTask','sendTask','receiveTask','scriptTask','manualTask','businessRuleTask','callActivity','subProcess'].includes(kind))shape='round';
  else{omitted.add(kind);continue;}
  if(kind==='subProcess')omitted.add('вміст підпроцесу');
  if(!id||ids.has(id))fail('Відсутній або повторений ID BPMN');
  ids.add(id);nodes.push({id,assignee:owners.get(id)?.label??'',label:name||kind,shape,role:kind==='startEvent'?'start':kind==='endEvent'?'end':shape==='diamond'?'decision':kind==='subProcess'?'subprocess':'step',geometry:bounds.get(id)});
 }
 if(!nodes.length||nodes.length+edges.length+lanes.length>2000||edges.some(e=>!ids.has(e.from)||!ids.has(e.to)))fail('Перевірте кількість блоків і кінці переходів BPMN');
 if(lanes.length&&(nodes.some(n=>!n.geometry)||lanes.some(l=>!l.geometry))){
  let y=40;
  const width=1190;
  for(const lane of [...lanes,undefined]){
   const group=nodes.filter(n=>owners.get(n.id)===lane);
   const height=50+Math.max(1,Math.ceil(group.length/5))*120;
   if(lane)lane.geometry={x:30,y,w:width,h:height};
   group.forEach((n,i)=>{n.geometry={x:60+i%5*230,y:y+40+Math.floor(i/5)*120,w:175,h:86};});
   y+=height+16;
  }
 }else if(nodes.some(n=>!n.geometry))nodes.forEach((n,i)=>{n.geometry={x:60+i%5*230,y:50+Math.floor(i/5)*140,w:175,h:86};});
 return {nodes,edges,lanes,omitted:[...omitted]};
}

export function projectPlan(s,{iso=false,height=2.8}={}){
 const layers=new Set(s.layers.filter(l=>l.visible&&l.opacity>0).map(l=>l.id));
 const marks=s.elements.filter(e=>e.kind==='planMark'&&layers.has(e.layerId)&&e.style?.opacity!==0);
 if(!marks.length)fail('Немає видимих елементів плану');
 if(iso&&(!pos(s.planScale)||!Number.isFinite(height)||height<=0||height>50))fail('Задайте масштаб плану і висоту стін до 50 м');
 const k=s.planScale??1,items=[];
 const xyz=([a,b],z=0)=>iso?[(a-b)*k*Math.sqrt(3)/2,(a+b)*k/2-z]:[a*k,b*k];
 for(const e of marks){
  if(!['room','wall','door','window','furniture','stairs','column','route'].includes(e.mark))continue;
  let points=e.points;
  if(['column','furniture','stairs'].includes(e.mark)&&points.length===2){
   const [[x,y],[u,v]]=points;
   points=[[x,y],[u,y],[u,v],[x,v]];
   if(e.rotation){const a=e.rotation*Math.PI/180,c=Math.cos(a),r=Math.sin(a),cx=(x+u)/2,cy=(y+v)/2;
    points=points.map(([i,j])=>[cx+(i-cx)*c-(j-cy)*r,cy+(i-cx)*r+(j-cy)*c]);}
  }
  const closed=['room','column','stairs','furniture'].includes(e.mark),base=points.map(p=>xyz(p));
  const top=iso?({column:height,wall:height,door:height*.74,window:height*.78,furniture:.85,stairs:.35}[e.mark]??0):0;
  if(top){
   const upper=points.map(p=>xyz(p,top));
   for(let j=0;j<points.length-(closed?0:1);j++){
    const n=(j+1)%points.length;
    items.push({kind:e.mark,points:[base[j],base[n],upper[n],upper[j]],closed:true,depth:Math.max(base[j][1],base[n][1])});
   }
   if(closed)items.push({kind:e.mark,points:upper,closed:true,depth:Math.max(...base.map(p=>p[1]))+.01});
  }else items.push({kind:e.mark,points:base,closed,depth:e.mark==='room'?-Infinity:Math.max(...base.map(p=>p[1]))});
 }
 if(!items.length)fail('Виберіть план із кімнатами або стінами');
 return items.sort((a,b)=>a.depth-b.depth);
}
