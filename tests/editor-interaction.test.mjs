import test from 'node:test';
import assert from 'node:assert/strict';
import {clickSelection,crossedDragThreshold,visibleElementIds,pickLayer,dragLimits} from '../src/studio/interaction.mjs';
import {dragGeometry} from '../src/core/drag.mjs';
import {movedViews,executeCommand} from '../src/core/commands.mjs';
import {createProject} from '../src/core/project.mjs';
import {ProjectHistory} from '../src/core/history.mjs';
const layer=(id,visible=true,locked=false)=>({id,name:id,visible,locked,opacity:1});
const shape=(id,x=0,y=0,layerId='a')=>({id,kind:'shape',shape:'rect',label:id,layerId,resourceIds:[],geometry:{x,y,w:100,h:80}});
test('selection preserves multi-drag but ordinary click and Shift toggle are independent',()=>{
 assert.deepEqual(clickSelection(['a','b'],'a',{preserveGroup:true}),['a','b']);
 assert.deepEqual(clickSelection(['a','b'],'a'),['a']);
 assert.deepEqual(clickSelection(['a','b'],'a',{multiple:true}),['b']);
 assert.equal(crossedDragThreshold({clientX:10,clientY:10},{clientX:12,clientY:12}),false);
 assert.equal(crossedDragThreshold({clientX:10,clientY:10},{clientX:14,clientY:10}),true);
});
test('visible IDs retain external links of collapsed groups but exclude hidden members, internal links and transparent shapes',()=>{
 const group={id:'g',kind:'group',layerId:'a',collapsed:true},a={...shape('x'),parentGroupId:'g'},b={...shape('y'),parentGroupId:'g'},c=shape('z'),d={...shape('d'),style:{opacity:0}},hidden=shape('h',0,0,'b');
 const edge=(id,from,to)=>({id,kind:'connector',from,to,layerId:'a'});
 const s={layers:[layer('a'),layer('b',false)],elements:[group,a,b,c,d,hidden,edge('outer','x','z'),edge('inner','x','y'),edge('hidden','h','z'),edge('transparent','d','z')]};
 assert.deepEqual([...visibleElementIds(s)],['g','z','outer']);
 assert.ok(visibleElementIds(s,{includeTransparent:true}).has('d'));
 assert.equal(pickLayer(s,'b'),'b');assert.equal(pickLayer(s,'unknown'),'a');
 assert.equal(pickLayer({layers:[layer('a',true,true),layer('b')]},null),'b');
});
test('drawing drag constraints respect actual model coordinate limits and do not jump far-away cards',()=>{
 const a=shape('a',900000,900000);assert.deepEqual(dragGeometry([a.geometry],[],{x:10,y:20},{limit:1e7,deltaLimits:[dragLimits(a)],guides:false}).delta,{x:10,y:20});
 const plan={kind:'planMark',points:[[999980,0],[999999,10]]};
 assert.equal(dragGeometry([{x:999950,y:-10,w:70,h:30}],[],{x:500,y:0},{limit:1e7,deltaLimits:[dragLimits(plan)],guides:false}).delta.x,1);
});
test('shared movement translates explicit routes in the same transaction and undo restores exact geometry',()=>{
 const h=new ProjectHistory(createProject('Movement','FLOW')),s=h.project.sheets[0],l=s.layers[0].id;
 const a=shape('a',100,200,l),b=shape('b',500,200,l),edge={id:'e',kind:'connector',layerId:l,from:'a',to:'b',resourceIds:[],label:'',connection:{mode:'manual',waypoints:[{x:350,y:320}]}};
 h.commit('fixture',[a,b,edge].map(record=>({action:'insert',collection:'elements',sheetId:s.id,record})));
 const before=h.project.sheets[0],preview=movedViews(before,[a,b],20,40);
 assert.deepEqual(preview[2].connection.waypoints,[{x:370,y:360}]);
 executeCommand(h,{type:'move',revision:h.project.revision,sheetId:s.id,ids:['a','b'],dx:20,dy:40});
 assert.deepEqual(h.project.sheets[0].elements,preview);h.undo();assert.deepEqual(h.project.sheets[0].elements,before.elements);
 assert.equal(movedViews(before,[a],20,40).length,1);
});
test('locked connector retains its explicitly authored route',()=>{
 const a=shape('a'),b=shape('b'),edge={id:'e',kind:'connector',layerId:'b',from:'a',to:'b',connection:{mode:'curve',waypoints:[{x:40,y:20}]}};
 assert.equal(movedViews({layers:[layer('a'),layer('b',true,true)],elements:[a,b,edge]},[a,b],10,10).length,2);
});
