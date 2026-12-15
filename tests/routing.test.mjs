import test from 'node:test';
import assert from 'node:assert/strict';
import {routeVia,routeForEditor} from '../src/core/routing.mjs';
const p=(x,y)=>({x,y});
test('mandatory waypoints remain in order even when collinear',()=>{const r=routeVia(p(0,0),p(100,0),[],[p(25,0),p(50,20)]);assert.equal(r.ok,true);assert.ok(r.points.findIndex(q=>q.x===25&&q.y===0)<r.points.findIndex(q=>q.x===50&&q.y===20));assert.ok(r.points.some(q=>q.x===50&&q.y===20));});
test('blocked waypoint returns explicit segment failure',()=>{assert.deepEqual(routeVia(p(0,0),p(100,0),[{x:40,y:-10,w:20,h:20}],[p(50,0)]),{ok:false,reason:'blocked-endpoint',segment:0,points:[]});});
test('editor routes simple paths even above graph budget and detours when needed',()=>{const a=p(0,0),b=p(100,0),r=routeForEditor(a,b,[{x:40,y:-10,w:20,h:20}],{clearance:5});assert.equal(r.ok,true);assert.equal(r.length,130);const distant=Array.from({length:20},(_,i)=>({x:i*20,y:200,w:10,h:10}));assert.deepEqual(routeForEditor(a,b,distant).points,[a,b]);assert.equal(routeForEditor(a,b,[{x:40,y:-10,w:20,h:20}],{maxObstacles:0}).reason,'routing-budget');});
