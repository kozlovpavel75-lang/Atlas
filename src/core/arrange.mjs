import { boundsOf } from './canvas.mjs';
import {moveView,resizeLimits} from './commands.mjs';
import {translatedRoutes} from './routing.mjs';
const fail = message => { throw new Error(message); };
const check = g => { if (!g || ![g.x,g.y,g.w,g.h].every(Number.isFinite) || g.w<1 || g.h<1 || g.w>1e6 || g.h>1e6 || Math.abs(g.x)>1e7 || Math.abs(g.y)>1e7) fail('Invalid shape geometry'); return g; };
export function resizeGeometry(g,handle,dx,dy,{min=20,aspect=false}={}) {
  check(g); if(!['n','s','e','w','ne','nw','se','sw'].includes(handle)||![dx,dy,min].every(Number.isFinite)||min<1)fail('Invalid resize');
  const west=handle.includes('w'),east=handle.includes('e'),north=handle.includes('n'),south=handle.includes('s');
  let w=Math.max(min,g.w+(west?-dx:east?dx:0)),h=Math.max(min,g.h+(north?-dy:south?dy:0));
  if(aspect){const sx=w/g.w,sy=h/g.h;let scale=west||east?north||south?(Math.abs(sx-1)>=Math.abs(sy-1)?sx:sy):sx:sy;scale=Math.max(scale,min/g.w,min/g.h);w=g.w*scale;h=g.h*scale;}
  return check({x:west?g.x+g.w-w:east?g.x:g.x+(g.w-w)/2,y:north?g.y+g.h-h:south?g.y:g.y+(g.h-h)/2,w,h});
}
export function arrangeGeometry(items,mode){
  if(!Array.isArray(items)||items.length<2||new Set(items.map(e=>e.id)).size!==items.length)fail('Select at least two shapes');
  const gs=items.map(e=>check(e.geometry)),b=boundsOf(gs),result=new Map();
  if(['left','center','right','top','middle','bottom'].includes(mode)){
    for(const e of items){const g=e.geometry;let x=g.x,y=g.y;if(mode==='left')x=b.x;if(mode==='center')x=b.x+(b.w-g.w)/2;if(mode==='right')x=b.x+b.w-g.w;if(mode==='top')y=b.y;if(mode==='middle')y=b.y+(b.h-g.h)/2;if(mode==='bottom')y=b.y+b.h-g.h;result.set(e.id,check({...g,x,y}));}return result;
  }
  if(!['horizontal','vertical'].includes(mode)||items.length<3)fail('Select at least three shapes to distribute');
  const axis=mode==='horizontal'?'x':'y',size=axis==='x'?'w':'h';
  const ordered=[...items].sort((a,b)=>a.geometry[axis]-b.geometry[axis]||a.id.localeCompare(b.id));
  const gap=(b[size]-gs.reduce((n,g)=>n+g[size],0))/(items.length-1);if(gap<0)fail('Insufficient space to distribute without overlap');
  let pos=b[axis];for(const e of ordered){result.set(e.id,check({...e.geometry,[axis]:pos}));pos+=e.geometry[size]+gap;}return result;
}
export function reorderLayer(elements,ids,direction){
  if(!['front','back','forward','backward'].includes(direction))fail('Invalid order');const set=new Set(ids);const chosen=elements.filter(e=>set.has(e.id));if(!chosen.length||chosen.length!==set.size||new Set(chosen.map(e=>e.layerId)).size!==1)fail('Select objects on one layer');
  const layer=chosen[0].layerId,local=elements.filter(e=>e.layerId===layer);let next;
  if(direction==='front'||direction==='back'){const a=local.filter(e=>set.has(e.id)),b=local.filter(e=>!set.has(e.id));next=direction==='front'?[...b,...a]:[...a,...b];}
  else{next=[...local];if(direction==='forward'){for(let i=next.length-2;i>=0;i--)if(set.has(next[i].id)&&!set.has(next[i+1].id))[next[i],next[i+1]]=[next[i+1],next[i]];}else{for(let i=1;i<next.length;i++)if(set.has(next[i].id)&&!set.has(next[i-1].id))[next[i],next[i-1]]=[next[i-1],next[i]];}}
  let i=0;return elements.map(e=>e.layerId===layer?next[i++]:e);
}
// All changes use the same transaction/history system as the other editor commands.
export function executeArrangeCommand(session,cmd){
  const allowed={resize:['elementId','handle','dx','dy','aspect'],align:['ids','mode'],order:['ids','direction']};
  if(!cmd||!Object.hasOwn(allowed,cmd.type)||Object.keys(cmd).some(k=>!['type','revision','sheetId',...allowed[cmd.type]].includes(k)))fail('Unknown arrangement command or field');
  const p=session.project;if(p.revision!==cmd.revision)fail('Stale project revision');const s=p.sheets.find(s=>s.id===cmd.sheetId);if(!s)fail('Unknown sheet');
  const ids=cmd.type==='resize'?[cmd.elementId]:cmd.ids;if(!Array.isArray(ids)||!ids.length||new Set(ids).size!==ids.length)fail('Invalid selection');
  const elementsById=new Map(s.elements.map(e=>[e.id,e])),layersById=new Map(s.layers.map(l=>[l.id,l]));
  const items=ids.map(id=>{const e=elementsById.get(id),l=layersById.get(e?.layerId);if(!e||!l||l.locked||!l.visible||l.opacity===0)fail('Element is not editable');if(cmd.type==='align'?(!resizeLimits(e)||!e.geometry):e.kind!=='shape')fail('Selection contains objects that do not support this operation');return e;});
  let ops;
  if(cmd.type==='order'){
    const elements=reorderLayer(s.elements,ids,cmd.direction);ops=[{action:'replace',collection:'sheets',id:s.id,record:{...s,elements}}];
  }else{
    if(cmd.aspect!==undefined&&typeof cmd.aspect!=='boolean')fail('Invalid aspect setting');
    const geometries=cmd.type==='resize'?new Map([[items[0].id,resizeGeometry(items[0].geometry,cmd.handle,cmd.dx,cmd.dy,{aspect:cmd.aspect})]]):arrangeGeometry(items,cmd.mode);
    const replace=record=>({action:'replace',collection:'elements',sheetId:s.id,id:record.id,record});
    const deltas=new Map();
    ops=items.map(e=>{const g=geometries.get(e.id),dx=g.x-e.geometry.x,dy=g.y-e.geometry.y;
      if(cmd.type==='align'&&(dx||dy)){const key=dx+','+dy,entry=deltas.get(key)??{dx,dy,items:[]};entry.items.push(e);deltas.set(key,entry);}
      return replace(cmd.type==='align'?moveView(e,dx,dy):{...e,geometry:g});
    });
    if(cmd.type==='align')for(const {items,dx,dy} of deltas.values())if(items.length>1)ops.push(...translatedRoutes(s,items,dx,dy).map(replace));
  }
  return {changed:session.commit(cmd.type,ops),revision:session.project.revision};
}

