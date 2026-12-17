import test from 'node:test';
import assert from 'node:assert/strict';
import {anchorAngle,anchorPoint,connectionRoute,connectionPath,validateConnection,nearestSegment} from '../src/core/routing.mjs';
import {createProject} from '../src/core/project.mjs';
import {ProjectHistory} from '../src/core/history.mjs';
import {executeCommand} from '../src/core/commands.mjs';
import {renderSheet} from '../src/core/render.mjs';
const a={x:0,y:0,w:100,h:100},b={x:300,y:200,w:100,h:100};
test('arbitrary attachment is stable under translation and resize',()=>{const angle=anchorAngle(a,{x:25,y:0});const p=anchorPoint(a,'rect',angle,{x:0,y:0});assert.ok(Math.abs(p.x-25)<1e-8&&Math.abs(p.y)<1e-8);const q=anchorPoint({x:40,y:30,w:200,h:50},'rect',angle,{x:0,y:0});assert.ok(Math.abs(q.x-90)<1e-8&&Math.abs(q.y-30)<1e-8);});
test('manual and smooth path retain waypoints, straight and orthogonal modes differ',()=>{const waypoints=[{x:110,y:-40},{x:250,y:-40}],c={mode:'manual',start:-Math.PI/2,end:Math.PI,waypoints};const r=connectionRoute(a,'rect',b,'rect',c,[]);assert.deepEqual(r.points.slice(1,-1),waypoints);assert.match(connectionPath(r.points,true),/ Q /);assert.equal(nearestSegment(r.points,{x:180,y:-40}),1);const ortho=connectionRoute(a,'rect',b,'rect',{mode:'orthogonal',start:0,end:Math.PI,waypoints:[]},[]);assert.ok(ortho.points.every((p,i)=>!i||p.x===ortho.points[i-1].x||p.y===ortho.points[i-1].y));assert.equal(connectionRoute(a,'rect',b,'rect',{mode:'straight',waypoints:[]},[]).points.length,2);});
test('routing validation rejects unbounded or unrecognized fields',()=>{assert.throws(()=>validateConnection({mode:'manual',waypoints:[{x:Infinity,y:2}]}));assert.throws(()=>validateConnection({mode:'magic',waypoints:[]}));assert.throws(()=>validateConnection({mode:'manual',start:5,waypoints:[]}));assert.throws(()=>validateConnection({mode:'manual',waypoints:[[]]}));});
test('manual route is persistent, undoable, visible in export and handles are editor only',()=>{const h=new ProjectHistory(createProject('P','FLOW')),s=h.project.sheets[0],layerId=s.layers[0].id,run=(type,o)=>executeCommand(h,{type,revision:h.project.revision,sheetId:s.id,...o});const from=run('shape',{layerId,shape:'rect',label:'A',geometry:a}).createdId,to=run('shape',{layerId,shape:'rect',label:'B',geometry:b}).createdId;const connection={mode:'manual',start:0,end:Math.PI,waypoints:[{x:150,y:-140},{x:250,y:-140}],arrow:'both'};const id=run('connect',{layerId,from,to,connection}).createdId;const out=renderSheet(h.project,s.id,{target:'export'});assert.match(out.svg,/150 -140/);assert.ok(out.bounds.y<=-140);assert.doesNotMatch(out.svg,/data-edge-handle/);const screen=renderSheet(h.project,s.id,{selection:[id],pixelsPerUnit:1});assert.match(screen.svg,/data-edge-handle="start"/);assert.match(screen.svg,/data-edge-handle="bend:0"/);run('connection',{elementId:id,connection:{mode:'straight',waypoints:[]}});assert.ok(h.undo());assert.deepEqual(h.project.sheets[0].elements.find(e=>e.id===id).connection,connection);});

import {routeClear,routeForEditor,editableRoute,moveRouteHandle,parallelConnection,routeLabelPosition} from '../src/core/routing.mjs';
test('rounded card attachments touch actual rounded corner rather than empty bounding box',()=>{
 const g={x:0,y:0,w:100,h:100},p=anchorPoint(g,'round',Math.PI/4,{x:0,y:0});
 assert.ok(Math.abs(p.x-(80+20/Math.SQRT2))<1e-8);
 assert.ok(Math.abs(p.y-p.x)<1e-8);
});
test('automatic route leaves both endpoint frames before turning, and avoids third-party obstacles',()=>{
 const a={x:0,y:0,w:100,h:80},b={x:300,y:200,w:100,h:80},block={x:140,y:20,w:100,h:180};
 const r=connectionRoute(a,'rect',b,'rect',{mode:'auto',waypoints:[]},[block]);
 assert.equal(r.ok,true);
 assert.ok(r.points.every((p,i)=>!i||p.x===r.points[i-1].x||p.y===r.points[i-1].y));
 assert.ok(routeClear(r.points,[a,b,block]));
});
test('many distant obstacles do not exhaust local routing; every returned segment is checked',()=>{
 const start={x:0,y:0},end={x:300,y:0},block={x:120,y:-25,w:60,h:50};
 const far=Array.from({length:300},(_,i)=>({x:i*20,y:500,w:15,h:20}));
 const r=routeForEditor(start,end,[...far,block]);assert.equal(r.ok,true);
 assert.ok(routeClear(r.points,[...far,block],8));assert.ok(r.length>300);
});
test('manual conversion retains displayed bends and rejects overflowing the waypoint limit',()=>{
 const points=[{x:0,y:0},{x:100,y:0},{x:100,y:90}];
 const c=editableRoute({mode:'auto',waypoints:[],arrow:'both'},points);
 assert.deepEqual(c,{mode:'manual',waypoints:[points[1]],arrow:'both'});
 assert.throws(()=>editableRoute({mode:'auto',waypoints:[]},Array.from({length:35},(_,i)=>({x:i,y:i%2}))),/втрати/);
});
test('bend movement preserves grab offset; segment movement clamps both points together',()=>{
 const c={mode:'manual',waypoints:[{x:100,y:100},{x:9999995,y:120}]};
 const bend=moveRouteHandle(c,'bend:0',{x:124,y:131},{x:104,y:101});
 assert.deepEqual(bend.waypoints[0],{x:120,y:130});
 const segment=moveRouteHandle(c,'segment:0',{x:40,y:25},{x:0,y:0});
 assert.deepEqual(segment.waypoints,[{x:105,y:125},{x:10000000,y:145}]);assert.deepEqual(c.waypoints[0],{x:100,y:100});
});
test('parallel automatic links use separate implicit ports while authored attachments are retained',()=>{
 const a={x:0,y:0,w:100,h:100},b={x:300,y:0,w:100,h:100},c={mode:'auto',waypoints:[]};
 const x=parallelConnection(a,b,c,0,2),y=parallelConnection(a,b,c,1,2);
 assert.notEqual(x.start,y.start);const r=connectionRoute(a,'rect',b,'rect',x,[]),s=connectionRoute(a,'rect',b,'rect',y,[]);
 assert.notDeepEqual(r.points,s.points);
 assert.equal(parallelConnection(a,b,{...c,start:0},0,3).start,0);
 const manual={mode:'manual',waypoints:[{x:160,y:30}]};assert.equal(parallelConnection(a,b,manual,0,2),manual);
});
test('caption layout gives parallel labels distinct free positions near visible route segments',()=>{
 const points=[{x:-200,y:100},{x:500,y:100}],viewport={x:0,y:0,w:300,h:300},size={w:100,h:30},placed=[];
 const one=routeLabelPosition(points,size,{viewport,obstacles:()=>placed});placed.push(one);
 const two=routeLabelPosition(points,size,{viewport,obstacles:()=>placed});assert.notDeepEqual(one,two);
 for(const p of [one,two])assert.ok(p.x>=0&&p.x+p.w<=300&&p.y>=0&&p.y+p.h<=300);
 assert.ok(one.y+one.h<=two.y||two.y+two.h<=one.y||one.x+one.w<=two.x||two.x+two.w<=one.x);
});
test('export retains the entire connector label in its tooltip and reports visual truncation',()=>{
 const h=new ProjectHistory(createProject('P','FLOW')),s=h.project.sheets[0],layerId=s.layers[0].id,run=(type,o)=>executeCommand(h,{type,revision:h.project.revision,sheetId:s.id,...o});
 const from=run('shape',{layerId,shape:'rect',label:'A',geometry:a}).createdId,to=run('shape',{layerId,shape:'rect',label:'B',geometry:b}).createdId;
 const caption='Довгий підпис '.repeat(32).trim(),id=run('connect',{layerId,from,to,label:caption}).createdId;
 const out=renderSheet(h.project,s.id,{target:'export'});assert.ok(out.svg.includes('<title>'+caption+'</title>'));assert.ok(out.warnings.includes('Connector label truncated: '+id));
});
