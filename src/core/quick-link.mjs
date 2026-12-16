import {makeEntity,entityView} from './project.mjs';
import {validateLinkRelation} from './link.mjs';
import {uuid} from './ids.mjs';

export const CARD_TYPES={
  'Особа':['#fcfaf3','#b28b48'],
  'Організація':['#f3f8ff','#6488af'],
  'Місце':['#effaf6','#519482'],
  'Документ':['#faf7ff','#9885b7'],
  'Транспорт':['#f0f7fa','#57859a'],
  'Об’єкт':['#f8fafb','#7894a5']
};
export function cardStyle(category){
  const [fill,stroke]=CARD_TYPES[category]??CARD_TYPES['Об’єкт'];
  return {fill,stroke,ink:'#192f3c',opacity:1};
}

// Prefer a free position beside the source, then look above and below.
function nearby(sheet,source,side){
  const {x,y,w,h}=source.geometry,box={w:310,h:176};
  const obstacles=sheet.elements.filter(e=>e.kind==='shape').map(e=>e.geometry);
  for(let row=0;row<120;row++){
    const dy=Math.ceil(row/2)*(row%2?1:-1)*(box.h+52);
    for(const right of [side!=='left',side==='left']){
      const a=right?x+w+158:x-158-box.w,b=y+(h-box.h)/2+dy;
      if(!obstacles.some(o=>o.x+o.w+24>a&&o.x<a+box.w+24&&o.y+o.h+24>b&&o.y<b+box.h+24))
        return {...box,x:a,y:b};
    }
  }
  throw Error('Немає місця поруч. Перемістіть картку.');
}

// Both facts and both views belong to a single undo record.
export function addNeighbour(history,{revision,sheetId,layerId,from,category,name,label,side,direction='directed',confidence='unverified',confidenceScore}){
  const p=history.project,s=p.sheets.find(s=>s.id===sheetId),a=s?.elements.find(e=>e.id===from);
  if(revision!==p.revision||s?.module!=='LINK'||a?.fact?.kind!=='entity')throw Error('Виберіть картку ще раз');
  for(const id of [layerId,a.layerId]){
    const layer=s.layers.find(l=>l.id===id);
    if(!layer?.visible||layer.locked||!layer.opacity)throw Error('Шар заблоковано або приховано');
  }
  if(!Object.hasOwn(CARD_TYPES,category)||!name?.trim()||name.length>500)throw Error('Вкажіть назву картки');
  if(!label?.trim()||label.length>200)throw Error('Вкажіть зв’язок');
  const entity=makeEntity(name.trim(),category);
  const view={...entityView(entity.id,layerId,nearby(s,a,side),cardStyle(category)),shape:'round',cardDisplay:{mode:'detailed',summary:''}};
  const relation=validateLinkRelation({id:uuid(),from:a.fact.id,to:entity.id,label:label.trim(),type:label.trim(),
    confidence,direction,...(confidenceScore===undefined?{}:{confidenceScore}),sourceIds:[],resourceIds:[],tags:[]});
  const edge={id:uuid(),kind:'connector',from,to:view.id,layerId,fact:{kind:'relation',id:relation.id},resourceIds:[],style:{stroke:'#315b71',opacity:1}};
  const put=(collection,record)=>({action:'insert',collection,record,...(collection==='elements'?{sheetId}:{})});
  history.commit('Пов’язана картка',[put('entities',entity),put('elements',view),put('relations',relation),put('elements',edge)]);
  return view.id;
}
