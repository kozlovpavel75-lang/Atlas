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
