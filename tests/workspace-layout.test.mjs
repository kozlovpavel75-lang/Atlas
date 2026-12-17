import test from 'node:test';
import assert from 'node:assert/strict';
import {menuPlacement} from '../src/studio/workspace.mjs';

const bounds={left:260,top:120,right:940,bottom:840};
const inside=(p,b)=>{assert.ok(p.x>=b.left+6);assert.ok(p.y>=b.top+6);assert.ok(p.x+p.width<=b.right-6);assert.ok(p.y+p.height<=b.bottom-6);};

test('workspace dropdown keeps its natural size and opens below the anchor when possible',()=>{
  const p=menuPlacement({left:340,top:140,bottom:174},bounds,{width:280,height:300});
  assert.deepEqual(p,{x:340,y:180,width:280,height:300});
  inside(p,bounds);
});
test('workspace dropdown flips and clamps horizontally at the right edge',()=>{
  const p=menuPlacement({left:900,top:700,bottom:734},bounds,{width:280,height:300});
  assert.deepEqual(p,{x:654,y:394,width:280,height:300});
  inside(p,bounds);
});
test('workspace dropdown scrolls inside a narrow canvas and stays reachable on a short canvas',()=>{
  const narrow={left:300,top:230,right:555,bottom:350};
  const p=menuPlacement({left:480,top:255,bottom:295},narrow,{width:280,height:500});
  assert.deepEqual(p,{x:306,y:236,width:243,height:108});
  inside(p,narrow);
});
test('popover placement respects viewport bounds across scaling-equivalent sizes',()=>{
  for(const scale of [1,1.25,1.5,2]){
    const box={left:0,top:0,right:Math.floor(1024/scale),bottom:Math.floor(768/scale)};
    for(const x of [0,box.right/2,box.right-5])for(const y of [0,box.bottom/2,box.bottom-15]){
      const p=menuPlacement({left:x,top:y,bottom:y+30},box,{width:360,height:900});
      inside(p,box);assert.ok(p.width>0&&p.height>0);
    }
  }
});
