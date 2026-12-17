import test from 'node:test';
import assert from 'node:assert/strict';
import {createProject,makeEntity,entityView,validateProject} from '../src/core/project.mjs';
import {ProjectSession} from '../src/core/session.mjs';
import {executeGroupCommand} from '../src/core/groups.mjs';
import {encodeProject,decodeProject} from '../src/core/container.mjs';
import {capturePaint,builtinStyles,validateStyle,validateStyleLibrary,executePresentationCommand,legendRows,containerBounds} from '../src/core/presentation.mjs';
const fixture=()=>{const p=createProject('P','LINK'),s=p.sheets[0],f=makeEntity('Name','Organisation');p.entities.push(f);s.elements.push(entityView(f.id,s.layers[0].id,{x:0,y:0,w:50,h:30}),entityView(f.id,s.layers[0].id,{x:100,y:0,w:50,h:30}));const session=new ProjectSession(p);const run=(type,fields)=>executePresentationCommand(session,{type,sheetId:s.id,revision:session.project.revision,...fields});const group=(type,fields)=>executeGroupCommand(session,{type,sheetId:s.id,revision:session.project.revision,...fields});return {session,s,run,group,ids:s.elements.map(e=>e.id)};};
const legend={mode:'auto',scope:'sheet',ids:[],dimensions:['category','confidence','symbol','color'],rows:[],position:{x:20,y:30},visible:true,pinned:false};
const decoration={fill:'#eeeeee',stroke:'#334455',opacity:.4,padding:10,headerHeight:20,radius:8};
test('built-in styles include the Studio presets, are valid and return independent copies',()=>{const styles=builtinStyles();styles.forEach(validateStyle);const ids=styles.map(s=>s.id);assert.equal(new Set(ids).size,styles.length);for(const name of ['paper','steel','brass','ink','jade'])assert.ok(ids.includes('studio-'+name));styles[0].style.fill='bad';assert.notEqual(builtinStyles()[0].style.fill,'bad');assert.throws(()=>validateStyleLibrary([builtinStyles()[0]]),/Duplicate/);});
test('selective style, custom preset, undo and persistence preserve facts',async()=>{const {session,run,ids}=fixture(),facts=session.project.entities;const preset={...builtinStyles()[0],id:'custom',name:'Custom'};run('saveStyle',{preset});run('applyStyle',{styleId:'custom',ids:[ids[0]]});assert.equal(session.project.entities,facts);assert.equal(session.project.sheets[0].elements[1].appearance,undefined);assert.deepEqual(session.project.sheets[0].elements[0].style,preset.style);session.undo();assert.equal(session.project.sheets[0].elements[0].appearance,undefined);session.redo();assert.deepEqual((await decodeProject(await encodeProject(session.project))).project,session.project);});
test('automatic legend counts only shown views and respects selection',()=>{const {session,run,ids,group}=fixture();run('legend',{legend});let s=session.project.sheets[0];assert.equal(legendRows(session.project,s).find(r=>r.dimension==='category').count,2);run('legend',{legend:{...legend,scope:'selection',ids:[ids[0]]}});s=session.project.sheets[0];assert.equal(legendRows(session.project,s).find(r=>r.dimension==='category').count,1);const id=group('group',{ids,label:'Group'}).createdId;group('collapseGroup',{groupId:id,collapsed:true});assert.deepEqual(legendRows(session.project,session.project.sheets[0]),[]);});
test('manual legend persists and visibility is respected',async()=>{const {session,run}=fixture(),rows=[{label:'Example',color:'#123456',symbol:'diamond'}];run('legend',{legend:{...legend,mode:'manual',rows}});const {project}=await decodeProject(await encodeProject(session.project));assert.deepEqual(legendRows(project,project.sheets[0]),rows);assert.deepEqual(legendRows(project,project.sheets[0],{...legend,visible:false}),[]);});
test('container follows group geometry, is undoable and keeps facts',()=>{const {session,run,ids,group}=fixture(),id=group('group',{ids,label:'Group'}).createdId;run('container',{groupId:id,container:decoration});assert.deepEqual(containerBounds(session.project.sheets[0],id),{x:-10,y:-30,w:170,h:70});group('moveGroup',{groupId:id,dx:40,dy:20});assert.equal(containerBounds(session.project.sheets[0],id).x,30);run('container',{groupId:id,container:null});assert.throws(()=>containerBounds(session.project.sheets[0],id),/Missing/);session.undo();assert.equal(containerBounds(session.project.sheets[0],id).x,30);assert.equal(session.project.entities.length,1);});
test('invalid settings and locked style operations are rejected',()=>{const {session,run,ids,s}=fixture();assert.throws(()=>run('legend',{legend:{...legend,position:{x:Infinity,y:0}}}),/number/);assert.throws(()=>run('saveStyle',{preset:{...builtinStyles()[0],id:'bad',style:{fill:'url(x)'}}}),/color/);const bad=structuredClone(session.project);bad.sheets[0].elements[0].container=decoration;assert.throws(()=>validateProject(bad),/requires a group/);session.commit('Lock',[{action:'replace',collection:'layers',sheetId:s.id,id:s.layers[0].id,record:{...s.layers[0],locked:true}}]);const before=session.project;assert.throws(()=>run('applyStyle',{styleId:'mono',ids}),/not editable/);assert.equal(session.project,before);});


test('copying paint transfers only appearance across sheets, and is undoable',()=>{
 const {session,run,ids}=fixture();
 run('applyStyle',{styleId:'technology',ids:[ids[0]]});
 const source=session.project.sheets[0].elements[0],paint=capturePaint(source);
 assert.deepEqual(Object.keys(paint).sort(),['appearance','kind','style']);
 const before=session.project.sheets[0].elements[1];
 run('pastePaint',{paint,ids:[ids[1]]});
 const after=session.project.sheets[0].elements[1];
 assert.deepEqual(after,{...before,style:paint.style,appearance:paint.appearance});
 assert.notEqual(after.style,paint.style);session.undo();assert.deepEqual(session.project.sheets[0].elements[1],before);
 const other=createProject('Other','FLOW').sheets[0];other.elements.push({...structuredClone(before),layerId:other.layers[0].id});
 session.commit('Another sheet',[{action:'insert',collection:'sheets',record:other}]);
 executePresentationCommand(session,{type:'pastePaint',sheetId:other.id,revision:session.project.revision,paint,ids:[before.id]});
 assert.deepEqual(session.project.sheets[1].elements[0].style,paint.style);
});
test('connector paint preserves endpoints and manually routed path; mixed selection rejects atomically',()=>{
 const {session,s,ids,run}=fixture();
 const base={kind:'connector',layerId:s.layers[0].id,from:ids[0],to:ids[1],resourceIds:[],connection:{mode:'manual',waypoints:[{x:70,y:100}],arrow:'both'}};
 const one={...base,id:'one',label:'A',style:{stroke:'#123456',opacity:.7},appearance:{strokeWidth:5,dash:'dot'}};
 const two={...base,id:'two',label:'B'};
 session.commit('Edges',[one,two].map(record=>({action:'insert',collection:'elements',sheetId:s.id,record})));
 const paint=capturePaint(one);const before=session.project;
 assert.throws(()=>run('pastePaint',{paint,ids:['two',ids[0]]}),/same element kind/);assert.equal(session.project,before);
 run('pastePaint',{paint,ids:['two']});
 assert.deepEqual(session.project.sheets[0].elements.find(e=>e.id==='two'),{...two,style:paint.style,appearance:paint.appearance});
});
test('removing custom preset does not alter styled objects; undo restores library',()=>{
 const {session,run,ids}=fixture();const preset={...builtinStyles()[0],id:'own',name:'Own'};
 run('saveStyle',{preset});run('applyStyle',{styleId:'own',ids});
 const elements=structuredClone(session.project.sheets[0].elements);
 run('deleteStyle',{styleId:'own'});assert.deepEqual(session.project.sheets[0].styles,[]);
 assert.deepEqual(session.project.sheets[0].elements,elements);
 session.undo();assert.deepEqual(session.project.sheets[0].styles,[preset]);
 assert.throws(()=>run('deleteStyle',{styleId:'mono'}),/Unknown custom/);
});
