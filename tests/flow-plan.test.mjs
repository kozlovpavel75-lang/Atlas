import test from 'node:test';
import assert from 'node:assert/strict';
import {createProject} from '../src/core/project.mjs';
import {ProjectHistory} from '../src/core/history.mjs';
import {addLane,setProcess,checkFlow,importFlow,calibratePlan,addPlanMark,planMeasure} from '../src/core/flow-plan.mjs';
import {renderSheet} from '../src/core/render.mjs';
const setup=m=>{const h=new ProjectHistory(createProject('P',m)),s=h.project.sheets[0];return {h,req:()=>({revision:h.project.revision,sheetId:s.id,layerId:s.layers[0].id}),s};};
test('editable Mermaid import and unsupported syntax rollback',()=>{const {h,req}=setup('FLOW');const ids=importFlow(h,{...req(),text:'flowchart TD\nA[Start]\nB[End]\nA --> B'});assert.equal(ids.length,2);assert.equal(h.project.sheets[0].elements.length,3);assert.throws(()=>importFlow(h,{...req(),text:'flowchart TD\nclick A "https://example.org"'}),/Unsupported/);h.undo();assert.equal(h.project.sheets[0].elements.length,0);});
test('swimlane and process card render and preserve independent geometry',()=>{const {h,req,s}=setup('FLOW');const id=addLane(h,{...req(),label:'<Lane>',geometry:{x:0,y:0,w:600,h:240}});const [a]=importFlow(h,{...req(),text:'flowchart TD\nA[Start]'});setProcess(h,{revision:h.project.revision,sheetId:s.id,id:a,process:{role:'decision',assignee:'A',description:'Test'}});assert.ok(checkFlow(h.project.sheets[0]).some(s=>s.includes('Decision')));const svg=renderSheet(h.project,s.id).svg;assert.match(svg,/&lt;Lane&gt;/);assert.match(svg,new RegExp(id));});
test('cycles are warnings not destructive',()=>{const {h,req}=setup('FLOW');importFlow(h,{...req(),text:'flowchart TD\nA[One]\nB[Two]\nA --> B\nB --> A'});assert.ok(checkFlow(h.project.sheets[0]).some(s=>s.includes('Cycle')));assert.equal(h.project.sheets[0].elements.length,4);});
test('plan calibration and area, dimensions and undo',()=>{const {h,req,s}=setup('PLAN');calibratePlan(h,{...req(),a:[0,0],b:[100,0],meters:10});const points=[[0,0],[100,0],[100,100],[0,100]];assert.deepEqual(planMeasure(points,.1,true),{meters:40,squareMeters:100});addPlanMark(h,{...req(),mark:'room',points,label:'Room'});addPlanMark(h,{...req(),mark:'dimension',points:[[0,0],[100,0]],label:'Length'});const svg=renderSheet(h.project,s.id,{target:'export'}).svg;assert.match(svg,/100\.00 м²/);assert.match(svg,/10\.00 м/);assert.doesNotMatch(svg,/data-element/);h.undo();assert.equal(h.project.sheets[0].elements.length,1);});
test('invalid calibration and mark do not change project',()=>{const {h,req}=setup('PLAN');assert.throws(()=>calibratePlan(h,{...req(),a:[0,0],b:[0,0],meters:10}));assert.throws(()=>addPlanMark(h,{...req(),mark:'room',points:[[0,0],[1,1]],label:'Bad'}));assert.equal(h.project.revision,0);});

import {planDrawPoints,planSnap,updatePlanMark} from '../src/core/flow-plan.mjs';
test('plan drawing tools create room, wall, door, window and dimension; snap and undo work',()=>{const {h,req,s}=setup('PLAN');const room=planDrawPoints('room-rect',[[0,0],[500,300]]);assert.equal(room.points.length,4);addPlanMark(h,{...req(),...room,label:'Room'});const wall=addPlanMark(h,{...req(),mark:'wall',points:[[0,0],[500,0]],label:'',thickness:10});const door=addPlanMark(h,{...req(),mark:'door',points:[[100,0],[180,0]],label:''});addPlanMark(h,{...req(),mark:'window',points:[[250,0],[350,0]],label:''});assert.deepEqual(planSnap([150,4],h.project.sheets[0].elements,10),[150,0]);updatePlanMark(h,{...req(),id:door,flip:true});assert.match(renderSheet(h.project,s.id,{target:'export'}).svg,/A 80 80/);h.undo();assert.equal(h.project.sheets[0].elements.find(e=>e.id===door).flip,undefined);assert.ok(wall);});

import {validatePlanDrawing} from '../src/core/flow-plan.mjs';
test('plan snap covers room edges and invalid room edits are rejected',()=>{const {h,req,s}=setup('PLAN'),points=[[0,0],[100,0],[100,100],[0,100]],id=addPlanMark(h,{...req(),mark:'room',points,label:'Room'});assert.deepEqual(planSnap([50,3],h.project.sheets[0].elements,10),[50,0]);assert.throws(()=>validatePlanDrawing('room',[[0,0],[100,100],[0,100],[100,0]]),/перетинає/);const before=h.project;assert.throws(()=>updatePlanMark(h,{...req(),id,points:[[0,0],[0,0],[100,100],[0,100]]}));assert.equal(h.project,before);});

test('new direct plan marks reject degenerate geometry without a history entry',()=>{const {h,req}=setup('PLAN');assert.throws(()=>addPlanMark(h,{...req(),mark:'wall',points:[[5,5],[5,5]],label:'Bad'}));assert.equal(h.project.revision,0);});

test('plan symbols and zones remain native editable elements',()=>{const {h,req,s}=setup('PLAN');const id=addPlanMark(h,{...req(),mark:'furniture',points:[[0,0],[100,80]],label:'Desk',symbol:'desk'});addPlanMark(h,{...req(),mark:'room',points:[[0,0],[200,0],[200,200],[0,200]],label:'Room',zone:'admin'});addPlanMark(h,{...req(),mark:'marker',points:[[50,50]],label:'1'});assert.match(renderSheet(h.project,s.id,{target:'export'}).svg,/#f4ead2/);assert.equal(h.project.sheets[0].elements.find(e=>e.id===id).symbol,'desk');assert.throws(()=>updatePlanMark(h,{...req(),id,symbol:'invalid'}));});

import {splitPlanRoom,mergePlanRooms,dimensionPlanRoom} from '../src/core/flow-plan.mjs';
test('rectangular rooms split and merge transactionally',()=>{const {h,req,s}=setup('PLAN');const id=addPlanMark(h,{...req(),mark:'room',points:[[0,0],[100,0],[100,100],[0,100]],label:'Room'});const ids=splitPlanRoom(h,{...req(),id,axis:'x'});assert.equal(ids.length,2);mergePlanRooms(h,{...req(),ids});assert.equal(h.project.sheets[0].elements.length,1);assert.equal(h.project.sheets[0].elements[0].points[2][0],100);});
import {openingOnWall} from '../src/core/flow-plan.mjs';
test('standard opening snaps along oblique wall and avoids existing openings',()=>{
 const wall={kind:'planMark',mark:'wall',points:[[0,0],[200,200]],thickness:12};
 const a=openingOnWall([wall],[100,104],{width:40,tolerance:8});assert.ok(a);assert.equal(a.thickness,12);
 assert.ok(Math.abs(Math.hypot(a.points[1][0]-a.points[0][0],a.points[1][1]-a.points[0][1])-40)<1e-9);
 for(const p of a.points)assert.equal(p[0],p[1]);
 assert.equal(openingOnWall([wall,{kind:'planMark',mark:'door',points:a.points}],[100,104],{width:40,tolerance:8}),null);
 assert.equal(openingOnWall([wall],[100,150],{width:40,tolerance:8}),null);
 assert.equal(openingOnWall([wall],[100,100],{width:400}),null);
});


test('FLOW diagnoses unreachable and nonterminating branches with explicit endpoints',()=>{
 const {h,req}=setup('FLOW');const [start,end,loop,detached]=importFlow(h,{...req(),text:'flowchart TD\nA[Start]\nB[End]\nC[Loop]\nD[Detached]\nA --> B\nA --> C\nC --> D\nD --> C'});
 setProcess(h,{...req(),id:start,process:{role:'start',assignee:'',description:''}});setProcess(h,{...req(),id:end,process:{role:'end',assignee:'',description:''}});
 const warnings=checkFlow(h.project.sheets[0]);assert.ok(warnings.includes('No path to end: '+loop));assert.ok(warnings.includes('No path to end: '+detached));assert.ok(!warnings.some(x=>x.startsWith('Unreachable')));
 h.undo();h.undo();const [other]=importFlow(h,{...req(),text:'flowchart TD\nE[Other]'});setProcess(h,{...req(),id:start,process:{role:'start',assignee:'',description:''}});assert.ok(checkFlow(h.project.sheets[0]).includes('Unreachable from start: '+other));
});
test('FLOW import deduplicates repeated statements and preserves acyclic levels alongside a cycle',()=>{
 const {h,req}=setup('FLOW');const [a,b,c,d]=importFlow(h,{...req(),text:'flowchart LR\nA[Root]\nB[Child]\nC[Loop]\nD[Loop 2]\nA --> B\nA --> B\nC --> D\nD --> C'});
 const es=h.project.sheets[0].elements,by=id=>es.find(e=>e.id===id);assert.equal(es.filter(e=>e.kind==='connector').length,3);assert.ok(by(a).geometry.x<by(b).geometry.x);assert.ok(by(c).geometry.x>by(b).geometry.x);assert.ok(by(d).geometry.x>by(b).geometry.x);h.undo();assert.equal(h.project.sheets[0].elements.length,0);
});
import {roomCaptionAnchor,renderPlanCaption} from '../src/core/flow-plan-render.mjs';
test('PLAN caption stays inside a concave room and retains the full label',()=>{
 const points=[[0,0],[300,0],[300,80],[80,80],[80,300],[0,300]],anchor=roomCaptionAnchor(points);
 assert.ok(anchor.clearance>30);assert.ok(anchor.x<80||anchor.y<80);
 const svg=renderPlanCaption({kind:'planMark',mark:'room',points,label:'Long room name <&>'},{planScale:.1},false);assert.match(svg,/<title>Long room name &lt;&amp;&gt;/);assert.match(svg,/<rect/);
});
test('PLAN calibrated area is invariant under translation and vertex order',()=>{
 const points=[[0,0],[.125,0],[.125,.125],[0,.125]];const moved=points.map(([x,y])=>[x+999900,y+999900]).reverse();assert.deepEqual(planMeasure(moved,1,true),planMeasure(points,1,true));
});
