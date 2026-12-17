import {pruneRevealViews} from './show-settings.mjs';
import {SHAPE_NAMES} from './canvas.mjs';
import {validateConnection,translatedRoutes} from './routing.mjs';
import { uuid } from './ids.mjs';
import { MODULES, makeEntity, entityView } from './project.mjs';
import { groupDescendants } from './groups.mjs';
import { structureRelationRecords } from './time-structure.mjs';
const fail = message => { throw new Error(message); };
const id = () => uuid();
const str = (v, max=200) => { if(typeof v!=='string'||!v.trim()||v.length>max)fail('Invalid text');return v; };
const num = (v, min=-1e7,max=1e7) => {if(!Number.isFinite(v)||v<min||v>max)fail('Invalid number');return v;};
const kinds = Object.keys(SHAPE_NAMES);
const styles = ['fill','stroke','ink','opacity'];
const record = (items,key) => {const r=items.find(x=>x.id===key);if(!r)fail('Unknown record');return r;};
const insert = (collection,record,sheetId) => ({action:'insert',collection,record,...(sheetId?{sheetId}:{})});
const replace = (collection,record,sheetId) => ({action:'replace',collection,id:record.id,record,...(sheetId?{sheetId}:{})});
const remove = (collection,id,sheetId) => ({action:'remove',collection,id,...(sheetId?{sheetId}:{})});
function shapeGeometry(g){if(!g||typeof g!=='object')fail('Missing geometry');return {x:num(g.x),y:num(g.y),w:num(g.w,1,1e6),h:num(g.h,1,1e6)};}
function stylePatch(s={}){
  if(!s||typeof s!=='object'||Array.isArray(s))fail('Invalid style');const result={};
  for(const [k,v] of Object.entries(s)){
    if(!styles.includes(k))fail('Unknown style property');
    if(k==='opacity')result[k]=num(v,0,1);else{if(typeof v!=='string'||!/^#[0-9a-f]{6}$/i.test(v))fail('Invalid color');result[k]=v;}
  }return result;
}
function editable(sheet,layerId){const layer=record(sheet.layers,layerId);if(layer.locked||!layer.visible||layer.opacity===0)fail('Layer is not editable');return layer;}
function selected(sheet,ids){if(!Array.isArray(ids)||!ids.length||new Set(ids).size!==ids.length)fail('Invalid selection');const elements=new Map(sheet.elements.map(e=>[e.id,e])),layers=new Map(sheet.layers.map(l=>[l.id,l]));return ids.map(key=>{const e=elements.get(key);if(!e)fail('Unknown record');const l=layers.get(e.layerId);if(!l||l.locked||!l.visible||l.opacity===0)fail('Layer is not editable');return e;});}
export function resizeLimits(element){
 const kind=typeof element==='string'?element:element?.kind,g=element?.geometry;
 const limits=kind==='visual'?{minW:80,minH:60,max:10000}:kind==='component'?{minW:100,minH:100,max:10000}:kind==='rasterImage'?{minW:20,minH:15,max:10000}:['shape','flowLane'].includes(kind)?{minW:20,minH:15,max:element?.photo?10000:1e6}:null;
 // Imported objects may be smaller than the usual editor minimum. Preserve
 // that dimension rather than unexpectedly enlarging it on the other axis.
 return limits&&g?{...limits,minW:Math.min(limits.minW,g.w),minH:Math.min(limits.minH,g.h)}:limits;
}
export const positionLimit=e=>e.kind==='shape'&&!e.photo?1e7:1e6;
export function frameResize(e,delta,{aspect=false,grid=0}={}){
 const limits=resizeLimits(e),g=e.geometry;
 if(!limits||!g||![delta.x,delta.y,grid].every(Number.isFinite)||grid<0)fail('Invalid resize');
 const {minW,minH,max}=limits,clamp=(n,a,b)=>Math.min(b,Math.max(a,n));
 let w=g.w+delta.x,h=g.h+delta.y;
 if(grid){if(delta.x)w=Math.round((g.x+w)/grid)*grid-g.x;if(delta.y)h=Math.round((g.y+h)/grid)*grid-g.y;}
 if(aspect){
  const sx=w/g.w,sy=h/g.h,scale=Math.abs(sx-1)>=Math.abs(sy-1)?sx:sy;
  const k=clamp(scale,Math.max(minW/g.w,minH/g.h),Math.min(max/g.w,max/g.h));
  w=g.w*k;h=g.h*k;
 }
 return {...g,w:clamp(w,minW,max),h:clamp(h,minH,max)};
}
const movableFrames=new Set(['shape','visual','rasterImage','component','flowLane']);
export function moveView(element,dx,dy){
  num(dx);num(dy);
  if(element.kind==='planMark'){
    return {...element,points:element.points.map(([x,y])=>[num(x+dx,-1e6,1e6),num(y+dy,-1e6,1e6)])};
  }
  if(!movableFrames.has(element.kind)||!element.geometry)fail('This element cannot be moved on the canvas');
  const limit=positionLimit(element);return {...element,geometry:shapeGeometry({...element.geometry,x:num(element.geometry.x+dx,-limit,limit),y:num(element.geometry.y+dy,-limit,limit)})};
}
export function movedViews(sheet,items,dx,dy){
 const records=items.map(e=>moveView(e,dx,dy));
 return !dx&&!dy?records:[...records,...translatedRoutes(sheet,items,dx,dy)];
}
const allowed = Object.freeze({sheet:['module','name'],shape:['sheetId','layerId','geometry','style','shape','label','entityId','newEntity','parentId','category','processRole','detailed'],entity:['label','category'],renameEntity:['entityId','label'],detach:['sheetId','elementId'],move:['sheetId','ids','dx','dy'],resize:['sheetId','elementId','w','h'],duplicate:['sheetId','elementId','dx','dy'],style:['sheetId','ids','style'],connect:['sheetId','layerId','from','to','label','connection'],connection:['sheetId','elementId','connection'],deleteViews:['sheetId','ids']});
// Converts a narrow command into one atomic transaction. No arbitrary patches,
// filesystem paths, network operations or implicit fact creation.
export function executeCommand(session,cmd){
  if(!cmd||typeof cmd!=='object'||!Object.hasOwn(allowed,cmd.type)||Object.keys(cmd).some(k=>k!=='type'&&k!=='revision'&&!allowed[cmd.type].includes(k)))fail('Unknown command or field');
  const p=session.project;if(cmd.revision!==p.revision)fail('Stale project revision');let ops=[],createdId;
  if(cmd.type==='sheet'){
    if(!MODULES.includes(cmd.module))fail('Invalid module');createdId=id();ops=[insert('sheets',{id:createdId,module:cmd.module,...(cmd.module==='TIME'?{timelineView:'lanes'}:{}),name:str(cmd.name),layers:[{id:id(),name:'Основний шар',visible:true,locked:false,opacity:1}],elements:[]})];
  }else if(cmd.type==='entity'){
    const e=makeEntity(str(cmd.label,500),cmd.category===undefined?'':str(cmd.category));createdId=e.id;ops=[insert('entities',e)];
  }else if(cmd.type==='renameEntity'){
    const e=record(p.entities,cmd.entityId);ops=[replace('entities',{...e,label:str(cmd.label,500)})];
  }else{
    const s=record(p.sheets,cmd.sheetId);
    if(cmd.type==='shape'){
      editable(s,cmd.layerId);if(!kinds.includes(cmd.shape))fail('Invalid shape');
      const g=shapeGeometry(cmd.geometry),style={fill:cmd.category?'#f7fafb':'#edf3f6',stroke:cmd.category?'#7894a5':'#45657b',ink:'#172d3f',opacity:1,...stylePatch(cmd.style)};
      if(cmd.newEntity!==undefined&&typeof cmd.newEntity!=='boolean')fail('Invalid entity creation option');
      if(cmd.newEntity&&cmd.entityId!==undefined)fail('Choose a new or existing entity');
      if(cmd.parentId!==undefined&&(s.module!=='STRUCTURE'||!cmd.newEntity))fail('Subordinate requires a new structure entity');
      let e;
      if(cmd.newEntity){
        const fact=makeEntity(str(cmd.label,500),cmd.category===undefined?'Об’єкт':str(cmd.category,200));
        ops.push(insert('entities',fact));
        e=entityView(fact.id,cmd.layerId,g,style);
      }else if(cmd.entityId!==undefined){
        record(p.entities,cmd.entityId);
        if(cmd.label!==undefined)fail('Shared label belongs to entity');
        e=entityView(cmd.entityId,cmd.layerId,g,style);
      }else{
        e={id:id(),kind:'shape',layerId:cmd.layerId,geometry:g,style,label:str(cmd.label,500),resourceIds:[]};
      }
      if(cmd.processRole!==undefined){if(s.module!=='FLOW'||cmd.shape==='text'||!['start','end','step','decision','subprocess'].includes(cmd.processRole))fail('Invalid process role');e.process={role:cmd.processRole,assignee:'',description:''};}
      if(cmd.detailed!==undefined){if(cmd.detailed!==true||!['LINK','STRUCTURE'].includes(s.module)||!['rect','round','person'].includes(cmd.shape))fail('Invalid detailed card preset');e.cardDisplay={mode:'detailed',summary:''};e.geometry={...e.geometry,w:Math.max(290,e.geometry.w),h:Math.max(176,e.geometry.h)};}
      e.shape=cmd.shape;createdId=e.id;ops.push(insert('elements',e,s.id));
      if(cmd.parentId!==undefined){
        const [parent]=selected(s,[cmd.parentId]);
        const {relation,connector}=structureRelationRecords(p,{layerId:cmd.layerId,from:parent,to:e,type:'direct'});
        ops.push(insert('relations',relation),insert('elements',connector,s.id));
      }
    }else if(cmd.type==='resize'){
      const [e]=selected(s,[cmd.elementId]);
      const limits=resizeLimits(e);if(!limits)fail('Select a resizable object');
      const geometry=shapeGeometry({...e.geometry,w:num(cmd.w,limits.minW,limits.max),h:num(cmd.h,limits.minH,limits.max)});
      ops=[replace('elements',{...e,geometry},s.id)];
    }else if(cmd.type==='duplicate'){
      const [e]=selected(s,[cmd.elementId]);
      const copy=moveView(structuredClone(e),cmd.dx,cmd.dy);
      copy.id=id();delete copy.parentGroupId;createdId=copy.id;
      ops=[insert('elements',copy,s.id)];
    }else if(cmd.type==='detach'){
      const [e]=selected(s,[cmd.elementId]);if(e.fact?.kind!=='entity')fail('Not an entity view');const copy={...structuredClone(record(p.entities,e.fact.id)),id:id()};createdId=copy.id;ops=[insert('entities',copy),replace('elements',{...e,fact:{kind:'entity',id:copy.id}},s.id)];
    }else if(cmd.type==='move'||cmd.type==='style'){
      const items=selected(s,cmd.ids);const patch=cmd.type==='style'?stylePatch(cmd.style):null;
      if(patch){for(const e of items){if(e.kind!=='shape')fail('Only shapes support this style command');ops.push(replace('elements',{...e,style:{...e.style,...patch}},s.id));}}else ops=movedViews(s,items,cmd.dx,cmd.dy).map(e=>replace('elements',e,s.id));
    }else if(cmd.type==='connection'){
      const [e]=selected(s,[cmd.elementId]);if(e.kind!=='connector')fail('Select a connector');
      ops=[replace('elements',{...e,connection:validateConnection(cmd.connection)},s.id)];
    }else if(cmd.type==='connect'){
      editable(s,cmd.layerId);const from=record(s.elements,cmd.from),to=record(s.elements,cmd.to);if(from.id===to.id||from.kind!=='shape'||to.kind!=='shape')fail('Invalid endpoints');createdId=id();const label=cmd.label===undefined?'':str(cmd.label,500);ops=[insert('elements',{id:createdId,kind:'connector',layerId:cmd.layerId,from:from.id,to:to.id,label,...(cmd.connection===undefined?{}:{connection:cmd.connection}),resourceIds:[],style:{stroke:'#315b71',opacity:1}},s.id)];
    }else if(cmd.type==='deleteViews'){
      const items=selected(s,cmd.ids),ids=groupDescendants(s,items.map(e=>e.id)),incident=new Map();
      for(const e of s.elements)if(e.kind==='connector')for(const endpoint of [e.from,e.to]){const list=incident.get(endpoint)??[];list.push(e);incident.set(endpoint,list);}
      const queue=[...ids];for(let i=0;i<queue.length;i++)for(const e of incident.get(queue[i])??[])if(!ids.has(e.id)){editable(s,e.layerId);ids.add(e.id);queue.push(e.id);}
      ops=[...ids].map(key=>remove('elements',key,s.id));ops.push(...pruneRevealViews(p,s.id,ids));
    }
  }
  const changed=session.commit(cmd.type,ops);return {changed,revision:session.project.revision,...(createdId?{createdId}:{})};
}

