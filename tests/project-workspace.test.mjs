import test from 'node:test';
import assert from 'node:assert/strict';
import {createProject,makeEntity,entityView,validateProject} from '../src/core/project.mjs';
import {ProjectHistory} from '../src/core/history.mjs';
import {executeSheetOperation,executeLayerOperation,sheetDependencies} from '../src/core/project-workspace.mjs';
import {encodeProject,decodeProject} from '../src/core/container.mjs';
const layer=(id,name=id)=>({id,name,visible:true,locked:false,opacity:1});
const shape=(id,layerId,parentGroupId)=>({id,kind:'shape',shape:'rect',layerId,label:id,geometry:{x:0,y:0,w:100,h:80},resourceIds:[],...(parentGroupId?{parentGroupId}:{})});
const group=(id,layerId)=>({id,kind:'group',label:'Group',layerId,resourceIds:[],collapsed:false});
const connector=(id,layerId,from,to)=>({id,kind:'connector',layerId,from,to,label:'',resourceIds:[]});
function fixture(){
 const p=createProject('Project','FLOW'),s=p.sheets[0];s.id='one';s.name='First';s.layers=[layer('l1'),layer('l2')];
 p.entities=[makeEntity('Shared')];const a={...entityView(p.entities[0].id,'l1',{x:0,y:0,w:100,h:80}),id:'a',parentGroupId:'g'};
 s.elements=[group('g','l1'),a,shape('b','l1','g'),shape('c','l2'),connector('ab','l1','a','b'),connector('ac','l1','a','c')];
 p.sheets.push({id:'two',name:'Second',module:'FLOW',layers:[layer('other')],elements:[]});
 return new ProjectHistory(p);
}
const sheetOp=(h,type,extra={})=>executeSheetOperation(h,{revision:h.project.revision,sheetId:'one',type,...extra});
const layerOp=(h,type,extra={})=>executeLayerOperation(h,{revision:h.project.revision,sheetId:'one',layerId:'l1',type,...extra});
test('sheet copy remaps all element, parent, layer and edge IDs but shares facts',()=>{
 const h=fixture(),original=h.project.sheets[0],result=sheetOp(h,'duplicate'),copy=h.project.sheets[1];
 assert.equal(copy.id,result.activeId);assert.ok(copy.name.includes('копія'));assert.notEqual(copy.layers[0].id,original.layers[0].id);
 const [g,a,b,c,ab,ac]=copy.elements;assert.equal(a.fact.id,original.elements[1].fact.id);assert.equal(a.parentGroupId,g.id);assert.equal(b.parentGroupId,g.id);assert.deepEqual([ab.from,ab.to,ac.from,ac.to],[a.id,b.id,a.id,c.id]);assert.ok(copy.elements.every(e=>!original.elements.some(old=>old.id===e.id)));
 h.undo();assert.equal(h.project.sheets.length,2);h.redo();assert.deepEqual(h.project.sheets[1],copy);
});
test('sheet rename/reorder use one reversible transaction and stale requests fail',()=>{
 const h=fixture();sheetOp(h,'rename',{name:'  New name  '});assert.equal(h.project.sheets[0].name,'New name');sheetOp(h,'move',{step:1});assert.deepEqual(h.project.sheets.map(s=>s.id),['two','one']);assert.equal(sheetOp(h,'move',{step:1}).changed,false);
 assert.throws(()=>executeSheetOperation(h,{revision:0,sheetId:'one',type:'delete'}),/змінився/);h.undo();assert.equal(h.project.sheets[0].id,'one');h.undo();assert.equal(h.project.sheets[0].name,'First');
});
test('delete sheet unlinks subprocess and presentation step, retains shared facts, and undo restores all',()=>{
 const h=fixture(),p=structuredClone(h.project);p.sheets[1].elements=[{...shape('sub','other'),process:{role:'subprocess',description:'',assignee:'',targetSheetId:'one'}}];p.presentations=[{id:'show',steps:[{sheetId:'one',mode:'full',effect:'none',seconds:4,caption:'',ids:[]},{sheetId:'two',mode:'full',effect:'none',seconds:4,caption:'',ids:[]}]}];
 const history=new ProjectHistory(p);assert.equal(sheetDependencies(p,'one').subprocess.length,1);assert.equal(sheetOp(history,'delete').activeId,'two');assert.equal(history.project.sheets.length,1);assert.equal(history.project.sheets[0].elements[0].process.targetSheetId,undefined);assert.equal(history.project.entities.length,1);assert.deepEqual(history.project.presentations[0].steps.map(s=>s.sheetId),['two']);
 assert.throws(()=>executeSheetOperation(history,{revision:history.project.revision,sheetId:'two',type:'delete'}),/останній/);history.undo();assert.deepEqual({...history.project,revision:p.revision},p);
});
test('live components and locked subprocess dependencies block sheet deletion without changing history',()=>{
 const h=fixture(),p=structuredClone(h.project);p.sheets[1].elements=[{id:'component',kind:'component',mode:'live',sheetId:'one',layerId:'other',label:'Live',resourceIds:[]}];let history=new ProjectHistory(p);
 assert.throws(()=>sheetOp(history,'delete'),/живих/);assert.equal(history.project.revision,0);
 p.sheets[1].elements=[{...shape('sub','other'),process:{role:'subprocess',description:'',assignee:'',targetSheetId:'one'}}];p.sheets[1].layers[0].locked=true;history=new ProjectHistory(p);assert.throws(()=>sheetOp(history,'delete'),/Розблокуйте/);
});
test('layer copy remaps internal links while preserving external endpoint and groups',()=>{
 const h=fixture(),r=layerOp(h,'duplicate'),s=h.project.sheets[0],copies=s.elements.filter(e=>e.layerId===r.activeId),[g,a,b,ab,ac]=copies;
 assert.equal(copies.length,5);assert.equal(a.parentGroupId,g.id);assert.equal(b.parentGroupId,g.id);assert.deepEqual([ab.from,ab.to,ac.from,ac.to],[a.id,b.id,a.id,'c']);h.undo();assert.equal(h.project.sheets[0].layers.length,2);h.redo();assert.deepEqual(h.project.sheets[0],s);
});
test('layer deletion moves all views and groups atomically, refuses locked/hidden destination',()=>{
 const h=fixture();assert.throws(()=>layerOp(h,'delete'),/Виберіть/);layerOp(h,'rename',{name:'Layer',opacity:.4});assert.equal(h.project.sheets[0].layers[0].opacity,.4);
 const r=layerOp(h,'delete',{targetId:'l2'});assert.equal(r.activeId,'l2');assert.ok(h.project.sheets[0].elements.every(e=>e.layerId==='l2'));assert.equal(h.project.sheets[0].elements.length,6);validateProject(h.project);
 h.undo();assert.equal(h.project.sheets[0].elements[0].layerId,'l1');h.undo();assert.equal(h.project.sheets[0].layers[0].name,'l1');
 const p=structuredClone(h.project);p.sheets[0].layers[1].visible=false;const locked=new ProjectHistory(p);assert.throws(()=>layerOp(locked,'delete',{targetId:'l2'}),/видимий/);
});
test('sheet and layer operations survive native serialization including undo and redo',async()=>{
 const h=fixture();sheetOp(h,'duplicate');layerOp(h,'move',{step:1});layerOp(h,'delete',{targetId:'l2'});h.undo();
 const decoded=await decodeProject(await encodeProject(h.project,{history:h.snapshot()})),restored=ProjectHistory.restore(decoded.project,decoded.history);
 assert.deepEqual(restored.project,h.project);assert.equal(restored.canRedo,true);restored.redo();h.redo();assert.deepEqual(restored.project,h.project);restored.undo();assert.equal(restored.project.sheets[0].layers.length,2);
});

import {executeCommand} from '../src/core/commands.mjs';
test('deleting views also removes stale reveal IDs in the same undo transaction',()=>{
 const seed=fixture(),p=structuredClone(seed.project);p.presentations=[{id:'show',steps:[{sheetId:'one',mode:'reveal',effect:'none',seconds:4,caption:'Partial',ids:['a','c']},{sheetId:'one',mode:'reveal',effect:'none',seconds:4,caption:'Only A',ids:['a']},{sheetId:'one',mode:'full',effect:'none',seconds:4,caption:'Full',ids:[]}]}];
 const h=new ProjectHistory(p);executeCommand(h,{revision:0,type:'deleteViews',sheetId:'one',ids:['a']});assert.deepEqual(h.project.presentations[0].steps.map(s=>s.ids),[['c'],[]]);h.undo();assert.deepEqual(h.project.presentations,p.presentations);
});
