import test from 'node:test';
import assert from 'node:assert/strict';
import {createProject} from '../src/core/project.mjs';
import {ProjectHistory} from '../src/core/history.mjs';
import {executeCommand} from '../src/core/commands.mjs';
import {addNeighbour} from '../src/core/quick-link.mjs';
import {measurement} from '../src/studio/selection-panel.mjs';

function setup(){
  const h=new ProjectHistory(createProject('LINK','LINK')),s=h.project.sheets[0];
  const ids={sheetId:s.id,layerId:s.layers[0].id};
  const {createdId:from}=executeCommand(h,{...ids,revision:0,type:'shape',label:'А',shape:'round',newEntity:true,detailed:true,geometry:{x:0,y:0,w:310,h:176}});
  return {h,req:{...ids,from,revision:1,category:'Особа',name:'Б',label:'знає'}};
}
test('a neighbour and typed edge undo and redo together after restore',()=>{
  const {h,req}=setup();
  const to=addNeighbour(h,req),loaded=ProjectHistory.restore(h.project,h.snapshot());
  assert.equal(loaded.project.sheets[0].elements[2].to,to);
  assert.equal(loaded.project.relations[0].confidence,'unverified');
  loaded.undo();
  assert.equal(loaded.project.sheets[0].elements.length,1);
  assert.equal(loaded.project.entities.length,1);
  assert.equal(loaded.project.relations.length,0);
  loaded.redo();
  assert.equal(loaded.project.entities.length,2);
  assert.equal(loaded.project.relations.length,1);
});
test('no partial cards on bad data, stale revision or locked layer',()=>{
  const {h,req}=setup();
  for(const patch of [{name:' '},{revision:0},{category:'bad'},{label:''},{confidenceScore:3}]){
    assert.throws(()=>addNeighbour(h,{...req,...patch}));
    assert.equal(h.project.revision,1);
  }
  h.commit('lock',[{action:'replace',collection:'layers',sheetId:req.sheetId,id:req.layerId,record:{...h.project.sheets[0].layers[0],locked:true}}]);
  assert.throws(()=>addNeighbour(h,{...req,revision:2}));
  assert.equal(h.project.entities.length,1);
});
test('neighbours avoid previously placed cards',()=>{
  const {h,req}=setup();
  for(let i=0;i<8;i++)addNeighbour(h,{...req,revision:h.project.revision});
  const nodes=h.project.sheets[0].elements.filter(e=>e.kind==='shape');
  assert.equal(new Set(nodes.map(e=>e.geometry.x+','+e.geometry.y)).size,9);
});
test('measurements respect scale, geographic coordinates and units',()=>{
  const room={kind:'planMark',mark:'room',points:[[0,0],[30,0],[30,40],[0,40]]};
  assert.equal(measurement(room,{}),'Масштаб не задано');
  assert.equal(measurement(room,{planScale:.1}),'12.00 м² · Периметр 14.0 м');
  assert.match(measurement({kind:'geo',geometry:{type:'LineString',coordinates:[[0,0],[0,1]]}}),/111\.\d+ км/);
});
