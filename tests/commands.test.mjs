import test from 'node:test';
import assert from 'node:assert/strict';
import {createProject,resolvedLabel} from '../src/core/project.mjs';
import {ProjectSession} from '../src/core/session.mjs';
import {executeCommand} from '../src/core/commands.mjs';
const setup=()=>{const s=new ProjectSession(createProject('P','LINK'));return {s,run:(type,fields={})=>executeCommand(s,{type,revision:s.project.revision,...fields})};};
const geometry={x:10,y:20,w:100,h:50};
const shape=(s,run,extra={})=>{const sh=s.project.sheets[0];return run('shape',{sheetId:sh.id,layerId:sh.layers[0].id,shape:'rect',geometry,...extra}).createdId;};
test('shared cards update across modules; independent copy and styling undo',()=>{const {s,run}=setup();const entityId=run('entity',{label:'Alpha'}).createdId;const a=shape(s,run,{entityId});run('sheet',{module:'INFO',name:'Report'});const sh=s.project.sheets[1];const b=run('shape',{sheetId:sh.id,layerId:sh.layers[0].id,geometry,shape:'ellipse',entityId,style:{fill:'#ff0000'}}).createdId;run('renameEntity',{entityId,label:'Beta'});assert.equal(resolvedLabel(s.project,s.project.sheets[1].elements[0]),'Beta');run('detach',{sheetId:sh.id,elementId:b});run('renameEntity',{entityId,label:'Gamma'});assert.equal(resolvedLabel(s.project,s.project.sheets[0].elements[0]),'Gamma');assert.equal(resolvedLabel(s.project,s.project.sheets[1].elements[0]),'Beta');assert.equal(s.project.sheets[1].elements[0].style.fill,'#ff0000');const prior=s.project.sheets[0].elements[0].style.fill;run('style',{sheetId:s.project.sheets[0].id,ids:[a],style:{fill:'#abcdef'}});assert.equal(s.project.sheets[0].elements[0].style.fill,'#abcdef');s.undo();assert.equal(s.project.sheets[0].elements[0].style.fill,prior);});
test('decorative connection and removal never manufacture or delete facts',()=>{const {s,run}=setup(),entityId=run('entity',{label:'A'}).createdId,a=shape(s,run,{entityId}),b=shape(s,run,{label:'B'}),sh=s.project.sheets[0];run('connect',{sheetId:sh.id,layerId:sh.layers[0].id,from:a,to:b});assert.equal(s.project.relations.length,0);run('deleteViews',{sheetId:sh.id,ids:[a]});assert.equal(s.project.entities.length,1);assert.equal(s.project.sheets[0].elements.length,1);s.undo();assert.equal(s.project.sheets[0].elements.length,3);});
test('multi-selection move is one undoable operation',()=>{const {s,run}=setup(),a=shape(s,run,{label:'A'}),b=shape(s,run,{label:'B'}),sh=s.project.sheets[0];run('move',{sheetId:sh.id,ids:[a,b],dx:25,dy:-5});assert.deepEqual(s.project.sheets[0].elements.map(e=>[e.geometry.x,e.geometry.y]),[[35,15],[35,15]]);s.undo();assert.deepEqual(s.project.sheets[0].elements.map(e=>e.geometry),[geometry,geometry]);});
test('stale revision, invalid colors, unknown fields and locked layers rejected atomically',()=>{const {s,run}=setup(),a=shape(s,run,{label:'A'}),sh=s.project.sheets[0];assert.throws(()=>run('style',{sheetId:sh.id,ids:[a],style:{fill:'url(https://example.com)'}}),/Invalid color/);assert.throws(()=>run('entity',{label:'B',path:'x'}),/Unknown command/);assert.throws(()=>executeCommand(s,{type:'entity',revision:0,label:'B'}),/Stale/);s.commit('Lock',[{action:'replace',collection:'layers',sheetId:sh.id,id:sh.layers[0].id,record:{...sh.layers[0],locked:true}}]);const before=s.project;assert.throws(()=>run('deleteViews',{sheetId:sh.id,ids:[a]}),/not editable/);assert.equal(s.project,before);});


test('a structure block with one subordinate is atomic and the resize is undoable',()=>{
  const s=new ProjectSession(createProject('Hierarchy','STRUCTURE'));
  const sheetId=s.project.sheets[0].id,layerId=s.project.sheets[0].layers[0].id;
  const run=(type,fields)=>executeCommand(s,{type,revision:s.project.revision,sheetId,...fields});
  const options={shape:'rect',geometry,layerId,newEntity:true};
  const parentId=run('shape',{...options,label:'Parent'}).createdId;
  const childId=run('shape',{...options,label:'Child',parentId,geometry:{...geometry,y:140}}).createdId;
  const child=()=>s.project.sheets[0].elements.find(e=>e.id===childId);
  assert.equal(s.project.relations[0].type,'structure:direct');
  assert.equal(s.project.relations[0].to,child().fact.id);
  s.undo();
  assert.equal(s.project.relations.length,0);
  assert.equal(s.project.entities.length,1);
  assert.equal(s.project.sheets[0].elements.length,1);
  s.redo();
  run('resize',{elementId:childId,w:180,h:66});
  assert.equal(child().geometry.w,180);
  s.undo();
  assert.equal(child().geometry.w,100);
  const copy=run('duplicate',{elementId:childId,dx:24,dy:24}).createdId;
  assert.notEqual(copy,childId);
  assert.deepEqual(s.project.sheets[0].elements.find(e=>e.id===copy).fact,child().fact);
  assert.equal(s.project.relations.length,1);
});

test('specialized object category and process role are created atomically',()=>{const {s,run}=setup(),id=shape(s,run,{label:'Person',newEntity:true,category:'Особа',shape:'person'});assert.equal(s.project.entities[0].category,'Особа');assert.equal(s.project.sheets[0].elements.find(e=>e.id===id).shape,'person');const sheetId=run('sheet',{module:'FLOW',name:'Process'}).createdId,layerId=s.project.sheets.find(s=>s.id===sheetId).layers[0].id;run('shape',{sheetId,layerId,shape:'diamond',label:'Choice',geometry,processRole:'decision'});assert.equal(s.project.sheets.find(s=>s.id===sheetId).elements[0].process.role,'decision');});

test('visual frames resize directly and can undo',()=>{const {s,run}=setup(),sheetId=run('sheet',{module:'INFO',name:'Charts'}).createdId,layerId=s.project.sheets.find(s=>s.id===sheetId).layers[0].id;const id='visual1';s.commit('Visual',[{action:'insert',collection:'elements',sheetId,record:{id,kind:'visual',layerId,label:'Test',geometry:{x:0,y:0,w:400,h:280},visual:{type:'bar',color:'#123456',fill:'#abcdef',unit:'',rows:[{label:'A',value:1}]},resourceIds:[]}}]);run('resize',{sheetId,elementId:id,w:550,h:320});assert.equal(s.project.sheets.find(s=>s.id===sheetId).elements[0].geometry.w,550);s.undo();assert.equal(s.project.sheets.find(s=>s.id===sheetId).elements[0].geometry.w,400);});
