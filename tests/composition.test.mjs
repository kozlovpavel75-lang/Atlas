import test from 'node:test';
import assert from 'node:assert/strict';
import {createStudioDemo} from '../src/core/demo-project.mjs';
import {arrangeGraph,formats,modes} from '../src/core/composition.mjs';
import {renderSheet} from '../src/core/render.mjs';
import {ProjectHistory} from '../src/core/history.mjs';
import {DIAGRAM_THEMES,applyDiagramTheme} from '../src/core/presentation.mjs';
import {printTiles} from '../src/core/export-tools.mjs';
import {printDocument} from '../desktop/vector-pdf.mjs';
const p=createStudioDemo(),s=p.sheets.find(s=>s.module==='LINK');
const nodes=Array.from({length:24},(_,i)=>({id:'n'+i,kind:'shape',layerId:'a',geometry:{x:0,y:0,w:110+(i%3)*45,h:60+(i%4)*13}}));
const edges=nodes.slice(1).map((e,i)=>({id:'c'+i,kind:'connector',layerId:'a',from:'n'+Math.floor(i/3),to:e.id}));
const graph={layers:[{id:'a',visible:true,opacity:1}],elements:[...nodes,...edges]};
for(const mode of Object.keys(modes).slice(1))test('Composition '+mode,()=>{
 const r=arrangeGraph(graph,{mode,ratio:1.45});
 const boxes=r.elements.slice(0,nodes.length).map(e=>e.geometry);
 for(const [i,a] of boxes.entries()){
  assert.ok(Number.isFinite(a.x+a.y));
  for(const b of boxes.slice(0,i))assert.ok(a.x+a.w<=b.x||a.y+a.h<=b.y||b.x+b.w<=a.x||b.y+b.h<=a.y);
 }
});
test('Pins and manual routes survive',()=>{
 const g=structuredClone(graph);g.elements[2].layoutPinned=true;
 g.elements[24].connection={mode:'manual',waypoints:[{x:10,y:90}]};
 const r=arrangeGraph(g,{mode:'circle'});
 assert.deepEqual(r.elements.slice(0,3),g.elements.slice(0,3));
});
test('Frame aspect, vector print and undo',()=>{
 const h=new ProjectHistory(p);
 for(const [paper,[w,l]] of Object.entries(formats))for(const landscape of [true,false]){
  const record={...s,printFrame:{paper,landscape,margin:10}};
  h.commit('Test',[{collection:'sheets',action:'replace',record,id:s.id}]);
  const {bounds,svg}=renderSheet(h.project,s.id,{target:'export'});
  assert.ok(Math.abs(bounds.w/bounds.h-(landscape?l/w:w/l))<1e-6);
  if(paper.startsWith('A'))printDocument(printTiles(bounds,{paper,landscape,framed:true}).map(page=>({...page,svg})));
  h.undo();assert.deepEqual(h.project.sheets.find(x=>x.id===s.id),s);
 }
});
test('Every theme renders, locked design preserved',()=>{
 const copy=structuredClone(p),sheet=copy.sheets.find(x=>x.id===s.id);
 const first=sheet.elements.find(x=>x.kind==='shape');first.designLocked=true;
 const h=new ProjectHistory(copy);
 for(const themeId in DIAGRAM_THEMES){
  applyDiagramTheme(h,{revision:h.project.revision,sheetId:s.id,themeId});
  assert.deepEqual(h.project.sheets.find(x=>x.id===s.id).elements.find(x=>x.id===first.id),first);
  assert.match(renderSheet(h.project,s.id,{target:'export'}).svg,/^<svg/);
 }
});
test('Long Ukrainian label and avatar survive theme preview and export',()=>{
 const copy=structuredClone(p),sheet=copy.sheets.find(x=>x.id===s.id);
 const node=sheet.elements.find(e=>e.kind==='shape');
 copy.entities.find(e=>e.id===node.fact.id).label='Департамент інформаційно-аналітичного забезпечення міжнародних транспортних перевезень';
 node.photo={layout:'avatar',fit:'cover',data:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII='};
 const h=new ProjectHistory(copy);
 applyDiagramTheme(h,{revision:h.project.revision,sheetId:s.id,themeId:'signature'});
 const {svg}=renderSheet(h.project,s.id,{target:'export'});
 assert.match(svg,/Департамент/);assert.match(svg,/data:image\/png;base64/);
});
test('Connector tips, radius and label paint render on both surfaces',()=>{
 const copy=structuredClone(p),sheet=copy.sheets.find(x=>x.id===s.id);
 const edge=sheet.elements.find(e=>e.kind==='connector');
 edge.connection={mode:'manual',waypoints:[{x:360,y:330}],arrow:'both'};
 edge.appearance={tipStart:'diamond',tipEnd:'chevron',tipSize:160,bendRadius:12,labelInk:'#651172'};
 for(const target of ['screen','export']){
  const {svg}=renderSheet(copy,s.id,{target});
  assert.match(svg,/M 0 0 L -6 -4 L -12 0/);
  assert.match(svg,/M -9 -5 L 0 0 L -9 5/);
  assert.match(svg,/ Q /);
 }
 edge.appearance.tipStart='invalid';
 assert.throws(()=>renderSheet(copy,s.id),/Invalid connector tip/);
});
test('Specialized canvas paint reaches exported SVG',()=>{
 for(const [module,kind] of [['PLAN','planMark'],['FLOW','flowLane'],['TIME','time'],['GEO','geo']]){
  const copy=structuredClone(p),sheet=copy.sheets.find(x=>x.module===module),e=sheet.elements.find(x=>x.kind===kind);
  e.style={...e.style,stroke:'#af2492',fill:'#af2492',opacity:1};
  assert.match(renderSheet(copy,sheet.id,{target:'export'}).svg,/#af2492/,module);
 }
});
import {dragGeometry} from '../src/core/drag.mjs';
import {cardFormat} from '../src/core/object-card.mjs';
test('Spacing matches both internal and trailing intervals without changing the selection',()=>{
 const b=x=>({x,y:10,w:100,h:44});
 const move=(x,fixed,opts={})=>dragGeometry([b(0)],fixed.map(b),{x,y:0},{spacing:true,...opts});
 const mid=move(124,[0,240]);
 assert.equal(mid.delta.x,120);
 assert.deepEqual(mid.guides.find(g=>g.type==='spacing').ranges,[[100,120],[220,240]]);
 assert.equal(move(236,[0,120]).delta.x,240);
 assert.equal(move(236,[0,120],{guides:false}).delta.x,236);
 assert.equal(move(236,[0,120],{zoom:2}).delta.x,236);
 assert.equal(move(236,[0,120],{limit:238}).delta.x,236);
});
test('Batch portrait and dossier formats preserve source records and use the correct SVG renderer',()=>{
 const copy=structuredClone(p),sheet=copy.sheets.find(x=>x.id===s.id),i=sheet.elements.findIndex(e=>e.kind==='shape'),first=sheet.elements[i];
 for(const card of ['minimal.circle','minimal.square','detailed.banner','detailed.minimal','detailed.standard','compact']){
  const record=cardFormat(first,{card});
  record.appearance={stripe:'left',textAlign:'end',inset:12,lineSpacing:1.5};
  sheet.elements[i]=record;
  assert.deepEqual(record.fact,first.fact);
  const {svg}=renderSheet(copy,s.id,{target:'export'});
  assert.ok(svg.includes('data-card-view="'+card.split('.')[0]+'"'));
  if(card==='compact')assert.ok(svg.includes('text-anchor="end"'));
 }
 assert.throws(()=>cardFormat(first,{card:'detailed.banner',w:110}));
});
test('Manual legend colors and escaped title appear in export',()=>{
 const copy=structuredClone(p),sheet=copy.sheets.find(x=>x.id===s.id);
 sheet.legendConfig={mode:'manual',visible:true,pinned:false,position:{x:100,y:10},scope:'sheet',ids:[],dimensions:['color'],rows:[{label:'Group',symbol:'rect',color:'#406080'}],title:'A & B',ink:'#317467',stroke:'#762363',fill:'#f8f8ed'};
 const {svg}=renderSheet(copy,s.id,{target:'export'});
 assert.match(svg,/A &amp; B/);assert.match(svg,/#317467/);
});
test('Fixed boxes remain stable and new rows can be placed below them on portrait paper',()=>{
 const g=structuredClone(graph);
 g.elements[0].layoutPinned=true;g.elements[0].geometry.w=2200;
 const out=arrangeGraph(g,{mode:'grid',ratio:.68});
 assert.deepEqual(out.elements[0],g.elements[0]);
 assert.ok(out.elements.slice(1,24).every(e=>e.geometry.y>=g.elements[0].geometry.h||e.geometry.y+e.geometry.h<=0));
});
test('Custom palettes store only paint, support scoped application and undo',()=>{
 const h=new ProjectHistory(p),node=s.elements.find(e=>e.kind==='shape');
 const custom={ink:'#011122',background:'#ffffff',accent:'#bc1256',width:3.5,radius:45,effect:'shadow'};
 const cmd={sheetId:s.id,themeId:'signature',scope:new Set([node.id]),custom};
 applyDiagramTheme(h,{revision:h.project.revision,...cmd});
 const record=h.project.sheets.find(x=>x.id===s.id);
 const changed=record.elements.find(e=>e.id===node.id);
 assert.equal(changed.style.ink,custom.ink);
 assert.equal(changed.appearance.strokeWidth,3.5);
 assert.equal(changed.appearance.photoRadius,45);
 assert.deepEqual(record.elements.filter(e=>e.id!==node.id),s.elements.filter(e=>e.id!==node.id));
 h.undo();assert.deepEqual(h.project.sheets.find(x=>x.id===s.id),s);
 assert.throws(()=>applyDiagramTheme(h,{...cmd,revision:h.project.revision,custom:{...custom,unknown:1}}));
});
import {rememberDesign,recallDesign} from '../src/core/presentation.mjs';
import {encodeProject,decodeProject} from '../src/core/container.mjs';
import {cropExportSvg} from '../src/core/export-tools.mjs';
test('Named designs survive ATLAS save and preserve current labels and membership',async()=>{
 const copy=structuredClone(p),sheet=copy.sheets.find(x=>x.id===s.id);
 const base=rememberDesign(sheet,'Report');
 const node=base.elements.find(e=>e.kind==='shape');
 const oldX=node.geometry.x;
 node.geometry.x+=112;
 copy.entities.find(f=>f.id===node.fact.id).label='Updated name';
 const newer=rememberDesign(base,'Slides');
 newer.elements.push({...structuredClone(node),id:'new_card'});
 copy.sheets[copy.sheets.indexOf(sheet)]=newer;
 const {project}=await decodeProject(await encodeProject(copy));
 const current=project.sheets.find(x=>x.id===s.id);
 const report=recallDesign(current,0);
 assert.equal(report.elements.find(e=>e.id===node.id).geometry.x,oldX);
 assert.deepEqual(report.elements.at(-1),newer.elements.at(-1));
 assert.equal(recallDesign(report,1).elements.find(e=>e.id===node.id).geometry.x,oldX+112);
 assert.match(renderSheet({...project,sheets:project.sheets.map(x=>x===current?report:x)},s.id,{target:'export'}).svg,/Updated name/);
 assert.throws(()=>rememberDesign(report,'Report'));
});
test('Restoring a design never recreates deleted objects or replaces a photo or summary',()=>{
 const snap=rememberDesign(s,'A');
 const node=snap.elements.find(e=>e.kind==='shape');
 const current={...snap,elements:[{...node,photo:{data:'new',layout:'avatar',fit:'cover'},cardDisplay:{mode:'compact',summary:'new summary'}}]};
 const restored=recallDesign(current,0);
 assert.equal(restored.elements.length,1);
 assert.equal(restored.elements[0].photo.data,'new');
 assert.equal(restored.elements[0].cardDisplay.summary,'new summary');
});
test('Dense layouts score a reproducible sample',()=>{
 const dense={...graph,elements:[...nodes,...Array.from({length:720},(_,i)=>({...edges[i%edges.length],id:'dense'+i}))]};
 const a=arrangeGraph(dense,{mode:'auto'});
 assert.equal(a.sampleSize,360);
 assert.deepEqual(arrangeGraph(dense,{mode:'auto'}),a);
});
test('Print tiles crop SVG and preserve page bounds for both orientations',()=>{
 const rendered=renderSheet(p,s.id,{target:'export'});
 for(const landscape of [true,false]){
  const pages=printTiles(rendered.bounds,{mode:'tile',paper:'A5',landscape,scale:1.8,overlap:5});
  assert.ok(pages.length>1);
  printDocument(pages.map(page=>{
   const svg=cropExportSvg(rendered,page.bounds),b=page.bounds;
   assert.ok(svg.includes('viewBox="'+[b.x,b.y,b.w,b.h].join(' ')+'"'));
   return {...page,svg};
  }));
 }
});

import {connectionRoute,routeClear} from '../src/core/routing.mjs';
import {cardSizer} from '../src/core/render.mjs';
test('50-card layouts wrap in reading order and avoid unrelated cards',()=>{
 const many=Array.from({length:50},(_,i)=>({id:'n'+i,kind:'shape',label:'Картка '+i,layerId:'a',geometry:{x:0,y:0,w:320+(i%3)*10,h:200+(i%4)*10}}));
 const links=many.slice(1).map((e,i)=>({id:'c'+i,kind:'connector',layerId:'a',from:'n'+(i%3?Math.floor(i/3):0),to:e.id,connection:{mode:'straight',waypoints:[],arrow:'both'}}));
 const input={layers:graph.layers,elements:[...many,...links]};
 for(const mode of Object.keys(modes).slice(1)){
  const r=arrangeGraph(input,{mode,ratio:1.4,autoFit:true,resize:cardSizer({entities:[]})});
  const m=new Map(r.elements.slice(0,50).map(e=>[e.id,e.geometry]));
  if(mode==='line'||mode==='column'){
   const axis=mode==='line'?'y':'x',centers=new Set([...m.values()].map(b=>b[axis]+b[axis==='x'?'w':'h']/2));
   assert.ok(centers.size>1&&centers.size<20);
   assert.equal(m.get('n0')[axis]+m.get('n0')[axis==='x'?'w':'h']/2,m.get('n1')[axis]+m.get('n1')[axis==='x'?'w':'h']/2);
  }
  for(const e of r.elements.slice(50)){
   const a=m.get(e.from),b=m.get(e.to),obs=[...m.values()].filter(x=>x!==a&&x!==b);
   const v=connectionRoute(a,'rect',b,'rect',e.connection,obs);
   assert.ok(v.ok&&routeClear(v.points,obs,8),mode+' '+e.id);
   assert.equal(e.connection.arrow,'both');
   assert.ok(e.appearance.fontSize>12&&e.appearance.strokeWidth>2.2);
  }
 }
 assert.ok(input.elements.every(e=>!e.appearance));
});
test('optional sizing uses card content, respects pins and can be undone',()=>{
 const h=new ProjectHistory(p),node=s.elements.find(e=>e.kind==='shape');
 const input={...s,elements:s.elements.map(e=>e!==node?e:{...e,geometry:{...e.geometry,w:260,h:150},cardDisplay:{mode:'detailed',summary:'Дані для перевірки. '.repeat(10),fields:[]}})};
 const plain=arrangeGraph(input,{mode:'tree'});
 assert.equal(plain.elements.find(e=>e.id===node.id).geometry.h,150);
 const r=arrangeGraph(input,{mode:'tree',autoFit:true,resize:cardSizer(p)});
 const changed=r.elements.find(e=>e.id===node.id);
 assert.ok(changed.geometry.h>150);
 h.commit('fit',[{collection:'sheets',action:'replace',record:{...input,elements:r.elements},id:s.id}]);
 const result=renderSheet(h.project,s.id,{target:'export'});
 assert.ok(!result.warnings.includes('Card details overflow: '+node.id));
 h.undo();
 assert.deepEqual(h.project.sheets.find(x=>x.id===s.id).elements,s.elements);
 const locked=structuredClone(graph);
 locked.elements[0].pinned=true;
 locked.elements[1].designLocked=true;
 locked.elements[2].designCustom=true;
 const fit=arrangeGraph(locked,{mode:'line',autoFit:true});
 assert.deepEqual(fit.elements[0],locked.elements[0]);
 assert.ok(!fit.elements[1].appearance&&!fit.elements[2].appearance);
});
