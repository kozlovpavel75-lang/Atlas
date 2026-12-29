import {uuid} from './ids.mjs';
import {makeEntity,entityView} from './project.mjs';
import {validateMedia} from './media.mjs';

const fail=m=>{throw Error(m);};
const MAX_ENTITIES=2000;
const MAX_RELATIONS=5000;

const ENTITY_TYPE_MAP=Object.freeze({
  14:{category:'Особа',shape:'round',fill:'#e3eef6',stroke:'#256f9b'},
  16:{category:'Організація',shape:'round',fill:'#e0efe9',stroke:'#277b69'},
});

const REL_TYPE_MAP=Object.freeze({
  1:'Власність / контроль',
  5:'Управління',
  10:'Особистий зв’язок',
});

function cleanText(v,max=20000){
  if(v===null||v===undefined)return '';
  const s=String(v).replace(/\r\n?/g,'\n').trim();
  return s.length>max?s.slice(0,max):s;
}

function normalizeCollection(block,kind){
  if(!block)return [];
  if(Array.isArray(block))return block.filter(x=>x&&typeof x==='object');
  if(typeof block==='object'){
    const map=block.entities&&typeof block.entities==='object'?block.entities:block;
    const ids=Array.isArray(block.ids)?block.ids:Object.keys(map);
    const out=[],seen=new Set();
    for(const rawId of ids){
      const key=String(rawId);
      if(seen.has(key))continue;
      seen.add(key);
      const item=map[key]??map[rawId];
      if(item&&typeof item==='object')out.push({id:item.id??rawId,...item});
    }
    for(const [k,item] of Object.entries(map)){
      if(!seen.has(String(k))&&item&&typeof item==='object')out.push({id:item.id??k,...item});
    }
    return out;
  }
  fail('Некоректний розділ '+kind+' у пакеті JSON');
}

function inferEntityStyle(raw){
  const mapped=ENTITY_TYPE_MAP[Number(raw.entity_type)];
  if(mapped)return mapped;
  const title=cleanText(raw.title,500);
  if(/^(ТОВ|ПП|АТ|ПАТ|ПрАТ|ДП|КП|ФОП|ГО|БФ|LLC|LTD|INC)\b/i.test(title)){
    return ENTITY_TYPE_MAP[16];
  }
  return {category:'Об’єкт',shape:'rect',fill:'#f6ecd7',stroke:'#9b7134'};
}

function extractFields(raw){
  const fields=[],used=new Set();
  const push=(name,value)=>{
    const k=cleanText(name,200).replace(/:+$/,'').trim();
    const v=cleanText(value,10000).trim();
    if(!k||!v)return;
    const norm=k.toLowerCase();
    if(used.has(norm))return;
    used.add(norm);
    fields.push({name:k,value:v});
  };
  if(raw.country)push('Країна',raw.country);
  if(Array.isArray(raw.alternativeTitles)){
    let altIdx=1;
    for(const entry of raw.alternativeTitles){
      const line=cleanText(entry,500);
      if(!line)continue;
      const m=line.match(/^([^:]{1,60}):\s*(.+)$/);
      if(m)push(m[1],m[2]);
      else push(altIdx===1?'Альт. назва':'Альт. назва '+altIdx,line),altIdx++;
    }
  }
  const desc=cleanText(raw.description,20000);
  if(desc){
    for(const rawLine of desc.split('\n')){
      const line=rawLine.trim();
      if(!line)continue;
      const m=line.match(/^([^:]{2,50}):\s*(.+)$/);
      if(m)push(m[1],m[2]);
      else{
        const phone=line.match(/^(?:моб\.?\s*(?:номер|тел(?:ефон)?)|тел(?:ефон)?)\s+([+\d()\s-]{6,25})$/i);
        if(phone)push('Телефон',phone[1].trim());
      }
    }
  }
  if(raw.id!==undefined&&raw.id!==null)push('ID у базі',String(raw.id));
  return fields.slice(0,100);
}

export function parseDatabasePackage(input){
  let data;
  if(typeof input==='string'){
    try{data=JSON.parse(input);}catch{fail('Некоректний JSON-файл пакета');}
  }else if(input&&typeof input==='object'){
    data=input;
  }else fail('Очікується JSON-пакет бази даних');

  if(!data||typeof data!=='object'||Array.isArray(data))fail('Очікується об’єкт JSON із полями entities та relationships');
  const rawEntities=normalizeCollection(data.entities,'entities');
  if(!rawEntities.length)fail('У пакеті не знайдено жодного об’єкта (entities)');
  if(rawEntities.length>MAX_ENTITIES)fail('Пакет перевищує ліміт у '+MAX_ENTITIES+' об’єктів');

  const rawRels=data.relationships?normalizeCollection(data.relationships,'relationships'):[];
  if(rawRels.length>MAX_RELATIONS)fail('Пакет перевищує ліміт у '+MAX_RELATIONS+' зв’язків');

  const entities=[];
  const entityIds=new Set();
  for(const raw of rawEntities){
    const extId=String(raw.id??'').trim();
    if(!extId||entityIds.has(extId))continue;
    entityIds.add(extId);
    const title=cleanText(raw.title||raw.name||('Об’єкт '+extId),500)||('Об’єкт '+extId);
    const info=inferEntityStyle(raw);
    const tags=[];
    if(raw.is_init===true)tags.push('Ініціатор');
    if(raw.country)tags.push(cleanText(raw.country,100));
    if(raw.entity_type!==undefined&&raw.entity_type!==null)tags.push('type:'+String(raw.entity_type));
    const logo=typeof raw.logo==='string'&&/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i.test(raw.logo.trim())?raw.logo.trim():undefined;
    entities.push({
      extId,
      title,
      category:info.category,
      shape:info.shape,
      fill:raw.is_init===true?'#e3eef6':info.fill,
      stroke:raw.is_init===true?'#256f9b':info.stroke,
      isInit:raw.is_init===true,
      description:cleanText(raw.description,20000),
      fields:extractFields(raw),
      tags:tags.filter(Boolean).slice(0,100),
      logo,
    });
  }
  if(!entities.length)fail('У пакеті немає валідних об’єктів для імпорту');

  const relationships=[];
  for(const raw of rawRels){
    const fromExtId=String(raw.entity_id_1??raw.from??'').trim();
    const toExtId=String(raw.entity_id_2??raw.to??'').trim();
    if(!fromExtId||!toExtId||fromExtId===toExtId)continue;
    if(!entityIds.has(fromExtId)||!entityIds.has(toExtId))continue;
    const typeName=REL_TYPE_MAP[Number(raw.relationship_type_id)]??(raw.relationship_type_id!==undefined?'Тип '+raw.relationship_type_id:'Зв’язок');
    const brief=cleanText(raw.brief||raw.label||typeName,500)||typeName;
    const description=cleanText(raw.description,20000);
    relationships.push({
      extId:String(raw.id??''),
      fromExtId,
      toExtId,
      type:typeName,
      label:brief,
      description,
      relationshipTypeId:raw.relationship_type_id,
    });
  }

  return {entities,relationships};
}

function layoutPositions(entities){
  const cardW=320,cardH=190,gapX=150,gapY=140;
  const n=entities.length;
  const positions=new Map();
  if(n<=6){
    const radiusX=Math.max(300,n*85),radiusY=Math.max(220,n*65);
    entities.forEach((item,i)=>{
      const angle=-Math.PI/2+(2*Math.PI*i)/Math.max(1,n);
      positions.set(item.extId,{
        x:Math.round(520+radiusX*Math.cos(angle)-cardW/2),
        y:Math.round(360+radiusY*Math.sin(angle)-cardH/2),
        w:cardW,h:cardH,
      });
    });
    return positions;
  }
  const cols=Math.max(2,Math.ceil(Math.sqrt(n)));
  entities.forEach((item,i)=>{
    const col=i%cols,row=Math.floor(i/cols);
    positions.set(item.extId,{
      x:80+col*(cardW+gapX),
      y:80+row*(cardH+gapY),
      w:cardW,h:cardH,
    });
  });
  return positions;
}

export function insertDatabasePackage(history,{revision,pkg,sheetName='Імпорт із бази',photosByExternalId={}}){
  const p=history.project;
  if(p.revision!==revision)fail('Проєкт змінився під час імпорту');
  const parsed=Array.isArray(pkg?.entities)?pkg:parseDatabasePackage(pkg);
  const sheetId=uuid(),layerId=uuid();
  const baseSheet={
    id:sheetId,
    module:'LINK',
    name:cleanText(sheetName,120)||'Імпорт із бази',
    layers:[{id:layerId,name:'Імпорт',visible:true,locked:false,opacity:1}],
    elements:[],
  };
  const ops=[];
  const entityIdMap=new Map();
  const viewIdMap=new Map();
  const positions=layoutPositions(parsed.entities);
  let photosCount=0;

  for(const item of parsed.entities){
    const entity=makeEntity(item.title,item.category);
    entity.description=item.description;
    entity.tags=item.tags;
    entity.cardFields=item.fields;
    entity.confidence='unverified';
    ops.push({action:'insert',collection:'entities',record:entity});
    entityIdMap.set(item.extId,entity.id);

    const geom=positions.get(item.extId);
    const view=entityView(entity.id,layerId,geom,{
      fill:item.fill,
      stroke:item.stroke,
      ink:'#172d3f',
      opacity:1,
    });
    view.shape=item.shape;
    const shownFields=item.fields.filter(f=>f.name!=='ID у базі').slice(0,4).map(f=>f.name);
    view.cardDisplay={
      mode:'detailed',
      layout:'standard',
      fields:shownFields,
      summary:'',
    };
    const photoData=photosByExternalId?.[item.extId]??(item.logo?.startsWith('data:image/png;base64,')?item.logo:undefined);
    if(photoData){
      try{
        validateMedia({kind:'rasterImage',geometry:geom,label:'Photo',image:{data:photoData,fit:'cover',rotation:0,opacity:1}},baseSheet);
        view.photo={data:photoData,fit:item.category==='Особа'?'contain':'cover',layout:'avatar'};
        photosCount++;
      }catch{
        // Ignore malformed logo rather than aborting the whole database package import.
      }
    }
    baseSheet.elements.push(view);
    viewIdMap.set(item.extId,view.id);
  }

  for(const rel of parsed.relationships){
    const fromEntity=entityIdMap.get(rel.fromExtId),toEntity=entityIdMap.get(rel.toExtId);
    const fromView=viewIdMap.get(rel.fromExtId),toView=viewIdMap.get(rel.toExtId);
    if(!fromEntity||!toEntity||!fromView||!toView)continue;
    const relation={
      id:uuid(),
      from:fromEntity,
      to:toEntity,
      type:rel.type,
      label:rel.label,
      description:rel.description,
      direction:'directed',
      confidence:'unverified',
      tags:rel.relationshipTypeId!==undefined?['rel_type:'+String(rel.relationshipTypeId)]:[],
      sourceIds:[],
      resourceIds:[],
    };
    ops.push({action:'insert',collection:'relations',record:relation});
    baseSheet.elements.push({
      id:uuid(),
      kind:'connector',
      layerId,
      from:fromView,
      to:toView,
      fact:{kind:'relation',id:relation.id},
      style:{stroke:'#496c8a',opacity:1},
      connection:{mode:'straight',waypoints:[],arrow:'end'},
      resourceIds:[],
    });
  }

  ops.push({action:'insert',collection:'sheets',record:baseSheet});
  history.commit('Імпорт пакета бази (JSON)',ops);
  return {
    sheetId,
    entitiesCount:parsed.entities.length,
    relationsCount:parsed.relationships.length,
    photosCount,
  };
}
