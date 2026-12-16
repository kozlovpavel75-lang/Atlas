import test from 'node:test';
import assert from 'node:assert/strict';
import {buildGraph} from '../src/core/graph-intelligence.mjs';
import {detectCommunities,clusterLayout} from '../src/core/graph-layout.mjs';
function fixture(n){
 const elements=Array.from({length:n},(_,i)=>({id:String(i),kind:'shape',layerId:'a',geometry:{x:i*10,y:0,w:80+i%3,h:40}}));
 for(let i=1;i<n;i++)if(i%10!==0)elements.push({id:'e'+i,kind:'connector',layerId:'a',from:String(i-1),to:String(i)});
 return {layers:[{id:'a',visible:true,opacity:1}],elements};
}
test('communities cover each node exactly once without crossing disconnected components',()=>{
 const g=buildGraph(fixture(300)),groups=detectCommunities(g);
 assert.equal(new Set(groups.flat()).size,300);assert.equal(groups.flat().length,300);
 for(const ids of groups)assert.equal(new Set(ids.map(id=>Math.floor(Number(id)/10))).size,1);
 assert.deepEqual(groups,detectCommunities(g));
});
for(const n of [300,3000])test('layout '+n+' nodes preserves pins and input',()=>{
 const s=fixture(n),before=structuredClone(s),g=buildGraph(s),pinned=new Set(['0','1']);
 const result=clusterLayout(g,{pinned});
 assert.equal(result.positions.size,n-2);assert.ok(!result.positions.has('0'));assert.ok(!result.positions.has('1'));
 for(const p of result.positions.values())assert.ok(Number.isFinite(p.x)&&Number.isFinite(p.y)&&p.x>=211);
 assert.deepEqual(s,before);assert.deepEqual(result,clusterLayout(g,{pinned}));
});
