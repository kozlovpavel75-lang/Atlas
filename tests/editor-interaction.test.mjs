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

import {frameResize,resizeLimits,moveView} from '../src/core/commands.mjs';
import {dragSelectionLimits,selectionBoxes} from '../src/studio/interaction.mjs';
import {executeGroupCommand,groupDisplayBox,groupBoundsIndex} from '../src/core/groups.mjs';
import {selectRectangle} from '../src/core/drag.mjs';
import {executeArrangeCommand} from '../src/core/arrange.mjs';

test('resize preserves proportions, clamps photo dimensions and snaps the visible corner',()=>{
 const a=shape('a',3,5);
 assert.deepEqual(frameResize(a,{x:100,y:0},{aspect:true}),{x:3,y:5,w:200,h:160});
 assert.deepEqual(frameResize(a,{x:14,y:11},{grid:20}),{x:3,y:5,w:117,h:95});
 assert.equal(frameResize({...a,photo:{}},{x:50000,y:0}).w,10000);
 assert.equal(frameResize({...a,photo:{}},{x:50000,y:0},{aspect:true}).h,8000);
 const tiny={...a,geometry:{x:3,y:5,w:10,h:8}};
 assert.equal(frameResize(tiny,{x:50,y:0}).h,8);
 assert.deepEqual(resizeLimits({kind:'component'}),{minW:100,minH:100,max:10000});
});
test('photo shapes and authored waypoints bound the entire shared movement without a jump',()=>{
 const a={...shape('a',999980,0),photo:{}},b=shape('b',500,0),edge={id:'e',kind:'connector',from:'a',to:'b',layerId:'a',connection:{mode:'manual',waypoints:[{x:9999995,y:10}]}};
 const s={layers:[layer('a')],elements:[a,b,edge]};
 const limits=dragSelectionLimits(s,[a,b]);
 assert.equal(dragGeometry([a.geometry,b.geometry],[],{x:100,y:0},{guides:false,limit:1e7,deltaLimits:limits}).delta.x,5);
 assert.throws(()=>moveView(a,21,0),/Invalid number/);
 assert.equal(moveView(a,20,0).geometry.x,1000000);
});
test('marquee and drag use the exact displayed collapsed group rather than invisible descendants',()=>{
 const g={id:'g',kind:'group',layerId:'a',collapsed:true,container:{padding:10,headerHeight:20}},a={...shape('a',100,150),parentGroupId:'g'},b={...shape('b',800,600),parentGroupId:'g'},c=shape('c',400,400);
 const s={layers:[layer('a')],elements:[g,a,b,c]};
 const boxes=selectionBoxes(s,visibleElementIds(s),e=>e.geometry,{collapsedOnly:true});
 assert.deepEqual(boxes.map(e=>e.id),['g','c']);
 assert.deepEqual(boxes[0],{id:'g',...groupDisplayBox(g,groupBoundsIndex(s).get('g'))});
 assert.deepEqual(selectRectangle(boxes,{x:80,y:100},{x:380,y:180}),['g']);
 assert.deepEqual(selectionBoxes(s,['a','b','g'],e=>e.geometry).map(e=>e.id),['g']);
});
test('group movement translates its internal manual route atomically, undo restores every coordinate',()=>{
 const h=new ProjectHistory(createProject('Group','FLOW')),s=h.project.sheets[0],l=s.layers[0].id;
 const a=shape('a',0,0,l),b=shape('b',300,0,l),edge={id:'e',kind:'connector',layerId:l,from:'a',to:'b',resourceIds:[],label:'',connection:{mode:'manual',waypoints:[{x:150,y:100}]}};
 h.commit('fixture',[a,b,edge].map(record=>({action:'insert',collection:'elements',sheetId:s.id,record})));
 const req=()=>({revision:h.project.revision,sheetId:s.id});
 const g=executeGroupCommand(h,{...req(),type:'group',ids:['a','b'],label:'G'}).createdId,before=h.project.sheets[0].elements;
 executeGroupCommand(h,{...req(),type:'moveGroup',groupId:g,dx:30,dy:40});
 assert.deepEqual(h.project.sheets[0].elements.find(e=>e.id==='e').connection.waypoints,[{x:180,y:140}]);
 h.undo();assert.deepEqual(h.project.sheets[0].elements,before);
});
test('alignment moves all selected supported frames, refuses incompatible selection and undoes in one step',()=>{
 const h=new ProjectHistory(createProject('Align','FLOW')),s=h.project.sheets[0],l=s.layers[0].id;
 const a=shape('a',0,0,l),b={id:'lane',kind:'flowLane',layerId:l,label:'Lane',geometry:{x:200,y:100,w:200,h:80},resourceIds:[]};
 h.commit('fixture',[a,b].map(record=>({action:'insert',collection:'elements',sheetId:s.id,record})));
 const before=h.project.sheets[0].elements,req=()=>({revision:h.project.revision,sheetId:s.id});
 executeArrangeCommand(h,{...req(),type:'align',ids:['a','lane'],mode:'top'});
 assert.equal(h.project.sheets[0].elements[1].geometry.y,0);h.undo();assert.deepEqual(h.project.sheets[0].elements,before);
 assert.throws(()=>executeArrangeCommand(h,{...req(),type:'order',ids:['a','lane'],direction:'front'}),/support/);
 assert.deepEqual(h.project.sheets[0].elements,before);
});
test('large route constraint lists cannot exceed the JS argument stack',()=>{
 const limits=Array.from({length:150000},()=>({minX:-50,maxX:50,minY:-50,maxY:50}));
 assert.deepEqual(dragGeometry([shape('a').geometry],[],{x:80,y:-80},{deltaLimits:limits,guides:false}).delta,{x:50,y:-50});
});
