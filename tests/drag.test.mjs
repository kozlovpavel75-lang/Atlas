import test from 'node:test';
import assert from 'node:assert/strict';
import {dragGeometry,selectRectangle} from '../src/core/drag.mjs';
const g=(x,y,w=20,h=20)=>({x,y,w,h});
test('grid snaps selection bounds and preserves a common delta',()=>{assert.deepEqual(dragGeometry([g(3,5),g(43,45)],[],{x:14,y:16},{grid:10}),{delta:{x:17,y:15},guides:[]});});
test('smart guides take precedence per axis over grid',()=>{const r=dragGeometry([g(0,0)],[g(53,100)],{x:31,y:13},{grid:10});assert.deepEqual(r,{delta:{x:33,y:10},guides:[{axis:'x',position:53}]});});
test('guide tolerance uses zoom and snapping can be disabled',()=>{const moving=[g(0,0)],other=[g(53,100)],d={x:31,y:13};assert.equal(dragGeometry(moving,other,d,{zoom:4}).guides.length,0);assert.deepEqual(dragGeometry(moving,other,d,{guides:false}).delta,d);});
test('one common delta is clamped for all selected objects',()=>{assert.equal(dragGeometry([g(99980,0),g(99990,10)],[],{x:50,y:0}).delta.x,10);assert.throws(()=>dragGeometry([],[],{x:0,y:0}),/Invalid/);});
test('selection direction distinguishes containment and crossing',()=>{const items=[{id:'a',...g(5,5,10,10)},{id:'b',...g(15,15,20,20)},{id:'c',...g(40,40)}];assert.deepEqual(selectRectangle(items,{x:0,y:0},{x:25,y:25}),['a']);assert.deepEqual(selectRectangle(items,{x:25,y:25},{x:0,y:0}),['a','b']);});
