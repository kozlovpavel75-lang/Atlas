import {dimensions} from './composition.mjs';
import {validateEventDetails,validateTimelineSettings} from './time-structure.mjs';
import {validateGeo,validateGeoDrawing,validateGeoView,circleZone,GEO_WORLD,GEO_MAX_ZOOM} from './geo.mjs';
import {validateConnection,validateLayoutRoute} from './routing.mjs';
import {validatePresentation} from './show-settings.mjs';
import {validateMedia} from './media.mjs';
import {validateObjectDetails,validateCard} from './object-card.mjs';
import {validateComponent} from './components.mjs';
import {validateInfoFree} from './info-free.mjs';
import {validateFlowPlan} from './flow-plan.mjs';
import {dateBounds} from './time-structure.mjs';
import {validateGeoMeta} from './geo-meta.mjs';
import {validateBasemap} from './geo-basemap.mjs';
import { uuid } from './ids.mjs';
import { validateLinkRelation } from './link.mjs';
// ATLAS 1.0 foundation. Independent of renderer, storage and network.
import { validateGroups } from './groups.mjs';
import { validateAppearance, validateBackgrounds } from './appearance.mjs';
import { DIAGRAM_THEMES, validateStyleLibrary, validateContainer, validateLegend, validateSlideFrame } from './presentation.mjs';
export const MODULES = Object.freeze(['LINK','GEO','TIME','STRUCTURE','FLOW','PLAN','INFO','FREE']);
const fail = message => { throw new Error(message); };
const clone = value => JSON.parse(JSON.stringify(value));
const id = () => uuid();
const validId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);
const kinds = ['entity','relation','event'];

export function createProject(title, module = 'FREE') {
  const p = { version:2, id:id(), title, revision:0, entities:[], relations:[], events:[], sources:[], resources:[], sheets:[{id:id(), module, name:'Аркуш 1', layers:[{id:id(),name:'Основний шар',visible:true,locked:false,opacity:1}], elements:[]}] };
  validateProject(p);
  return p;
}

function index(records, scope) {
  if (!Array.isArray(records)) fail('Invalid collection: '+scope);
  const m = new Map();
  for (const r of records) {
    if (!r || !validId(r.id) || m.has(r.id)) fail('Invalid or duplicate ID: '+scope);
    m.set(r.id,r);
  }
  return m;
}
function references(values, map, scope) {
  if (!Array.isArray(values) || values.some(v=>!map.has(v))) fail('Missing reference: '+scope);
}
export function validateProject(p) {
  if (!p || p.version!==2 || !validId(p.id) || typeof p.title!=='string' || !Number.isSafeInteger(p.revision) || p.revision<0) fail('Invalid project header');
  validatePresentation(p.presentations);
  const entity = index(p.entities,'entities'), relation = index(p.relations,'relations'), event = index(p.events,'events'), source = index(p.sources,'sources'), resource = index(p.resources,'resources'), sheets = index(p.sheets,'sheets');
  if (!sheets.size) fail('Project needs a sheet');
  const facts={entity,relation,event};
  for (const map of Object.values(facts)) for (const r of map.values()) {
    if (typeof r.label!=='string') fail('Invalid fact label');
    references(r.sourceIds,source,'source'); references(r.resourceIds,resource,'resource');
  }
  for(const r of entity.values())if(r.cardFields!==undefined)validateCard({category:r.category??'',description:r.description??'',tags:r.tags??[],confidence:r.confidence??'unverified',...(r.confidenceScore!==undefined?{confidenceScore:r.confidenceScore}:{}),fields:r.cardFields});
  for (const r of relation.values()) { if (!entity.has(r.from)||!entity.has(r.to)) fail('Missing relation endpoint'); validateLinkRelation(r); }
  for (const r of event.values()) {
    references(r.participantIds,entity,'participant');
    dateBounds(r.date);validateEventDetails(r);if(r.relatedEventIds!==undefined){references(r.relatedEventIds,event,'related event');if(r.relatedEventIds.includes(r.id))fail('Self-related event');}
    if (!r.date || !['unknown','exact','approximate','interval'].includes(r.date.kind)) fail('Invalid date precision');
    if (r.date.kind==='unknown' && (r.date.start!==undefined||r.date.end!==undefined)) fail('Unknown date must not contain a timestamp');
    if (r.date.kind!=='unknown' && (typeof r.date.start!=='string'||!r.date.start.trim())) fail('Missing date value');
    if (r.date.kind==='interval' && (typeof r.date.end!=='string'||!r.date.end.trim())) fail('Missing interval end');
  }
  const dependencies = new Map();
  for (const s of sheets.values()) {
    if (!MODULES.includes(s.module)||typeof s.name!=='string') fail('Invalid sheet');
    if(s.analyticalView!==undefined){
      const v=s.analyticalView;
      if(!v||typeof v.paper!=='string'||!/^A[0-5]$/.test(v.paper)||typeof v.landscape!=='boolean'||!Array.isArray(v.moves)||
        v.moves.length>10000||v.moves.some(m=>!Array.isArray(m)||m.length!==2||typeof m[0]!=='string'||
          !(m[1]===null||typeof m[1]==='string')))fail('Invalid analytical view');
    }
    if(s.designVariants!==undefined&&(!Array.isArray(s.designVariants)||s.designVariants.some(v=>!v||typeof v.name!=='string'||!v.name.trim()||v.name.length>60||!Array.isArray(v.entries)||v.entries.some(e=>!e||typeof e.id!=='string'||typeof e.kind!=='string'))))fail('Invalid sheet designs');
    if(s.diagramTheme!==undefined&&!Object.hasOwn(DIAGRAM_THEMES,s.diagramTheme))fail('Invalid diagram theme');
    if(s.slideFrame!==undefined)validateSlideFrame(s.slideFrame);
    if(s.timelineSettings!==undefined){if(s.module!=='TIME')fail('Timeline settings require TIME sheet');validateTimelineSettings(s.timelineSettings);}
    if(s.timelineView!==undefined&&(s.module!=='TIME'||!['cards','scale','lanes','density','compare'].includes(s.timelineView)))fail('Invalid timeline view');
    if(s.mapTone!==undefined&&(s.module!=='GEO'||!['natural','mono'].includes(s.mapTone)))fail('Invalid map tone');
    if(s.geoOverview!==undefined&&(s.module!=='GEO'||typeof s.geoOverview!=='boolean'))fail('Invalid GEO overview');
    if(s.geoOnline!==undefined&&(s.module!=='GEO'||typeof s.geoOnline!=='boolean'))fail('Invalid GEO online preference');
    if(s.geoView!==undefined){if(s.module!=='GEO')fail('Saved GEO view requires GEO sheet');validateGeoView(s.geoView);}
    if(s.basemap!==undefined){if(s.module!=='GEO')fail('Basemap requires GEO sheet');validateBasemap(s.basemap);}
    if (s.backgrounds!==undefined) validateBackgrounds(s.backgrounds);
    if (s.styles!==undefined) validateStyleLibrary(s.styles);
    if (s.legendConfig!==undefined) validateLegend(s.legendConfig);
    const layers=index(s.layers,'layers'), elements=index(s.elements,'elements');
    if (!layers.size) fail('Sheet needs a layer');
    const links=[];
    for (const e of elements.values()) {
      if (!layers.has(e.layerId)) fail('Missing layer');
      validateMedia(e,s);
      validateObjectDetails(e,s);
      if(e.layoutRoute!==undefined)validateLayoutRoute(e);
      if(e.connection!==undefined){if(e.kind!=='connector')fail('Routing requires a connector');validateConnection(e.connection);}
      if(e.geoDraw!==undefined){if(e.kind!=='geo'||s.module!=='GEO')fail('GEO drawing requires geographic element');validateGeoDrawing(e.geoDraw,validateGeo(e.geometry));}
      if(e.geoMeta!==undefined){if(e.kind!=='geo')fail('GEO metadata requires geographic element');validateGeoMeta(e.geoMeta);}
      if(e.container!==undefined){if(e.kind!=='group')fail('Container requires a group');validateContainer(e.container);}
      if(e.layoutPinned!==undefined&&(e.kind!=='shape'||typeof e.layoutPinned!=='boolean'))fail('Invalid layout pin');
      if (e.appearance!==undefined) { if(!['shape','connector','time'].includes(e.kind)) fail('Invalid appearance target'); validateAppearance(e.appearance); }
      if (e.fact && (!kinds.includes(e.fact.kind)||!facts[e.fact.kind].has(e.fact.id))) fail('Missing fact');
      references(e.resourceIds,resource,'element resource');
      if (e.kind==='connector' && (!elements.has(e.from)||!elements.has(e.to))) fail('Missing connector endpoint');
      if (e.kind==='component') {
        validateComponent(e,s);
        if (e.mode==='live') {
          if (!sheets.has(e.sheetId)) fail('Missing component sheet');
          links.push(e.sheetId);
        } else if (e.mode!=='snapshot'||e.sheetId!==undefined||!e.snapshot) fail('Invalid component snapshot');
      }
    }
    validateGroups(elements);
    validateFlowPlan(s,sheets);
    if(s.printFrame!==undefined)dimensions(s.printFrame);
    for(const e of s.elements)if(e.designLocked!==undefined&&typeof e.designLocked!=='boolean')fail('Invalid design lock');
    validateInfoFree(s);
    dependencies.set(s.id,links);
  }
  // Kahn topological check avoids recursion on long chains of sheets.
  const degree=new Map([...sheets.keys()].map(k=>[k,0]));
  for (const links of dependencies.values()) for (const k of links) degree.set(k,degree.get(k)+1);
  const queue=[...degree].filter(([,v])=>v===0).map(([k])=>k);
  for (let i=0;i<queue.length;i++) for (const k of dependencies.get(queue[i])) { degree.set(k,degree.get(k)-1); if (degree.get(k)===0) queue.push(k); }
  if (queue.length!==sheets.size) fail('Cyclic live component');
  return p;
}

// Clone-and-validate transaction: deliberately simple reference implementation.
// Replace with indexed operation log before large-data acceptance.
export function transact(project, change) {
  const draft=clone(project);
  change(draft);
  draft.revision=project.revision+1;
  return validateProject(draft);
}
export function makeEntity(label, category='') {
  return {id:id(),label,category,description:'',fields:[],tags:[],sourceIds:[],resourceIds:[],confidence:'unverified'};
}
export function entityView(entityId, layerId, geometry, style={}) {
  return {id:id(),kind:'shape',layerId,fact:{kind:'entity',id:entityId},geometry:clone(geometry),style:clone(style),resourceIds:[]};
}
export function resolvedLabel(project, element) {
  if (typeof element.labelOverride==='string') return element.labelOverride;
  if (!element.fact) return element.label??'';
  const map={entity:project.entities,relation:project.relations,event:project.events};
  return map[element.fact.kind]?.find(f=>f.id===element.fact.id)?.label??'';
}
export function detachEntity(project, sheetId, elementId) {
  return transact(project,p=>{
    const e=p.sheets.find(s=>s.id===sheetId)?.elements.find(v=>v.id===elementId);
    if (e?.fact?.kind!=='entity') fail('Not an entity view');
    const entity=p.entities.find(f=>f.id===e.fact.id);
    if (!entity) fail('Missing entity');
    const copied={...clone(entity),id:id()};
    p.entities.push(copied); e.fact.id=copied.id;
  });
}

// Migration expects a v1 document already validated by the legacy parseProject.
// All legacy records and assets remain in the new document; no relationship is
// inferred from a decorative edge or a label. The caller must keep the original.
export function migrateValidatedV1(old) {
  if (old?.version!==1 || !Array.isArray(old.sheets)) fail('Expected validated v1 project');
  const p={version:2,id:old.id,title:old.title,revision:0,entities:[],relations:[],events:[],sources:[],resources:Object.entries(old.assets).map(([id,asset])=>({id,kind:'legacy-image',name:asset.name,legacy:clone(asset)})),sheets:[]};
  for (const s of old.sheets) {
    const {nodes,edges,features,rasters,layers,...settings}=s;
    const sheet={id:s.id,name:s.name,module:s.type==='geo'?'GEO':'FLOW',layers:clone(layers),elements:[],legacySettings:clone(settings)};
    const element=(item,kind,extra={})=>({id:item.id,layerId:item.layerId,kind,label:item.label??'',resourceIds:item.assetId?[item.assetId]:[],legacy:clone(item),...extra});
    if (s.type==='flow') {
      sheet.elements.push(...nodes.map(n=>element(n,'shape',{geometry:{x:n.x,y:n.y,w:n.w,h:n.h},style:{fill:n.fill,stroke:n.stroke,ink:n.ink,opacity:n.opacity}})));
      sheet.elements.push(...edges.map(e=>element(e,'connector',{from:e.from,to:e.to,...(['straight','orthogonal'].includes(e.route)?{connection:{mode:e.route,waypoints:[],arrow:e.arrow===false?'none':'end'}}:{})})));
    } else if (s.type==='geo') {
      // Restore the old slippy-map camera using the Studio's projected coordinates.
      if(Array.isArray(s.center)&&Number.isFinite(s.zoom)){const center=[s.center[0],Math.max(-85.05112878,Math.min(85.05112878,s.center[1]))];sheet.geoView=validateGeoView({center,zoom:Math.min(GEO_MAX_ZOOM,Math.max(.00001,256*2**s.zoom/(GEO_WORLD*2)))});}
      sheet.elements.push(...features.map(f=>{let geometry=clone(f.geometry);const extra={};
        if(geometry.type==='Circle'){try{geometry=circleZone(geometry.coordinates,geometry.radius);extra.geoDraw={mode:'circle',width:2,fillOpacity:.2,dash:'solid'};}catch{/* Keep unsupported legacy geometry exactly, rather than dropping it. */}}
        if(/^#[0-9a-f]{6}$/i.test(f.fill??'')&&/^#[0-9a-f]{6}$/i.test(f.stroke??'')&&Number.isFinite(f.opacity))extra.style={fill:f.fill,stroke:f.stroke,opacity:f.opacity};
        return element(f,'geo',{geometry,...extra});}));
      sheet.elements.push(...rasters.map(r=>element(r,'raster')));
    } else fail('Unsupported legacy sheet');
    p.sheets.push(sheet);
  }
  return validateProject(p);
}

