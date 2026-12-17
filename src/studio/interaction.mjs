// Shared canvas visibility and interaction rules. Hidden layers and collapsed
// descendants must not affect hit testing, marquee selection or snap guides.
import {groupDescendants} from '../core/groups.mjs';
export function visibleElementIds(sheet,{includeTransparent=false}={}){
 const layers=new Set(sheet.layers.filter(l=>l.visible&&l.opacity>0).map(l=>l.id));
 const hidden=groupDescendants(sheet,sheet.elements.filter(e=>e.kind==='group'&&e.collapsed).map(e=>e.id));
 const ids=new Set(sheet.elements.filter(e=>layers.has(e.layerId)&&!hidden.has(e.parentGroupId)&&(includeTransparent||e.style?.opacity!==0)).map(e=>e.id));
 const elements=new Map(sheet.elements.map(e=>[e.id,e]));
 const endpoint=id=>{let e=elements.get(id),visible=id;while(e?.parentGroupId){e=elements.get(e.parentGroupId);if(e?.collapsed)visible=e.id;}return visible;};
 for(const e of sheet.elements)if(e.kind==='connector'){const a=endpoint(e.from),b=endpoint(e.to);if(a===b||!ids.has(a)||!ids.has(b))ids.delete(e.id);}
 return ids;
}
export function pickLayer(sheet,preferred){
 const valid=sheet.layers.find(l=>l.id===preferred);
 return (valid??sheet.layers.find(l=>l.visible&&!l.locked&&l.opacity>0)??sheet.layers[0]).id;
}
export function clickSelection(ids,id,{multiple=false,preserveGroup=false}={}){
 if(multiple)return ids.includes(id)?ids.filter(k=>k!==id):[...ids,id];
 return preserveGroup&&ids.includes(id)?[...ids]:[id];
}
export function crossedDragThreshold(start,event,pixels=4){
 return Math.hypot(event.clientX-start.clientX,event.clientY-start.clientY)>=pixels;
}
export function dragLimits(e){
 const limit=e.kind==='shape'?1e7:1e6;
 if(e.kind==='planMark'){
  const x=e.points.map(p=>p[0]),y=e.points.map(p=>p[1]);
  return {minX:-limit-Math.min(...x),maxX:limit-Math.max(...x),minY:-limit-Math.min(...y),maxY:limit-Math.max(...y)};
 }
 return {minX:-limit-e.geometry.x,maxX:limit-e.geometry.x,minY:-limit-e.geometry.y,maxY:limit-e.geometry.y};
}
