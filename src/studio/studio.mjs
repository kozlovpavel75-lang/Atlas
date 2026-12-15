import {createStudioDemo} from '../core/demo-project.mjs';
import {mountMedia} from './media-panel.mjs';
import {mountWorkspace} from './workspace.mjs';
import {mountShow} from './show-panel.mjs';
import {mountExport} from './export-panel.mjs';
import {mountReview} from './review-panel.mjs';
import {preflight} from '../core/review.mjs';
import {mountComponents} from './components-panel.mjs';
import {mountWizard} from './wizard-panel.mjs';
import {mountTextParser} from './text-parser-panel.mjs';
import {mountInfoFree} from './info-free-panel.mjs';
import {extraBox} from '../core/flow-plan-render.mjs';
import {mountFlowPlan} from './flow-plan-panel.mjs';
import {mountTimeStructure} from './time-structure-panel.mjs';
import {inverseGeo,projectGeo} from '../core/geo.mjs';
import {mountGeoPanel} from './geo-panel.mjs';
import {mountLinkPanel} from './link-panel.mjs';
import { uuid } from '../core/ids.mjs';
import {createProject, MODULES, resolvedLabel} from '../core/project.mjs';
import {ProjectHistory} from '../core/history.mjs';
import {executeCommand,moveView} from '../core/commands.mjs';
import {executeArrangeCommand} from '../core/arrange.mjs';
import {executeGroupCommand,groupDescendants} from '../core/groups.mjs';
import {executeAppearanceCommand} from '../core/appearance.mjs';
import {builtinStyles,executePresentationCommand} from '../core/presentation.mjs';
import {renderSheet} from '../core/render.mjs';
import {fitTextBox} from '../core/text-fit.mjs';
import {zoomAt,screenToWorld} from '../core/canvas.mjs';
import {dragGeometry,selectRectangle} from '../core/drag.mjs';
const defaultSheetNames={LINK:'Граф зв’язків',GEO:'Карта',TIME:'Хронологія',STRUCTURE:'Ієрархія',FLOW:'Блок-схема',PLAN:'План',INFO:'Інфографіка',FREE:'Вільне полотно'};
const $=id=>document.getElementById(id), ui=$('canvas'), ctx=document.createElement('canvas').getContext('2d');ctx.font='600 14px Arial';const measure=t=>ctx.measureText(t).width;
let history, sheetId, layerId, selected=[], tool='select', pending=null, camera={x:0,y:0,zoom:1},gesture=null, dirty=false;
let fileToken=null, fileProtected=false, nativeBusy=false;
let checkpoint=null, checkpointRevision=-1;
let drawOwner=null, drawSheetId=null;
const native=window.atlasStudio;
let osmView=null;
const currentOsm=()=>osmView?.projectId===history?.project.id&&osmView?.sheetId===sheet().id?osmView.raster:undefined;
function showOsm(raster){osmView=raster?{projectId:history.project.id,sheetId:sheet().id,raster}:null;if(raster){const a=projectGeo([raster.west,raster.north]),b=projectGeo([raster.east,raster.south]);const z=Math.min(ui.clientWidth/(b.x-a.x),ui.clientHeight/(b.y-a.y))*.9;camera={zoom:z,x:ui.clientWidth/2-(a.x+b.x)/2*z,y:ui.clientHeight/2-(a.y+b.y)/2*z};}drawCanvas();}
const sheet=()=>history.project.sheets.find(s=>s.id===sheetId)??history.project.sheets[0];
const get=id=>sheet().elements.find(e=>e.id===id);const chosen=()=>selected.map(get).filter(Boolean);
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
function create(label,shape='rect',x=60,y=60){return edit('shape',{layerId,shape,label,geometry:{x,y,w:190,h:75}},false).createdId;}
function fullDemo(){
  osmView=null;fileToken=null;fileProtected=false;history=new ProjectHistory(createStudioDemo());
  sheetId=sheet().id;layerId=sheet().layers[0].id;selected=[];dirty=false;draw();fit();
}
function demo(){osmView=null;fileToken=null;fileProtected=false;history=new ProjectHistory(createProject('ATLAS · Демонстрація','FLOW'));sheetId=sheet().id;layerId=sheet().layers[0].id;const a=create('Вхідні дані','round',80,100),b=create('Перевірка джерел','rect',360,100),c=create('Підтверджено?','diamond',650,100),d=create('Аналітичний висновок','round',900,100),e=create('Уточнення','rect',650,300);for(const [from,to] of [[a,b],[b,c],[c,d],[c,e]])edit('connect',{layerId,from,to},false);selected=[];dirty=false;camera={x:0,y:0,zoom:1};draw();fit();}
function newProject(){if(dirty&&!confirm('Поточні зміни буде втрачено. Продовжити?'))return;osmView=null;fileToken=null;fileProtected=false;const project=createProject('Новий проєкт',$('module').value);project.sheets[0].name=defaultSheetNames[$('module').value];history=new ProjectHistory(project);sheetId=sheet().id;layerId=sheet().layers[0].id;selected=[];dirty=false;camera={x:0,y:0,zoom:1};draw();}
function fit(){const b=renderSheet(history.project,sheet().id,{measure,boundsOnly:true}).bounds;const z=Math.min(ui.clientWidth/b.w,ui.clientHeight/b.h,1.5);camera={zoom:z,x:(ui.clientWidth-b.w*z)/2-b.x*z,y:(ui.clientHeight-b.h*z)/2-b.y*z};drawCanvas();}
function drawCanvas(project=history.project){const v={x:-camera.x/camera.zoom,y:-camera.y/camera.zoom,w:Math.max(1,ui.clientWidth)/camera.zoom,h:Math.max(1,ui.clientHeight)/camera.zoom};const result=renderSheet(project,sheet().id,{measure,selection:selected,viewport:v,pixelsPerUnit:camera.zoom,onlineRaster:currentOsm()});ui.innerHTML=result.svg;const svg=ui.firstElementChild;svg.setAttribute('width','100%');svg.setAttribute('height','100%');$('warnings').textContent=result.warnings.length?'Попередження: '+result.warnings.length:'';if(sheet().module==='GEO'){
    const [,lat]=inverseGeo({x:0,y:v.y+v.h/2});
    const km=v.w/10000*111.32*Math.cos(lat*Math.PI/180);
    $('zoom').textContent=km<1?Math.round(km*1000)+' м':Math.round(km).toLocaleString('uk')+' км';
  }else $('zoom').textContent=Math.round(camera.zoom*100)+'%';}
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
function draw(){sheetId=sheet().id;if(drawOwner!==history||drawSheetId!==sheetId){drawOwner=history;drawSheetId=sheetId;gesture=null;pending=null;setTool('select');}if(!sheet().layers.some(l=>l.id===layerId))layerId=sheet().layers[0].id;selected=selected.filter(id=>get(id));$('title').textContent=history.project.title;$('rev').textContent='REV '+history.project.revision;$('tabs').replaceChildren(...history.project.sheets.map(s=>{const b=document.createElement('button');b.textContent=s.name;b.dataset.module=s.module;b.title=defaultSheetNames[s.module]+' · '+s.name;b.className=s.id===sheetId?'active':'';b.onclick=()=>{sheetId=s.id;layerId=s.layers[0].id;selected=[];pending=null;draw();fit();};return b;}));$('layers').replaceChildren(...sheet().layers.map(l=>{const row=document.createElement('div');row.className='layer';const b=document.createElement('button');b.textContent=l.name;b.className=l.id===layerId?'active':'';b.onclick=()=>{layerId=l.id;draw();};for(const [key,txt] of [['visible',l.visible?'◉':'○'],['locked',l.locked?'🔒':'🔓']]){const t=document.createElement('button');t.textContent=txt;t.title=key;t.onclick=()=>act(()=>{history.commit(key,[{action:'replace',collection:'layers',sheetId:sheetId,id:l.id,record:{...l,[key]:!l[key]}}]);dirty=true;draw();});row.append(t);}row.prepend(b);return row;}));$('selection').textContent=selected.length+' об’єктів';$('label').value=chosen().length===1?resolvedLabel(history.project,chosen()[0]):'';$('undo').disabled=!history.canUndo;$('redo').disabled=!history.canRedo;const single=chosen()[0];if(single?.style?.fill&&/^#[0-9a-f]{6}$/i.test(single.style.fill))$('fill').value=single.style.fill;refreshEntitySelect();refreshLink();refreshGeo();refreshTS();refreshFP();refreshIF();refreshComponents();refreshReview();refreshShow();refreshMedia();refreshWorkspace();drawCanvas();}
function act(fn){try{status('Готово');fn();}catch(e){status(e.message);}}
function point(ev){const r=ui.getBoundingClientRect();return screenToWorld({x:ev.clientX-r.left,y:ev.clientY-r.top},camera);}
function pick(id){selected=id?[id]:[];draw();}
ui.addEventListener('pointerdown',ev=>act(()=>{if(ev.button!==0&&ev.button!==1)return;const start=point(ev), id=ev.target.closest('[data-element]')?.dataset.element;if(sheet().module==='GEO'&&tool==='geo-pin'&&ev.button===0){const coordinates=inverseGeo(start);setTool('select');refreshGeo.pinAt(coordinates);return;}if(['GEO','TIME'].includes(sheet().module)&&tool!=='pan'&&ev.button===0){selected=ev.shiftKey&&id?[...new Set([...selected,id])]:id?[id]:[];draw();return;}if(tool==='pan'||ev.button===1){gesture={mode:'pan',x:ev.clientX,y:ev.clientY,camera:{...camera}};}else if(tool==='connect'){if(!id||get(id)?.kind!=='shape')return;if(!pending){pending=id;pick(id);status('Оберіть кінцевий об’єкт');return;}if(id!==pending)edit('connect',{layerId,from:pending,to:id});pending=null;return;}else if(tool!=='select'){const id=create($('newLabel').value.trim()||'Об’єкт',tool,start.x,start.y);pick(id);return;}else if(id){selected=ev.shiftKey?(selected.includes(id)?selected.filter(x=>x!==id):[...selected,id]):selected.includes(id)?selected:[id];draw();if(ev.shiftKey)return;const ids=groupDescendants(sheet(),selected),moving=sheet().elements.filter(e=>ids.has(e.id)&&movable(e));const editable=moving.every(e=>sheet().layers.some(l=>l.id===e.layerId&&l.visible&&!l.locked&&l.opacity>0));if(!moving.length||!editable)return;gesture={mode:'drag',start,moving,stationary:sheet().elements.filter(e=>movable(e)&&!ids.has(e.id)&&sheet().layers.some(l=>l.id===e.layerId&&l.visible&&l.opacity>0)),revision:history.project.revision};}else{gesture={mode:'marquee',start,end:start,initial:ev.shiftKey?[...selected]:[]};}ui.setPointerCapture(ev.pointerId);gesture.pointerId=ev.pointerId;}));
ui.addEventListener('pointermove',ev=>{if(!gesture||gesture.pointerId!==ev.pointerId)return;act(()=>{const g=gesture;if(g.mode==='pan'){camera={...g.camera,x:g.camera.x+ev.clientX-g.x,y:g.camera.y+ev.clientY-g.y};drawCanvas();return;}const end=point(ev);if(g.mode==='marquee'){g.end=end;drawCanvas();const ns='http://www.w3.org/2000/svg',r=document.createElementNS(ns,'rect');for(const [k,v] of Object.entries({x:Math.min(g.start.x,end.x),y:Math.min(g.start.y,end.y),width:Math.abs(end.x-g.start.x),height:Math.abs(end.y-g.start.y),fill:'#0d9b9f','fill-opacity':.12,stroke:'#0d9b9f','stroke-width':1/camera.zoom,'pointer-events':'none'}))r.setAttribute(k,v);ui.firstElementChild.append(r);return;}const {delta,guides}=dragGeometry(g.moving.map(boxOf),g.stationary.map(boxOf),{x:end.x-g.start.x,y:end.y-g.start.y},{zoom:camera.zoom,grid:$('grid').checked&&!ev.altKey?20:0,guides:$('guides').checked&&!ev.altKey});g.delta=delta;const project=history.project,ids=new Set(g.moving.map(e=>e.id)),active=sheet();
const preview={...active,elements:active.elements.map(e=>ids.has(e.id)?moveView(e,delta.x,delta.y):e)};
drawCanvas({...project,sheets:project.sheets.map(s=>s.id===sheetId?preview:s)});for(const guide of guides){const l=document.createElementNS('http://www.w3.org/2000/svg','line'),v=ui.firstElementChild.viewBox.baseVal;for(const [k,val] of Object.entries(guide.axis==='x'?{x1:guide.position,x2:guide.position,y1:v.y,y2:v.y+v.height}:{y1:guide.position,y2:guide.position,x1:v.x,x2:v.x+v.width}))l.setAttribute(k,val);l.setAttribute('stroke','#e6418e');l.setAttribute('stroke-width',1/camera.zoom);ui.firstElementChild.append(l);}});});
ui.addEventListener('pointerup',ev=>{if(!gesture||gesture.pointerId!==ev.pointerId)return;const g=gesture;gesture=null;act(()=>{if(g.mode==='drag'&&g.delta&&g.revision===history.project.revision&&(g.delta.x||g.delta.y))edit('move',{ids:g.moving.map(e=>e.id),dx:g.delta.x,dy:g.delta.y});else if(g.mode==='marquee'){const end=point(ev),hidden=groupDescendants(sheet(),sheet().elements.filter(e=>e.kind==='group'&&e.collapsed).map(e=>e.id));const candidates=sheet().elements.filter(e=>e.kind==='shape'&&!hidden.has(e.id)&&sheet().layers.some(l=>l.id===e.layerId&&l.visible&&l.opacity>0));selected=[...new Set([...g.initial,...selectRectangle(candidates.map(boxOf),g.start,end)])];}draw();});});
for(const event of ['pointercancel','lostpointercapture'])ui.addEventListener(event,()=>{if(gesture){gesture=null;draw();}});
let wheelFrame=null;
ui.addEventListener('wheel',ev=>{ev.preventDefault();const r=ui.getBoundingClientRect();camera=zoomAt(camera,{x:ev.clientX-r.left,y:ev.clientY-r.top},Math.exp(-ev.deltaY*.0015),{min:sheet().module==='GEO'?.00001:Math.max(ui.clientWidth,ui.clientHeight,1)/1e6,max:sheet().module==='GEO'?20:5});if(wheelFrame===null)wheelFrame=requestAnimationFrame(()=>{wheelFrame=null;drawCanvas();});},{passive:false});
function rename(){const e=chosen()[0],label=$('label').value.trim();if(chosen().length!==1||!e||!label)return;if(!sheet().layers.some(l=>l.id===e.layerId&&!l.locked&&l.visible&&l.opacity>0))throw Error('Шар заблоковано');if(e.fact?.kind==='entity'){cmd(executeCommand,'renameEntity',{entityId:e.fact.id,label});return;}history.commit('rename',[{action:'replace',collection:'elements',sheetId,id:e.id,record:{...e,label}}]);dirty=true;draw();}
function fitText(){const ops=chosen().filter(e=>e.kind==='shape'&&sheet().layers.some(l=>l.id===e.layerId&&!l.locked&&l.visible&&l.opacity>0)).map(e=>{const f=fitTextBox(resolvedLabel(history.project,e),e.geometry,e.shape??'rect',measure,{maxWidth:Math.max(600,e.geometry.w)});return {action:'replace',collection:'elements',sheetId,id:e.id,record:{...e,geometry:{...e.geometry,w:f.w,h:f.h}}};});const changed=history.commit('fit text',ops);dirty||=changed;draw();}
const buttons={new:newProject, demo:()=>{if(!dirty||confirm('Замінити поточний проєкт?'))fullDemo();}, fit, undo:()=>{dirty=history.undo()||dirty;draw();},redo:()=>{dirty=history.redo()||dirty;draw();},addSheet:()=>{const r=cmd(executeCommand,'sheet',{module:$('module').value,name:defaultSheetNames[$('module').value]},false);sheetId=r.createdId;layerId=sheet().layers[0].id;selected=[];draw();fit();}, addLayer:()=>{const id=uuid();history.commit('layer',[{action:'insert',collection:'layers',sheetId,record:{id,name:'Шар '+(sheet().layers.length+1),visible:true,locked:false,opacity:1}}]);layerId=id;dirty=true;draw();},rename,fitText,delete:()=>{if(selected.length)edit('deleteViews',{ids:selected});selected=[];draw();},group:()=>{const r=group('group',{ids:selected,label:$('label').value.trim()||'Група'},false);pres('container',{groupId:r.createdId,container:{fill:'#b8cfdf',stroke:'#4f7895',opacity:.25,padding:18,headerHeight:25,radius:10}},false);pick(r.createdId);},ungroup:()=>{const e=chosen()[0];if(e?.kind==='group'){group('ungroup',{groupId:e.id});pick(null);}},collapse:()=>{const e=chosen()[0];if(e?.kind==='group')group('collapseGroup',{groupId:e.id,collapsed:!e.collapsed});},style:()=>pres('applyStyle',{styleId:$('preset').value,ids:shapeIds()}),paint:()=>edit('style',{ids:shapeIds(),style:{fill:$('fill').value,opacity:Number($('opacity').value)}}),effects:()=>{const c=$('effectColor').value;decor('appearance',{ids:shapeIds(),appearance:{...($('gradient').checked?{gradient:{from:$('fill').value,to:c,angle:45}}:{}),...($('halo').checked?{halo:{color:c,opacity:.65,radius:20}}:{}),...($('shadow').checked?{shadow:{color:'#000000',opacity:.35,radius:10,dx:4,dy:6}}:{}),strokeWidth:Number($('strokeWidth').value),dash:$('dash').value}});},background:()=>{const k=$('backgroundKind').value,c=$('backgroundColor').value;decor('background',{target:$('backgroundTarget').value,background:{kind:k,color:c,...(['dots','lines'].includes(k)?{grid:{color:'#6d879c',step:20,opacity:.35}}:k==='gradient'?{gradient:{from:c,to:'#b8d4e8',angle:45}}:{})}});},legend:()=>pres('legend',{legend:{mode:'auto',scope:'sheet',ids:[],dimensions:['category','confidence','symbol','color'],rows:[],position:{x:80,y:440},visible:!sheet().legendConfig?.visible,pinned:false}}),align:()=>arrange('align',{ids:shapeIds(),mode:$('alignMode').value}),order:()=>arrange('order',{ids:shapeIds(),direction:$('orderMode').value}),entity:()=>{const r=cmd(executeCommand,'entity',{label:$('newLabel').value.trim()||'Сутність',category:'Об’єкт'});$('entities').value=r.createdId;},entityView:()=>{if(!$('entities').value)throw Error('Створіть сутність');const r=edit('shape',{layerId,shape:'round',entityId:$('entities').value,geometry:{x:80,y:240,w:200,h:80}},false);pick(r.createdId);},detach:()=>{if(chosen().length===1)edit('detach',{elementId:chosen()[0].id});},export:()=>{const r=renderSheet(history.project,sheet().id,{target:'export',measure});const findings=preflight(history.project,sheet().id);if(findings.length&&!confirm('Передекспортні попередження ('+findings.length+'):\n'+findings.slice(0,8).map(f=>f.message).join('\n')+'\nДокладніше — панель перевірки. Продовжити?'))return;const a=document.createElement('a'),url=URL.createObjectURL(new Blob([r.svg],{type:'image/svg+xml'}));a.href=url;a.download='atlas-sheet.svg';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}};
async function nativeAction(fn){
  if(nativeBusy)return;nativeBusy=true;document.body.inert=true;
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
      osmView=null;fileToken=result.token;fileProtected=result.protected;checkpointRevision=history.project.revision;
      sheetId=sheet().id;layerId=sheet().layers[0].id;selected=[];pending=null;gesture=null;dirty=recover||result.legacy;
      draw();fit();status(recover?'Копію відкрито · збережіть в окремий файл':result.legacy?'Проєкт 0.2 імпортовано · збережіть в окремий файл':'Проєкт відкрито');
    });
  };
  const saveProject=saveAs=>void nativeAction(async()=>{
    const password=takePassword();
    $('nativeOptions').open=false;
    if(fileToken&&password!==undefined)throw Error('Пароль наявного файлу не змінюється в цьому режимі');
    const result=await native.save({...request(),password},saveAs);
    if(result){fileToken=result.token;fileProtected=result.protected;checkpointRevision=history.project.revision;dirty=false;draw();status('Проєкт збережено');}
  });
  $('nativeOpen').onclick=()=>openProject(false);
  $('nativeSave').onclick=()=>saveProject(false);
  $('nativeSaveAs').onclick=()=>{ $('nativeOptions').open=false;saveProject(true); };
  $('nativeRecover').onclick=()=>{ $('nativeOptions').open=false;openProject(true); };
  $('autoRecovery').onchange=()=>localStorage.setItem('atlas.autoRecovery',String($('autoRecovery').checked));
  $('autoRecovery').checked=localStorage.getItem('atlas.autoRecovery')!=='false';
  setInterval(()=>{
    if(!$('autoRecovery').checked||!dirty||!fileToken||nativeBusy||checkpoint||checkpointRevision===history.project.revision)return;
    const pending=request();
    checkpoint=native.checkpoint(pending).then(()=>{checkpointRevision=pending.project.revision;})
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
  $('export').onclick=()=>void nativeAction(async()=>{if(currentOsm()&&!confirm('Онлайн-підкладка OSM не включається до експорту. Продовжити?'))return;const r=renderSheet(history.project,sheet().id,{target:'export',measure});const findings=preflight(history.project,sheet().id);if(findings.length&&!confirm('Передекспортні попередження ('+findings.length+'):\n'+findings.slice(0,8).map(f=>f.message).join('\n')+'\nДокладніше — панель перевірки. Продовжити?'))return;const saved=await native.exportSvg(new TextEncoder().encode(r.svg),'atlas-sheet.svg');if(saved)status('Експорт завершено');});
}
function setTool(next){
  tool=next;pending=null;
  for(const t of document.querySelectorAll('[data-tool]'))t.classList.toggle('active',t.dataset.tool===next);
  ui.classList.toggle('geo-pin',next==='geo-pin');
  ui.classList.toggle('panning',next==='pan');
  $('canvasPan').setAttribute('aria-pressed',String(next==='pan'));
  $('geo-pin')?.setAttribute('aria-pressed',String(next==='geo-pin'));
}
for(const b of document.querySelectorAll('[data-tool]'))b.onclick=()=>{setTool(b.dataset.tool);status('Інструмент: '+b.textContent);};
$('canvasPan').onclick=()=>{setTool(tool==='pan'?'select':'pan');status(tool==='pan'?'Перетягніть полотно':'Готово');};
function replaceProject(action){
  if(!native)return act(action);
  return nativeAction(async()=>{
    const before=history;action();
    if(history!==before){await native.clear();checkpointRevision=-1;}
    status('Готово');
  });
}
for(const m of MODULES){const o=document.createElement('option');o.value=o.textContent=m;$('module').append(o);}for(const p of builtinStyles()){const o=document.createElement('option');o.value=p.id;o.textContent=p.name;$('preset').append(o);}
window.addEventListener('keydown',e=>{if(e.target.closest('input,select,textarea')||document.querySelector('dialog[open]'))return;if(e.key==='Delete')act(buttons.delete);if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();act(e.shiftKey?buttons.redo:buttons.undo);}if(e.key==='Escape'){gesture=null;selected=[];setTool('select');draw();}});
const refreshLink=mountLinkPanel({history:()=>history,sheet,layerId:()=>layerId,selection:chosen,changed:ids=>{dirty=true;selected=ids;draw();},fit});
const refreshGeo=mountGeoPanel({history:()=>history,sheet,pin:()=>{setTool(tool==='geo-pin'?'select':'geo-pin');status(tool==='geo-pin'?'Натисніть на карті':'Готово');},currentOsm,center:()=>inverseGeo(screenToWorld({x:ui.clientWidth/2,y:ui.clientHeight/2},camera)),layerId:()=>layerId,selection:chosen,changed:ids=>{dirty=true;selected=ids;draw();},fit,showOsm});
const refreshTS=mountTimeStructure({history:()=>history,sheet,layerId:()=>layerId,selection:chosen,changed:ids=>{dirty=true;selected=ids;draw();},fit});
const refreshFP=mountFlowPlan({history:()=>history,sheet,layerId:()=>layerId,selection:chosen,changed:ids=>{dirty=true;selected=ids;draw();},fit,gotoSheet:id=>{sheetId=id;layerId=sheet().layers[0].id;selected=[];pending=null;draw();fit();}});
const refreshIF=mountInfoFree({history:()=>history,sheet,layerId:()=>layerId,selection:chosen,changed:ids=>{dirty=true;selected=ids;draw();},fit});
mountTextParser({history:()=>history,openImported:id=>{dirty=true;sheetId=id;layerId=sheet().layers[0].id;selected=[];pending=null;draw();fit();}});
mountWizard({history:()=>history,sheet,selection:chosen,openSheet:id=>{dirty=true;sheetId=id;layerId=sheet().layers[0].id;selected=[];pending=null;draw();fit();},changed:()=>{dirty=true;draw();fit();}});
const refreshComponents=mountComponents({history:()=>history,sheet,layerId:()=>layerId,selection:chosen,changed:ids=>{dirty=true;selected=ids;draw();},fit,openSheet:id=>{sheetId=id;layerId=sheet().layers[0].id;selected=[];pending=null;draw();fit();}});
const refreshReview=mountReview({history:()=>history,sheet,openSheet:id=>{dirty=true;sheetId=id;layerId=sheet().layers[0].id;selected=[];pending=null;draw();fit();}});
mountExport({history:()=>history,sheet,measure,openSheet:id=>{dirty=true;sheetId=id;layerId=sheet().layers[0].id;selected=[];pending=null;draw();fit();}});
const refreshShow=mountShow({history:()=>history,sheet,selection:chosen,measure,changed:()=>{dirty=true;draw();}});
const refreshMedia=mountMedia({history:()=>history,sheet,layerId:()=>layerId,selection:chosen,changed:ids=>{dirty=true;selected=ids;draw();},fit,locate:(id,elementId)=>{sheetId=id;layerId=sheet().layers[0].id;selected=[elementId];pending=null;draw();fit();}});
const refreshWorkspace=mountWorkspace({
  project:()=>history.project,sheet,selection:chosen,label:resolvedLabel,
  create:module=>replaceProject(()=>{$('module').value=module;newProject();fit();}),
  addSheet:module=>act(()=>{$('module').value=module;buttons.addSheet();}),locate:(id,elementId)=>{sheetId=id;layerId=sheet().layers[0].id;selected=elementId?[elementId]:[];pending=null;draw();fit();status(elementId?'Знайдено: '+resolvedLabel(history.project,get(elementId))+' · приховані об’єкти можуть не відображатися':'Аркуш відкрито');}});
new ResizeObserver(()=>{if(history)drawCanvas();}).observe(ui);
if(native){
  $('module').value='FLOW';newProject();
  if(!localStorage.getItem('atlas.workspace-started')){
    refreshWorkspace.choose('Що створити?',module=>{
      localStorage.setItem('atlas.workspace-started','1');
      replaceProject(()=>{$('module').value=module;newProject();fit();});
    });
  }
}else demo();
