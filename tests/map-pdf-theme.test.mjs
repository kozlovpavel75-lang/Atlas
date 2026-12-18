import test from 'node:test';
import assert from 'node:assert/strict';
import {createProject,makeEntity,entityView} from '../src/core/project.mjs';
import {ProjectHistory} from '../src/core/history.mjs';
import {applyDiagramTheme,DIAGRAM_THEMES} from '../src/core/presentation.mjs';
import {renderSheet} from '../src/core/render.mjs';
import {exportMapSnapshots} from '../src/studio/export-panel.mjs';
import {putComponent} from '../src/core/components.mjs';
import {encodeProject,decodeProject} from '../src/core/container.mjs';
import {OSM_ATTRIBUTION} from '../src/core/osm.mjs';
const data='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jL1sAAAAASUVORK5CYII=';
function map(){return {viewport:{x:0,y:-1000,w:1600,h:1000},coverage:{loaded:1,total:1},tiles:[{data,west:0,east:1,south:0,north:1,attribution:OSM_ATTRIBUTION}]};}
test('PDF collection carries distinct viewed maps for active and inactive sheets and live embeds',()=>{
 const p=createProject('PDF','GEO'),a=p.sheets[0];a.id='a';
 const b=structuredClone(a);b.id='b';b.name='Second map';p.sheets.push(b);
 const host=structuredClone(a);host.id='brief';host.module='INFO';host.page={w:1600,h:900};p.sheets.push(host);
 const h=new ProjectHistory(p);
 putComponent(h,{revision:h.project.revision,sheetId:'brief',layerId:host.layers[0].id,sourceId:'b',mode:'live',label:'Map',geometry:{x:0,y:0,w:1500,h:800}});
 const maps={a:map(),b:map()};maps.b.viewport={x:10,y:-1000,w:1700,h:1000};
 const api={history:()=>h,sheet:()=>h.project.sheets[0],visibleMap:id=>maps[id]};
 for(const format of ['PDF','PDF-вектор','SVG']){
  const geoSnapshots=exportMapSnapshots(api,format,true,false,['a','brief']);
  assert.deepEqual(Object.keys(geoSnapshots).sort(),['a','b']);
  for(const id of ['a','b']){
   assert.deepEqual(renderSheet(h.project,id,{target:'export',geoSnapshots,boundsOnly:true}).bounds,maps[id].viewport);
   const full=renderSheet(h.project,id,{target:'export',geoSnapshots});
   assert.ok(full.svg.includes(data));assert.ok(full.svg.includes(OSM_ATTRIBUTION));
  }
  const embed=renderSheet(h.project,'brief',{target:'export',geoSnapshots});
  assert.deepEqual(embed.warnings,[]);
  const inner=decodeURIComponent(embed.svg.split('data:image/svg+xml;charset=utf-8,')[1].split('"')[0]);
  assert.ok(inner.includes(data));assert.ok(inner.includes(OSM_ATTRIBUTION));
 }
 maps.b={tiles:[],coverage:{loaded:0,total:0}};
 assert.throws(()=>exportMapSnapshots(api,'PDF',true,false,['a','b']),/Second map/);
 assert.deepEqual(exportMapSnapshots(api,'PDF',false,false,['a','b']),{});
});
test('all-sheet theme preserves data, geometry, distinct group colors and typography; undo and file roundtrip',async()=>{
 const p=createProject('Theme','LINK'),s=p.sheets[0],f=makeEntity('One','Особа'),g=makeEntity('Two','Документ');p.entities.push(f,g);
 const a=entityView(f.id,s.layers[0].id,{x:0,y:0,w:330,h:220}),b=entityView(g.id,s.layers[0].id,{x:550,y:0,w:330,h:220});
 a.style={fill:'#123456',ink:'#ffffff',stroke:'#123456',opacity:.7};b.style={fill:'#abcdef',ink:'#000000',stroke:'#abcdef',opacity:1};
 a.appearance={fontSize:27,fontWeight:700,cardText:[{part:'summary',size:23,weight:600,ink:'#ffffff'}]};
 a.cardDisplay={mode:'detailed',fields:[],summary:'Additional'};
 s.elements.push(a,b,{id:'edge',kind:'connector',from:a.id,to:b.id,layerId:s.layers[0].id,resourceIds:[],style:{stroke:'#123456',opacity:.8},appearance:{strokeWidth:3,dash:'dash'}});
 const h=new ProjectHistory(p),original=structuredClone(h.project);
 for(const themeId of Object.keys(DIAGRAM_THEMES)){
  applyDiagramTheme(h,{revision:h.project.revision,sheetId:s.id,themeId});
  const current=h.project.sheets[0];assert.equal(current.diagramTheme,themeId);
  assert.deepEqual(h.project.entities,original.entities);
  assert.deepEqual(current.elements.map(e=>e.geometry),original.sheets[0].elements.map(e=>e.geometry));
  assert.notEqual(current.elements[0].style.fill,current.elements[1].style.fill);
  assert.equal(current.elements[0].appearance.fontSize,27);assert.equal(current.elements[0].appearance.cardText[0].size,23);
  assert.equal(current.elements[2].appearance.dash,'dash');
  assert.equal(current.elements[0].style.opacity,.7);
  assert.ok(!renderSheet(h.project,s.id,{target:'export'}).svg.includes('NaN'));
  const reopened=(await decodeProject(await encodeProject(h.project))).project;
  assert.equal(reopened.sheets[0].diagramTheme,themeId);
  h.undo();assert.deepEqual(h.project.sheets[0],original.sheets[0]);h.redo();h.undo();
 }
 h.commit('Lock',[{action:'replace',collection:'layers',sheetId:s.id,id:s.layers[0].id,record:{...s.layers[0],locked:true}}]);
 assert.throws(()=>applyDiagramTheme(h,{revision:h.project.revision,sheetId:s.id,themeId:'paper'}),/Розблокуйте/);
});
