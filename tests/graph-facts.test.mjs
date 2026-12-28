import test from 'node:test';
import assert from 'node:assert/strict';
import {planEntityMerge,filterGraph,buildGraph} from '../src/core/graph-intelligence.mjs';
import {createProject,makeEntity,entityView} from '../src/core/project.mjs';
import {ProjectHistory} from '../src/core/history.mjs';
function fixture(){
 const p=createProject('Test','LINK'),s=p.sheets[0];
 const [a,b,c]=p.entities=['A','B','C'].map(l=>makeEntity(l));
 a.cardFields=[{name:'Місто',value:'Київ'}];b.cardFields=[{name:'Код',value:'123'}];
 p.sources.push({id:'s',title:'source'});b.sourceIds=['s'];
 p.relations.push({id:'r',from:b.id,to:c.id,label:'test',sourceIds:[],resourceIds:[]});
 p.events.push({id:'e',label:'event',date:{kind:'unknown'},participantIds:[a.id,b.id],sourceIds:[],resourceIds:[]});
 s.elements=p.entities.map((f,i)=>entityView(f.id,s.layers[0].id,{x:i*200,y:0,w:100,h:60}));
 return {p,a,b,c,s};
}
test('merge redirects facts, combines fields and sources, preserves all views and supports undo',()=>{
 const {p,a,b,s}=fixture(),h=new ProjectHistory(p);
 const plan=planEntityMerge(p,a.id,b.id);
 assert.deepEqual([plan.links,plan.events,plan.views],[1,1,1]);
 h.commit('merge',plan.ops);
 assert.equal(h.project.relations[0].from,a.id);assert.deepEqual(h.project.events[0].participantIds,[a.id]);
 assert.equal(h.project.sheets[0].elements[1].fact.id,a.id);assert.equal(h.project.entities[0].cardFields.length,2);
 assert.deepEqual(h.project.entities[0].sourceIds,['s']);assert.equal(s.elements.length,3);
 h.undo();for(const k of ['entities','relations','events','sheets'])assert.deepEqual(h.project[k],p[k]);
 h.redo();assert.equal(h.project.entities.length,2);
});
test('refuse conflicts, locked records and new self-relations',()=>{
 const {p,a,b,s}=fixture();const merge=()=>planEntityMerge(p,a.id,b.id);
 b.cardFields.push({name:'місто',value:'Львів'});assert.throws(merge,/значення/);
 b.cardFields.pop();s.layers[0].locked=true;assert.throws(merge,/Заблокований/);
 s.layers[0].locked=false;p.relations[0].to=a.id;assert.throws(merge,/прямий/);
});
test('combined field and relation filters exclude undated and disputed links',()=>{
 const {s}=fixture();const [a,b,c]=s.elements;
 for(const [i,n] of [a,b,c].entries())n.fields=[{name:'Місто',value:i===2?'Одеса':'Київ'}];
 for(const [i,x] of [{validFrom:'2020-01-01',validTo:'2021-01-01'},{},{validFrom:'2020-01-01',confidence:'disputed'}].entries())
 s.elements.push({id:'r'+i,kind:'connector',layerId:a.layerId,from:a.id,to:b.id,confidence:'confirmed',...x});
 const graph=buildGraph(s),opt={asOf:'2021-01-01',confidence:'confirmed',field:'місто',value:'КИЇ',nodeInfo:e=>e,edgeInfo:e=>e};
 assert.deepEqual([...filterGraph(graph,opt).edges],['r0']);
 assert.equal(filterGraph(graph,{...opt,asOf:'2021-01-02'}).nodes.size,0);
 assert.equal(filterGraph(graph,{...opt,value:'Одеса'}).nodes.size,0);
});
