import test from 'node:test';
import assert from 'node:assert/strict';
import {createProject} from '../src/core/project.mjs';
import {ProjectHistory,isHistorySnapshot} from '../src/core/history.mjs';
import {renderSheet} from '../src/core/render.mjs';

function fixture(){
 const p=createProject('Cache','LINK'),s=p.sheets[0],layerId=s.layers[0].id;
 const node=(id,x,y)=>({id,kind:'shape',layerId,label:id,geometry:{x,y,w:100,h:70},resourceIds:[]});
 s.elements.push(node('a',0,0),node('b',420,0),node('obstacle',180,0),node('far',1200,100));
 for(const [id,from,to,connection] of [['auto','a','b',{mode:'auto',waypoints:[]}],['parallel','a','b',{mode:'auto',waypoints:[]}],['manual','b','far',{mode:'manual',waypoints:[{x:650,y:180},{x:980,y:180}]}]])
  s.elements.push({id,kind:'connector',layerId,from,to,label:id,resourceIds:[],connection});
 return p;
}
const view={x:-80,y:-140,w:650,h:500},farView={x:900,y:-80,w:600,h:500};
const same=(p,options={})=>assert.deepEqual(renderSheet(p,p.sheets[0].id,options),renderSheet(structuredClone(p),p.sheets[0].id,options));

test('immutable screen cache agrees with uncached routing across viewports, zoom, selection, and export',()=>{
 const h=new ProjectHistory(fixture());assert.equal(isHistorySnapshot(h.project),true);
 for(const options of [{viewport:farView,pixelsPerUnit:1},{viewport:view,pixelsPerUnit:1},{viewport:view,pixelsPerUnit:.1},{viewport:farView,selection:['auto','a'],pixelsPerUnit:1},{target:'export'},{boundsOnly:true},{viewport:view,measure:t=>t.length*15,pixelsPerUnit:1}]){
  same(h.project,options);same(h.project,options);
 }
});
test('cache invalidates for geometry, layer and history changes, including restored history',()=>{
 const h=new ProjectHistory(fixture()),s=h.project.sheets[0],options={viewport:view,pixelsPerUnit:1},before=renderSheet(h.project,s.id,options);
 const e=s.elements.find(e=>e.id==='obstacle');
 h.commit('Move obstacle',[{action:'replace',collection:'elements',sheetId:s.id,id:e.id,record:{...e,geometry:{...e.geometry,y:180}}}]);
 same(h.project,options);assert.notEqual(renderSheet(h.project,s.id,options).svg,before.svg);
 h.undo();same(h.project,options);assert.deepEqual(renderSheet(h.project,s.id,options),before);
 h.redo();same(h.project,options);
 const l=h.project.sheets[0].layers[0];
 h.commit('Hide layer',[{action:'replace',collection:'layers',sheetId:s.id,id:l.id,record:{...l,visible:false}}]);same(h.project,options);
 assert.doesNotMatch(renderSheet(h.project,s.id,options).svg,/data-element="auto"/);
 const reopened=ProjectHistory.restore(h.project,h.snapshot());same(reopened.project,options);reopened.undo();same(reopened.project,options);
});
test('shallow-frozen and mutable drafts never bypass validation or cache geometry',()=>{
 const p=fixture(),s=p.sheets[0],options={viewport:view,pixelsPerUnit:1};Object.freeze(p);assert.equal(isHistorySnapshot(p),false);
 const before=renderSheet(p,s.id,options);
 s.elements[0].geometry.x=45;
 assert.notEqual(renderSheet(p,s.id,options).svg,before.svg);
 s.elements[0].layerId='missing-layer';assert.throws(()=>renderSheet(p,s.id,options));
});
test('cached warnings and results cannot be modified by callers',()=>{
 const h=new ProjectHistory(fixture()),id=h.project.sheets[0].id,result=renderSheet(h.project,id,{target:'export'});
 result.warnings.push('caller');result.bounds.x=99999;
 same(h.project,{target:'export'});
});

test('collapsed groups and switching sheets cannot reuse stale routing',()=>{
 const p=fixture(),s=p.sheets[0],layerId=s.layers[0].id;
 s.elements.push({id:'group',kind:'group',layerId,label:'Group',collapsed:false,resourceIds:[]});
 s.elements[0].parentGroupId='group';s.elements[2].parentGroupId='group';
 const other=createProject('Other','FLOW').sheets[0];p.sheets.push(other);
 const h=new ProjectHistory(p),options={viewport:view,pixelsPerUnit:1};
 same(h.project,options);
 const g=h.project.sheets[0].elements.find(e=>e.id==='group');
 h.commit('Collapse',[{action:'replace',collection:'elements',sheetId:s.id,id:g.id,record:{...g,collapsed:true}}]);
 same(h.project,options);
 const collapsed=renderSheet(h.project,s.id,options);
 assert.doesNotMatch(collapsed.svg,/data-element="a"/);
 renderSheet(h.project,other.id,options);
 assert.deepEqual(renderSheet(h.project,s.id,options),collapsed);
 h.undo();same(h.project,options);
});
