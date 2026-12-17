import { uuid } from './ids.mjs';
import {translatedRoutes} from './routing.mjs';
const fail=message=>{throw new Error(message);};
// Group members share their parent's layer; coordinates remain in sheet space.
export function validateGroups(elements){
  for(const e of elements.values()){
    if(e.kind==='group'&&(typeof e.label!=='string'||e.label.length>200||e.fact||e.resourceIds.length||typeof e.collapsed!=='boolean'))fail('Invalid group');
    if(e.parentGroupId===undefined)continue;
    if(!['shape','group'].includes(e.kind))fail('Unsupported group member');
    let child=e,depth=0;const seen=new Set([e.id]);
    while(child.parentGroupId!==undefined){
      const p=elements.get(child.parentGroupId);
      if(!p||p.kind!=='group'||p.layerId!==child.layerId)fail('Invalid parent group');
      if(seen.has(p.id)||++depth>32)fail('Cyclic or too deeply nested group');
      seen.add(p.id);child=p;
    }
  }
}
export function groupDescendants(sheet,ids){
  const found=new Set(ids);if(!found.size)return found;
  const children=new Map();for(const e of sheet.elements)if(e.parentGroupId!==undefined){const list=children.get(e.parentGroupId)??[];list.push(e.id);children.set(e.parentGroupId,list);}
  const queue=[...found];for(let i=0;i<queue.length;i++)for(const id of children.get(queue[i])??[])if(!found.has(id)){found.add(id);queue.push(id);}
  return found;
}
// Aggregate each shape's box into its ancestor groups in one bounded traversal.
// Project validation limits group nesting to 32 levels.
export function groupBoundsIndex(sheet){
  const parents=new Map(sheet.elements.filter(e=>e.kind==='group').map(e=>[e.id,e.parentGroupId])),result=new Map();
  for(const e of sheet.elements){
    if(e.kind!=='shape'||!parents.has(e.parentGroupId))continue;
    const b=e.geometry;
    if(!b||![b.x,b.y,b.w,b.h].every(Number.isFinite)||b.w<=0||b.h<=0)continue;
    for(let id=e.parentGroupId,depth=0;parents.has(id)&&depth<32;id=parents.get(id),depth++){
      const old=result.get(id);
      if(!old){result.set(id,{x:b.x,y:b.y,w:b.w,h:b.h});continue;}
      const x=Math.min(old.x,b.x),y=Math.min(old.y,b.y),right=Math.max(old.x+old.w,b.x+b.w),bottom=Math.max(old.y+old.h,b.y+b.h);
      result.set(id,{x,y,w:right-x,h:bottom-y});
    }
  }
  return result;
}
// Exactly the box rendered for a group, including its collapsed header.
export function groupDisplayBox(e,b){
 if(e?.kind!=='group'||!b)return null;
 const padding=e.container?.padding??12,header=e.container?.headerHeight??0;
 const g={x:b.x-padding,y:b.y-padding-header,w:b.w+padding*2,h:b.h+padding*2+header};
 return e.collapsed?{x:g.x,y:g.y,w:Math.max(160,Math.min(g.w,280)),h:48}:g;
}
export function groupBounds(sheet,id,padding=16){
  if(!Number.isFinite(padding)||padding<0||padding>10000||!sheet.elements.some(e=>e.id===id&&e.kind==='group'))fail('Invalid group bounds');
  const b=groupBoundsIndex(sheet).get(id);
  return b?{x:b.x-padding,y:b.y-padding,w:b.w+2*padding,h:b.h+2*padding}:null;
}
export function executeGroupCommand(session,cmd){
  const fields={group:['ids','label','container'],ungroup:['groupId'],moveGroup:['groupId','dx','dy'],collapseGroup:['groupId','collapsed']};
  if(!cmd||!Object.hasOwn(fields,cmd.type)||Object.keys(cmd).some(k=>!['type','revision','sheetId',...fields[cmd.type]].includes(k)))fail('Unknown group command');
  const p=session.project;if(p.revision!==cmd.revision)fail('Stale project revision');const s=p.sheets.find(s=>s.id===cmd.sheetId);if(!s)fail('Unknown sheet');
  const elementsById=new Map(s.elements.map(e=>[e.id,e])),layersById=new Map(s.layers.map(l=>[l.id,l]));
  const get=id=>{const e=elementsById.get(id),l=layersById.get(e?.layerId);if(!e||!l||l.locked||!l.visible||l.opacity===0)fail('Element is not editable');return e;};
  const replace=e=>({action:'replace',collection:'elements',sheetId:s.id,id:e.id,record:e});let ops=[],createdId;
  if(cmd.type==='group'){
    if(!Array.isArray(cmd.ids)||cmd.ids.length<2||new Set(cmd.ids).size!==cmd.ids.length||typeof cmd.label!=='string'||!cmd.label.trim()||cmd.label.length>200)fail('Invalid group selection');
    const items=cmd.ids.map(get),first=items[0];if(items.some(e=>!['shape','group'].includes(e.kind)||e.layerId!==first.layerId||e.parentGroupId!==first.parentGroupId))fail('Group requires siblings on one layer');
    createdId=uuid();const group={id:createdId,kind:'group',layerId:first.layerId,label:cmd.label,collapsed:false,resourceIds:[],...(cmd.container===undefined?{}:{container:structuredClone(cmd.container)}),...(first.parentGroupId===undefined?{}:{parentGroupId:first.parentGroupId})};
    ops=[{action:'insert',collection:'elements',sheetId:s.id,record:group},...items.map(e=>replace({...e,parentGroupId:createdId}))];
  }else{
    const group=get(cmd.groupId);if(group.kind!=='group')fail('Not a group');
    if(cmd.type==='ungroup'){
      ops=s.elements.filter(e=>e.parentGroupId===group.id).map(e=>{const {parentGroupId,...rest}=e;return replace({...rest,...(group.parentGroupId===undefined?{}:{parentGroupId:group.parentGroupId})});});
      ops.push({action:'remove',collection:'elements',sheetId:s.id,id:group.id});
    }else if(cmd.type==='collapseGroup'){
      if(typeof cmd.collapsed!=='boolean')fail('Invalid collapse state');ops=[replace({...group,collapsed:cmd.collapsed})];
    }else{
      if(![cmd.dx,cmd.dy].every(Number.isFinite))fail('Invalid group movement');const ids=groupDescendants(s,[group.id]);
      const members=s.elements.filter(e=>ids.has(e.id)&&e.kind==='shape');ops=members.map(e=>{const g=e.geometry,x=g.x+cmd.dx,y=g.y+cmd.dy,limit=e.photo?1e6:1e7;if(![x,y].every(v=>Number.isFinite(v)&&Math.abs(v)<=limit))fail('Group movement outside limits');return replace({...e,geometry:{...g,x,y}});});if(cmd.dx||cmd.dy)ops.push(...translatedRoutes(s,members,cmd.dx,cmd.dy).map(replace));
    }
  }
  return {changed:session.commit(cmd.type,ops),revision:session.project.revision,...(createdId?{createdId}:{})};
}

