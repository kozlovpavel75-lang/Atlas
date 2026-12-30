import {openGroups} from './analytical-groups.mjs';
import {sizedSvg} from '../core/export-tools.mjs';
import {mountQuickEdit} from './quick-edit.mjs';
import {openDesign} from './design.mjs';
import {collectSheets,pasteSheets,executeSheetOperation,executeLayerOperation,sheetDependencies} from '../core/project-workspace.mjs';
import {planEntityMerge,buildGraph,neighborhood,shortestPath,filterGraph,analyzeGraph,graphBrokers} from '../core/graph-intelligence.mjs';
import {clusterLayout,radialLayout,forceLayout,detectCommunities,layeredLayout,graphLayoutPins} from '../core/graph-layout.mjs';
import {measurement} from './selection-panel.mjs';
import {addNeighbour,CARD_TYPES,cardStyle} from '../core/quick-link.mjs';
import {createRelation} from '../core/link.mjs';
import {appendFreePoint,putVisual} from '../core/info-free.mjs';
import {addLane,checkFlow,addPlanMark,calibratePlan,planMeasure,planDrawPoints,planSnap,updatePlanMark,PLAN_NAMES,splitPlanRoom,mergePlanRooms,dimensionPlanRoom,openingOnWall} from '../core/flow-plan.mjs';
import {liveMap} from './geo-live.mjs';
import {anchorAngle,anchorPoint,nearestSegment,editableRoute,moveRouteHandle} from '../core/routing.mjs';
import {cardDisplayForShape,fitCompactTitle} from '../core/object-card.mjs';
import {mountObjectCard} from './object-card.mjs';
import {SHAPE_NAMES} from '../core/canvas.mjs';
import {createStudioDemo} from '../core/demo-project.mjs';
import {mountMedia} from './media-panel.mjs';
import {mountWorkspace} from './workspace.mjs';
import {mountCanvasMenu} from './canvas-menu.mjs';
import {layoutStructure,structureRelation,setTimelineView,updateEvent,setTimelineSettings} from '../core/time-structure.mjs';
import {mountShow} from './show-panel.mjs';
import {mountExport,exportMapSnapshots} from './export-panel.mjs';
import {mountReview} from './review-panel.mjs';
import {preflight} from '../core/review.mjs';
import {mountComponents} from './components-panel.mjs';
import {mountWizard} from './wizard-panel.mjs';
import {mountTextParser} from './text-parser-panel.mjs';
import {mountInfoFree} from './info-free-panel.mjs';
import {extraBox} from '../core/flow-plan-render.mjs';
import {mountFlowPlan} from './flow-plan-panel.mjs';
import {mountTimeStructure} from './time-structure-panel.mjs';
import {inverseGeo,projectGeo,geoDrawing,translateGeo,geoVertex,updateGeo,addGeo,GEO_DRAW_NAMES,geoMeasure,geoCamera,geoViewFromCamera,constrainGeoCamera,clampGeoPoint,GEO_MAX_ZOOM} from '../core/geo.mjs';
import {setGeoMode,setGeoView,geoOnlineAllowed} from '../core/geo-basemap.mjs';
import {mountGeoPanel} from './geo-panel.mjs';
import {mountLinkPanel} from './link-panel.mjs';
import { uuid } from '../core/ids.mjs';
import {createProject, MODULES, resolvedLabel} from '../core/project.mjs';
import {ProjectHistory} from '../core/history.mjs';
import {executeCommand,movedViews,resizeLimits,frameResize} from '../core/commands.mjs';
import {executeArrangeCommand} from '../core/arrange.mjs';
import {executeGroupCommand,groupDescendants,groupBoundsIndex,groupDisplayBox} from '../core/groups.mjs';
import {executeAppearanceCommand} from '../core/appearance.mjs';
import {DIAGRAM_THEMES,applyDiagramTheme,builtinStyles,capturePaint,executePresentationCommand,SLIDE_FORMATS,setSlideFrame,arrangePresentationGrid,validateSlideFrame} from '../core/presentation.mjs';
import {renderSheet} from '../core/render.mjs';

import {zoomAt,screenToWorld,overviewSample} from '../core/canvas.mjs';
import {dragGeometry} from '../core/drag.mjs';
import {visibleElementIds,pickLayer,clickSelection,crossedDragThreshold,dragSelectionLimits,selectionBoxes} from './interaction.mjs';
const defaultSheetNames={LINK:'Граф зв’язків',GEO:'Карта',TIME:'Хронологія',STRUCTURE:'Ієрархія',FLOW:'Блок-схема',PLAN:'План',INFO:'Інфографіка',FREE:'Вільне полотно'};
const $=id=>document.getElementById(id), ui=$('canvas'), ctx=document.createElement('canvas').getContext('2d');ctx.font='600 14px Arial';const measure=t=>ctx.measureText(t).width;
let history, sheetId, layerId, selected=[], tool='select', pending=null, camera={x:0,y:0,zoom:1},gesture=null, dirty=false;
let fileToken=null, fileProtected=false, nativeBusy=false;
let checkpoint=null, checkpointRevision=-1;
let copiedPaint=null,styleListKey=null;
let drawOwner=null, drawSheetId=null, inlineId=null, lastCanvasClick=null;
let pendingAnchor,pendingWaypoints=[];
let geoDraft=[],geoCursor=null,geoLastClick=null;
let planDraft=[],planCursor=null,planLastClick=null;
let paintedView=null, cameraFrame=null, zoomDetailTimer=null, spacePan=false;
const sheetCameras=new Map(),sheetLayers=new Map();
const editor=$('canvasLabel'),resizeHandle=$('resizeShape'),canvasMenu=mountCanvasMenu(ui);
const drawingNames={...SHAPE_NAMES,rect:'Блок'};
const presets={person:{name:'Особа',shape:'round',category:'Особа'},organization:{name:'Організація',shape:'round',category:'Організація'},location:{name:'Місце',shape:'pin',category:'Місце'},document:{name:'Документ',shape:'document',category:'Документ'},start:{name:'Початок',shape:'round',processRole:'start'},step:{name:'Дія',shape:'rect',processRole:'step'},decision:{name:'Рішення',shape:'diamond',processRole:'decision'},end:{name:'Кінець',shape:'round',processRole:'end'},subprocess:{name:'Підпроцес',shape:'round',processRole:'subprocess'}};
let factConnection=false;
function placePreset(key,p){const v=presets[key];if(!v)throw Error('Unknown preset');const id=create(v.name,v.shape,p.x-(v.category?155:0),p.y-(v.category?88:0),undefined,v);setTool('select');pick(id);if(v.category)bringIntoView(get(id));startInline(get(id));}
function beginPreset(key){setTool('preset:'+key);status('Клацніть місце на полотні');}
const svgNS='http://www.w3.org/2000/svg';
const drawingSheet=()=>!['GEO','TIME'].includes(sheet().module);
let printDefaults='';
const schemeTheme=document.createElement('select');
schemeTheme.id='schemeTheme';schemeTheme.setAttribute('aria-label','Тема всієї схеми');schemeTheme.title='Тема поточного аркуша • Undo скасовує зміну';
schemeTheme.append(new Option('Тема схеми…',''));
for(const [id,t] of Object.entries(DIAGRAM_THEMES))schemeTheme.append(new Option(t.name,id));
document.querySelector('.canvas-toolbar').append(schemeTheme);
schemeTheme.onchange=()=>act(()=>{
 if(!schemeTheme.value)return;
 finishInline();cancelGesture({resetDraft:true});
 dirty=applyDiagramTheme(history,{revision:history.project.revision,sheetId,themeId:schemeTheme.value})||dirty;
 draw();
 status('Тему схеми змінено: '+(DIAGRAM_THEMES[schemeTheme.value]?.name??schemeTheme.value));
});
const native=window.atlasStudio;
const mapKey=()=>history.project.id+'/'+sheet().id;
const mapExportViews=new Map();
const live=liveMap(native,()=>{if(history&&sheet().module==='GEO')drawCanvas();});
const currentOsm=()=>geoOnlineAllowed(sheet(),fileProtected)?live.tiles():undefined;
function setOnline(on){if(on&&fileProtected){status('Для захищеного проєкту онлайн-карту вимкнено');return;}if(on)live.enable(mapKey());dirty=setGeoMode(history,{revision:history.project.revision,sheetId,mode:on?'online':'offline'})||dirty;draw();}
function setMapMode(mode){dirty=setGeoMode(history,{revision:history.project.revision,sheetId,mode})||dirty;draw();}
function restoreMapView(){const v=sheet().geoView;if(v){camera=geoCamera(v,Math.max(1,ui.clientWidth),Math.max(1,ui.clientHeight));drawCanvas();}else fit();}
function saveMapView(){dirty=setGeoView(history,{revision:history.project.revision,sheetId,view:geoViewFromCamera(camera,Math.max(1,ui.clientWidth),Math.max(1,ui.clientHeight))})||dirty;draw();status('Вигляд карти збережено в проєкті');}
function onlineState(){return fileProtected?'protected':!native?.visibleOsm?'offline':live.state();}
const sheet=()=>history.project.sheets.find(s=>s.id===sheetId)??history.project.sheets[0];
let indexedElements, elementsById;
function get(id){
  const elements=sheet().elements;
  if(elements!==indexedElements){
    indexedElements=elements;elementsById=new Map(elements.map(record=>[record.id,record]));
  }
  return elementsById.get(id);
}
const chosen=()=>selected.map(get).filter(Boolean);
const quick=mountQuickEdit({ui,sheet,chosen,editable,notify:status,selectTool:()=>{setTool('select');selected=[];draw();},
 apply:ops=>act(()=>{dirty=history.commit('Оформлення вибраного',ops)||dirty;draw();status('Змінено об’єктів — '+ops.length);})});
function status(text){$('status').textContent=text;}
function cmd(fn,type,fields={},redraw=true){const result=fn(history,{type,revision:history.project.revision,...fields});dirty||=result.changed;if(redraw)draw();return result;}
const edit=(type,fields={},redraw=true)=>cmd(executeCommand,type,{sheetId:sheet().id,...fields},redraw);
const arrange=(type,fields)=>cmd(executeArrangeCommand,type,{sheetId:sheet().id,...fields});
const group=(type,fields,redraw=true)=>cmd(executeGroupCommand,type,{sheetId:sheet().id,...fields},redraw);
const decor=(type,fields)=>cmd(executeAppearanceCommand,type,{sheetId:sheet().id,...fields});
const pres=(type,fields,redraw=true)=>cmd(executePresentationCommand,type,{sheetId:sheet().id,...fields},redraw);
const shapeIds=()=>chosen().filter(e=>e.kind==='shape').map(e=>e.id);
const boxOf=e=>({id:e.id,...(e.geometry??extraBox(e))});
const movable=e=>['shape','visual','rasterImage','component','flowLane','planMark'].includes(e.kind)&&(!!e.geometry||e.kind==='planMark');
function create(label,shape='rect',x=60,y=60,parentId,options={}){
  const newEntity=shape!=='text'&&['STRUCTURE','LINK'].includes(sheet().module);
  return edit('shape',{
    layerId,shape,label,geometry:{x,y,w:shape==='circle'?110:options.category?310:190,h:shape==='text'?46:shape==='circle'?110:options.category?100:75},
    ...(options.category?{style:cardStyle(options.category)}:{}),...(newEntity?{newEntity:true,category:options.category??(sheet().module==='STRUCTURE'?'Посада / підрозділ':'Об’єкт')}:{}),...(newEntity&&options.category&&['rect','round','person'].includes(shape)?{detailed:true}:{}),...(parentId?{parentId}:{}),...(sheet().module==='FLOW'&&shape!=='text'?{processRole:options.processRole??'step'}:{}),
  },false).createdId;
}
function fullDemo(){
  fileToken=null;fileProtected=false;history=new ProjectHistory(createStudioDemo());
  sheetId=sheet().id;layerId=sheet().layers[0].id;selected=[];dirty=false;draw();fit();
}
function demo(){fileToken=null;fileProtected=false;history=new ProjectHistory(createProject('ATLAS · Демонстрація','FLOW'));sheetId=sheet().id;layerId=sheet().layers[0].id;const a=create('Вхідні дані','round',80,100),b=create('Перевірка джерел','rect',360,100),c=create('Є докази?','diamond',650,100),d=create('Аналітичний висновок','round',900,100),e=create('Уточнення','rect',650,300);for(const [from,to] of [[a,b],[b,c],[c,d],[c,e]])edit('connect',{layerId,from,to},false);selected=[];dirty=false;camera={x:0,y:0,zoom:1};draw();fit();}
function newProject(){if(dirty&&!confirm('Поточні зміни буде втрачено. Продовжити?'))return;fileToken=null;fileProtected=false;const project=createProject('Новий проєкт',$('module').value);if($('module').value==='TIME')project.sheets[0].timelineView='lanes';project.sheets[0].name=defaultSheetNames[$('module').value];history=new ProjectHistory(project);sheetId=sheet().id;layerId=sheet().layers[0].id;selected=[];dirty=false;camera={x:0,y:0,zoom:1};draw();if(sheet().module==='GEO')fit();}
function canvasInsets(){
  const canvas=ui.getBoundingClientRect();
  const toolbar=ui.parentElement.querySelector('.canvas-toolbar').getBoundingClientRect();
  const actions=ui.parentElement.querySelector('.canvas-actions').getBoundingClientRect();
  const limit=canvas.height/4;
  return {
    top:Math.min(limit,Math.max(16,toolbar.bottom-canvas.top+12)),
    bottom:Math.min(limit,Math.max(16,canvas.bottom-actions.top+12)),
  };
}
let fitted;
function fit(){
  const active=sheet();
  const b=renderSheet(history.project,active.id,{measure,boundsOnly:true}).bounds;
  const {top,bottom}=canvasInsets();
  const width=Math.max(1,ui.clientWidth-32),height=Math.max(1,ui.clientHeight-top-bottom);
  if(active.module!=='GEO'&&active.module!=='TIME'&&!active.elements.length){
    camera={zoom:1,x:0,y:0};
  }else if(active.module==='TIME'){
    const zoom=Math.min(width/b.w,1.2);
    camera={zoom,x:(ui.clientWidth-b.w*zoom)/2,y:top};
  }else{
    const zoom=Math.max(.00001,Math.min(width/Math.max(1,b.w),height/Math.max(1,b.h),active.module==='GEO'?GEO_MAX_ZOOM:1.5));
    camera={zoom,x:(ui.clientWidth-b.w*zoom)/2-b.x*zoom,y:top+(height-b.h*zoom)/2-b.y*zoom};
  }
  drawCanvas();
  fitted={...camera,sheetId,revision:history.project.revision};
}
function containsViewport(outer,inner){
  return outer.x<=inner.x&&outer.y<=inner.y&&outer.x+outer.w>=inner.x+inner.w&&outer.y+outer.h>=inner.y+inner.h;
}
function geoLabelExclusions(view,zoom){
  const canvas=ui.getBoundingClientRect();
  return [...document.querySelectorAll('.canvas-toolbar,.canvas-actions,.panel.right:not([hidden])')].map(element=>{
    const box=element.getBoundingClientRect();
    return {x:view.x+(box.left-canvas.left-4)/zoom,y:view.y+(box.top-canvas.top-4)/zoom,w:(box.width+8)/zoom,h:(box.height+8)/zoom};
  });
}
// Keep duplicate SVG references isolated from the editor and export DOM.
const loupe=document.createElement('div'),lensRoot=loupe.attachShadow({mode:'closed'});
loupe.hidden=true;loupe.setAttribute('aria-hidden','true');
loupe.style.cssText='position:fixed;pointer-events:none;z-index:95;width:206px;height:206px;border:3px solid #228388;border-radius:50%;overflow:hidden;background:white;box-shadow:0 6px 26px #14293850';
document.body.append(loupe);
let lensSource=null;
function hideLoupe(){loupe.hidden=true;lensRoot.replaceChildren();lensSource=null;}
$('loupeToggle').onclick=()=>{
 const enabled=$('loupeToggle').getAttribute('aria-pressed')!=='true';
 $('loupeToggle').setAttribute('aria-pressed',String(enabled));hideLoupe();
};
ui.addEventListener('pointerleave',hideLoupe);
ui.addEventListener('pointerdown',hideLoupe);
window.addEventListener('blur',hideLoupe);
ui.addEventListener('pointermove',ev=>{
 if(ev.buttons||$('loupeToggle').getAttribute('aria-pressed')!=='true')return;
 const src=ui.firstElementChild;if(!src)return;
 if(lensSource!==src){lensRoot.replaceChildren(src.cloneNode(true));lensSource=src;}
 const {x,y}=point(ev),size=200/(3*camera.zoom);
 lensRoot.firstElementChild.setAttribute('viewBox',[x-size/2,y-size/2,size,size].join(' '));
 loupe.style.left=Math.max(0,Math.min(innerWidth-206,ev.clientX-103))+'px';
 loupe.style.top=Math.max(0,Math.min(innerHeight-206,ev.clientY-103))+'px';
 loupe.hidden=false;
});
// The canvas can be zoomed out much further than a readable name can
// shrink. Keep the hover readout in screen coordinates, outside the SVG.
const readout=document.createElement('div');
readout.id='atlasReadout';
readout.hidden=true;
readout.style.cssText='position:fixed;pointer-events:none;z-index:94;max-width:min(360px,85vw);max-height:75vh;overflow:hidden;padding:10px 14px;border:1px solid #9eb7c3;border-radius:8px;background:#fff;color:#142b40;box-shadow:0 4px 18px #19344530;overflow-wrap:anywhere;white-space:pre-line;font:600 16px/1.4 "Segoe UI",sans-serif';
document.body.append(readout);
let readTimer,readTarget;
function clearReadout(){
 clearTimeout(readTimer);readTarget=null;readout.hidden=true;
}
for(const event of ['pointerleave','pointerdown','wheel'])ui.addEventListener(event,clearReadout);
window.addEventListener('blur',clearReadout);
window.addEventListener('keydown',clearReadout);
ui.addEventListener('pointermove',ev=>{
 if(ev.buttons||ev.pointerType==='touch'||sheet().module!=='LINK'||$('loupeToggle').getAttribute('aria-pressed')==='true')return clearReadout();
 const node=ev.target.closest('[data-element]');
 if(node===readTarget)return;
 clearReadout();
 if(!node)return;
 const e=get(node.dataset.element);
 if(!e||!['shape','connector'].includes(e.kind))return;
 if(!node.hasAttribute('data-card-view')&&e.kind!=='connector')return;
 if(node.dataset.cardView!=='overview'&&(e.appearance?.fontSize??14)*camera.zoom>=13)return;
 readTarget=node;
 readTimer=setTimeout(()=>{
  if(!node.isConnected||!node.matches(':hover'))return;
  const name=item=>item?resolvedLabel(history.project,item).trim():'';
  const label=name(e);
  if(!label)return;
  let value=label;
  if(e.kind==='connector'){
   const fact=e.fact?.kind==='relation'?history.project.relations.find(r=>r.id===e.fact.id):null;
   const arrow=e.connection?.arrow??(e.legacy?.arrow===false||fact?.direction==='undirected'?'none':'end');
   const direction={start:'←',end:'→',both:'↔',none:'—'}[arrow];
   value+='\n'+name(get(e.from))+' '+direction+' '+name(get(e.to));
  }
  if(e.kind==='shape'&&e.cardDisplay?.mode==='detailed'){
   const fact=e.fact?.kind==='entity'?history.project.entities.find(r=>r.id===e.fact.id):null;
   const fields=fact?.cardFields??e.card?.fields??[];
   const selectedFields=fields.filter(f=>f.value&&e.cardDisplay.fields?.includes(f.name)&&
    fields.filter(v=>v.name===f.name).length===1);
   const rows=selectedFields.map(f=>f.name+': '+f.value);
   if(e.cardDisplay.summary?.trim())rows.push(e.cardDisplay.summary.trim());
   if(rows.length)value+='\n'+rows.slice(0,5).join('\n')+(rows.length>5?'\n…':'');
  }
  readout.textContent=value;
  readout.hidden=false;
  const w=readout.offsetWidth,h=readout.offsetHeight;
  readout.style.left=Math.max(6,Math.min(innerWidth-w-6,ev.clientX+15))+'px';
  readout.style.top=Math.max(6,ev.clientY+h+22<innerHeight?ev.clientY+16:ev.clientY-h-16)+'px';
 },180);
});

let miniVisible=false,miniCache=null,miniProjection=null;
function miniUpdate(project,view){
 const active=project.sheets.find(s=>s.id===sheetId),supported=['LINK','STRUCTURE','FLOW','PLAN','INFO','FREE'].includes(active?.module),panel=$('miniMap'),toggle=$('miniMapToggle');toggle.hidden=!supported;toggle.setAttribute('aria-pressed',String(supported&&miniVisible));panel.hidden=!supported||!miniVisible;if(panel.hidden)return;
 const svg=$('miniMapSvg');if(!miniCache||miniCache.project!==project||miniCache.sheetId!==sheetId){
 const hidden=groupDescendants(active,active.elements.filter(e=>e.kind==='group'&&e.collapsed).map(e=>e.id)),visible=new Set(active.layers.filter(l=>l.visible&&l.opacity>0).map(l=>l.id));
 const groupGeometry=groupBoundsIndex(active);
 const all=active.elements.filter(e=>visible.has(e.layerId)&&!hidden.has(e.parentGroupId)&&e.style?.opacity!==0&&e.kind!=='connector').map(e=>{
  let g=e.kind==='planMark'?extraBox(e):e.geometry;
  if(e.kind==='group'&&e.collapsed)g=groupDisplayBox(e,groupGeometry.get(e.id));
  return {e,g};
 }).filter(o=>o.g&&[o.g.x,o.g.y,o.g.w,o.g.h].every(Number.isFinite)&&o.g.w>0&&o.g.h>0);
 const {bounds,sample:nodes}=overviewSample(all);
 if(!bounds){svg.replaceChildren();miniProjection=null;miniCache=null;return;}
 const {x,y,w,h}=bounds,z=Math.min(184/Math.max(1,w),100/Math.max(1,h)),ox=(200-w*z)/2-x*z,oy=(116-h*z)/2-y*z;
 miniProjection={z,ox,oy};const make=(tag,attrs)=>{const n=document.createElementNS(svgNS,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);return n;};const byId=new Map(all.map(o=>[o.e.id,o.g])),edges=[];for(const e of active.elements){if(e.kind!=='connector'||!visible.has(e.layerId)||e.style?.opacity===0||hidden.has(e.id))continue;const a=byId.get(e.from),b=byId.get(e.to);if(a&&b&&edges.length<1000)edges.push(make('line',{x1:(a.x+a.w/2)*z+ox,y1:(a.y+a.h/2)*z+oy,x2:(b.x+b.w/2)*z+ox,y2:(b.y+b.h/2)*z+oy,stroke:'#8396a4','stroke-width':.65}));}
 svg.replaceChildren(...edges,...nodes.map(({e,g})=>make('rect',{x:g.x*z+ox,y:g.y*z+oy,width:Math.max(1,g.w*z),height:Math.max(1,g.h*z),rx:1,fill:/^#[0-9a-f]{6}$/i.test(e.style?.fill??'')?e.style.fill:'#c5d4dd',stroke:'#8194a2','stroke-width':.5})));const frame=make('rect',{id:'miniMapViewport',fill:'#b78e3820',stroke:'#ac833c','stroke-width':1.5,'pointer-events':'none'});svg.append(frame);miniCache={project,sheetId,frame};}
 if(miniProjection&&miniCache){const {z,ox,oy}=miniProjection,{frame}=miniCache;for(const [k,v] of Object.entries({x:view.x*z+ox,y:view.y*z+oy,width:view.w*z,height:view.h*z}))frame.setAttribute(k,v);}
}
$('slideSetup').onclick=()=>{const d=$('slideDialog'),f=sheet().slideFrame??{w:1920,h:1080,theme:'paper',margin:48,title:sheet().name,subtitle:'',footer:''};for(const [k,id] of Object.entries({w:'slideW',h:'slideH',theme:'slideTheme',margin:'slideMargin',title:'slideTitle',subtitle:'slideSubtitle',footer:'slideFooter'}))$(id).value=f[k];$('slideFormat').value=Object.keys(SLIDE_FORMATS).find(k=>SLIDE_FORMATS[k][0]===f.w&&SLIDE_FORMATS[k][1]===f.h)??'custom';const read=()=>validateSlideFrame({w:Number($('slideW').value),h:Number($('slideH').value),theme:$('slideTheme').value,margin:Number($('slideMargin').value),title:$('slideTitle').value,subtitle:$('slideSubtitle').value,footer:$('slideFooter').value});const preview=()=>{try{const frame=read(),p={...history.project,sheets:history.project.sheets.map(s=>s.id===sheetId?{...s,slideFrame:frame}:s)},r=renderSheet(p,sheetId,{target:'export',measure});$('slidePreview').innerHTML=r.svg;const svg=$('slidePreview').firstElementChild;svg.style.width='100%';svg.style.height='100%';$('slideError').textContent=r.warnings.slice(0,3).join(' · ');}catch(e){$('slideError').textContent=e.message;}};const apply=frame=>{try{dirty=setSlideFrame(history,{revision:history.project.revision,sheetId,frame})||dirty;d.close();draw();}catch(e){$('slideError').textContent=e.message;}};$('slideFormat').onchange=()=>{const size=SLIDE_FORMATS[$('slideFormat').value];if(size){$('slideW').value=size[0];$('slideH').value=size[1];}preview();};$('slideRefresh').onclick=preview;$('slideCancel').onclick=()=>d.close();$('slideDisable').onclick=()=>apply(null);$('slideSave').onclick=()=>{try{apply(read());}catch(e){$('slideError').textContent=e.message;}};d.showModal();preview();};
$('miniMapToggle').onclick=()=>{miniVisible=!miniVisible;drawCanvas();};$('miniMapClose').onclick=()=>{miniVisible=false;$('miniMap').hidden=true;$('miniMapToggle').setAttribute('aria-pressed','false');};
$('miniMapSvg').addEventListener('pointerdown',event=>{if(!miniProjection)return;const rect=event.currentTarget.getBoundingClientRect(),scale=Math.min(rect.width/200,rect.height/116),x=(event.clientX-rect.left-(rect.width-200*scale)/2)/scale,y=(event.clientY-rect.top-(rect.height-116*scale)/2)/scale,{z,ox,oy}=miniProjection;camera.x=ui.clientWidth/2-(x-ox)/z*camera.zoom;camera.y=ui.clientHeight/2-(y-oy)/z*camera.zoom;drawCanvas(history.project,true);});
let graphFocus=null,graphFilter=null;
// History sheets are immutable; graph focus and filter controls only read these indexes.
const graphIndexes=new WeakMap(),graphFacts=new WeakMap();
function studioGraph(s){
 let index=graphIndexes.get(s);
 if(!index){index={graph:buildGraph(s),elements:new Map(s.elements.map(e=>[e.id,e]))};graphIndexes.set(s,index);}
 return index;
}
function graphMetadata(){
 const project=history.project,cached=graphFacts.get(project);if(cached)return cached;
 const entities=new Map(project.entities.map(e=>[e.id,e])),relations=new Map(project.relations.map(e=>[e.id,e]));
 const metadata={nodeInfo:e=>{const f=e.fact?.kind==='entity'?entities.get(e.fact.id):e.card;return {label:e.labelOverride??(e.fact?.kind==='entity'?f?.label:undefined)??e.label,category:f?.category||e.shape||'Фігура',tags:f?.tags??[],fields:f?.cardFields??f?.fields??[]};},edgeInfo:e=>{const f=e.fact?.kind==='relation'?relations.get(e.fact.id):undefined;return {confidence:f?(f.confidence??'unverified'):undefined,validFrom:f?.validFrom,validTo:f?.validTo,type:f?.type??e.labelOverride??f?.label??e.label??'Лінія'};}};
 graphFacts.set(project,metadata);return metadata;
}
function activeGraphFilter(){return graphFilter?.owner===history&&graphFilter.sheetId===sheetId?graphFilter:null;}
function graphFilterResult(graph,filter){
 const metric=filter.mode==='hubs'?Math.max(1,analyzeGraph(graph).ranking[Math.max(0,Math.ceil(graph.nodes.size*.1)-1)]?.degree??1):0;
 return filterGraph(graph,{...filter,...graphMetadata(),minimumDegree:metric});
}
function paintGraphFocus(){
 const focus=graphFocus?.owner===history&&graphFocus.sheetId===sheetId?graphFocus:null,filter=activeGraphFilter();
 if(!focus&&!filter)return;
 const {graph,elements}=studioGraph(sheet());
 let visible=null;
 if(focus){
  const valid=graph.nodes.has(focus.root)&&(!focus.end||graph.nodes.has(focus.end));
  const path=valid&&focus.end?shortestPath(graph,focus.root,focus.end):null;
  if(!valid||(focus.end&&!path))graphFocus=null;
  else{
   const ids=focus.end?new Map(path.map((id,i)=>[id,i])):neighborhood(graph,focus.root,focus.depth);
   visible=new Set(ids.keys());
   for(const [id,e] of graph.edges)if(ids.has(e.from)&&ids.has(e.to)&&(!path||Math.abs(ids.get(e.from)-ids.get(e.to))===1))visible.add(id);
  }
 }
 if(filter){
  const match=graphFilterResult(graph,filter),ids=new Set([...match.nodes,...match.edges]);
  visible=visible?new Set([...visible].filter(id=>ids.has(id))):ids;
 }
 if(!visible)return;
 for(const node of ui.querySelectorAll('[data-element]')){
  const id=node.dataset.element,e=elements.get(id);
  if(e&&['shape','connector'].includes(e.kind)&&!visible.has(id))node.style.opacity=String(Number(node.getAttribute('opacity')??1)*.10);
 }
}
function setGraphFocus(root,depth){
  graphFocus=root?{owner:history,sheetId,root,depth}:null;
  drawCanvas();
  if(root)status('Фокус: '+neighborhood(buildGraph(sheet()),root,depth).size+' об’єктів · '+depth+' рівні');
}
function drawCanvas(project=history.project,cameraOnly=false){
  clearReadout();
  const active=sheet(),geo=active.module==='GEO';
  // Resizing or undocking at minimum zoom can exceed the drawing renderer's bounds.
  const minimum=Math.max(ui.clientWidth,ui.clientHeight,1)/999999;
  if(!geo&&camera.zoom<minimum){
    const x=ui.clientWidth/2,y=ui.clientHeight/2,ratio=minimum/camera.zoom;
    camera={x:x+(camera.x-x)*ratio,y:y+(camera.y-y)*ratio,zoom:minimum};
  }
  if(geo)camera=constrainGeoCamera(camera,Math.max(1,ui.clientWidth),Math.max(1,ui.clientHeight));
  const zoom=camera.zoom;
  const width=Math.max(1,ui.clientWidth),height=Math.max(1,ui.clientHeight);
  const view={x:-camera.x/zoom,y:-camera.y/zoom,w:width/zoom,h:height/zoom};
  live.update(mapKey(),view,zoom,geoOnlineAllowed(active,fileProtected));
  if(geo){
   const snapshot=visibleExportMap(),coverage=snapshot?.coverage;
   if(coverage?.total&&coverage.loaded===coverage.total&&snapshot.tiles.length){
    mapExportViews.delete(mapKey());mapExportViews.set(mapKey(),snapshot);
    // Bound retained viewed map snapshots. They contain no speculative tiles.
    let bytes=0;for(const m of [...mapExportViews.values()].reverse())bytes+=m.tiles.reduce((n,t)=>n+t.data.length,0);
    while(mapExportViews.size>12||bytes>32000000){const key=mapExportViews.keys().next().value;const old=mapExportViews.get(key);bytes-=old.tiles.reduce((n,t)=>n+t.data.length,0);mapExportViews.delete(key);}
   }
  }
  const reusable=drawingSheet()&&active.backgrounds?.screen?.kind!=='gradient';
  const spread=reusable?Math.max(0,Math.min(96/zoom,(1e6-Math.max(view.w,view.h))/2)):0;
  const old=paintedView,zoomRatio=old?zoom/old.zoom:0;
  const reuse=cameraOnly&&reusable&&old?.project===project&&old.sheetId===active.id&&
    zoomRatio>=.8&&zoomRatio<=1.25&&containsViewport(old.cover,view);
  if(!reuse){
    // Keep a margin of painted content so small camera moves only update the live SVG viewBox.
    const cover={x:view.x-spread,y:view.y-spread,w:view.w+2*spread,h:view.h+2*spread};
    const result=renderSheet(project,active.id,{
      measure,selection:selected,viewport:cover,pixelsPerUnit:zoom,onlineRaster:currentOsm(),
      ...(geo?{geoLabelExclusions:geoLabelExclusions(view,zoom)}:{}),
    });
    hideLoupe();ui.innerHTML=result.svg;
    if(active.module==='LINK')paintGraphFocus();
    const svg=ui.firstElementChild;
    svg.setAttribute('width','100%');svg.setAttribute('height','100%');
    paintedView={project,sheetId:active.id,cover,zoom,bounds:result.bounds};
    $('warnings').textContent=result.warnings.length?'Попередження: '+result.warnings.length:'';
  }
  ui.firstElementChild.setAttribute('viewBox',`${view.x} ${view.y} ${view.w} ${view.h}`);
  syncCanvasOverlays(project);miniUpdate(project,view);
  if(active.module==='PLAN')drawPlanDraft();
  if(active.module==='FREE')drawFree();
  if(geo){
    drawGeoDraft();refreshGeo();
    const [,lat]=inverseGeo(clampGeoPoint({x:0,y:view.y+view.h/2}));
    const km=view.w/10000*111.32*Math.cos(lat*Math.PI/180);
    $('zoom').textContent=km<1?Math.round(km*1000)+' м':Math.round(km).toLocaleString('uk')+' км';
  }else $('zoom').textContent=Math.round(zoom*100)+'%';
}
function scheduleCameraPaint(){
  if(cameraFrame!==null)return;
  cameraFrame=requestAnimationFrame(()=>{
    cameraFrame=null;
    if(history)drawCanvas(history.project,true);
  });
}
function changeZoom(cursor,factor){
  if(gesture)return;const geo=sheet().module==='GEO';
  camera=zoomAt(camera,cursor,factor,{min:geo?.00001:Math.max(ui.clientWidth,ui.clientHeight,1)/1e6,max:geo?GEO_MAX_ZOOM:5});
  canvasMenu.close();scheduleCameraPaint();
  clearTimeout(zoomDetailTimer);
  if(drawingSheet())zoomDetailTimer=setTimeout(()=>{
    if(paintedView?.zoom!==camera.zoom&&!gesture)drawCanvas();
  },150);
}
let displayedEntities=null;
function refreshEntitySelect(){
  const entities=history.project.entities;
  if(entities===displayedEntities)return;
  displayedEntities=entities;
  const select=$('entities'),previous=select.value,fragment=document.createDocumentFragment();
  // The quick picker is bounded. Workspace search can locate entities outside it.
  const listed=entities.slice(0,1000);
  const previousEntity=entities.find(e=>e.id===previous);
  if(previousEntity&&!listed.includes(previousEntity))listed.push(previousEntity);
  for(const entity of listed){const option=document.createElement('option');option.value=entity.id;option.textContent=entity.label;fragment.append(option);}
  select.replaceChildren(fragment);
  if(previousEntity)select.value=previous;
  select.title=entities.length>1000?'Перші 1000 сутностей. Для пошуку скористайтеся пошуком проєкту.':'';
}
function cancelGesture({resetDraft=false}={}){
 const g=gesture;gesture=null;ui.classList.remove('grabbing');lastCanvasClick=null;
 if(g&&ui.hasPointerCapture(g.pointerId))ui.releasePointerCapture(g.pointerId);
 if(g&&resetDraft&&['geo-freehand','free-pencil','link-drag','plan-draw'].includes(g.mode))setTool('select');
 return !!g;
}
function syncActiveSheet(){
  const requested=sheetId;sheetId=sheet().id;
  if(requested!==sheetId)selected=[];
  if(drawOwner===history&&drawSheetId===sheetId)return;
  if(drawOwner===history){
    if(drawSheetId&&history.project.sheets.some(s=>s.id===drawSheetId))sheetCameras.set(drawSheetId,{...camera});
    else if(drawSheetId){sheetCameras.delete(drawSheetId);sheetLayers.delete(drawSheetId);}
  }else {sheetCameras.clear();sheetLayers.clear();live.reset();mapExportViews.clear();copiedPaint=null;miniCache=null;paintedView=null;}
  // The first draw runs before fit(). Never use a map camera for an ordinary sheet.
  camera={...(sheetCameras.get(sheetId)??(sheet().module==='GEO'&&sheet().geoView?geoCamera(sheet().geoView,Math.max(1,ui.clientWidth),Math.max(1,ui.clientHeight)):{x:0,y:0,zoom:1}))};
  graphFilter=null;graphFocus=null;for(const id of ['graphQuery','graphField','graphValue','graphConfidence','graphDate','graphCategory','graphRelation'])$(id).value='';$('graphMetric').value='all';$('graphToolsToggle').setAttribute('aria-expanded','false');
  drawOwner=history;drawSheetId=sheetId;cancelGesture();stopSpacePan();pending=null;
  clearTimeout(zoomDetailTimer);if(cameraFrame!==null){cancelAnimationFrame(cameraFrame);cameraFrame=null;}cancelInline();canvasMenu.close();setTool('select');
}
function activateTab(target,{selection,focus=true,forceFit=false}={}){
  if(!target||target.id===sheetId&&selection===undefined&&!forceFit)return;
  finishInline();cancelGesture();
  const changed=target.id!==sheetId,saved=sheetCameras.get(target.id);
  if(changed){sheetLayers.set(sheetId,layerId);sheetId=target.id;layerId=pickLayer(target,sheetLayers.get(target.id));}
  selected=selection??[];draw();
  if(forceFit||changed&&!saved&&!(target.module==='GEO'&&target.geoView))fit();
  if(focus)$('tabs').querySelector('.active')?.focus({preventScroll:true});
}
function navigateSheet(id,{elementId,changed=false,forceFit=false}={}){
 const target=history.project.sheets.find(s=>s.id===id);if(!target){status('Аркуш не знайдено');return;}
 if(changed)dirty=true;
 activateTab(target,{selection:elementId?[elementId]:[],focus:false,forceFit});
 if(elementId){const e=get(elementId);if(e&&selected.includes(elementId)){if(e.kind==='shape')bringIntoView(e);else fit();status('Знайдено: '+resolvedLabel(history.project,e));}else status('Об’єкт прихований шаром або згорнутою групою');}
}
function refreshStyleCanvas(){
  // Do not replace the active properties controls while entering a value.
  $('documentState').dataset.dirty=String(dirty);
  $('documentState').title=dirty?'Є незбережені зміни':'Немає незбережених змін';
  $('documentState').setAttribute('aria-label',$('documentState').title);
  $('rev').textContent='REV '+history.project.revision;
  $('undo').disabled=!history.canUndo;$('redo').disabled=!history.canRedo;
  drawCanvas();
}
function draw(){
  syncActiveSheet();
  if(gesture?.revision!==undefined&&gesture.revision!==history.project.revision)cancelGesture({resetDraft:true});
  layerId=pickLayer(sheet(),layerId);sheetLayers.set(sheetId,layerId);
  const active=sheet();
  schemeTheme.value=active.diagramTheme??'';
  const defaults=JSON.stringify([active.id,active.printFrame]);
  if(defaults!==printDefaults&&$('ex-paper')&&$('ex-landscape')){
    printDefaults=defaults;
    $('ex-size')?.dispatchEvent(new Event('atlas-frame'));
  }
  const visible=visibleElementIds(active,{includeTransparent:true});selected=selected.filter(id=>visible.has(id));if(inlineId&&!selected.includes(inlineId))cancelInline();
  $('title').textContent=history.project.title;
  $('documentState').dataset.dirty=String(dirty);
  $('documentState').title=dirty?'Є незбережені зміни':'Немає незбережених змін';
  $('documentState').setAttribute('aria-label',$('documentState').title);
  $('rev').textContent='REV '+history.project.revision;
  refreshWorkspace.tabs(history.project.sheets,sheetId,activateTab,target=>openWorkspaceRecord('sheet',target.id));
  if(sheet().module==='PLAN'){const select=$('planFloors');select.replaceChildren(...history.project.sheets.filter(s=>s.module==='PLAN').map(s=>{const o=document.createElement('option');o.value=s.id;o.textContent=s.name;return o;}));select.value=sheetId;}
  $('layers').replaceChildren(...sheet().layers.map(l=>{const row=document.createElement('div');row.className='layer';row.dataset.layerId=l.id;row.oncontextmenu=e=>{e.preventDefault();openWorkspaceRecord('layer',l.id);};const b=document.createElement('button');b.textContent=l.name;b.className=l.id===layerId?'active':'';b.onclick=()=>{finishInline();cancelGesture();setTool('select');layerId=l.id;draw();};for(const [key,txt] of [['visible',l.visible?'◉':'○'],['locked',l.locked?'🔒':'🔓']]){const t=document.createElement('button');t.textContent=txt;t.title=key==='visible'?(l.visible?'Сховати шар':'Показати шар'):(l.locked?'Розблокувати шар':'Заблокувати шар');t.setAttribute('aria-label',t.title+' · '+l.name);t.onclick=()=>act(()=>{finishInline();cancelGesture();setTool('select');history.commit(key,[{action:'replace',collection:'layers',sheetId:sheetId,id:l.id,record:{...l,[key]:!l[key]}}]);dirty=true;draw();});row.append(t);}row.prepend(b);return row;}));refreshGraphTools();$('selection').textContent=selected.length+' об’єктів';$('label').value=chosen().length===1?resolvedLabel(history.project,chosen()[0]):'';$('undo').disabled=!history.canUndo;$('redo').disabled=!history.canRedo;const single=chosen()[0];if(single?.style?.fill&&/^#[0-9a-f]{6}$/i.test(single.style.fill))$('fill').value=single.style.fill;refreshStyleChoices();refreshEntitySelect();refreshLink();refreshGeo();refreshTS();refreshFP();refreshIF();refreshComponents();refreshReview();refreshShow();refreshMedia();refreshWorkspace();drawCanvas();}
let sheetClipboard=null;
function openWorkspaceRecord(kind,id){
 finishInline();cancelGesture({resetDraft:true});const owner=history,sourceSheet=kind==='sheet'?history.project.sheets.find(s=>s.id===id):sheet(),record=kind==='sheet'?sourceSheet:sourceSheet.layers.find(l=>l.id===id);if(!record)return;
 const dialog=$('workspaceRecordDialog'),list=kind==='sheet'?history.project.sheets:sourceSheet.layers,index=list.indexOf(record),revision=history.project.revision;
 $('workspaceRecordTitle').textContent=kind==='sheet'?'Керування аркушем':'Керування шаром';$('workspaceRecordName').value=record.name;
 $('workspaceRecordOpacityRow').hidden=kind!=='layer';$('workspaceRecordOpacity').value=kind==='layer'?Math.round(record.opacity*100):100;
 const items=kind==='layer'?sourceSheet.elements.filter(e=>e.layerId===id):[],deps=kind==='sheet'?sheetDependencies(history.project,id):null;
 const target=$('workspaceRecordTarget');target.replaceChildren(...(kind==='layer'?sourceSheet.layers.filter(l=>l.id!==id&&l.visible&&!l.locked&&l.opacity>0):[]).map(l=>{const o=document.createElement('option');o.value=l.id;o.textContent=l.name;return o;}));
 $('workspaceRecordTargetRow').hidden=kind!=='layer'||!items.length;
 $('workspaceRecordPrevious').textContent=kind==='sheet'?'Ліворуч':'Вище';$('workspaceRecordNext').textContent=kind==='sheet'?'Праворуч':'Нижче';
 $('workspaceRecordPrevious').disabled=index===0;$('workspaceRecordNext').disabled=index===list.length-1;
 $('workspaceRecordDelete').disabled=list.length===1||kind==='layer'&&(record.locked||items.length&&!target.options.length)||kind==='sheet'&&deps.live.length>0;
 $('workspaceRecordHint').textContent=kind==='sheet'?(deps.live.length?'Аркуш використовується в живих компонентах: '+[...new Set(deps.live.map(d=>d.sheet.name))].join(', '):'Копія має власні об’єкти й шари; спільні факти та ресурси збережено.'+(deps.subprocess.length||deps.steps?' Видалення також прибере посилання підпроцесів ('+deps.subprocess.length+') і кроки показу ('+deps.steps+').':'')):(items.length?'Під час видалення '+items.length+' об’єктів буде перенесено до вибраного шару.':'Порожній шар можна видалити.');
 $('workspaceRecordError').textContent='';
 const run=(type,options={})=>{try{
  if(owner!==history||revision!==history.project.revision)throw Error('Проєкт змінився. Відкрийте налаштування повторно.');
  const request={revision,sheetId:sourceSheet.id,type,...options};
  const result=kind==='sheet'?executeSheetOperation(history,request):executeLayerOperation(history,{...request,layerId:id});
  dirty=result.changed||dirty;dialog.close();
  if(kind==='sheet'&&['duplicate','delete'].includes(type)&&result.changed){const dest=history.project.sheets.find(s=>s.id===result.activeId);if(type==='duplicate'||sheetId===id)activateTab(dest,{selection:[],focus:false});else draw();}
  else if(kind==='layer'&&result.changed){layerId=result.activeId;draw();}else draw();
 }catch(e){$('workspaceRecordError').textContent=e.message;}};
 $('workspaceRecordSave').onclick=()=>run('rename',kind==='layer'?{name:$('workspaceRecordName').value,opacity:Number($('workspaceRecordOpacity').value)/100}:{name:$('workspaceRecordName').value});
 $('crossSheets').hidden=kind!=='sheet';
 const syncTransfer=()=>{
  $('pasteSheets').disabled=!sheetClipboard;
  $('forgetSheets').disabled=!sheetClipboard;
  $('pasteSheets').textContent=sheetClipboard?'Вставити аркуші ('+sheetClipboard.data.sheets.length+')':'Вставити аркуші';
 };
 syncTransfer();
 $('forgetSheets').onclick=()=>{sheetClipboard=null;syncTransfer();$('workspaceRecordError').textContent='Буфер очищено';};
 $('takeSheets').onclick=()=>{
  try{
   if(owner!==history||revision!==history.project.revision)throw Error('Проєкт змінився');
   const data=collectSheets(history.project,id);
   if(!confirm('Скопіювати аркуші ('+data.sheets.length+'), включно з прихованими шарами, нотатками та пов’язаними даними, у пам’ять цього вікна до вставки або очищення?'))return;
   sheetClipboard={data,protected:fileProtected};syncTransfer();dialog.close();
   status('Відкрийте інший проєкт у цьому вікні та виберіть «Вставити аркуші» в меню аркуша.');
  }catch(e){$('workspaceRecordError').textContent=e.message;}
 };
 $('pasteSheets').onclick=()=>{
  try{
   if(!sheetClipboard||owner!==history)throw Error('Відкрийте меню повторно');
   if(sheetClipboard.protected&&!fileProtected)throw Error('Спочатку збережіть цільовий проєкт із паролем.');
   const result=pasteSheets(history,sheetClipboard.data,revision);
   sheetClipboard=null;dirty=true;dialog.close();
   activateTab(history.project.sheets.find(s=>s.id===result.activeId),{selection:[],focus:false});
  }catch(e){$('workspaceRecordError').textContent=e.message;}
 };
 $('workspaceRecordCopy').onclick=()=>run('duplicate');$('workspaceRecordPrevious').onclick=()=>run('move',{step:-1});$('workspaceRecordNext').onclick=()=>run('move',{step:1});
 $('workspaceRecordDelete').onclick=()=>{if(confirm(kind==='sheet'?'Видалити аркуш «'+record.name+'»? Дію можна скасувати.':'Видалити шар «'+record.name+'»? Об’єкти не будуть знищені.'))run('delete',{targetId:target.value});};
 $('workspaceRecordClose').onclick=()=>dialog.close();dialog.showModal();$('workspaceRecordName').focus();$('workspaceRecordName').select();
}
$('sheetOptions').onclick=()=>act(()=>openWorkspaceRecord('sheet',sheetId));
$('layerOptions').onclick=()=>act(()=>openWorkspaceRecord('layer',layerId));
function act(fn){try{status('Готово');fn();}catch(e){status(e.message);}}
function point(event){
  const r=ui.getBoundingClientRect();
  return screenToWorld({x:event.clientX-r.left,y:event.clientY-r.top},camera);
}
function pick(id){selected=id?[id]:[];draw();}
function editable(element){
  const layer=sheet().layers.find(l=>l.id===(element?.layerId??layerId));
  return !!layer?.visible&&!layer.locked&&layer.opacity>0;
}
function renameable(element){
  return element?.kind==='shape'||element?.kind==='geo'||element?.kind==='planMark'||element?.kind==='flowLane'||element?.kind==='group'||(element?.kind==='connector'&&!element.fact);
}
function elementAt(event){
  const handle=event.target.closest('[data-edge-id]');if(handle&&ui.contains(handle))return get(handle.dataset.edgeId);
  const target=event.target.closest('[data-element]')??document.elementFromPoint(event.clientX,event.clientY)?.closest('[data-element]');
  return target&&ui.contains(target)?get(target.dataset.element):undefined;
}
function viewportCenter(){
  const r=ui.getBoundingClientRect();
  return {clientX:r.left+r.width/2,clientY:r.top+r.height/2};
}
function toScreen(position){return {x:position.x*camera.zoom+camera.x,y:position.y*camera.zoom+camera.y};}
function overlayPosition(control,x,y){
  control.style.left=x+'px';control.style.top=y+'px';
}
function syncCanvasOverlays(project){
  const active=project.sheets.find(s=>s.id===sheetId);
  if(!active)return;
  const e=selected.length!==1?null:project===history.project?get(selected[0]):active?.elements.find(item=>item.id===selected[0]);
  const g=e?.geometry??(e?.kind==='planMark'?extraBox(e):null);
  resizeHandle.hidden=!(g&&resizeLimits(e)&&editable(e)&&tool==='select'&&!inlineId&&!gesture&&e.style?.opacity!==0);
  if(!resizeHandle.hidden){
    const end=toScreen({x:g.x+g.w,y:g.y+g.h});
    resizeHandle.hidden=end.x<6||end.y<6||end.x>ui.clientWidth-6||end.y>ui.clientHeight-6;
    overlayPosition(resizeHandle,end.x-6,end.y-6);
  }
  if(!gesture){
    const value=tool==='select'?measurement(e,active):'';
    $('measureBadge').hidden=!value;$('measureBadge').textContent=value;
  }
  const link=active?.module==='LINK'&&e?.fact?.kind==='entity'&&e.kind==='shape'&&editable(e)&&e.style?.opacity!==0;
  const plus=$('nodePlus'),row=$('nodeActions');
  plus.hidden=row.hidden=!link||tool!=='select'||!!inlineId||!!gesture;
  if(!plus.hidden){
    const a=toScreen(g),b=toScreen({x:g.x+g.w,y:g.y+g.h});
    const width=ui.clientWidth,height=ui.clientHeight;
    const left=b.x+40>width;
    const x=left?a.x-34:b.x+6,y=(a.y+b.y)/2-14;
    plus.hidden=x<2||x>width-30||y<4||y>height-30;
    overlayPosition(plus,x,y);
    const top=a.y>100?a.y-40:b.y+12;
    row.hidden=b.x<0||a.x>width||top<0||top+36>height||!document.querySelector('.panel.right').hidden;
    overlayPosition(row,Math.max(4,Math.min(a.x,width-row.offsetWidth-5)),top);
  }
  const multi=$('selectionActions'),items=chosen();const textOnly=quick.picked;$('textMarquee').hidden=active.module==='GEO'||['compare','density'].includes(active.timelineView);multi.hidden=(!items.length||items.length<2&&!textOnly&&items[0]?.kind!=='time')||tool!=='select'||!!inlineId||!!gesture;
  if(!multi.hidden){
    quick.refresh(items);
    $('selectionCount').textContent='Вибрано · '+items.length;
    for(const id of ['selectionGroup','selectionDelete','selectionArrange'])$(id).hidden=textOnly||items.length<2||id!=='selectionDelete'&&items.some(e=>!['shape','group'].includes(e.kind));$('selectionGroup').disabled=items.some(e=>!editable(e)||!['shape','group'].includes(e.kind)||e.layerId!==items[0].layerId||e.parentGroupId!==items[0].parentGroupId);$('selectionArrange').disabled=items.some(e=>e.kind!=='shape'||!editable(e)||e.parentGroupId);$('selectionDelete').disabled=items.some(e=>!editable(e));}
  if(inlineId&&e?.id===inlineId){
    const center=e.kind==='geo'?toScreen(projectGeo(e.geometry.type==='Point'?e.geometry.coordinates:e.geometry.type==='Polygon'?e.geometry.coordinates[0][0]:e.geometry.coordinates[0])):g?toScreen({x:g.x+g.w/2,y:g.y+g.h/2}):{x:ui.clientWidth/2,y:70};
    overlayPosition(editor,Math.max(8,Math.min(center.x-editor.offsetWidth/2,ui.clientWidth-editor.offsetWidth-8)),
      Math.max(50,Math.min(center.y-editor.offsetHeight/2,ui.clientHeight-editor.offsetHeight-8)));
  }
}
const groupTones=[
 ['Нефрит','#d9ece3','#598375'],['Сталь','#dae7f1','#5d819b'],['Латунь','#f5e6bd','#ac8843'],
 ['Лаванда','#e5ddf0','#8d77a4'],['Корал','#f1dcd7','#b27a6c'],['Графіт','#dce1e4','#75838b']
];
function styleGroup(){
 const items=chosen(),existing=items.length===1&&items[0].kind==='group'?items[0]:null;
 if(!existing&&(items.length<2||items.some(e=>!['shape','group'].includes(e.kind)||e.layerId!==items[0].layerId||e.parentGroupId!==items[0].parentGroupId)))throw Error('Виберіть принаймні дві картки одного шару з Shift');
 if(items.some(e=>!editable(e)))throw Error('Шар заблоковано');
 const owner=history,revision=history.project.revision,requestSheet=sheetId;
 const d=$('groupDialog'),name=$('groupName');name.value=existing?.label??'';
 $('groupHeading').textContent=existing?'Оформлення групи':'Об’єднати '+items.length+' об’єкти';$('groupError').textContent='';
 let chosenTone=groupTones.find(t=>t[1]===existing?.container?.fill)??groupTones[0];
 $('groupFill').value=existing?.container?.fill??chosenTone[1];$('groupStroke').value=existing?.container?.stroke??chosenTone[2];$('groupOpacity').value=String(existing?.container?.opacity??.48);
 const buttons=groupTones.map(t=>{const b=document.createElement('button');b.type='button';b.textContent=t[0];b.style.setProperty('--group-fill',t[1]);b.style.setProperty('--group-stroke',t[2]);b.setAttribute('aria-pressed',String(t===chosenTone));b.onclick=()=>{chosenTone=t;$('groupFill').value=t[1];$('groupStroke').value=t[2];buttons.forEach((x,i)=>x.setAttribute('aria-pressed',String(groupTones[i]===t)));};return b;});
 $('groupPalette').replaceChildren(...buttons);
 $('groupForm').onsubmit=event=>{event.preventDefault();try{
  if(history!==owner||history.project.revision!==revision||sheetId!==requestSheet)throw Error('Аркуш змінився. Відкрийте групу ще раз.');
  const label=name.value.trim();if(!label)throw Error('Вкажіть назву групи');
  const container={padding:26,headerHeight:40,radius:16,...existing?.container,fill:$('groupFill').value,stroke:$('groupStroke').value,opacity:Number($('groupOpacity').value)};
  let id=existing?.id;
  if(existing){history.commit('Оформлення групи',[{action:'replace',collection:'elements',sheetId,id,record:{...existing,label,container}}]);dirty=true;}
  else id=group('group',{ids:items.map(e=>e.id),label,container},false).createdId;
  d.close();pick(id);status('Групу створено. Потягніть заголовок для переміщення.');
 }catch(e){$('groupError').textContent=e.message;}};
 d.showModal();name.focus();name.select();
}
$('groupCancel').onclick=()=>$('groupDialog').close();
$('selectionGroup').onclick=()=>act(styleGroup);
$('selectionArrange').onclick=()=>act(()=>{dirty=arrangePresentationGrid(history,{revision:history.project.revision,sheetId,ids:chosen().map(e=>e.id),columns:Math.ceil(Math.sqrt(chosen().length))})||dirty;draw();});
$('selectionDelete').onclick=()=>act(buttons.delete);
function cancelInline(){
  inlineId=null;editor.hidden=true;
}
function startInline(element){
  if(!renameable(element)||!editable(element))return;
  inlineId=element.id;editor.value=resolvedLabel(history.project,element);editor.hidden=false;
  syncCanvasOverlays(history.project);editor.focus({preventScroll:true});editor.select();
}
function finishInline(){
  const id=inlineId;
  if(!id)return;
  const value=editor.value.trim();
  cancelInline();
  if(selected.length===1&&selected[0]===id&&value&&value!==resolvedLabel(history.project,get(id))){
    act(()=>{$('label').value=value;rename();});
  }
  syncCanvasOverlays(history.project);
}
editor.addEventListener('blur',finishInline);
editor.addEventListener('keydown',event=>{
  if(event.key!=='Enter'&&event.key!=='Escape')return;
  event.preventDefault();event.stopPropagation();
  if(event.key==='Enter')finishInline();else{cancelInline();syncCanvasOverlays(history.project);}
  ui.focus({preventScroll:true});
});
function placeShape(shape,position,{center=false,parentId}={}){
  const label=$('newLabel').value.trim()||(shape==='rect'&&sheet().module==='FLOW'?'Дія':shape==='rect'&&sheet().module==='STRUCTURE'?(parentId?'Підлеглий':'Посада / підрозділ'):drawingNames[shape]);
  const id=create(label,shape,position.x-(center?95:0),position.y-(center?25:0),parentId);
  setTool('select');pick(id);startInline(get(id));
}
function addSubordinate(element){
  const {x,y,w,h}=element.geometry;
  const height=y+h+48;
  const occupied=sheet().elements.filter(e=>e.geometry&&e.kind==='shape'&&sheet().layers.find(l=>l.id===e.layerId)?.visible);
  const overlaps=left=>occupied.some(e=>e.geometry.x+e.geometry.w+16>left&&left+206>e.geometry.x&&e.geometry.y<height+91&&e.geometry.y+e.geometry.h>height-16);
  let left=x+(w-190)/2;
  for(let offset=0;offset<100&&overlaps(left);offset++)left=x+(w-190)/2+(offset%2===0?1:-1)*Math.ceil((offset+1)/2)*214;
  placeShape('rect',{x:left,y:height},{parentId:element.id});
}
function anchorAt(element,p){const g=element.geometry;return Math.hypot((p.x-g.x-g.w/2)/g.w,(p.y-g.y-g.h/2)/g.h)<.09?undefined:anchorAngle(g,p);}
function startConnection(id,position,asFact=false,keepGesture=false){
  if(!editable()||id&&(!editable(get(id))||get(id)?.kind!=='shape'))throw Error('Шар або об’єкт заблоковано');
  setTool('connect',{keepGesture});factConnection=asFact;pending=id;pendingAnchor=id&&position?anchorAt(get(id),position):undefined;
  if(id){pick(id);$('guideText').textContent='Оберіть другу картку. Клік на полі додає вигин';}
  status(id?'Оберіть блок призначення або клацніть полотно для точки маршруту':'Оберіть початковий блок');
}
function clickConnection(element,position){
  if(!pending){if(element?.kind==='shape')startConnection(element.id,position,factConnection);return;}
  if(!element){if(pendingWaypoints.length<32){pendingWaypoints.push(position);status('Точка маршруту · оберіть наступну точку або кінцевий блок');}return;}
  if(element.kind!=='shape')return;
  if(pending===element.id){pendingAnchor=anchorAt(element,position);status('Початкове кріплення оновлено · оберіть блок призначення');return;}
  const from=get(pending);if(!from){setTool('select');return;}
  if(!editable(from)||!editable(element)||!editable())throw Error('Шар або об’єкт заблоковано');
  const end=anchorAt(element,position),connection={mode:pendingWaypoints.length?'manual':'auto',waypoints:[...pendingWaypoints],...(pendingAnchor!==undefined?{start:pendingAnchor}:{}),...(end!==undefined?{end}:{})};
  let id;
  if(sheet().module==='LINK'&&factConnection){openRelationDialog(from,element,connection);return;}
  if(sheet().module==='STRUCTURE'&&from.fact?.kind==='entity'&&element.fact?.kind==='entity'){
    id=structureRelation(history,{revision:history.project.revision,sheetId,layerId,from:from.id,to:element.id,type:'direct',connection});dirty=true;
  }else id=edit('connect',{layerId,from:from.id,to:element.id,connection},false).createdId;
  setTool('select');pick(id);status('Зв’язок створено');
}
for(const category of Object.keys(CARD_TYPES))$('linkCategory').add(new Option(category,category));
function editRelation(edge){
  if(edge.fact?.kind!=='relation'||!editable(edge)||sheet().module!=='LINK')return;
  const relation=history.project.relations.find(r=>r.id===edge.fact.id);
  openRelationDialog(get(edge.from),get(edge.to),edge.connection,relation);
}
function openRelationDialog(from,to,connection,existing){
  if(from.fact?.kind!=='entity'||(to&&(to.fact?.kind!=='entity'||from.fact.id===to.fact.id)))throw Error('Оберіть дві різні картки');
  const d=$('linkRelationDialog'),owner=history,req={revision:history.project.revision,sheetId,layerId,from:from.id};
  const name=$('linkName'),category=$('linkCategory'),label=$('linkRelationLabel');
  $('linkHeading').textContent=to?'Зв’язок між картками':'Додати пов’язану картку';
  $('linkTarget').hidden=!!to;
  $('linkRelationPair').textContent=resolvedLabel(history.project,from)+' → '+(to?resolvedLabel(history.project,to):'Нова картка');
  name.value=label.value=$('linkRelationScore').value=$('linkRelationError').textContent='';
  category.value='Особа';$('linkRelationDirection').value='directed';$('linkRelationConfidence').value='unverified';
  const suggest=()=>{
    const type=to?history.project.entities.find(f=>f.id===to.fact.id)?.category:category.value;
    const hints=type==='Організація'?['працює в','володіє','керує']:type==='Місце'?['відвідує','розташовано в']:type==='Документ'?['підписав','згадано у']:['співпрацює з','керує','знайомі'];
    $('linkSuggestions').replaceChildren(...hints.map(value=>{
      const b=document.createElement('button');b.textContent=value;
      b.onclick=()=>{label.value=value;$('linkRelationDirection').value=value==='знайомі'?'undirected':'directed';label.focus();};return b;
    }));
  };
  $('linkRelationSave').textContent=existing?'Зберегти':'Створити';
  if(existing){
    label.value=existing.label;$('linkRelationDirection').value=existing.direction??'directed';
    $('linkRelationConfidence').value=existing.confidence??'unverified';$('linkRelationScore').value=existing.confidenceScore??'';
  }
  category.onchange=suggest;suggest();d.showModal();(to?label:name).focus();
  $('linkRelationSave').onclick=()=>{
    try{
      if(owner!==history||req.sheetId!==sheetId||req.revision!==history.project.revision)throw Error('Аркуш змінився');
      if(!to&&!name.value.trim()){name.focus();throw Error('Вкажіть назву картки');}
      if(!label.value.trim()){label.focus();throw Error('Оберіть підказку або введіть назву зв’язку');}
      const fields={...req,label:label.value.trim(),direction:$('linkRelationDirection').value,confidence:$('linkRelationConfidence').value,
        ...($('linkRelationScore').value!==''?{confidenceScore:Number($('linkRelationScore').value)}:{})};
      if(existing){
        const {confidenceScore,...rest}=existing;
        const record={...rest,label:fields.label,direction:fields.direction,confidence:fields.confidence,
          ...(existing.type===existing.label?{type:fields.label}:{}),
          ...(fields.confidenceScore===undefined?{}:{confidenceScore:fields.confidenceScore})};
        dirty=history.commit('Змінити зв’язок',[{action:'replace',collection:'relations',id:record.id,record}])||dirty;
        d.close();setTool('select');draw();return;
      }
      const side=toScreen(from.geometry).x>ui.clientWidth/2?'left':'right';
      const id=to?createRelation(history,{...fields,to:to.id,connection}).elementId:
        addNeighbour(history,{...fields,category:category.value,name:name.value,side});
      dirty=true;d.close();setTool('select');pick(id);
      if(!to)bringIntoView(get(id));
      status('Зв’язок створено');
    }catch(e){$('linkRelationError').textContent=e.message;}
  };
}
function bringIntoView(e){
  if(!e?.geometry||e.kind!=='shape')return;
  const a=toScreen(e.geometry),{w,h}=e.geometry,{top,bottom}=canvasInsets();
  const dx=Math.max(44-a.x,0)+Math.min(0,ui.clientWidth-44-a.x-w*camera.zoom);
  const dy=Math.max(top+40-a.y,0)+Math.min(0,ui.clientHeight-bottom-42-a.y-h*camera.zoom);
  if(dx||dy){camera.x+=dx;camera.y+=dy;drawCanvas();}
}
$('linkRelationDialog').onkeydown=e=>{
  if(e.key==='Enter'&&e.target.tagName==='INPUT'&&!e.isComposing){
    e.preventDefault();e.target===$('linkName')?$('linkRelationLabel').focus():$('linkRelationSave').click();
  }
};
$('linkRelationDialog').oncancel=()=>setTool('select');
$('nodeCard').onclick=()=>openObjectCard(chosen()[0]);
$('nodeDetails').onclick=()=>{$('workspaceProperties').click();bringIntoView(chosen()[0]);};
$('nodePlus').onclick=event=>{if(event.detail===0)act(()=>openRelationDialog(chosen()[0]));};
$('nodePlus').onpointerdown=event=>{
  if(event.button!==0||gesture)return;
  event.preventDefault();
  const e=chosen()[0];if(!editable(e)||!editable()){status('Перевірте блокування шару');return;}
  capture(event,{mode:'link-drag',element:e,revision:history.project.revision});
};
function cardUnder(event){
  const target=document.elementFromPoint(event.clientX,event.clientY)?.closest('#canvas [data-element]');
  return target?get(target.dataset.element):null;
}
function showConnectorPreview(event,target=elementAt(event)){
  const from=get(pending);if(!from?.geometry)return;
  const cursor=point(event),start=anchorPoint(from.geometry,from.shape??from.legacy?.kind??'rect',pendingAnchor,pendingWaypoints[0]??cursor);
  const end=target?.kind==='shape'&&target.id!==from.id?anchorPoint(target.geometry,target.shape??target.legacy?.kind??'rect',anchorAt(target,cursor),pendingWaypoints.at(-1)??start):cursor;
  let path=ui.querySelector('[data-connector-preview]');
  if(!path){path=document.createElementNS(svgNS,'path');path.setAttribute('data-connector-preview','');ui.firstElementChild.append(path);}
  for(const [key,value] of Object.entries({d:[start,...pendingWaypoints,end].map((p,i)=>(i?'L ':'M ')+p.x+' '+p.y).join(' '),fill:'none',stroke:'#0d8490','stroke-width':2/camera.zoom,'stroke-dasharray':(7/camera.zoom)+' '+(4/camera.zoom),'pointer-events':'none'}))path.setAttribute(key,value);
}
const connectionOf=e=>e.connection??{mode:'auto',waypoints:[]};
function renderedRoute(e){const group=[...ui.querySelectorAll('[data-route-points]')].find(n=>n.dataset.element===e.id);return group?JSON.parse(group.dataset.routePoints):[];}
function customRoute(e){
 const c=connectionOf(e),points=renderedRoute(e),route=editableRoute(c,points);
 if(!['manual','curve'].includes(c.mode)){
   const a=get(e.from)?.geometry,b=get(e.to)?.geometry;
   for(const [key,g,p] of [['start',a,points[0]],['end',b,points.at(-1)]])if(route[key]===undefined&&g&&p){const angle=anchorAngle(g,p);if(angle!==undefined)route[key]=angle;}
 }
 return route;
}
function connectionMode(e,mode){
 const c=connectionOf(e);if(c.mode===mode)return structuredClone(c);
 if(['manual','curve'].includes(mode)){
  const route=customRoute(e),points=renderedRoute(e);
  if(mode==='curve'&&!route.waypoints.length&&points.length>=2){
   const a=points[0],b=points.at(-1),dx=b.x-a.x,dy=b.y-a.y,length=Math.hypot(dx,dy)||1,offset=Math.min(60,length*.18),limit=v=>Math.max(-1e7,Math.min(1e7,v));
   route.waypoints.push({x:limit((a.x+b.x)/2-dy/length*offset),y:limit((a.y+b.y)/2+dx/length*offset)});
  }
  return {...route,mode};
 }
 return {...c,mode,waypoints:mode==='orthogonal'?c.waypoints:[]};
}
function changeConnection(e,patch){if(!editable(e))throw Error('Шар заблоковано');edit('connection',{elementId:e.id,connection:{...connectionOf(e),...patch}});}
function addRoutePoint(e,position){const route=customRoute(e),points=renderedRoute(e);if(route.waypoints.length>=32||points.length<2)throw Error('Ліміт точок маршруту');const i=Math.min(route.waypoints.length,nearestSegment([points[0],...route.waypoints,points.at(-1)],position));route.waypoints.splice(i,0,position);changeConnection(e,route);}
function beginEdgeHandle(event,handle){
 const e=get(handle.dataset.edgeId);if(e?.kind!=='connector'||!editable(e))return;
 const key=handle.dataset.edgeHandle,route=key==='start'||key==='end'?structuredClone(connectionOf(e)):customRoute(e);
 const start=point(event);capture(event,{mode:'edge-handle',start,element:e,key,route,revision:history.project.revision});
}
function moveEdgeHandle(g,p,{paint=true}={}){
 const node=g.key==='start'||g.key==='end'?get(g.key==='start'?g.element.from:g.element.to):null;
 const route=moveRouteHandle(g.route,g.key,p,g.start,node?.geometry);
 if(!route)return;g.preview=route;if(paint)previewElements(e=>e.id===g.element.id?{...e,connection:route}:e);
}
const geoTool=()=>tool.startsWith('geo-')?tool.slice(4):null;
function geoStyle(){return {fill:$('geoDrawColor').value,stroke:$('geoDrawColor').value,opacity:1};}
function geoDecor(mode){return {mode,width:Number($('geoDrawWidth').value),fillOpacity:Number($('geoDrawFill').value),dash:$('geoDrawDash').value,...(mode==='pin'?{marker:$('geoMarker').value}:{}),...($('geoCaptionDetail').value.trim()?{captionDetail:$('geoCaptionDetail').value.trim()}: {})};}
function chooseGeoTool(mode){
 setTool(mode==='select'?'select':'geo-'+mode);
 status(mode==='select'?'Перетягуйте карту або об’єкт':mode==='pin'||mode==='text'?'Клацніть потрібне місце':mode==='circle'?'Клацніть центр і край кола':mode==='rectangle'?'Клацніть два протилежні кути':mode==='freehand'?'Затисніть ЛКМ і малюйте':'Клацайте вершини · Enter або Готово для завершення');
}
function addGeoDrawing(mode,points){
 const geometry=geoDrawing(mode,points),label=mode==='text'?'Напис':mode==='pin'?'Позначка':'';
 const ids=addGeo(history,{revision:history.project.revision,sheetId,layerId,features:[{label,geometry,geoDraw:geoDecor(mode),style:geoStyle()}]});
 dirty=true;setTool('select');pick(ids[0]);if(mode==='text')startInline(get(ids[0]));
}
function moveGeoGesture(g,p,{paint=true}={}){
 if(g.mode==='geo-freehand'){
  const last=geoDraft.at(-1);if(last&&Math.hypot(p.x-last.x,p.y-last.y)*camera.zoom>=3){if(geoDraft.length>=998)geoDraft=geoDraft.filter((_,i)=>i%2===0);geoDraft.push(clampGeoPoint(p));if(paint)drawGeoDraft();}return;
 }
 const dx=p.x-g.start.x,dy=p.y-g.start.y,e=g.element;
 if(Math.hypot(dx,dy)*camera.zoom<3){g.preview=null;if(paint)drawCanvas();return;}
 if(g.mode==='geo-caption'){
  const d=e.geoDraw??{mode:e.geometry.type==='Point'?'pin':e.geometry.type==='Polygon'?'polygon':'line',width:2,fillOpacity:.25,dash:'solid'};
  g.preview={...d,captionOffset:[Math.max(-600,Math.min(600,g.offset[0]+dx*camera.zoom)),Math.max(-600,Math.min(600,g.offset[1]+dy*camera.zoom))]};
  if(paint)previewElements(q=>q.id===e.id?{...q,geoDraw:g.preview}:q);return;
 }
 try{
  if(g.mode==='geo-vertex'){const points=e.geometry.type==='Point'?[e.geometry.coordinates]:e.geometry.type==='Polygon'?e.geometry.coordinates[0]:e.geometry.coordinates,origin=projectGeo(points[g.index]);g.preview=geoVertex(e.geometry,g.index,clampGeoPoint({x:origin.x+dx,y:origin.y+dy}),e.geoDraw?.mode);}
  else g.preview=translateGeo(e.geometry,dx,dy,e.geoDraw?.mode);
 }catch(err){g.preview=null;if(paint)drawCanvas();status(err.message);return;}
 if(paint)previewElements(q=>q.id===e.id?{...q,geometry:g.preview}:q);
}
function finishGeoDrawing(){
 const mode=geoTool();if(!mode||!geoDraft.length)return;
 if(mode==='polygon'&&geoDraft.length<3||['line','arrow','freehand'].includes(mode)&&geoDraft.length<2){status('Додайте більше точок');return;}
 if(['rectangle','circle'].includes(mode))return;
 addGeoDrawing(mode,geoDraft);
}
function drawGeoDraft(){
 const svg=ui.firstElementChild;if(!svg||sheet().module!=='GEO')return;svg.querySelector('[data-geo-draft]')?.remove();
 const mode=geoTool();if(!mode)return;
 $('geoFinish').hidden=!['line','arrow','polygon'].includes(mode);$('geoFinish').disabled=geoDraft.length<(mode==='polygon'?3:2);
 if(!geoDraft.length)return;
 const g=document.createElementNS(svgNS,'g');g.setAttribute('data-geo-draft','');g.setAttribute('pointer-events','none');
 const paint=(tag,attrs)=>{const node=document.createElementNS(svgNS,tag);for(const [key,value] of Object.entries(attrs))node.setAttribute(key,value);g.append(node);};
 let points=[...geoDraft];if(geoCursor&&mode!=='freehand')points.push(geoCursor);
 let geometry;try{geometry=geoDrawing(mode,points);}catch{}
 if(geometry&&geometry.type!=='Point'){
   if(mode!=='freehand')$('guideText').textContent=measurement({kind:'geo',geometry},sheet())+(['circle','rectangle'].includes(mode)?' · Клацніть край':' · Enter або Готово');
   const p=(geometry.type==='Polygon'?geometry.coordinates[0]:geometry.coordinates).map(projectGeo);paint(geometry.type==='Polygon'?'polygon':'polyline',{points:p.map(q=>q.x+','+q.y).join(' '),fill:geometry.type==='Polygon'?geoStyle().fill:'none','fill-opacity':.15,stroke:geoStyle().stroke,'stroke-width':2/camera.zoom,'stroke-dasharray':(6/camera.zoom)+' '+(3/camera.zoom)});}
 else if(points.length>1)paint('polyline',{points:points.map(q=>q.x+','+q.y).join(' '),fill:'none',stroke:geoStyle().stroke,'stroke-width':2/camera.zoom});
 for(const p of geoDraft.slice(-100))paint('circle',{cx:p.x,cy:p.y,r:4/camera.zoom,fill:'#ffffff',stroke:geoStyle().stroke,'stroke-width':1.5/camera.zoom});svg.append(g);
}
function geoPress(event,start,element){
 const mode=geoTool();
 if(mode){
  if(!editable())throw Error('Шар заблоковано');
  if(mode==='pin'||mode==='text'){addGeoDrawing(mode,[start]);return;}
  if(mode==='freehand'){inverseGeo(start);geoDraft=[start];geoCursor=null;capture(event,{mode:'geo-freehand',start,revision:history.project.revision});drawGeoDraft();return;}
  if(mode==='circle'||mode==='rectangle'){if(geoDraft.length){addGeoDrawing(mode,[geoDraft[0],start]);return;}geoDraft=[start];geoCursor=start;drawGeoDraft();return;}
  const last=geoLastClick,now=event.timeStamp;geoLastClick={p:start,t:now};
  if(last&&now-last.t<450&&Math.hypot(start.x-last.p.x,start.y-last.p.y)*camera.zoom<6){finishGeoDrawing();return;}
  if(geoDraft.length>=998)throw Error('Ліміт вершин');geoDraft.push(start);geoCursor=start;drawGeoDraft();return;
 }
 const caption=event.target.closest('[data-geo-caption=feature]');if(caption&&element?.kind==='geo'&&editable(element)&&element.geoDraw?.mode!=='text'){const leader=caption.querySelector('line'),frame=caption.querySelector('rect:nth-of-type(2)'),box=frame?.getBBox()??caption.getBBox();const anchor=leader?{x:Number(leader.getAttribute('x1')),y:Number(leader.getAttribute('y1'))}:element.geometry.type==='Point'?projectGeo(element.geometry.coordinates):null;pick(element.id);const offset=element.geoDraw?.captionOffset??(anchor?[(box.x-anchor.x)*camera.zoom,(box.y-anchor.y)*camera.zoom]:[20,-60]);capture(event,{mode:'geo-caption',start,element,offset,revision:history.project.revision});return;}
 const vertex=event.target.closest('[data-geo-vertex]');
 if(vertex&&element?.kind==='geo'&&editable(element)){capture(event,{mode:'geo-vertex',start,element,index:Number(vertex.dataset.geoVertex),revision:history.project.revision});return;}
 if(element?.kind==='geo'){selectElement(element,event.shiftKey);if(!event.shiftKey&&editable(element))capture(event,{mode:'geo-move',start,element,revision:history.project.revision});return;}
 if(!element){if(!event.shiftKey)pick(null);capture(event,{mode:'pan',x:event.clientX,y:event.clientY,camera:{...camera}});}
}
function geoEditStyle(e){
 const d=e.geoDraw??{mode:e.geometry.type==='Point'?'pin':e.geometry.type==='Polygon'?'polygon':'line',width:2,fillOpacity:.25,dash:'solid'};
 $('geoDrawColor').value=/^#[0-9a-f]{6}$/i.test(e.style?.stroke??'')?e.style.stroke:'#24566c';
 $('geoDrawWidth').value=d.width;$('geoDrawFill').value=d.fillOpacity;$('geoDrawDash').value=d.dash;$('geoMarker').value=d.marker??'dot';$('geoCaptionDetail').value=d.captionDetail??'';$('geoStyleMenu').open=true;
}
$('geoCaptionReset').onclick=()=>act(()=>{const e=chosen()[0];if(e?.kind!=='geo'||!e.geoDraw)return;const {captionOffset,...geoDraw}=e.geoDraw;dirty=updateGeo(history,{revision:history.project.revision,sheetId,id:e.id,geoDraw})||dirty;draw();});
function applyGeoStyle(){
 const e=chosen()[0];if(chosen().length!==1||e?.kind!=='geo')throw Error('Виберіть один об’єкт');
 const mode=e.geoDraw?.mode??(e.geometry.type==='Point'?'pin':e.geometry.type==='Polygon'?'polygon':'line');
 dirty=updateGeo(history,{revision:history.project.revision,sheetId,id:e.id,style:{...geoStyle(),opacity:e.style?.opacity??1},geoDraw:{...geoDecor(mode),...(e.geoDraw?.captionOffset?{captionOffset:e.geoDraw.captionOffset}:{})}})||dirty;draw();$('geoStyleMenu').open=false;
}
const planTool=()=>tool.startsWith('plan-')?tool.slice(5):null;
const planMulti=m=>['room','route'].includes(m);
function choosePlanTool(mode){setTool(mode==='select'?'select':'plan-'+mode);status(mode==='select'?'Виберіть або перемістіть об’єкт':mode==='text'||mode==='marker'?'Клацніть потрібне місце':planMulti(mode)?'Клацайте вершини · Enter або Готово':mode==='scale'?'Клацніть кінці відомого відрізка':['door','window'].includes(mode)?'Клацніть стіну для встановлення · Alt — довільний розмір':'Клацніть початок і кінець · Shift для прямого кута');}
function planPoint(event,exclude,position=point(event)){const p=position,mode=planTool(),a=planDraft[0];let q=[p.x,p.y];const axis=event.shiftKey&&a&&['wall','dimension','door','window'].includes(mode)?(Math.abs(q[0]-a[0])>Math.abs(q[1]-a[1])?1:0):null;if(axis!==null)q[axis]=a[axis];if($('planSnap').checked&&!event.altKey)q=planSnap(q,sheet().elements.filter(e=>e.id!==exclude&&e.style?.opacity!==0&&sheet().layers.some(l=>l.id===e.layerId&&l.visible&&l.opacity>0)),9/camera.zoom);if(axis!==null)q[axis]=a[axis];return q;}
function planVertexPoint(g,event){const p=point(event),q=g.element.points[g.index];return planPoint(event,g.element.id,{x:q[0]+p.x-g.start.x,y:q[1]+p.y-g.start.y});}
function planOpening(mode,p){return openingOnWall(sheet().elements.filter(e=>e.style?.opacity!==0&&sheet().layers.some(l=>l.id===e.layerId&&l.visible&&l.opacity>0)),p,{width:sheet().planScale?(mode==='door'?.9:1.2)/sheet().planScale:mode==='door'?45:60,tolerance:16/camera.zoom});}
function previewOpening(event){
 const svg=ui.firstElementChild;if(!svg)return;svg.querySelector('[data-opening-preview]')?.remove();
 if(!['door','window'].includes(planTool())||planDraft.length)return;
 const p=point(event),opening=event.altKey||!$('planSnap').checked?null:planOpening(planTool(),[p.x,p.y]);if(!opening)return;
 const n=document.createElementNS(svgNS,'path');n.setAttribute('data-opening-preview','true');n.setAttribute('d','M'+opening.points[0].join(' ')+'L'+opening.points[1].join(' '));n.setAttribute('stroke','#bb8b38');n.setAttribute('stroke-width',Math.max(opening.thickness+6,9/camera.zoom));n.setAttribute('stroke-linecap','round');n.setAttribute('opacity','.7');n.setAttribute('pointer-events','none');svg.append(n);
 $('guideText').textContent='Клацніть підсвічене місце, щоб встановити '+(planTool()==='door'?'двері':'вікно')+' · Alt — довільний розмір';
}
function drawPlanDraft(){const svg=ui.firstElementChild;if(!svg)return;svg.querySelector('[data-plan-draft]')?.remove();const mode=planTool();if(!mode)return;$('planFinish').hidden=!planMulti(mode);$('planFinish').disabled=planDraft.length<(mode==='room'?3:2);if(!planDraft.length)return;
 const g=document.createElementNS(svgNS,'g');g.setAttribute('data-plan-draft','');g.setAttribute('pointer-events','none');const p=[...planDraft,...(planCursor?[planCursor]:[])];let points=p,closed=false;
 if(mode==='room-rect'&&p.length===2){const [a,b]=p;points=[a,[b[0],a[1]],b,[a[0],b[1]]];closed=true;}else if(['furniture','stairs','column'].includes(mode)&&p.length===2){const [a,b]=p;points=[a,[b[0],a[1]],b,[a[0],b[1]]];closed=true;}else closed=mode==='room'&&p.length>=3;
 const n=document.createElementNS(svgNS,closed?'polygon':'polyline');for(const [key,value] of Object.entries({points:points.map(q=>q.join(',')).join(' '),fill:closed?'#b3d4dc':'none','fill-opacity':.25,stroke:'#0d8490','stroke-width':(mode==='wall'?Number($('planThickness').value):2)/Math.max(camera.zoom,1),'stroke-dasharray':(6/camera.zoom)+' '+(3/camera.zoom)}))n.setAttribute(key,value);g.append(n);for(const q of planDraft){const c=document.createElementNS(svgNS,'circle');for(const [k,v] of Object.entries({cx:q[0],cy:q[1],r:4/camera.zoom,fill:'#0d8490'}))c.setAttribute(k,v);g.append(c);}svg.append(g);
 if(planCursor){
  const dx=Math.abs(planCursor[0]-planDraft.at(-1)[0]),dy=Math.abs(planCursor[1]-planDraft.at(-1)[1]);
  const scale=sheet().planScale??1;
  const meters=v=>(scale*v).toFixed(sheet().planScale?2:0);
  $('guideText').textContent=(closed&&!planMulti(mode)?meters(dx)+' × '+meters(dy):meters(Math.hypot(dx,dy)))+(sheet().planScale?' м':' од.')+(planMulti(mode)?' · Enter або Готово':' · Відпустіть або клацніть');
  const length=Math.hypot(planCursor[0]-planDraft.at(-1)[0],planCursor[1]-planDraft.at(-1)[1]);status(sheet().planScale?(length*sheet().planScale).toFixed(2)+' м · клацніть для фіксації':'Довжина '+length.toFixed(1)+' од. · масштаб не задано');}
}
function finishPlanDrawing(points=planDraft){const mode=planTool();if(!mode||!points.length)return;
 if(mode==='scale'){if(points.length!==2)return;const dialog=$('planScaleDialog'),req={history,revision:history.project.revision,sheetId,points:structuredClone(points)};$('planScaleMeters').value='';$('planScaleError').textContent='';dialog.showModal();$('planScaleMeters').focus();$('planScaleSave').onclick=()=>{try{if(history!==req.history||sheetId!==req.sheetId||history.project.revision!==req.revision)throw Error('Аркуш змінився');dirty=calibratePlan(history,{revision:req.revision,sheetId,a:req.points[0],b:req.points[1],meters:Number($('planScaleMeters').value)})||dirty;dialog.close();setTool('select');draw();status('Масштаб встановлено');}catch(e){$('planScaleError').textContent=e.message;}};return;}
 const d=planDrawPoints(mode,points),label=d.mark==='room'?'Кімната':d.mark==='furniture'?'Меблі':d.mark==='callout'?'Виноска':d.mark==='marker'?'1':'';
 const id=addPlanMark(history,{revision:history.project.revision,sheetId,layerId,...d,label,...(d.mark==='room'?{zone:$('planZone').value}:d.mark==='furniture'?{symbol:$('planSymbol').value}:d.mark==='route'?{routeColor:$('planRouteColor').value}:{}),...(['wall','door','window'].includes(d.mark)?{thickness:Number($('planThickness').value)}:{})});
 dirty=true;setTool('select');pick(id);if(['room','callout','marker'].includes(d.mark))startInline(get(id));
}
function planPress(event,start,element){const mode=planTool();if(!mode)return false;if(!editable())throw Error('Шар заблоковано');if(mode==='text'){placeShape('text',start);return true;}const p=planPoint(event);if(!planDraft.length&&['door','window'].includes(mode)&&$('planSnap').checked&&!event.altKey){const opening=planOpening(mode,[start.x,start.y]);if(opening){const id=addPlanMark(history,{revision:history.project.revision,sheetId,layerId,mark:mode,label:'',...opening});dirty=true;setTool('select');pick(id);status(mode==='door'?'Двері встановлено. ПКМ — змінити напрямок.':'Вікно встановлено.');return true;}}if(mode==='marker'){finishPlanDrawing([p]);return true;}
 if(planMulti(mode)){const last=planLastClick;planLastClick={p,t:event.timeStamp};if(last&&event.timeStamp-last.t<450&&Math.hypot(p[0]-last.p[0],p[1]-last.p[1])*camera.zoom<6){finishPlanDrawing();return true;}if(planDraft.length>=500)throw Error('Ліміт вершин');planDraft.push(p);planCursor=p;drawPlanDraft();}
 else if(planDraft.length)finishPlanDrawing([planDraft[0],p]);else{planDraft=[p];planCursor=p;capture(event,{mode:'plan-draw',revision:history.project.revision});drawPlanDraft();}return true;
}
function freePress(event,start){const mode=tool.slice(5),p=[start.x,start.y];if(mode==='pencil'){planDraft=[p];planCursor=p;capture(event,{mode:'free-pencil',revision:history.project.revision});drawFree();return;}const last=planLastClick;planLastClick={p,t:event.timeStamp};if(last&&event.timeStamp-last.t<450&&Math.hypot(p[0]-last.p[0],p[1]-last.p[1])*camera.zoom<6){finishFree();return;}if(planDraft.length>=500)throw Error('Ліміт точок');planDraft.push(p);planCursor=p;drawFree();}
function drawFree(){const svg=ui.firstElementChild;if(!svg)return;svg.querySelector('[data-free-draft]')?.remove();if(!tool.startsWith('free-'))return;const mode=tool.slice(5);$('freeFinish').disabled=planDraft.length<(mode==='polygon'?3:2);if(!planDraft.length)return;const n=document.createElementNS(svgNS,mode==='polygon'?'polygon':'polyline');for(const [key,value] of Object.entries({'data-free-draft':'true',points:[...planDraft,...(planCursor?[planCursor]:[])].map(p=>p.join(',')).join(' '),fill:mode==='polygon'?'#cee7e7':'none','fill-opacity':.4,stroke:'#28758a','stroke-width':2/camera.zoom,'stroke-dasharray':(5/camera.zoom)+' '+(3/camera.zoom),'pointer-events':'none'}))n.setAttribute(key,value);svg.append(n);}
function finishFree(){const mode=tool==='free-pencil'?'polyline':tool.slice(5);if(!['polyline','polygon'].includes(mode)||planDraft.length<(mode==='polygon'?3:2))throw Error('Додайте більше точок');const x=Math.min(...planDraft.map(p=>p[0]))-4,y=Math.min(...planDraft.map(p=>p[1]))-4,w=Math.max(80,Math.max(...planDraft.map(p=>p[0]))-x+4),h=Math.max(60,Math.max(...planDraft.map(p=>p[1]))-y+4),id=putVisual(history,{revision:history.project.revision,sheetId,layerId,label:'',geometry:{x,y,w,h},visual:{type:mode,points:planDraft.map(p=>[(p[0]-x)/w,(p[1]-y)/h]),color:'#28758a',fill:'#cee7e7',unit:''}});dirty=true;setTool('select');pick(id);}
function capture(event,state){
  if(gesture)cancelGesture();gesture={...state,owner:history,sheetId,pointerId:event.pointerId,clientX:event.clientX,clientY:event.clientY};
  try{ui.setPointerCapture(event.pointerId);}catch(e){gesture=null;throw e;}
}
function selectElement(element,multiple){
  selected=clickSelection(selected,element.id,{multiple,preserveGroup:drawingSheet()});
  draw();
}
// A double-click must consist of consecutive canvas clicks. Toolbar or modal
// interaction and modified selection must not reuse a prior canvas click.
document.addEventListener('pointerdown',event=>{
  if(!ui.contains(event.target)||event.shiftKey||event.button!==0)lastCanvasClick=null;
},true);
document.addEventListener('keydown',()=>{lastCanvasClick=null;},true);
ui.addEventListener('pointerdown',event=>{
  if(event.button!==0&&event.button!==1||gesture)return;
  event.preventDefault();
  act(()=>{
    const start=point(event),element=elementAt(event);
    finishInline();ui.focus({preventScroll:true});
    const add=event.shiftKey||event.ctrlKey||event.metaKey;
    if(tool==='pan'||spacePan||event.button===1){
      capture(event,{mode:'pan',camera:{...camera},empty:false});return;
    }
    if(tool==='select'&&(quick.mode||!element&&!event.target.closest('[data-edge-handle],[data-plan-vertex],[data-geo-vertex]'))){
      capture(event,{mode:'marquee',start,end:start,initial:add?[...selected]:[],add});return;
    }
    if(tool==='select'&&element&&add){lastCanvasClick=null;selectElement(element,true);return;}
    if(sheet().module==='GEO'){geoPress(event,start,element);return;}
    if(sheet().module==='PLAN'){if(planPress(event,start,element))return;const v=event.target.closest('[data-plan-vertex]');if(v&&element?.kind==='planMark'&&editable(element)){capture(event,{mode:'plan-vertex',start,element,index:Number(v.dataset.planVertex),revision:history.project.revision});return;}}
    if(!drawingSheet()){
      if(element){selectElement(element,event.shiftKey);if(sheet().module==='TIME'&&!event.shiftKey)capture(event,{mode:'click',targetId:element.id});}
      else pick(null);
      return;
    }
    if(tool==='connect'){clickConnection(element,start);return;}
    if(tool.startsWith('preset:')){placePreset(tool.slice(7),start);return;}
    if(tool==='flow-lane'){const id=addLane(history,{revision:history.project.revision,sheetId,layerId,label:'Доріжка',geometry:{x:start.x,y:start.y,w:650,h:200}});dirty=true;setTool('select');pick(id);startInline(get(id));return;}
    if(tool.startsWith('free-')){if(!editable())throw Error('Шар заблоковано');freePress(event,start);return;}
    const handle=event.target.closest('[data-edge-handle]');if(handle){beginEdgeHandle(event,handle);return;}
    if(tool!=='select'){placeShape(tool,start);return;}
    if(!element){
      capture(event,{mode:'marquee',start,end:start,initial:event.shiftKey?[...selected]:[]});return;
    }
    selectElement(element,event.shiftKey);
    if(event.shiftKey)return;
    const ids=groupDescendants(sheet(),selected);
    const moving=sheet().elements.filter(e=>ids.has(e.id)&&movable(e));
    if(!moving.length||!moving.every(editable)){
      capture(event,{mode:'click',targetId:element.id});
      return;
    }
    const frame=e=>movable(e)?boxOf(e):null;
    const visible=visibleElementIds(sheet()),stationary=selectionBoxes(sheet(),[...visible].filter(id=>!ids.has(id)),frame,{collapsedOnly:true});
    const boxes=selectionBoxes(sheet(),ids,frame);
    capture(event,{mode:'drag',start,moving,stationary,movingBoxes:boxes.length?boxes:moving.map(boxOf),limits:dragSelectionLimits(sheet(),moving),targetId:element.id,revision:history.project.revision});
  });
});
function previewElements(update){
  const project=history.project,active=sheet();
  const preview={...active,elements:active.elements.map(update)};
  drawCanvas({...project,sheets:project.sheets.map(s=>s.id===sheetId?preview:s)});
}
function gestureDelta(g,event){const end=point(event);return {x:end.x-g.start.x,y:end.y-g.start.y};}
function resizeAt(g,event){return frameResize(g.element,gestureDelta(g,event),{aspect:event.shiftKey,grid:$('grid').checked&&!event.altKey?20:0});}
function dragAt(g,event){return dragGeometry(g.movingBoxes,g.stationary,gestureDelta(g,event),{
  limit:1e7,spacing:true,deltaLimits:g.limits,zoom:camera.zoom,grid:$('grid').checked&&!event.altKey?20:0,guides:$('guides').checked&&!event.altKey,
});}
resizeHandle.title='Змінити розмір · Shift — пропорції · Alt — без сітки';
resizeHandle.addEventListener('pointerdown',event=>{
  if(event.button!==0)return;
  const [e]=chosen();
  if(resizeLimits(e)&&editable(e)){
    event.preventDefault();
    capture(event,{mode:'resize',start:point(event),element:e,revision:history.project.revision});
  }
});
resizeHandle.addEventListener('keydown',event=>{
  const offsets={ArrowLeft:[-8,0],ArrowRight:[8,0],ArrowUp:[0,-8],ArrowDown:[0,8]};
  const offset=offsets[event.key];
  const [e]=chosen();
  if(!offset||!resizeLimits(e)||!editable(e))return;
  event.preventDefault();
  const {w,h}=frameResize(e,{x:offset[0],y:offset[1]},{aspect:event.shiftKey});
  act(()=>edit('resize',{elementId:e.id,w,h}));
});
ui.addEventListener('pointermove',event=>{
  if(!gesture){
    if(sheet().module==='GEO'&&tool==='select'){
      try{const [lon,lat]=inverseGeo(point(event));$('cursorGeo').textContent=lat.toFixed(5)+'°, '+lon.toFixed(5)+'° · WGS 84';}
      catch{$('cursorGeo').textContent='';}
    }
    if(sheet().module==='PLAN')previewOpening(event);
    if(tool==='connect'&&pending)showConnectorPreview(event);
    if(sheet().module==='GEO'&&geoDraft.length){geoCursor=point(event);drawGeoDraft();}
    if(sheet().module==='PLAN'&&planDraft.length){planCursor=planPoint(event);drawPlanDraft();}
    if(sheet().module==='FREE'&&planDraft.length){const p=point(event);planCursor=[p.x,p.y];drawFree();}
    return;
  }
  if(gesture.pointerId!==event.pointerId)return;
  act(()=>{
    const g=gesture;if(g.owner!==history||g.sheetId!==sheetId){cancelGesture();draw();return;}
    if(['drag','resize','edge-handle','plan-vertex'].includes(g.mode)&&!g.moved){if(!crossedDragThreshold(g,event))return;g.moved=true;lastCanvasClick=null;}
    if(g.mode==='free-pencil'){const p=point(event),next=appendFreePoint(planDraft,[p.x,p.y],camera.zoom);if(next!==planDraft){planDraft=next;planCursor=[p.x,p.y];drawFree();}return;}
    if(g.mode==='plan-draw'){planCursor=planPoint(event);drawPlanDraft();return;}
    if(g.mode==='link-drag'){
      if(!g.moved&&Math.hypot(event.clientX-g.clientX,event.clientY-g.clientY)>5){
        g.moved=true;startConnection(g.element.id,undefined,true,true);
      }
      if(g.moved)showConnectorPreview(event,cardUnder(event));
      return;
    }
    if(g.mode==='pan'){
      const x=event.clientX-g.clientX,y=event.clientY-g.clientY;
      if(!g.moved&&Math.hypot(x,y)<4)return;
      g.moved=true;
      ui.classList.add('grabbing');
      camera={...g.camera,x:g.camera.x+x,y:g.camera.y+y};
      scheduleCameraPaint();return;
    }
    if(g.mode==='click')return;
    if(g.mode==='plan-vertex'){const p=planVertexPoint(g,event),points=g.element.points.map((q,i)=>i===g.index?p:q);g.preview=points;previewElements(e=>e.id===g.element.id?{...e,points}:e);return;}
    if(['geo-freehand','geo-caption','geo-vertex','geo-move'].includes(g.mode)){moveGeoGesture(g,point(event));return;}
    if(g.mode==='edge-handle'){moveEdgeHandle(g,point(event));return;}
    const end=point(event),shift={x:end.x-g.start.x,y:end.y-g.start.y};
    if(['drag','resize'].includes(g.mode)&&!crossedDragThreshold(g,event)){g.delta=null;g.preview=null;drawCanvas();return;}
    if(g.mode==='resize'){
      g.preview=resizeAt(g,event);
      previewElements(e=>e.id===g.element.id?{...e,geometry:g.preview}:e);
      return;
    }
    if(g.mode==='marquee'){
      if(!g.marquee?.isConnected){
        g.marquee=document.createElementNS(svgNS,'rect');
        ui.firstElementChild.append(g.marquee);
      }
      const rect=g.marquee;
      for(const [key,value] of Object.entries({x:Math.min(g.start.x,end.x),y:Math.min(g.start.y,end.y),
        width:Math.abs(shift.x),height:Math.abs(shift.y),fill:'#0d9b9f','fill-opacity':.12,
        stroke:'#0d9b9f','stroke-width':1/camera.zoom,'pointer-events':'none'}))rect.setAttribute(key,value);
      return;
    }
    const {delta,guides}=dragAt(g,event);
    let records;try{records=new Map(movedViews(sheet(),g.moving,delta.x,delta.y).map(e=>[e.id,e]));}catch(e){g.delta=null;drawCanvas();status(e.message);return;}g.delta=delta;
    previewElements(e=>records.get(e.id)??e);
    const v=ui.firstElementChild.viewBox.baseVal;
    for(const guide of guides){
      if(guide.type==='spacing'){
        const horizontal=guide.axis==='x',t=guide.cross,z=camera.zoom;
        const add=(name,props)=>{
          const el=document.createElementNS(svgNS,name);
          for(const [k,val] of Object.entries(props))el.setAttribute(k,val);
          el.setAttribute('pointer-events','none');ui.firstElementChild.append(el);return el;
        };
        for(const [a,b] of guide.ranges){
          const pt=(x,y)=>horizontal?x+' '+y:y+' '+x,mid=(a+b)/2;
          add('path',{d:'M '+pt(a,t)+' L '+pt(b,t)+' M '+pt(a,t-5/z)+' L '+pt(a,t+5/z)+' M '+pt(b,t-5/z)+' L '+pt(b,t+5/z),stroke:'#007579','stroke-width':1.6/z});
          add('text',{x:horizontal?mid:t+7/z,y:horizontal?t-6/z:mid,'font-size':12/z,'font-weight':700,'text-anchor':horizontal?'middle':'start',fill:'#005459',stroke:'white','stroke-width':3/z,'paint-order':'stroke'}).textContent=String(Math.round((b-a)*10)/10);
        }
        continue;
      }
      const line=document.createElementNS(svgNS,'line');
      const points=guide.axis==='x'?{x1:guide.position,x2:guide.position,y1:v.y,y2:v.y+v.height}:{y1:guide.position,y2:guide.position,x1:v.x,x2:v.x+v.width};
      for(const [key,value] of Object.entries(points))line.setAttribute(key,value);
      line.setAttribute('stroke','#e6418e');line.setAttribute('stroke-width',1/camera.zoom);
      line.setAttribute('pointer-events','none');ui.firstElementChild.append(line);
    }
  });
});
// The SVG is repainted when selection changes. Match successive clicks by model ID
// so a redraw between clicks does not turn a double-click into two separate actions.
function handleCanvasClick(event,finished){
  if(tool!=='select'||event.pointerType!=='mouse'||!(['drag','marquee','click'].includes(finished.mode)||finished.empty))return false;
  const {clientX,clientY,timeStamp}=event;
  const moved=finished.moved||Math.hypot(clientX-finished.clientX,clientY-finished.clientY)>5;
  if(moved){lastCanvasClick=null;return false;}
  const id=finished.targetId??null;
  const previous=lastCanvasClick;
  lastCanvasClick={id,clientX,clientY,timeStamp};
  if(previous?.id!==id||timeStamp-previous.timeStamp>500||Math.hypot(clientX-previous.clientX,clientY-previous.clientY)>5)return false;
  lastCanvasClick=null;
  if(id){
    const e=get(id);
    if(e?.fact?.kind==='relation'&&sheet().module==='LINK'&&editable(e)){pick(id);editRelation(e);return true;}
    if(e?.kind==='time'&&editable(e)){pick(id);refreshTS.open(e);return true;}
    if(e?.kind==='group'&&editable(e)){pick(id);styleGroup();return true;}
    if(e?.kind==='visual'&&editable(e)){pick(id);refreshWorkspace.openPanel('if-label');$('if-read').click();return true;}
    if(renameable(e)&&editable(e)){pick(id);if(e.kind==='shape'&&e.shape!=='text')openObjectCard(e);else startInline(e);}
  }else if(sheet().module==='LINK')placePreset('person',point(event));else if(sheet().module!=='PLAN')placeShape('rect',point(event),{center:true});
  return true;
}
ui.addEventListener('pointerup',event=>{
  if(!gesture||gesture.pointerId!==event.pointerId)return;
  const g=gesture;gesture=null;
  if(g.owner!==history||g.sheetId!==sheetId){draw();return;}
  act(()=>{
    if(g.mode==='plan-draw'){
      if(planDraft.length&&g.revision===history.project.revision&&Math.hypot(event.clientX-g.clientX,event.clientY-g.clientY)>6)
        finishPlanDrawing([planDraft[0],planPoint(event)]);
      return;
    }
    if(g.mode==='link-drag'){
      const target=cardUnder(event);
      setTool('select');
      if(g.revision!==history.project.revision)return;
      if(!g.moved){openRelationDialog(g.element);return;}
      if(target?.fact?.kind==='entity'&&editable(target))openRelationDialog(g.element,target);
      else status('Перетягніть «+» до іншої картки');
      return;
    }
    if(g.mode==='pan'){
      if(sheet().module==='GEO'){const x=event.clientX-g.clientX,y=event.clientY-g.clientY;if(g.moved||Math.hypot(x,y)>=4){g.moved=true;camera={...g.camera,x:g.camera.x+x,y:g.camera.y+y};}}
      ui.classList.remove('grabbing');
      if(g.moved||!g.empty){lastCanvasClick=null;scheduleCameraPaint();return;}
      if(sheet().module==='TIME'&&lastCanvasClick?.id===null&&event.timeStamp-lastCanvasClick.timeStamp<500&&Math.hypot(event.clientX-lastCanvasClick.clientX,event.clientY-lastCanvasClick.clientY)<5){
        lastCanvasClick=null;refreshTS.open();return;
      }
      if(sheet().module==='TIME')lastCanvasClick={id:null,timeStamp:event.timeStamp,clientX:event.clientX,clientY:event.clientY};
      if(!drawingSheet()||!handleCanvasClick(event,g))pick(null);
      return;
    }
    if(g.mode==='free-pencil'){if(g.revision===history.project.revision){const p=point(event);planDraft=appendFreePoint(planDraft,[p.x,p.y],camera.zoom,{final:true});}if(planDraft.length>=2&&g.revision===history.project.revision)finishFree();else{setTool('select');draw();}return;}
    if(g.mode==='geo-freehand'){if(g.revision!==history.project.revision){setTool('select');draw();return;}moveGeoGesture(g,point(event),{paint:false});if(geoDraft.length>=2)finishGeoDrawing();else{setTool('select');draw();}return;}
    if(g.mode==='geo-caption'){try{if(g.revision===history.project.revision)moveGeoGesture(g,point(event),{paint:false});if(g.preview&&g.revision===history.project.revision)dirty=updateGeo(history,{revision:history.project.revision,sheetId,id:g.element.id,geoDraw:g.preview})||dirty;}finally{draw();}return;}
    if(g.mode==='geo-move'||g.mode==='geo-vertex'){try{if(g.revision===history.project.revision)moveGeoGesture(g,point(event),{paint:false});if(g.preview&&g.revision===history.project.revision)dirty=updateGeo(history,{revision:history.project.revision,sheetId,id:g.element.id,geometry:g.preview})||dirty;}finally{draw();}return;}
    if(g.mode==='plan-vertex'){try{if(g.revision===history.project.revision&&crossedDragThreshold(g,event)){const p=planVertexPoint(g,event);dirty=updatePlanMark(history,{revision:history.project.revision,sheetId,id:g.element.id,points:g.element.points.map((q,i)=>i===g.index?p:q)})||dirty;}}finally{draw();}return;}
    const current=g.revision===history.project.revision;
    // Pointer-up may be the first event at the final location (fast mouse,
    // coalesced events). Commit from it, never from a stale preview.
    if(current&&['drag','resize','edge-handle'].includes(g.mode)){
      if(crossedDragThreshold(g,event)){g.moved=true;lastCanvasClick=null;
        try{if(g.mode==='drag')g.delta=dragAt(g,event).delta;else if(g.mode==='resize')g.preview=resizeAt(g,event);else moveEdgeHandle(g,point(event),{paint:false});}
        catch(e){draw();throw e;}
      }else{g.delta=null;g.preview=null;}
    }
    if(g.mode==='marquee'){
      if(!quick.mode&&!crossedDragThreshold(g,event)){
        if(g.add)return draw();
        if(sheet().module==='TIME'){
          if(lastCanvasClick?.id===null&&event.timeStamp-lastCanvasClick.timeStamp<500&&Math.hypot(event.clientX-lastCanvasClick.clientX,event.clientY-lastCanvasClick.clientY)<5){
            lastCanvasClick=null;draw();refreshTS.open();return;
          }
          lastCanvasClick={id:null,timeStamp:event.timeStamp,clientX:event.clientX,clientY:event.clientY};
        }else if(drawingSheet()&&handleCanvasClick(event,g))return;
        return pick(null);
      }
      lastCanvasClick=null;
      selected=[...new Set([...g.initial,...quick.collect(g,event,g.add)])];draw();
      if(!selected.length&&quick.mode)status('Обведіть видимий текст картки або підпис зв’язку');
      return;
    }
    if(handleCanvasClick(event,g))return;
    if(['drag','click'].includes(g.mode)&&!g.moved&&!crossedDragThreshold(g,event)&&g.targetId&&selected.length>1)selected=[g.targetId];
    try{if(g.mode==='edge-handle'&&g.preview&&current)edit('connection',{elementId:g.element.id,connection:g.preview},false);
    if(g.mode==='resize'&&g.preview&&current)edit('resize',{elementId:g.element.id,w:g.preview.w,h:g.preview.h},false);}catch(e){draw();throw e;}
    if(g.mode==='drag'&&g.delta&&current&&(g.delta.x||g.delta.y)){try{edit('move',{ids:g.moving.map(e=>e.id),dx:g.delta.x,dy:g.delta.y},false);}catch(e){draw();throw e;}}
    draw();
  });
});
for(const event of ['pointercancel','lostpointercapture'])ui.addEventListener(event,e=>{if(gesture?.pointerId===e.pointerId&&cancelGesture({resetDraft:true}))draw();});

function multilingualCard(element){
 const p=history.project,source=sheet(),d=document.createElement('dialog');
 d.style.cssText='max-width:90vw;width:490px;padding:22px';
 d.innerHTML='<h2>Підписи та переходи</h2><p>Порожній переклад залишає основний підпис. Зміни стосуються цього представлення.</p>';
 const langs={uk:'Українська',en:'English',ru:'Русский'},fields={};
 const addField=(caption,control)=>{
  const label=document.createElement('label');label.style.cssText='display:grid;grid-template-columns:115px 1fr;gap:8px;margin:8px 0;align-items:center';
  label.append(caption,control);d.append(label);return control;
 };
 for(const [lang,name] of Object.entries(langs)){
  const input=addField(name,document.createElement('input'));input.maxLength=500;
  input.value=element.translations?.[lang]??'';fields[lang]=input;
 }
 const target=addField('Аркуш',document.createElement('select'));
 target.add(new Option('Без переходу',''));
 for(const s of p.sheets)if(s.id!==source.id)target.add(new Option(s.name,s.id));
 target.value=element.jumpSheetId??'';
 const link=addField('Вебсторінка',document.createElement('input'));
 link.type='url';link.placeholder='https://';link.maxLength=2048;link.value=element.webLink??'';
 const lang=addField('Мова аркуша',document.createElement('select'));
 lang.add(new Option('Основна',''));for(const [key,name] of Object.entries(langs))lang.add(new Option(name,key));
 lang.value=source.captionLanguage??'';
 const out=document.createElement('p'),ok=document.createElement('button'),cancel=document.createElement('button');
 ok.textContent='Застосувати';cancel.textContent='Закрити';cancel.onclick=()=>d.close();
 d.append(out,ok,cancel);document.body.append(d);d.onclose=()=>d.remove();
 ok.onclick=()=>{
  try{
   if(history.project!==p||source!==sheet())throw Error('Аркуш змінився');
   const next={...element},url=link.value.trim();
   if(url){
    const u=new URL(url);
    if(u.protocol!=='https:'||u.username||u.password||u.href.length>2048)throw Error('Доступні лише HTTPS-посилання без логіна й пароля');
    next.webLink=u.href;
   }else delete next.webLink;
   if(target.value)next.jumpSheetId=target.value;else delete next.jumpSheetId;
   next.translations=Object.fromEntries(Object.entries(fields).map(([k,input])=>[k,input.value.trim()]).filter(([,v])=>v));
   const record={...source,captionLanguage:lang.value,elements:source.elements.map(item=>{
    if(!['shape','connector'].includes(item.kind)||!editable(item))return item;
    const e={...(item.id===next.id?next:item)};
    if(e.translatedCaption){
     if(typeof e.originalCaption==='string')e.labelOverride=e.originalCaption;else delete e.labelOverride;
     delete e.originalCaption;delete e.translatedCaption;
    }
    const value=e.translations?.[lang.value];
    if(lang.value&&typeof value==='string'&&value){
     if(typeof e.labelOverride==='string')e.originalCaption=e.labelOverride;
     e.labelOverride=value;e.translatedCaption=true;
    }
    return e;
   })};
   dirty=history.commit('Підписи та переходи',[{action:'replace',collection:'sheets',id:source.id,record}])||dirty;
   d.close();draw();
  }catch(e){out.textContent=e.message;}
 };
 d.showModal();
}
function showCanvasMenu(event,element,{atCursor=false,anchor=ui}={}){
  const actions=[];
  const owner=history,activeId=sheetId,revision=history.project.revision;
  const add=(id,label,run,disabled)=>actions.push({id,label,run:()=>act(()=>{if(history!==owner||sheetId!==activeId||history.project.revision!==revision)throw Error('Аркуш змінився. Відкрийте меню повторно.');run();}),disabled});
  const only=element&&selected.includes(element.id)&&selected.length>1?null:element;
  const multi=element&&!only;
  const moduleControls={
    GEO:['geo-overview','Підкладка і координати…'],TIME:['ts-label','Події…'],INFO:['if-choose','Діаграми…'],
    STRUCTURE:['ts-type','Параметри ієрархії…'],LINK:['link-label','Дані зв’язків…'],
    PLAN:['fp-points','Розміри й масштаб…'],FLOW:['fp-flow','Параметри процесу…'],FREE:['if-choose','Діаграми й контури…'],
  };
  if(element){
    const locked=!editable(element);
    if(only?.kind==='planMark'){if(only.mark==='room'){for(const axis of ['x','y'])add('split-room-'+axis,axis==='x'?'Розділити навпіл вертикально':'Розділити навпіл горизонтально',()=>{const ids=splitPlanRoom(history,{revision:history.project.revision,sheetId,id:only.id,axis});dirty=true;selected=ids;draw();},locked);add('room-dimensions','Розміри кімнати автоматично',()=>{dimensionPlanRoom(history,{revision:history.project.revision,sheetId,id:only.id});dirty=true;draw();},locked);}if(only.mark==='furniture')add('rotate-furniture','Повернути на 90°',()=>{dirty=updatePlanMark(history,{revision:history.project.revision,sheetId,id:only.id,rotation:((only.rotation??0)+90)%360})||dirty;draw();},locked);if(['room','furniture','route'].includes(only.mark))add('plan-appearance','Оформлення / тип…',()=>{if(only.mark==='room')$('planZone').value=only.zone??'neutral';if(only.mark==='furniture')$('planSymbol').value=only.symbol??'generic';if(only.mark==='route')$('planRouteColor').value=only.routeColor??'#b24e45';$('planMore').open=true;},locked);if(['wall','door','window'].includes(only.mark))add('plan-width','Товщина…',()=>{$('planThickness').value=only.thickness??8;$('planMore').open=true;$('planThickness').focus();},locked);if(only.mark==='door')add('flip-door','Змінити напрямок відкривання',()=>{dirty=updatePlanMark(history,{revision:history.project.revision,sheetId,id:only.id,flip:!only.flip})||dirty;draw();},locked);if(only.mark!=='marker')add('plan-measure','Виміряти',()=>{const m=planMeasure(only.points,sheet().planScale,only.mark==='room');status('Довжина: '+m.meters.toFixed(2)+' м'+(m.squareMeters!==undefined?' · Площа: '+m.squareMeters.toFixed(2)+' м²':''));});add('plan-calibrate','Встановити масштаб…',()=>choosePlanTool('scale'));}
    if(only?.kind==='time')add('event-edit','Редагувати подію…',()=>refreshTS.open(only),locked);
    if(only&&renameable(only))add('rename','Редагувати підпис',()=>startInline(only),locked);
    if(sheet().module==='PLAN'&&chosen().length===2&&chosen().every(e=>e.mark==='room'))add('merge-rooms','Об’єднати кімнати',()=>{const id=mergePlanRooms(history,{revision:history.project.revision,sheetId,ids:chosen().map(e=>e.id)});dirty=true;pick(id);},false);
    if(only?.kind==='geo'){add('geo-style','Стиль об’єкта…',()=>geoEditStyle(only),locked);add('geo-measure','Виміряти / координати',()=>{const g=only.geometry,m=geoMeasure(g);status(g.type==='Point'?g.coordinates[1].toFixed(6)+', '+g.coordinates[0].toFixed(6):Object.entries(m).map(([k,v])=>(k==='areaSquareMeters'?'Площа: ':k==='perimeterMeters'?'Периметр: ':'Довжина: ')+(v/(k==='areaSquareMeters'?1e6:1000)).toFixed(2)+(k==='areaSquareMeters'?' км²':' км')).join(' · '));});}
    if(only?.kind==='visual')add('visual-edit','Редагувати дані…',()=>{refreshWorkspace.openPanel('if-label');$('if-read').click();},locked);
    if(only?.kind==='shape'){
      if(sheet().module==='STRUCTURE'&&only.fact?.kind==='entity')add('subordinate','Додати підлеглий блок',()=>addSubordinate(only),locked||!editable());
      if(sheet().module==='LINK'&&only.fact?.kind==='entity')add('add-neighbour','Додати пов’язану картку…',()=>openRelationDialog(only),locked||!editable());
      if(sheet().module==='LINK')for(const depth of [1,2,3])add('graph-focus-'+depth,'Фокус: '+depth+' рівні зв’язків',()=>setGraphFocus(only.id,depth));
      if(sheet().module==='LINK')add('graph-pin',only.layoutPinned?'Дозволити автоматичне переміщення':'Закріпити для автокомпонування',()=>toggleLayoutPins([only]),locked);
      if(sheet().module==='LINK')add('graph-radial-root','Компонувати навколо об’єкта',()=>applyGraphLayout('radial',only.id));
      add('object-card','Відкрити картку…',()=>openObjectCard(only),locked);
      add('object-photo','Вставити / змінити фото…',()=>openObjectCard(only,{photo:true}),locked);
      if(sheet().module==='LINK'&&only.fact?.kind==='entity')add('fact-connect','Створити фактичний зв’язок…',()=>startConnection(only.id,atCursor?point(event):undefined,true),locked||!editable());
      add('connect','Почати зв’язок',()=>startConnection(only.id,atCursor?point(event):undefined),locked||!editable());
    }
    if(only?.kind==='connector'){
      if(only.fact?.kind==='relation'&&sheet().module==='LINK')add('edit-fact','Редагувати зв’язок…',()=>editRelation(only),locked);
      const c=connectionOf(only);
      for(const [mode,title] of [['auto','Автоматичний'],['straight','Прямий'],['orthogonal','Під прямим кутом'],['manual','Вільний'],['curve','Плавна крива']])add('route-'+mode,(c.mode===mode?'✓ ':'')+title,()=>{
        changeConnection(only,connectionMode(only,mode));
      },locked);
      const points=renderedRoute(only);
      add('route-add-point','Додати точку маршруту',()=>addRoutePoint(only,atCursor?point(event):{x:(points[0].x+points[1].x)/2,y:(points[0].y+points[1].y)/2}),locked||points.length<2);
      add('route-remove-point','Видалити найближчу точку',()=>{const route=customRoute(only),p=atCursor?point(event):route.waypoints.at(-1);if(!p||!route.waypoints.length)return;let i=0;route.waypoints.forEach((q,j)=>{if(Math.hypot(q.x-p.x,q.y-p.y)<Math.hypot(route.waypoints[i].x-p.x,route.waypoints[i].y-p.y))i=j;});route.waypoints.splice(i,1);changeConnection(only,route);},locked||(!c.waypoints.length&&points.length<=2));
      add('route-reset','Скинути кріплення і маршрут',()=>edit('connection',{elementId:only.id,connection:{mode:'auto',waypoints:[],...(c.arrow?{arrow:c.arrow}:{})}}),locked);
      actions.push(null);
      for(const [arrow,title] of [['end','Стрілка в кінці'],['start','Стрілка на початку'],['both','Стрілки з обох боків'],['none','Без стрілок']])add('arrow-'+arrow,title,()=>changeConnection(only,{arrow}),locked);
    }
    if(only&&movable(only))add('duplicate','Дублювати',()=>{
      const copy=edit('duplicate',{elementId:only.id,dx:24,dy:24},false);
      pick(copy.createdId);
    },locked);
    if(multi)add('group','Групувати',buttons.group,!chosen().every(e=>editable(e)&&['shape','group'].includes(e.kind)&&e.layerId===element.layerId&&e.parentGroupId===element.parentGroupId));
    if(only?.kind==='group'){
      add('group-style','Назва та колір групи…',styleGroup,locked);
      add('collapse',only.collapsed?'Розгорнути групу':'Згорнути групу',buttons.collapse,locked);
      add('ungroup','Розгрупувати',buttons.ungroup,locked);
    }
    if(actions.length)actions.push(null);
    if(sheet().module==='LINK'&&chosen().length===2&&chosen().every(e=>e.kind==='shape'))add('graph-path','Показати найкоротший шлях',focusGraphPath);
    if(chosen().length>1&&chosen().every(e=>e.kind==='shape'))add('presentation-grid','Розкласти рівною сіткою',()=>{dirty=arrangePresentationGrid(history,{revision:history.project.revision,sheetId,ids:chosen().map(e=>e.id),columns:Math.ceil(Math.sqrt(chosen().length))})||dirty;draw();},!chosen().every(e=>editable(e)&&!e.parentGroupId));
    if(only?.kind==='shape'||multi&&chosen().every(e=>e.kind==='shape'))add('style','Стиль і заливка…',()=>refreshWorkspace.openPanel('preset'));
    if(only&&['shape','connector'].includes(only.kind)){
      add('translations','Мови та переходи…',()=>multilingualCard(only),locked);
      if(only.jumpSheetId)add('jump-sheet','Перейти на аркуш',()=>navigateSheet(only.jumpSheetId),!history.project.sheets.some(s=>s.id===only.jumpSheetId));
      if(only.webLink)add('website','Відкрити вебсторінку…',()=>native.openPage(only.webLink).catch(e=>status(e.message)),!native?.openPage||fileProtected);
      add('copy-paint','Копіювати оформлення',()=>{copiedPaint=capturePaint(only);status('Оформлення скопійовано');});
      if(only.kind==='shape'){
        add('save-style','Зберегти оформлення як стиль…',()=>{
          const name=prompt('Назва власного стилю','Мій стиль')?.trim();if(!name)return;
          const paint=capturePaint(only),id=uuid();
          pres('saveStyle',{preset:{id,name,style:paint.style,appearance:paint.appearance}});
          $('preset').value=id;status('Стиль збережено на аркуші');
        });
        const custom=(sheet().styles??[]).find(p=>p.id===$('preset').value);
        if(custom)add('delete-style','Видалити стиль «'+custom.name+'»',()=>{if(confirm('Видалити власний стиль? Оформлені об’єкти не зміняться.'))pres('deleteStyle',{styleId:custom.id});});
      }
    }
    if(copiedPaint&&chosen().length&&chosen().every(e=>e.kind===copiedPaint.kind))add('paste-paint','Вставити оформлення',()=>pres('pastePaint',{paint:copiedPaint,ids:chosen().map(e=>e.id)}),!chosen().every(editable));

    add('properties','Властивості…',()=>refreshWorkspace.openPanel('label'));
    add('delete','Видалити',buttons.delete,!chosen().every(editable));
  }else{
    const position=point(atCursor?event:viewportCenter());
    if(sheet().module==='TIME')add('add-event','Додати подію…',()=>refreshTS.open(),!editable());
    if(sheet().module==='PLAN'){for(const mode of ['wall','room-rect','door','window','dimension','text'])add('plan-'+mode,mode==='room-rect'?'Кімната':mode==='text'?'Напис':PLAN_NAMES[mode],()=>choosePlanTool(mode),!editable());}
    else if(drawingSheet()){
      add('add-block','Додати блок',()=>placeShape('rect',position,{center:true}),!editable());
      add('add-text','Додати текст',()=>placeShape('text',position,{center:true}),!editable());
    }else if(sheet().module==='GEO'){
      add('add-point','Поставити точку',()=>addGeoDrawing('pin',[position]),!editable());
      for(const mode of ['line','arrow','polygon','rectangle','circle','freehand','text'])add('geo-'+mode,GEO_DRAW_NAMES[mode],()=>chooseGeoTool(mode),!editable());
    }
    const [id,label]=moduleControls[sheet().module];
    add('module',label,()=>refreshWorkspace.openPanel(id));
    if(sheet().module==='LINK'){
      add('graph-cluster','Компонування за спільнотами',()=>applyGraphLayout('cluster'));
      add('graph-group','Створити групи спільнот',groupGraphCommunities);
      add('graph-radial','Радіальне компонування',()=>applyGraphLayout('radial'));
      add('graph-force','Силове компонування',()=>applyGraphLayout('force'));
      add('graph-layered','Компонування за рівнями зв’язків',()=>applyGraphLayout('layered'));
    }
    if(sheet().module==='STRUCTURE'){
      add('layout','Упорядкувати ієрархію',()=>{
        dirty=layoutStructure(history,{revision:history.project.revision,sheetId})||dirty;draw();fit();
      },!sheet().elements.some(item=>item.kind==='shape'&&item.fact?.kind==='entity'));
    }
    if(sheet().module==='LINK'&&graphFocus?.owner===history&&graphFocus.sheetId===sheetId)add('graph-focus-clear','Скинути фокус',()=>setGraphFocus(null));
    add('layers','Шари…',()=>refreshWorkspace.openPanel('addLayer'));
    actions.push(null);
    add('fit','Вмістити схему',fit);
    add('undo','Скасувати',buttons.undo,!history.canUndo);
  }
  canvasMenu.open({x:event.clientX,y:event.clientY,items:actions,anchor});
}
ui.addEventListener('contextmenu',event=>{
  event.preventDefault();
  if(gesture){cancelGesture({resetDraft:true});draw();return;}
  if(sheet().module==='GEO'&&geoDraft.length){act(finishGeoDrawing);return;}
  if(sheet().module==='PLAN'&&planDraft.length){if(planMulti(planTool()))act(()=>finishPlanDrawing());else setTool('select');return;}
  if(sheet().module==='FREE'&&planDraft.length){act(finishFree);return;}
  lastCanvasClick=null;
  const e=elementAt(event);
  if(e&&!selected.includes(e.id))pick(e.id);
  if(!e&&selected.length)pick(null);
  showCanvasMenu(event,e,{atCursor:true});
});
$('canvasMenuButton').onclick=()=>{
  const anchor=$('canvasMenuButton'),r=anchor.getBoundingClientRect();
  showCanvasMenu({clientX:r.left,clientY:r.bottom+6},chosen()[0],{anchor});
};
ui.parentElement.addEventListener('wheel',event=>{
  if(!event.target.closest('#canvas,.canvas-toolbar,.canvas-actions')||event.target.closest('details[open],input,select,textarea'))return;
  event.preventDefault();
  if(gesture)return;canvasMenu.close();
  const r=ui.getBoundingClientRect(),unit=event.deltaMode===1?16:event.deltaMode===2?r.height:1;
  const dx=event.deltaX*unit,dy=event.deltaY*unit;
  const zoomModifier=event.ctrlKey||event.metaKey;
  if(!zoomModifier&&(event.shiftKey||Math.abs(dx)>Math.abs(dy))){
    camera.x-=dx||dy;
    scheduleCameraPaint();return;
  }
  if(sheet().module==='TIME'&&!zoomModifier){
    const b=paintedView?.bounds,{top,bottom}=canvasInsets();
    if(b)camera.y=Math.max(Math.min(top,ui.clientHeight-bottom-b.h*camera.zoom),Math.min(top,camera.y-dy));
    scheduleCameraPaint();return;
  }
  if(dy!==0)changeZoom({x:event.clientX-r.left,y:event.clientY-r.top},Math.exp(-dy*.0015));
},{passive:false,capture:true});
for(const [id,factor] of [['zoomIn',1.22],['zoomOut',1/1.22]]){
  $(id).onclick=()=>changeZoom({x:ui.clientWidth/2,y:ui.clientHeight/2},factor);
}
function refreshGraphTools(){
 const s=sheet(),active=s.module==='LINK';$('graphToolsToggle').hidden=!active;$('linkGraphTools').hidden=!active||$('graphToolsToggle').getAttribute('aria-expanded')!=='true';if(!active)return;
 const {graph}=studioGraph(s),nodes=chosen().filter(e=>graph.nodes.has(e.id)),count=graph.nodes.size;
 if(!$('linkGraphTools').hidden)refreshGraphFilters(graph);
 $('graphStats').textContent=count+' об’єктів · '+graph.edges.size+' зв’язків';
 $('compareFacts').disabled=nodes.length!==2||nodes.some(e=>e.fact?.kind!=='entity')||nodes[0].fact.id===nodes[1].fact.id;
 $('graphFocusSelected').disabled=nodes.length!==1;$('graphPathSelected').disabled=nodes.length!==2;
 $('graphClearFocus').disabled=!(graphFocus?.owner===history&&graphFocus.sheetId===sheetId)&&!activeGraphFilter();
 $('graphApplyLayout').disabled=count===0;$('graphBuildGroups').disabled=count<2;
 const groups=s.elements.filter(e=>e.kind==='group'&&e.label.startsWith('Спільнота '));
 $('graphCollapseGroups').disabled=!groups.some(e=>!e.collapsed);
 $('graphExpandGroups').disabled=!groups.some(e=>e.collapsed);
}
function refreshGraphFilters(graph){
 const meta=graphMetadata(),options=(id,values,all)=>{
  const select=$(id),old=select.value,sorted=[...new Set(values.filter(Boolean))].sort((a,b)=>a.localeCompare(b,'uk'));
  const opts=[new Option(all,''),...sorted.map(v=>new Option(v,v))];if(old&&!sorted.includes(old))opts.push(new Option(old+' (немає)',old));select.replaceChildren(...opts);select.value=old;
 };
 options('graphCategory',[...graph.nodes.values()].map(e=>meta.nodeInfo(e).category),'Усі категорії');
 options('graphRelation',[...graph.edges.values()].map(e=>meta.edgeInfo(e).type),'Усі зв’язки');
 const filter=activeGraphFilter(),result=filter?graphFilterResult(graph,filter):null;
 const analysis=analyzeGraph(graph),brokers=graphBrokers(graph);
 $('graphMatches').textContent=(result?'Знайдено: '+result.nodes.size+' · ':'')+'Компонент: '+analysis.components.length+' · Посередників: '+brokers.articulation.size+' · Ізольованих: '+analysis.isolated.length;
 const list=$('graphResults');list.replaceChildren();
 if(!result)return;
 for(const {id,degree} of analysis.ranking.filter(n=>result.nodes.has(n.id)).slice(0,50)){
  const e=graph.nodes.get(id),b=document.createElement('button');b.type='button';b.textContent=(meta.nodeInfo(e).label||'Об’єкт')+' · '+degree+' зв.';
  b.title=b.textContent;b.onclick=()=>{pick(id);if(camera.zoom<.85){const {x,y,w,h}=e.geometry;camera={zoom:1,x:ui.clientWidth/2-x-w/2,y:ui.clientHeight/2-y-h/2};drawCanvas();}bringIntoView(e);};list.append(b);
 }
 if(result.nodes.size>50){const p=document.createElement('small');p.textContent='Показано 50. Уточніть пошук.';list.append(p);}
}
function applyGraphFilter(){
 const query=$('graphQuery').value,category=$('graphCategory').value,relation=$('graphRelation').value,mode=$('graphMetric').value;
 const field=$('graphField').value.trim(),value=$('graphValue').value.trim(),confidence=$('graphConfidence').value,asOf=$('graphDate').value;
 graphFilter=query.trim()||field||value||confidence||asOf||category||relation||mode!=='all'?{owner:history,sheetId,query,field,value,confidence,asOf,category,relation,mode}:null;
 drawCanvas();refreshGraphTools();
}
for(const id of ['graphQuery','graphField','graphValue','graphConfidence','graphDate','graphCategory','graphRelation','graphMetric'])$(id).addEventListener($(id).type==='search'?'input':'change',applyGraphFilter);
function toggleGraphCommunityGroups(collapsed){
 const s=sheet(),ops=s.elements.filter(e=>e.kind==='group'&&e.label.startsWith('Спільнота ')&&e.collapsed!==collapsed&&editable(e)).map(e=>({action:'replace',collection:'elements',sheetId:s.id,id:e.id,record:{...e,collapsed}}));
 if(ops.length){dirty=history.commit('Групи спільнот',ops)||dirty;draw();}
}
$('graphToolsToggle').onclick=()=>{const b=$('graphToolsToggle');b.setAttribute('aria-expanded',String(b.getAttribute('aria-expanded')!=='true'));refreshGraphTools();};
$('graphApplyLayout').onclick=()=>act(()=>applyGraphLayout($('graphLayoutMode').value,chosen().length===1&&chosen()[0].kind==='shape'?chosen()[0].id:undefined));
$('graphBuildGroups').onclick=()=>act(groupGraphCommunities);
$('graphCollapseGroups').onclick=()=>act(()=>toggleGraphCommunityGroups(true));
$('graphExpandGroups').onclick=()=>act(()=>toggleGraphCommunityGroups(false));
$('graphFocusSelected').onclick=()=>act(()=>{const e=chosen().filter(e=>e.kind==='shape');if(e.length!==1)throw Error('Оберіть одну картку');setGraphFocus(e[0].id,Number($('graphFocusDepth').value));refreshGraphTools();});
$('compareFacts').onclick=()=>act(()=>{
 const p=history.project,dialog=$('factComparison'),table=dialog.querySelector('table');
 const cards=chosen().filter(e=>e.kind==='shape'&&e.fact?.kind==='entity').map(e=>p.entities.find(f=>f.id===e.fact.id));
 if(cards.length!==2||cards[0]===cards[1])throw Error('Виберіть дві різні сутності');
 function compare(){
  table.replaceChildren();
  const row=(title,fn)=>{
   const tr=table.insertRow(),values=cards.map(fn);
   for(const v of [title,...values]){const cell=tr.insertCell();cell.textContent=v??'—';cell.style.padding='6px';}
   if(values[0]!==values[1])tr.style.background='rgba(215,151,47,.15)';
  };
  row('Назва',e=>e.label);row('Категорія',e=>e.category);row('Опис',e=>e.description);
  row('Теги',e=>e.tags?.join(', '));row('Достовірність',e=>e.confidence);row('Оцінка',e=>e.confidenceScore);
  row('Джерела',e=>e.sourceIds?.length);row('Вкладення',e=>e.resourceIds?.length);
  for(const name of new Set(cards.flatMap(e=>(e.cardFields??[]).map(f=>f.name))))row(name,e=>e.cardFields?.find(f=>f.name===name)?.value);
  const summary=$('mergeSummary'),button=$('mergeKeep');button.disabled=true;
  try{
   const plan=planEntityMerge(p,cards[0].id,cards[1].id);
   summary.textContent='Друга сутність стане частиною першої в усьому проєкті. Картки на аркушах залишаться. Буде оновлено представлень — '+plan.views+', зв’язків — '+plan.links+', подій — '+plan.events+'. Ctrl+Z скасує зміни.';
   button.disabled=false;
   button.onclick=()=>{
    try{
     if(p!==history.project)throw Error('Проєкт змінився. Порівняйте картки повторно.');
     if(!confirm('Об’єднати сутності в усіх аркушах проєкту?'))return;
     history.commit('Об’єднання сутностей',plan.ops);dirty=true;dialog.close();draw();
    }catch(e){summary.textContent=e.message;}
   };
  }catch(e){summary.textContent=e.message;}
 }
 $('mergeSwap').onclick=()=>{cards.reverse();compare();};
 $('mergeClose').onclick=()=>dialog.close();
 compare();dialog.showModal();
});
$('graphPathSelected').onclick=()=>act(()=>{if(chosen().filter(e=>e.kind==='shape').length!==2)throw Error('Оберіть дві картки');focusGraphPath();refreshGraphTools();});
$('graphClearFocus').onclick=()=>act(()=>{graphFilter=null;for(const id of ['graphQuery','graphField','graphValue','graphConfidence','graphDate','graphCategory','graphRelation'])$(id).value='';$('graphMetric').value='all';setGraphFocus(null);refreshGraphTools();});
function focusGraphPath(){
  const [a,b]=chosen().filter(e=>e.kind==='shape'),path=shortestPath(buildGraph(sheet()),a.id,b.id);
  if(!path){status('Між об’єктами немає зв’язку');return;}
  graphFocus={owner:history,sheetId,root:a.id,end:b.id};drawCanvas();status('Найкоротший шлях: '+(path.length-1)+' зв’язків');
}
function groupGraphCommunities(){
  const s=sheet(),graph=buildGraph(s),ops=[];let count=0;
  for(const community of detectCommunities(graph)){
    const layers=new Map();
    for(const id of community){const e=graph.nodes.get(id);if(e.parentGroupId!==undefined||!editable(e))continue;const list=layers.get(e.layerId)??[];list.push(e);layers.set(e.layerId,list);}
    for(const [layerId,members] of layers){
      if(members.length<2)continue;
      const id=uuid();count++;
      ops.push({action:'insert',collection:'elements',sheetId:s.id,record:{id,kind:'group',layerId,label:'Спільнота '+count+' · '+members.length,collapsed:false,resourceIds:[]}});
      for(const e of members)ops.push({action:'replace',collection:'elements',sheetId:s.id,id:e.id,record:{...e,parentGroupId:id}});
    }
  }
  if(!ops.length){status('Немає доступних спільнот для групування');return;}
  dirty=history.commit('Групування спільнот',ops)||dirty;draw();status('Створено груп: '+count);
}
function toggleLayoutPins(items){
 const shapes=items.filter(e=>e.kind==='shape'&&editable(e));if(!shapes.length)return;
 const pin=!shapes.every(e=>e.layoutPinned);const ops=shapes.map(e=>({action:'replace',collection:'elements',sheetId,id:e.id,record:{...e,layoutPinned:pin}}));
 dirty=history.commit(pin?'Закріпити об’єкти':'Зняти закріплення',ops)||dirty;draw();
}
function applyGraphLayout(mode,root){
  const s=sheet(),graph=buildGraph(s,{includeCollapsed:true});
  const pinned=graphLayoutPins(s,graph);if(root&&!graph.nodes.has(root))root=undefined;
  if(!graph.nodes.size||pinned.size===graph.nodes.size){status('Немає доступних об’єктів для компонування: перевірте закріплення, групи й ручні маршрути');return;}
  const result=mode==='force'?forceLayout(graph,{pinned}):mode==='radial'?radialLayout(graph,{root,pinned}):mode==='layered'?layeredLayout(graph,{root,pinned}):clusterLayout(graph,{pinned});
  const ops=[];
  for(const [id,p] of result.positions){
    const e=graph.nodes.get(id);
    if(![p.x,p.y].every(v=>Number.isFinite(v)&&Math.abs(v)<=1e7))throw Error('Компонування виходить за межі полотна');
    if(e.geometry.x!==p.x||e.geometry.y!==p.y)ops.push({action:'replace',collection:'elements',sheetId:s.id,id,record:{...e,geometry:{...e.geometry,...p}}});
  }
  if(ops.length){dirty=history.commit('Компонування графа',ops)||dirty;draw();fit();}
}
function rename(){const e=chosen()[0],label=$('label').value.trim();if(chosen().length===1&&e?.kind==='time'&&label){const fact=history.project.events.find(f=>f.id===e.fact.id);dirty=updateEvent(history,{revision:history.project.revision,sheetId,id:e.id,label,date:fact.date,description:fact.description,category:fact.category,color:fact.color})||dirty;draw();return;}if(chosen().length===1&&e?.kind==='geo'&&label){dirty=updateGeo(history,{revision:history.project.revision,sheetId,id:e.id,label})||dirty;draw();return;}if(chosen().length!==1||!e||!label)return;if(!sheet().layers.some(l=>l.id===e.layerId&&!l.locked&&l.visible&&l.opacity>0))throw Error('Шар заблоковано');if(e.fact?.kind==='entity'){cmd(executeCommand,'renameEntity',{entityId:e.fact.id,label});return;}history.commit('rename',[{action:'replace',collection:'elements',sheetId,id:e.id,record:{...e,label}}]);dirty=true;draw();}
function fitText(){const ops=chosen().filter(e=>e.kind==='shape'&&!['detailed','minimal'].includes(e.cardDisplay?.mode)&&sheet().layers.some(l=>l.id===e.layerId&&!l.locked&&l.visible&&l.opacity>0)).map(e=>({action:'replace',collection:'elements',sheetId,id:e.id,record:{...e,geometry:fitCompactTitle(e,resolvedLabel(history.project,e),measure)}}));const changed=history.commit('fit text',ops);dirty||=changed;draw();}
function stepHistory(direction){
 cancelInline();cancelGesture({resetDraft:true});setTool('select');const before=history.project.sheets.findIndex(s=>s.id===sheetId),changed=history[direction]();dirty=changed||dirty;
 if(changed&&!history.project.sheets.some(s=>s.id===sheetId)){const next=history.project.sheets[Math.max(0,Math.min(before-1,history.project.sheets.length-1))];sheetId=next.id;layerId=pickLayer(next,sheetLayers.get(next.id));selected=[];}draw();
}
const buttons={new:newProject, demo:()=>{if(!dirty||confirm('Замінити поточний проєкт?'))fullDemo();}, fit, undo:()=>stepHistory('undo'),redo:()=>stepHistory('redo'),addSheet:()=>{const r=cmd(executeCommand,'sheet',{module:$('module').value,name:defaultSheetNames[$('module').value]},false);sheetId=r.createdId;layerId=sheet().layers[0].id;selected=[];draw();fit();}, addLayer:()=>{const id=uuid();history.commit('layer',[{action:'insert',collection:'layers',sheetId,record:{id,name:'Шар '+(sheet().layers.length+1),visible:true,locked:false,opacity:1}}]);layerId=id;dirty=true;draw();},rename,fitText,delete:()=>{if(!selected.length)return;edit('deleteViews',{ids:selected},false);selected=[];draw();},group:styleGroup,ungroup:()=>{const e=chosen()[0];if(e?.kind==='group'){group('ungroup',{groupId:e.id});pick(null);}},collapse:()=>{const e=chosen()[0];if(e?.kind==='group')group('collapseGroup',{groupId:e.id,collapsed:!e.collapsed});},style:()=>pres('applyStyle',{styleId:$('preset').value,ids:shapeIds()}),paint:()=>edit('style',{ids:shapeIds(),style:{fill:$('fill').value,opacity:Number($('opacity').value)}}),effects:()=>{const c=$('effectColor').value;decor('appearance',{ids:shapeIds(),preserveTypography:true,appearance:{...($('gradient').checked?{gradient:{from:$('fill').value,to:c,angle:45}}:{}),...($('halo').checked?{halo:{color:c,opacity:.65,radius:20}}:{}),...($('shadow').checked?{shadow:{color:'#000000',opacity:.35,radius:10,dx:4,dy:6}}:{}),strokeWidth:Number($('strokeWidth').value),dash:$('dash').value}});},background:()=>{const k=$('backgroundKind').value,c=$('backgroundColor').value;decor('background',{target:$('backgroundTarget').value,background:{kind:k,color:c,...(['dots','lines'].includes(k)?{grid:{color:'#6d879c',step:20,opacity:.35}}:k==='gradient'?{gradient:{from:c,to:'#b8d4e8',angle:45}}:{})}});},legend:()=>pres('legend',{legend:{mode:'auto',scope:'sheet',ids:[],dimensions:['category','confidence','symbol','color'],rows:[],position:{x:80,y:440},visible:!sheet().legendConfig?.visible,pinned:false}}),align:()=>arrange('align',{ids:selected,mode:$('alignMode').value}),order:()=>arrange('order',{ids:selected,direction:$('orderMode').value}),entity:()=>{const r=cmd(executeCommand,'entity',{label:$('newLabel').value.trim()||'Сутність',category:'Об’єкт'});$('entities').value=r.createdId;},entityView:()=>{if(!$('entities').value)throw Error('Створіть сутність');const r=edit('shape',{layerId,shape:'round',entityId:$('entities').value,geometry:{x:80,y:240,w:200,h:80}},false);pick(r.createdId);},detach:()=>{if(chosen().length===1)edit('detach',{elementId:chosen()[0].id});},export:()=>{const r=renderSheet(history.project,sheet().id,{target:'export',measure});const findings=preflight(history.project,sheet().id,{rendered:r});if(findings.length&&!confirm('Передекспортні попередження ('+findings.length+'):\n'+findings.slice(0,8).map(f=>f.message).join('\n')+'\nДокладніше — панель перевірки. Продовжити?'))return;const a=document.createElement('a'),url=URL.createObjectURL(new Blob([r.svg],{type:'image/svg+xml'}));a.href=url;a.download='atlas-sheet.svg';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}};
async function nativeAction(fn){
  if(nativeBusy)return;finishInline();if(cancelGesture({resetDraft:true}))draw();nativeBusy=true;document.body.inert=true;
  try{await checkpoint;await fn();}catch(e){status(e.message);}finally{nativeBusy=false;document.body.inert=false;}
}
if(native){
  for(const id of ['nativeOpen','nativeSave','nativeSaveAs','fileSecurity'])$(id).hidden=false;
  const takePassword=()=>{const input=$('filePassword'),password=input.value||undefined;input.value='';return password;};
  const request=()=>({token:fileToken,project:history.project,history:history.snapshot()});
  const openProject=recover=>{
    if(dirty&&!confirm('Поточні зміни буде втрачено. Продовжити?'))return;
    void nativeAction(async()=>{
      const password=takePassword();
      $('nativeOptions').open=false;
      const result=recover?await native.recover(password):await native.open(password);
      if(!result)return;
      history=result.history===undefined?new ProjectHistory(result.project):ProjectHistory.restore(result.project,result.history);
      fileToken=result.token;fileProtected=result.protected;checkpointRevision=history.project.revision;
      sheetId=sheet().id;layerId=sheet().layers[0].id;selected=[];pending=null;gesture=null;dirty=recover||result.legacy;
      draw();if(!(sheet().module==='GEO'&&sheet().geoView))fit();status(recover?'Копію відкрито · збережіть в окремий файл':result.legacy?'Проєкт 0.2 імпортовано · збережіть в окремий файл':'Проєкт відкрито');
    });
  };
  const saveProject=saveAs=>void nativeAction(async()=>{
    const active=document.activeElement;
    if(active?.closest('[data-live-style]')&&active.matches('input,select'))
      active.dispatchEvent(new Event('change',{bubbles:true}));
    const password=takePassword();
    $('nativeOptions').open=false;
    if(fileToken&&password!==undefined)throw Error('Пароль наявного файлу не змінюється в цьому режимі');
    const result=await native.save({...request(),password},saveAs);
    if(result){fileToken=result.token;fileProtected=result.protected;checkpointRevision=history.project.revision;dirty=false;draw();status(result.draftCleanupFailed?'Проєкт збережено, але не вдалося прибрати незахищені чернетки відновлення':'Проєкт збережено');}
  });
  $('nativeOpen').onclick=()=>openProject(false);
  $('nativeSave').onclick=()=>saveProject(false);
  $('nativeSaveAs').onclick=()=>{ $('nativeOptions').open=false;saveProject(true); };
  $('nativeRecover').onclick=()=>{ $('nativeOptions').open=false;openProject(true); };
  $('autoRecovery').onchange=()=>localStorage.setItem('atlas.autoRecovery',String($('autoRecovery').checked));
  $('autoRecovery').checked=localStorage.getItem('atlas.autoRecovery')!=='false';
  $('draftRecovery').onchange=()=>localStorage.setItem('atlas.draftRecovery',String($('draftRecovery').checked));
  $('draftRecovery').checked=localStorage.getItem('atlas.draftRecovery')==='true';
  setInterval(()=>{
    if(!$('autoRecovery').checked||!dirty||(!fileToken&&!$('draftRecovery').checked)||nativeBusy||checkpoint||checkpointRevision===history.project.revision)return;
    const pending=request(),owner=history;
    checkpoint=native.checkpoint(pending).then(()=>{if(history===owner)checkpointRevision=pending.project.revision;})
      .catch(()=>status('Не вдалося записати копію відновлення'))
      .finally(()=>{checkpoint=null;});
  },30000);
  window.addEventListener('beforeunload',e=>{if(dirty||nativeBusy){e.preventDefault();e.returnValue='';}});
  window.addEventListener('keydown',e=>{
    if(!(e.ctrlKey||e.metaKey)||e.altKey||document.querySelector('dialog[open]'))return;
    const key=e.key.toLowerCase();
    if(key==='s'){e.preventDefault();saveProject(e.shiftKey);}
    if(key==='o'){e.preventDefault();openProject(false);}
  });
}
for(const [id,fn] of Object.entries(buttons))$(id).onclick=()=>act(fn);
if(native){
  $('demo').onclick=()=>{ $('nativeOptions').open=false;void replaceProject(buttons.demo); };
  $('export').onclick=()=>void nativeAction(async()=>{const geoSnapshots=exportMapSnapshots({sheet,history:()=>history,visibleMap:visibleExportMap},'SVG',true,false,[sheetId]);const r=renderSheet(history.project,sheet().id,{target:'export',measure,geoSnapshots});const findings=preflight(history.project,sheet().id,{rendered:r});if(findings.length&&!confirm('Передекспортні попередження ('+findings.length+'):\n'+findings.slice(0,8).map(f=>f.message).join('\n')+'\nДокладніше — панель перевірки. Продовжити?'))return;const saved=await native.exportSvg(new TextEncoder().encode(sizedSvg(r.svg,sheet().printFrame?.paper,sheet().printFrame?.landscape)),'atlas-sheet.svg');if(saved)status('Експорт завершено');});
}
function setTool(next,{keepGesture=false}={}){
  if(gesture&&!keepGesture)cancelGesture();canvasMenu.close();
  quick.reset();tool=next;factConnection=false;for(const b of document.querySelectorAll('[data-preset]'))b.setAttribute('aria-pressed',String(next==='preset:'+b.dataset.preset));for(const b of document.querySelectorAll('[data-free-tool]'))b.setAttribute('aria-pressed',String(next==='free-'+b.dataset.freeTool));$('freeFinish').hidden=!next.startsWith('free-')||next==='free-pencil';$('freeFinish').disabled=true;ui.querySelector('[data-free-draft]')?.remove();planDraft=[];planCursor=null;planLastClick=null;ui.querySelector('[data-plan-draft]')?.remove();ui.querySelector('[data-opening-preview]')?.remove();$('planFinish').hidden=!['plan-room','plan-route'].includes(next);$('planFinish').disabled=true;for(const b of document.querySelectorAll('[data-plan-tool]'))b.setAttribute('aria-pressed',String(b.dataset.planTool==='select'?next==='select':next==='plan-'+b.dataset.planTool));pending=null;pendingAnchor=undefined;pendingWaypoints=[];lastCanvasClick=null;geoDraft=[];geoCursor=null;geoLastClick=null;ui.querySelector('[data-geo-draft]')?.remove();$('geoFinish').hidden=!['geo-line','geo-arrow','geo-polygon'].includes(next);$('geoFinish').disabled=true;
  for(const b of document.querySelectorAll('[data-geo-tool]'))b.setAttribute('aria-pressed',String(b.dataset.geoTool==='select'?next==='select':next==='geo-'+b.dataset.geoTool));
  ui.querySelector('[data-connector-preview]')?.remove();
  for(const t of document.querySelectorAll('[data-tool]')){
    t.classList.toggle('active',t.dataset.tool===next);
    t.setAttribute('aria-pressed',String(t.dataset.tool===next));
  }
  $('shapePicker').dataset.active=String(Object.hasOwn(drawingNames,next)&&!['rect','text'].includes(next));
  ui.dataset.placing=String(next==='connect'||next.startsWith('plan-')||next.startsWith('preset:')||next.startsWith('free-')||next==='flow-lane'||Object.hasOwn(drawingNames,next)&&next!=='select');
  if(history)syncCanvasOverlays(history.project);
  ui.classList.toggle('geo-pin',next.startsWith('geo-'));
  ui.classList.toggle('panning',next==='pan');
  $('canvasPan').setAttribute('aria-pressed',String(next==='pan'));
  $('geo-pin')?.setAttribute('aria-pressed',String(next==='geo-pin'));
  $('geoQuickPin').setAttribute('aria-pressed',String(next==='geo-pin'));
  ui.parentElement.dataset.activeTool=next;
  $('cursorGeo').textContent='';
  $('linkFact').setAttribute('aria-pressed',String(next==='connect'&&sheet()?.module==='LINK'));
  $('guideBar').hidden=next==='select'||next==='pan';
  $('guideText').textContent=next==='connect'?'Оберіть першу картку':next==='plan-room-rect'?'Протягніть від кута до кута або клацніть двічі':
    ['geo-line','geo-arrow','geo-polygon','plan-room','plan-route','free-polyline','free-polygon'].includes(next)?'Клацайте вершини. Завершіть подвійним кліком або Enter':
    ['plan-door','plan-window'].includes(next)?'Клацніть стіну для встановлення · Alt — довільний розмір':['free-pencil','geo-freehand'].includes(next)?'Утримуйте кнопку миші й малюйте':next==='geo-circle'?'Клацніть центр і край кола':next==='geo-rectangle'?'Укажіть протилежні кути':
    next.startsWith('plan-')&&!['plan-marker','plan-text'].includes(next)?'Протягніть від початку до кінця або вкажіть дві точки':'Клацніть на полотні, щоб розмістити';

}
function chooseDrawingTool(next){
  $('shapePicker').open=false;
  if(next==='connect'){
    const es=chosen();
    startConnection(es.length===1&&es[0].kind==='shape'?es[0].id:null);
    return;
  }
  setTool(next);
  status(next==='select'?'Готово':'Натисніть на полотні');
}
for(const b of document.querySelectorAll('[data-tool]'))b.onclick=()=>act(()=>chooseDrawingTool(b.dataset.tool));
for(const b of document.querySelectorAll('[data-preset]'))b.onclick=()=>{$('flowRoleMenu').open=false;$('linkEntityMenu').open=false;beginPreset(b.dataset.preset);};
for(const b of document.querySelectorAll('[data-free-tool]'))b.onclick=()=>{setTool('free-'+b.dataset.freeTool);status(b.dataset.freeTool==='pencil'?'Утримуйте кнопку миші й малюйте':'Клацайте вершини · Enter або Готово');};
$('freeFinish').onclick=()=>act(finishFree);
$('flowLane').onclick=()=>{setTool('flow-lane');status('Клацніть місце для доріжки');};
$('flowCheck').onclick=()=>{refreshWorkspace.openPanel('fp-check');$('fp-check').click();};
$('linkFact').onclick=()=>act(()=>{const es=chosen();startConnection(es.length===1&&es[0].fact?.kind==='entity'?es[0].id:null,undefined,true);});
$('linkRelationCancel').onclick=()=>{$('linkRelationDialog').close();setTool('select');};
$('structureChild').onclick=()=>act(()=>{const e=chosen()[0];if(e?.fact?.kind==='entity'&&editable(e))addSubordinate(e);else status('Спочатку виберіть керівника');});
$('structureLayout').onclick=()=>act(()=>{dirty=layoutStructure(history,{revision:history.project.revision,sheetId})||dirty;draw();fit();});
$('quickImage').onclick=()=>refreshWorkspace.openPanel('media-file');
$('infoQuickTable').onclick=()=>{refreshWorkspace.openPanel('if-label');refreshIF.choose('table');};
$('infoQuickKpi').onclick=()=>{refreshWorkspace.openPanel('if-label');refreshIF.choose('kpi');};
for(const b of document.querySelectorAll('[data-plan-tool]'))b.onclick=()=>{$('planMore').open=false;choosePlanTool(b.dataset.planTool);};
$('planFinish').onclick=()=>act(()=>finishPlanDrawing());
$('planLegendToggle').onclick=()=>act(()=>{const old=sheet().legendConfig,b=renderSheet(history.project,sheetId,{measure,boundsOnly:true}).bounds,legend=old?{...old,visible:!old.visible}:{mode:'auto',scope:'sheet',ids:[],dimensions:['symbol','category'],rows:[],position:{x:b.x+80,y:b.y+b.h-45},visible:true,pinned:false};dirty=executePresentationCommand(history,{revision:history.project.revision,sheetId,type:'legend',legend})||dirty;draw();fit();$('planMore').open=false;});
$('planApplyAppearance').onclick=()=>act(()=>{const e=chosen()[0];if(chosen().length!==1||e?.kind!=='planMark'||!['room','furniture','route'].includes(e.mark))throw Error('Виберіть кімнату, меблі або маршрут');dirty=updatePlanMark(history,{revision:history.project.revision,sheetId,id:e.id,...(e.mark==='room'?{zone:$('planZone').value}:e.mark==='furniture'?{symbol:$('planSymbol').value}:{routeColor:$('planRouteColor').value})})||dirty;draw();$('planMore').open=false;});
$('planApplyWidth').onclick=()=>act(()=>{const e=chosen()[0];if(chosen().length!==1||e?.kind!=='planMark'||!['wall','door','window'].includes(e.mark))throw Error('Виберіть стіну, двері або вікно');dirty=updatePlanMark(history,{revision:history.project.revision,sheetId,id:e.id,thickness:Number($('planThickness').value)})||dirty;draw();$('planMore').open=false;});
$('planScaleCancel').onclick=()=>{$('planScaleDialog').close();setTool('select');};
$('planScaleDialog').addEventListener('cancel',()=>setTool('select'));
$('linkRelationDialog').addEventListener('cancel',()=>setTool('select'));
$('planBackground').onclick=()=>{refreshWorkspace.openPanel('media-file');$('media-file').focus();};
$('guideCancel').onclick=()=>{setTool('select');draw();status('Готово');};
$('geoOsm').onclick=()=>refreshWorkspace.openPanel('osm-load');
$('timeRange').onclick=()=>{$('timeFilters').click();$('timeFrom').focus();};
$('timeQuickAdd').onclick=()=>refreshTS.open();
for(const b of document.querySelectorAll('[data-time-view]'))b.onclick=()=>act(()=>{dirty=setTimelineView(history,{revision:history.project.revision,sheetId,mode:b.dataset.timeView})||dirty;$('timeViewMenu').open=false;draw();fit();});
$('timeFilters').onclick=()=>{
 const cfg=sheet().timelineSettings??{},d=$('timeFilterDialog'),owner=history,active=sheetId,revision=history.project.revision;
 const fields={timeFrom:'from',timeTo:'to',timeCompareFrom:'compareFrom',timeCompareTo:'compareTo'},dateOnly=v=>!v||/^\d{4}-\d{2}-\d{2}$/.test(v);
 const setPrecision=precise=>{for(const id of Object.keys(fields)){$(id).type=precise?'text':'date';$(id).placeholder=precise?'YYYY-MM-DD або ISO':'';$(id).maxLength=35;}$('timeFilterPreciseHint').hidden=!precise;};
 $('timeFilterPrecise').checked=Object.values(fields).some(k=>!dateOnly(cfg[k]));setPrecision($('timeFilterPrecise').checked);
 $('timeFilterPrecise').onchange=()=>{const precise=$('timeFilterPrecise').checked,values=Object.keys(fields).map(id=>$(id).value);if(!precise&&values.some(v=>!dateOnly(v))){$('timeFilterPrecise').checked=true;$('timeFilterError').textContent='Щоб повернутися до календаря, спочатку змініть точні межі на календарні дати.';return;}setPrecision(precise);Object.keys(fields).forEach((id,i)=>{$(id).value=values[i];});$('timeFilterError').textContent='';};
 const fill=(id,items)=>{$(id).replaceChildren(...[['','Усі'],...items].map(([value,label])=>{const o=document.createElement('option');o.value=value;o.textContent=label;return o;}));};
 fill('timeCategory',[...new Set(history.project.events.map(e=>e.category).filter(Boolean))].sort().map(x=>[x,x]));
 fill('timeParticipant',history.project.entities.map(e=>[e.id,e.label]));
 const selectors={timeCategory:'category',timeParticipant:'participantId',timeConfidence:'confidence',timeMinSources:'minSources',timeGroup:'group'};
 for(const [id,key] of Object.entries({...fields,...selectors}))$(id).value=cfg[key]??(key==='group'?'category':key==='minSources'?0:'');
 $('timeUnknown').checked=!!cfg.includeUnknown;$('timeLinks').checked=cfg.links!==false;$('timeCompact').checked=!!cfg.compact;$('timeFilterError').textContent='';d.showModal();
 const apply=settings=>{try{if(history!==owner||sheetId!==active||history.project.revision!==revision)throw Error('Аркуш змінився. Відкрийте фільтри повторно.');dirty=setTimelineSettings(history,{revision,sheetId,settings})||dirty;d.close();draw();fit();}catch(e){$('timeFilterError').textContent=e.message;}};
 $('timeFilterSave').onclick=()=>{if(!$('timeMinSources').reportValidity())return;const settings={minSources:Number($('timeMinSources').value),group:$('timeGroup').value,includeUnknown:$('timeUnknown').checked,links:$('timeLinks').checked,compact:$('timeCompact').checked};for(const [id,key] of Object.entries({...fields,timeCategory:'category',timeParticipant:'participantId',timeConfidence:'confidence'}))if($(id).value.trim())settings[key]=$(id).value.trim();apply(settings);};
 $('timeFilterReset').onclick=()=>apply({});$('timeFilterCancel').onclick=()=>d.close();
};
$('timeQuickView').onclick=()=>act(()=>{dirty=setTimelineView(history,{revision:history.project.revision,sheetId,mode:sheet().timelineView==='lanes'?'cards':sheet().timelineView==='cards'?'scale':'lanes'})||dirty;draw();fit();});
$('timeQuickEdit').onclick=()=>{const e=chosen()[0];if(e?.kind==='time'&&editable(e))refreshTS.open(e);};
$('geoQuickPin').onclick=()=>chooseGeoTool('pin');
for(const b of document.querySelectorAll('[data-geo-tool]'))b.onclick=()=>{ $('geoShapeMenu').open=false;chooseGeoTool(b.dataset.geoTool);};
$('geoFinish').onclick=()=>act(finishGeoDrawing);
$('geoApplyStyle').onclick=()=>act(applyGeoStyle);
$('geoQuickMap').onclick=()=>refreshWorkspace.openPanel('geo-overview');
$('geoTone').onclick=()=>act(()=>{const old=sheet(),mapTone=old.mapTone==='mono'?'natural':'mono';dirty=history.commit('Map tone',[{action:'replace',collection:'sheets',id:old.id,record:{...old,mapTone}}])||dirty;$('geoViewMenu').open=false;draw();});
$('geoVisibleExport').onclick=()=>{if(sheet().module!=='GEO')return;const tiles=currentOsm()??[];if(!confirm('Експортувати поточну область карти та видимі об’єкти? '+(tiles.length?'Буде включено лише вже завантажені тайли OpenStreetMap з атрибуцією. Нові запити не виконуються, можливі прогалини. ':'Онлайн-тайлів немає. ')+'Файл може містити приватні дані.'))return;const viewport={x:-camera.x/camera.zoom,y:-camera.y/camera.zoom,w:Math.max(1,ui.clientWidth)/camera.zoom,h:Math.max(1,ui.clientHeight)/camera.zoom};$('geoViewMenu').open=false;const run=async()=>{const r=renderSheet(history.project,sheetId,{target:'export',measure,geoSnapshot:{viewport,tiles}});if(native){if(await native.exportSvg(new TextEncoder().encode(r.svg),'atlas-map.svg'))status('Карту експортовано');}else{const url=URL.createObjectURL(new Blob([r.svg],{type:'image/svg+xml'})),a=document.createElement('a');a.href=url;a.download='atlas-map.svg';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}};if(native)void nativeAction(run);else void run().catch(e=>status(e.message));};
$('planFloors').onchange=()=>{const target=history.project.sheets.find(s=>s.id===$('planFloors').value&&s.module==='PLAN');if(target)activateTab(target);};
$('planNewFloor').onclick=()=>act(()=>{const count=history.project.sheets.filter(s=>s.module==='PLAN').length;const r=cmd(executeCommand,'sheet',{module:'PLAN',name:'Поверх '+(count+1)},false);const target=history.project.sheets.find(s=>s.id===r.createdId);activateTab(target);});
$('infoQuickChart').onclick=()=>{refreshWorkspace.openPanel('if-choose');$('if-choose').click();};
$('canvasPan').onclick=()=>{setTool(tool==='pan'?'select':'pan');status(tool==='pan'?'Перетягніть полотно':'Готово');};
function replaceProject(action){
  if(!native)return act(action);
  return nativeAction(async()=>{
    const before=history;action();
    if(history!==before){await native.clear();checkpointRevision=-1;}
    status('Готово');
  });
}
for(const m of MODULES){const o=document.createElement('option');o.value=o.textContent=m;$('module').append(o);} 
function refreshStyleChoices(){
  const builtins=builtinStyles(),styles=[...builtins,...(sheet().styles??[])],key=JSON.stringify(styles);
  if(styleListKey===key)return;styleListKey=key;
  const select=$('preset'),previous=select.value,swatches=$('styleSwatches');
  select.replaceChildren();swatches.replaceChildren();
  for(const p of styles){
    const o=document.createElement('option');o.value=p.id;o.textContent=p.name;select.append(o);
    // Keep the original compact palette. Custom styles are available in its dropdown.
    if(!builtins.some(v=>v.id===p.id))continue;
    const b=document.createElement('button');b.type='button';b.title=p.name;b.setAttribute('aria-label',p.name);b.textContent='Aa';b.style.background=p.style.fill;b.style.color=p.style.ink;b.style.borderColor=p.style.stroke;b.style.fontWeight='650';b.onclick=()=>{if(!shapeIds().length)return;select.value=p.id;act(buttons.style);};swatches.append(b);
  }
  if(styles.some(p=>p.id===previous))select.value=previous;
}

function stopSpacePan(){spacePan=false;ui.classList.remove('space-pan');}
window.addEventListener('keydown',event=>{
  if(event.target.closest('#quickType,#batchCards')&&(event.ctrlKey||event.metaKey)&&event.code==='KeyZ'){event.preventDefault();act(event.shiftKey?buttons.redo:buttons.undo);ui.focus();return;}
  if(event.defaultPrevented||event.target.closest('input,select,textarea,[contenteditable=true]')||document.querySelector('dialog[open]')||!$('canvasMenu').hidden)return;
  if(event.code==='Space'&&!event.target.closest('button,summary,a,[role=button]')&&(event.target===ui||ui.matches(':hover'))){
    event.preventDefault();spacePan=true;ui.classList.add('space-pan');return;
  }
  if(sheet().module==='FREE'&&planDraft.length){if(event.key==='Enter'){event.preventDefault();act(finishFree);return;}if(event.key==='Backspace'){event.preventDefault();planDraft.pop();drawCanvas();return;}}
  if(sheet().module==='PLAN'&&planDraft.length){if(event.key==='Enter'&&planMulti(planTool())){event.preventDefault();act(()=>finishPlanDrawing());return;}if(event.key==='Backspace'){event.preventDefault();planDraft.pop();drawCanvas();return;}}
  if(sheet().module==='GEO'&&geoDraft.length){if(event.key==='Enter'){event.preventDefault();act(finishGeoDrawing);return;}if(event.key==='Backspace'){event.preventDefault();geoDraft.pop();drawCanvas();return;}}
  if(quick.mode&&['Delete','Backspace'].includes(event.key)){event.preventDefault();return;}
  if((event.ctrlKey||event.metaKey)&&event.code==='KeyA'){
    event.preventDefault();cancelGesture();setTool('select');
    const visible=visibleElementIds(sheet());
    const rendered=new Set([...ui.querySelectorAll('[data-element]')].map(e=>e.dataset.element));
    selected=sheet().elements.filter(e=>visible.has(e.id)&&editable(e)&&e.style?.opacity!==0&&(drawingSheet()||rendered.has(e.id))).map(e=>e.id);draw();return;
  }
  if(event.key==='Delete'){event.preventDefault();if(gesture||planDraft.length||geoDraft.length){cancelGesture();setTool('select');draw();return;}act(buttons.delete);return;}
  const key=event.key.toLowerCase();
  if((event.ctrlKey||event.metaKey)&&key==='z'){
    event.preventDefault();act(event.shiftKey?buttons.redo:buttons.undo);return;
  }
  if((event.ctrlKey||event.metaKey)&&key==='g'){event.preventDefault();act(event.shiftKey?buttons.ungroup:styleGroup);return;}
  if(event.key==='Escape'){
    event.preventDefault();const hadGesture=cancelGesture(),hadTool=tool!=='select';if(!hadGesture&&!hadTool)selected=[];setTool('select');draw();return;
  }
  if(event.key==='ContextMenu'||event.key==='F10'&&event.shiftKey){
    event.preventDefault();showCanvasMenu(viewportCenter(),chosen()[0]);return;
  }
  if(event.key==='F2'&&chosen().length===1&&chosen()[0].kind==='time'){event.preventDefault();if(editable(chosen()[0]))refreshTS.open(chosen()[0]);return;}
  if(event.key==='F2'&&chosen().length===1){
    event.preventDefault();startInline(chosen()[0]);return;
  }
  if(sheet().module==='PLAN'&&!event.ctrlKey&&!event.metaKey&&!event.altKey){const m={v:'select',w:'wall',r:'room-rect',d:'door',t:'text',m:'dimension'}[key];if(m){event.preventDefault();choosePlanTool(m);}return;}
  if(!drawingSheet()||event.ctrlKey||event.metaKey||event.altKey)return;
  const shortcut={v:'select',b:'rect',t:'text',c:'connect'}[key];
  if(shortcut){event.preventDefault();if(shortcut==='connect'&&sheet().module==='LINK')$('linkFact').click();else act(()=>chooseDrawingTool(shortcut));}
});
window.addEventListener('keyup',event=>{if(event.code==='Space')stopSpacePan();});
window.addEventListener('blur',()=>{stopSpacePan();if(cancelGesture({resetDraft:true}))draw();});
const openObjectCard=mountObjectCard({history:()=>history,sheet,changed:ids=>{dirty=true;selected=ids;draw();}});
const refreshLink=mountLinkPanel({history:()=>history,sheet,layerId:()=>layerId,selection:chosen,changed:ids=>{dirty=true;selected=ids;draw();},fit});
const refreshGeo=mountGeoPanel({history:()=>history,toScreen:p=>{const g=projectGeo(p),r=ui.getBoundingClientRect(),x=r.left+camera.x+g.x*camera.zoom,y=r.top+camera.y+g.y*camera.zoom;return {x,y,inside:x>=r.left&&x<=r.right&&y>=r.top&&y<=r.bottom};},openSheet:id=>navigateSheet(id,{changed:true,forceFit:true}),sheet,pin:()=>chooseGeoTool(tool==='geo-pin'?'select':'pin'),currentOsm,coverage:()=>live.coverage(),center:()=>geoViewFromCamera(camera,Math.max(1,ui.clientWidth),Math.max(1,ui.clientHeight)).center,layerId:()=>layerId,selection:chosen,changed:ids=>{dirty=true;selected=ids;draw();},fit,setOnline,setMapMode,saveMapView,restoreMapView,onlineState,clearOnline:async()=>{live.reset();mapExportViews.clear();setOnline(false);await live.idle();},gotoMap:(p,z)=>{const g=projectGeo(p),zoom=256*2**z/3600000;camera={zoom,x:ui.clientWidth/2-g.x*zoom,y:ui.clientHeight/2-g.y*zoom};drawCanvas();}});
const refreshTS=mountTimeStructure({history:()=>history,sheet,layerId:()=>layerId,selection:chosen,changed:ids=>{dirty=true;selected=ids;draw();},fit});
const refreshFP=mountFlowPlan({history:()=>history,sheet,layerId:()=>layerId,selection:chosen,changed:ids=>{dirty=true;selected=ids;draw();},fit,gotoSheet:id=>navigateSheet(id)});
const refreshIF=mountInfoFree({history:()=>history,sheet,layerId:()=>layerId,selection:chosen,changed:ids=>{dirty=true;selected=ids;draw();},fit});
mountTextParser({history:()=>history,openImported:id=>navigateSheet(id,{changed:true,forceFit:true})});
mountWizard({history:()=>history,sheet,selection:chosen,openSheet:id=>navigateSheet(id,{changed:true,forceFit:true}),changed:()=>{dirty=true;draw();fit();}});
const refreshComponents=mountComponents({history:()=>history,sheet,layerId:()=>layerId,selection:chosen,changed:ids=>{dirty=true;selected=ids;draw();},fit,openSheet:id=>navigateSheet(id)});
const refreshReview=mountReview({history:()=>history,sheet,openSheet:id=>navigateSheet(id,{changed:true,forceFit:true})});
function visibleExportMap(id=sheetId){
 const target=history.project.sheets.find(s=>s.id===id);
 const key=history.project.id+'/'+id;
 if(!target||!native?.visibleOsm||!geoOnlineAllowed(target,fileProtected)||!live.enabled(key))return;
 if(id!==sheetId)return mapExportViews.get(key)??{tiles:[],coverage:{loaded:0,total:0}};
 const zoom=camera.zoom,coverage=live.coverage(),tiles=currentOsm()??[];
 if(coverage.loaded>0&&(!coverage.total||coverage.loaded!==coverage.total)&&mapExportViews.has(key)){
  return mapExportViews.get(key);
 }
 return {tiles,coverage,viewport:{
  x:-camera.x/zoom,y:-camera.y/zoom,w:Math.max(1,ui.clientWidth)/zoom,h:Math.max(1,ui.clientHeight)/zoom}};
}
mountExport({history:()=>history,sheet,measure,visibleMap:visibleExportMap,openSheet:id=>navigateSheet(id,{changed:true,forceFit:true})});
const refreshShow=mountShow({history:()=>history,sheet,selection:chosen,measure,changed:()=>{dirty=true;draw();}});
const refreshMedia=mountMedia({history:()=>history,sheet,layerId:()=>layerId,selection:chosen,changed:ids=>{dirty=true;selected=ids;draw();},fit,locate:(id,elementId)=>navigateSheet(id,{elementId})});
const refreshWorkspace=mountWorkspace({
  openGroups:()=>act(()=>{
   finishInline();cancelGesture({resetDraft:true});
   const project=history.project,active=sheet();
   openGroups({project,sheet:active,closeDesign:()=>{},save:record=>{
    if(history.project!==project||sheetId!==active.id)throw Error('Аркуш змінився. Відкрийте групи ще раз.');
    dirty=history.commit('Аналітичні групи',[{action:'replace',collection:'sheets',id:sheetId,record}])||dirty;
    draw();
   }});
  }),
  openSelected:()=>{const e=chosen()[0];if(chosen().length!==1||!editable(e))return;if(e.kind==='group')styleGroup();else if(e.kind==='shape')openObjectCard(e);else if(e.kind==='time')refreshTS.open(e);else if(e.kind==='geo')geoEditStyle(e);else if(e.kind==='planMark'){$('planMore').open=true;if(e.mark==='room')$('planZone').value=e.zone??'neutral';if(e.mark==='furniture')$('planSymbol').value=e.symbol??'generic';if(e.mark==='route')$('planRouteColor').value=e.routeColor??'#b24e45';}else if(e.kind==='visual'){refreshWorkspace.openPanel('if-label');$('if-read').click();}},
  firstCard:key=>act(()=>placePreset(key,screenToWorld({x:Math.max(180,ui.clientWidth*.37),y:ui.clientHeight*.48},camera))),
  neighbour:()=>act(()=>openRelationDialog(chosen()[0])),
  editRelation,
  shapeTypes:drawingNames,
  cancelStylePreview:()=>drawCanvas(),
  editShapeStyle:(e,patch,preview)=>act(()=>{const current=get(e.id);if(current?.kind!=='shape'||!editable(current))return;const limits=resizeLimits(current);const record={...current,designCustom:true,...(current.cardDisplay?{cardDisplay:cardDisplayForShape(current.cardDisplay,patch.shape)}:{}),shape:patch.shape,geometry:{...current.geometry,w:Math.max(limits.minW,Math.min(limits.max,patch.w)),h:Math.max(limits.minH,Math.min(limits.max,patch.h))},style:{...current.style,fill:patch.fill,stroke:patch.stroke,ink:patch.ink,opacity:patch.opacity},appearance:{...current.appearance,strokeWidth:patch.width,fontSize:patch.fontSize,fontWeight:patch.fontWeight,...(patch.cardText?.length||current.appearance?.cardText?{cardText:patch.cardText??current.appearance.cardText}:{})}};if(preview)return previewElements(v=>v.id===record.id?record:v);dirty=history.commit('Оформлення об’єкта',[{action:'replace',collection:'elements',sheetId,id:e.id,record}])||dirty;refreshStyleCanvas();}),
  editEdgeStyle:(e,patch,preview)=>act(()=>{if(!editable(e))throw Error('Шар заблоковано');const current=get(e.id);if(!current||current.kind!=='connector')return;const record={...current,designCustom:true,style:{...current.style,stroke:patch.stroke,opacity:patch.opacity},appearance:{...current.appearance,strokeWidth:patch.width,dash:patch.dash},connection:{...connectionMode(current,patch.mode),arrow:patch.arrow}};if(preview)return previewElements(v=>v.id===record.id?record:v);dirty=history.commit('Стиль зв’язку',[{action:'replace',collection:'elements',sheetId,id:e.id,record}])||dirty;refreshStyleCanvas();}),
  navigate:e=>{pick(e.id);if(e.kind==='shape'){
    if(camera.zoom<.85){const {x,y,w,h}=e.geometry;camera={zoom:1,x:ui.clientWidth/2-x-w/2,y:ui.clientHeight/2-y-h/2};drawCanvas();}
    bringIntoView(e);
  }else fit();},
  attach:(fact,collection,title)=>act(()=>{
    const item={id:uuid(),title:title.trim()};
    if(!item.title||item.title.length>250||chosen()[0]?.fact?.id!==fact.id||!editable(chosen()[0])||!history.project[collection].includes(fact))return;
    dirty=history.commit('Додати джерело',[{action:'insert',collection:'sources',record:item},
      {action:'replace',collection,id:fact.id,record:{...fact,sourceIds:[...(fact.sourceIds??[]),item.id]}}])||dirty;draw();
  }),
  project:()=>history.project,sheet,selection:chosen,label:resolvedLabel,
  create:module=>replaceProject(()=>{$('module').value=module;newProject();fit();}),
  addSheet:module=>act(()=>{$('module').value=module;buttons.addSheet();}),locate:(id,elementId)=>navigateSheet(id,{elementId})});
let lastCanvasSize=null;
const canvasObserver=new ResizeObserver(()=>{
 if(!history)return;
 const next={w:ui.clientWidth,h:ui.clientHeight},old=lastCanvasSize;
 lastCanvasSize=next;
 if(old&&next.w&&next.h&&(old.w!==next.w||old.h!==next.h)){
  // Keep an explicitly fitted view fitted. A manual zoom or pan takes priority.
  if(!gesture&&fitted?.sheetId===sheetId&&fitted.revision===history.project.revision&&
     camera.x===fitted.x&&camera.y===fitted.y&&camera.zoom===fitted.zoom&&sheet().module!=='GEO'){
   fit();return;
  }
  camera.x+=(next.w-old.w)/2;camera.y+=(next.h-old.h)/2;
 }
 drawCanvas();
});
canvasObserver.observe(ui);
canvasObserver.observe(document.querySelector('.panel.right'));
if(native){
  $('module').value='FLOW';newProject();
  if(!localStorage.getItem('atlas.workspace-started')){
    refreshWorkspace.choose('Що створити?',module=>{
      localStorage.setItem('atlas.workspace-started','1');
      replaceProject(()=>{$('module').value=module;newProject();fit();});
    });
  }
}else demo();


const designButton=document.createElement('button');
designButton.id='designStudio';
designButton.textContent='Оформлення';
designButton.title='Компонування, формат аркуша, теми та вибране';
document.querySelector('.canvas-toolbar').append(designButton);
designButton.onclick=()=>act(()=>{
 finishInline();cancelGesture({resetDraft:true});
 const owner=history,project=history.project,active=sheet();
 openDesign({project,sheet:active,selection:chosen(),measure,save:record=>{
  if(history!==owner||history.project!==project||sheetId!==active.id)throw Error('Аркуш змінився. Відкрийте панель знову.');
  dirty=history.commit('Оформлення аркуша',[{action:'replace',collection:'sheets',id:sheetId,record}])||dirty;
  draw();fit();
 }});
});
