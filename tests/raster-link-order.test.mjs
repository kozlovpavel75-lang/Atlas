import test from 'node:test';
import assert from 'node:assert/strict';
import {rasterMapSnapshot} from '../src/studio/export-panel.mjs';
import {createProject,makeEntity,entityView} from '../src/core/project.mjs';
import {OSM_ATTRIBUTION} from '../src/core/osm.mjs';
import {renderSheet} from '../src/core/render.mjs';
test('PNG and JPG preserve visible map bounds, loaded tile and attribution',()=>{
 const p=createProject('Map','GEO'),s=p.sheets[0];
 const data='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jL1sAAAAASUVORK5CYII=';
 const map={viewport:{x:0,y:-1000,w:1600,h:1000},coverage:{loaded:1,total:1},tiles:[{data,west:0,east:1,south:0,north:1,attribution:OSM_ATTRIBUTION}]};
 const api={sheet:()=>s,visibleMap:()=>map};
 for(const format of ['PNG','JPG','SVG','PDF','PDF-вектор']){
  const geoSnapshot=rasterMapSnapshot(api,format,true);
  const r=renderSheet(p,s.id,{target:'export',geoSnapshot});
  assert.deepEqual(r.bounds,map.viewport);
  assert.ok(r.svg.includes('data:image/png;base64,'));
  assert.ok(r.svg.includes(OSM_ATTRIBUTION));
 }
 assert.equal(rasterMapSnapshot(api,'PNG',false),undefined);
 assert.equal(rasterMapSnapshot(api,'GraphML',true),undefined);
 map.coverage.loaded=0;
 assert.throws(()=>rasterMapSnapshot(api,'PNG',true),/OSM/);
 assert.deepEqual(rasterMapSnapshot(api,'PNG',true,true).viewport,map.viewport);
 assert.equal(rasterMapSnapshot({sheet:()=>s},'PNG',true),undefined);
});
test('LINK upper layer connections stay behind names and standalone roles',()=>{
 const p=createProject('P','LINK'),s=p.sheets[0],l=s.layers[0].id;
 s.layers.push({...s.layers[0],id:'edges'});
 const [a,b]=['Olena','Mark'].map(n=>makeEntity(n));p.entities.push(a,b);
 const v=entityView(a.id,l,{x:0,y:0,w:180,h:110}),w=entityView(b.id,l,{x:500,y:0,w:180,h:110});
 s.elements.push(v,w,{kind:'shape',id:'role',label:'Director',shape:'text',geometry:{x:230,y:35,w:145,h:45},layerId:l,resourceIds:[]},
 {kind:'connector',layerId:'edges',id:'edge',from:v.id,to:w.id,style:{stroke:'#ad37cf',opacity:1},resourceIds:[]});
 for(const target of ['screen','export']){
  const {svg}=renderSheet(p,s.id,{target});
  const edge=svg.indexOf('#ad37cf');assert.ok(edge>=0);
  for(const name of ['Olena','Director','Mark'])assert.ok(svg.indexOf('>'+name+'</text>')>edge);
 }
});
import {ProjectHistory} from '../src/core/history.mjs';
import {encodeProject,decodeProject} from '../src/core/container.mjs';
import {validateAppearance} from '../src/core/appearance.mjs';
test('per-field styles survive save, undo, redo and render independently',async()=>{
 const p=createProject('Style','LINK'),s=p.sheets[0],f=makeEntity('ALTIS','Судно');
 f.cardFields=[{name:'Port',value:'Cagliari'},{name:'Route',value:'L4'}];
 p.entities.push(f);
 const e=entityView(f.id,s.layers[0].id,{x:0,y:0,w:500,h:360});
 e.cardDisplay={mode:'detailed',layout:'standard',fields:['Port','Route'],summary:'Summary'};
 s.elements.push(e);
 const history=new ProjectHistory(p);
 const cardText=['category','field:Port','field:Route','summary','badge','sources'].map((part,i)=>({part,size:14+i,weight:700,ink:'#ac402'+i}));
 const appearance={fontSize:40,cardText};
 assert.throws(()=>validateAppearance({cardText:[...cardText,cardText[0]]}));
 assert.throws(()=>validateAppearance({cardText:[{...cardText[0],ink:'url(x)'}]}));
 history.commit('Typography',[{action:'replace',collection:'elements',sheetId:s.id,id:e.id,record:{...e,appearance}}]);
 history.undo();assert.equal(history.project.sheets[0].elements[0].appearance?.cardText,undefined);
 history.redo();
 const {project}=await decodeProject(await encodeProject(history.project));
 assert.deepEqual(project.sheets[0].elements[0].appearance,appearance);
 for(const target of ['screen','export']){
  const {svg,warnings}=renderSheet(project,s.id,{target});
  assert.deepEqual(warnings,[]);
  for(const [i,label] of ['Судно','Port: Cagliari','Route: L4','Summary'].entries()){
   const tag=svg.split('<text ').find(x=>x.startsWith('x=')&&x.includes('>'+label+'</text>'));
   assert.ok(tag?.includes('fill="#ac402'+i+'"'),label);
  }
  assert.ok(svg.includes('font-size="40"'));
 }
});
