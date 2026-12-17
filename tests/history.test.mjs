import test from 'node:test';
import assert from 'node:assert/strict';
import { createProject,makeEntity,entityView } from '../src/core/project.mjs';
import { ProjectHistory } from '../src/core/history.mjs';
import { createProjectIndex } from '../src/core/index.mjs';
const fixture=()=>{const p=createProject('Test','LINK'),e=makeEntity('A'),f=makeEntity('B');p.entities.push(e,f);const s=p.sheets[0];s.elements.push(entityView(e.id,s.layers[0].id,{x:1,y:2}));return p;};
const rename=(p,label)=>({action:'replace',collection:'entities',id:p.entities[0].id,record:{...p.entities[0],label}});
test('undo redo preserve order, keep monotonic revisions and journal',()=>{const h=new ProjectHistory(fixture()),p=h.project;h.commit('Rename',[rename(p,'C')]);assert.equal(h.project.entities[0].label,'C');h.undo();assert.deepEqual(h.project.entities,p.entities);h.redo();assert.equal(h.project.entities[0].label,'C');assert.equal(h.project.revision,3);assert.deepEqual(h.journal.map(x=>x.action),['commit','undo','redo']);});
test('atomic multi-operation deletes fact and its view, undo restores both',()=>{const h=new ProjectHistory(fixture()),p=h.project,s=p.sheets[0];h.commit('Delete',[{action:'remove',collection:'entities',id:p.entities[0].id},{action:'remove',collection:'elements',sheetId:s.id,id:s.elements[0].id}]);assert.equal(h.project.entities.length,1);assert.equal(h.project.sheets[0].elements.length,0);h.undo();assert.deepEqual(h.project.entities,p.entities);assert.deepEqual(h.project.sheets,p.sheets);h.redo();assert.equal(h.project.entities.length,1);});
test('invalid transaction and no-op leave history unchanged',()=>{const h=new ProjectHistory(fixture()),p=h.project;assert.throws(()=>h.commit('Bad',[{action:'remove',collection:'entities',id:p.entities[0].id}]),/Missing fact/);assert.equal(h.project,p);assert.equal(h.canUndo,false);assert.equal(h.commit('No change',[rename(p,'A')]),false);assert.equal(h.journal.length,0);});
test('new edit after undo invalidates redo and does not mutate snapshots',()=>{const h=new ProjectHistory(fixture()),p=h.project;h.commit('First',[rename(p,'C')]);h.undo();h.commit('Second',[rename(h.project,'D')]);assert.equal(h.canRedo,false);assert.equal(p.entities[0].label,'A');assert.equal(h.project.sheets,p.sheets);assert.throws(()=>{h.project.entities[0].label='bad';},TypeError);});
test('history retention count and byte budget',()=>{const h=new ProjectHistory(fixture(),{limit:2});for(const label of ['B1','B2','B3'])h.commit(label,[rename(h.project,label)]);assert.equal(h.journal.length,2);assert.equal(h.undo(),true);assert.equal(h.undo(),true);assert.equal(h.undo(),false);assert.equal(h.project.entities[0].label,'B1');const tiny=new ProjectHistory(fixture(),{bytes:1});tiny.commit('Edit',[rename(tiny.project,'X')]);assert.equal(tiny.canUndo,false);assert.equal(tiny.historyBytes,0);});
test('insertion at explicit position and stable IDs',()=>{const h=new ProjectHistory(fixture()),e=makeEntity('Inserted');h.commit('Insert',[{action:'insert',collection:'entities',record:e,at:1}]);assert.equal(h.project.entities[1].id,e.id);h.undo();assert.equal(h.project.entities.length,2);h.redo();assert.equal(h.project.entities[1].id,e.id);assert.throws(()=>h.commit('Bad ID',[{action:'replace',collection:'entities',id:e.id,record:makeEntity('X')}]),/immutable/);});
test('index resolves facts, incident relationships, participants and views',()=>{const p=fixture(),[a,b]=p.entities;p.relations.push({id:'r',label:'R',from:a.id,to:b.id,sourceIds:[],resourceIds:[]});p.events.push({id:'ev',label:'E',date:{kind:'unknown'},participantIds:[a.id],sourceIds:[],resourceIds:[]});const h=new ProjectHistory(p),idx=createProjectIndex(h.project),s=h.project.sheets[0];assert.equal(idx.entity(a.id).label,'A');assert.equal(idx.incident(a.id)[0].id,'r');assert.equal(idx.incident(b.id)[0].id,'r');assert.equal(idx.eventsFor(a.id)[0].id,'ev');assert.deepEqual(idx.viewsFor('entity',a.id),[{sheetId:s.id,elementId:s.elements[0].id}]);assert.equal(idx.element(s.id,s.elements[0].id),s.elements[0]);idx.incident(a.id).pop();assert.equal(idx.incident(a.id).length,1);h.commit('Rename',[rename(h.project,'Changed')]);assert.equal(idx.entity(a.id).label,'A');assert.equal(createProjectIndex(h.project).entity(a.id).label,'Changed');});


function stress(n){
 const p=createProject('History stress','LINK'),s=p.sheets[0],layerId=s.layers[0].id;
 for(let i=0;i<n;i++){
  s.elements.push({id:'n'+i,kind:'shape',layerId,label:'Node '+i,geometry:{x:i%100*180,y:Math.floor(i/100)*100,w:120,h:64},resourceIds:[]});
  if(i)s.elements.push({id:'edge'+i,kind:'connector',layerId,from:'n'+(i-1),to:'n'+i,resourceIds:[]});
 }
 return p;
}
test('10,000-node bulk move saves, reopens and supports undo/redo without replay budget error',async()=>{
 const {encodeProject,decodeProject}=await import('../src/core/container.mjs');
 const h=new ProjectHistory(stress(10000)),before=h.project,s=before.sheets[0];
 const ops=s.elements.filter(e=>e.kind==='shape').map(e=>({action:'replace',collection:'elements',sheetId:s.id,id:e.id,record:{...e,geometry:{...e.geometry,x:e.geometry.x+20}}}));
 h.commit('Bulk move',ops);
 const bytes=await encodeProject(h.project,{history:h.snapshot()}),decoded=await decodeProject(bytes),restored=ProjectHistory.restore(decoded.project,decoded.history);
 assert.deepEqual(restored.project.sheets,h.project.sheets);
 assert.ok(restored.undo());assert.deepEqual(restored.project.sheets,before.sheets);
 assert.ok(restored.redo());assert.deepEqual(restored.project.sheets,h.project.sheets);
});
test('bulk deletion of nodes and edges restores exact interleaved ordering and persists history',()=>{
 const h=new ProjectHistory(stress(3000)),before=h.project,s=before.sheets[0];
 const ids=s.elements.filter(e=>e.kind==='connector'||Number(e.id.slice(1))%2===0).map(e=>e.id);
 h.commit('Delete bulk',ids.map(id=>({action:'remove',collection:'elements',sheetId:s.id,id})));
 assert.equal(h.project.sheets[0].elements.length,1500);
 const restored=ProjectHistory.restore(h.project,h.snapshot());restored.undo();assert.deepEqual(restored.project.sheets,before.sheets);
 restored.redo();assert.deepEqual(restored.project.sheets,h.project.sheets);
});
test('ordered multi-insert/remove runs match ordinary array semantics, including mixed collection operations',()=>{
 const h=new ProjectHistory(fixture()),before=h.project,expected=structuredClone(before.entities),ops=[];
 let seed=37;const rand=n=>(seed=(seed*48271)%2147483647)%n;
 for(let round=0;round<8;round++){
  for(let i=0;i<30;i++){const at=rand(expected.length+1),record=makeEntity('Inserted '+round+'-'+i);expected.splice(at,0,record);ops.push({action:'insert',collection:'entities',at,record});}
  for(let i=0;i<15;i++){const at=1+rand(expected.length-1),[record]=expected.splice(at,1);if(before.entities.some(e=>e.id===record.id)){expected.splice(at,0,record);continue;}ops.push({action:'remove',collection:'entities',id:record.id});}
  const record={...expected.at(-1),label:'Replaced '+round};expected[expected.length-1]=record;ops.push({action:'replace',collection:'entities',id:record.id,record});
 }
 h.commit('Mixed runs',ops);assert.deepEqual(h.project.entities,expected);
 const after=h.project;h.undo();assert.deepEqual(h.project.entities,before.entities);h.redo();assert.deepEqual(h.project.entities,after.entities);
 const snapshot=h.project;
 assert.throws(()=>h.commit('Invalid late edit',[{action:'remove',collection:'entities',id:expected.at(-1).id},{action:'remove',collection:'entities',id:'absent'}]),/Unknown record/);
 assert.equal(h.project,snapshot);
});
