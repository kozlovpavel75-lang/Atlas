import test from 'node:test';
import assert from 'node:assert/strict';
import {buildGraph} from '../src/core/graph-intelligence.mjs';
import {graphLayoutPins,detectCommunities,clusterLayout,radialLayout,forceLayout,layeredLayout} from '../src/core/graph-layout.mjs';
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

for(const [name,layout] of [['radial',radialLayout],['force',forceLayout],['layered',layeredLayout]])for(const n of [100,300,1000,3000])test(name+' '+n+' nodes: deterministic, finite, non-overlapping, pins intact',()=>{
 const s=fixture(n),before=structuredClone(s),g=buildGraph(s),pinned=new Set(['0','1']),options={pinned,gap:20,iterations:30};
 const result=layout(g,options);assert.equal(result.positions.size,n-2);
 assert.deepEqual(result,layout(g,options));assert.deepEqual(s,before);
 const boxes=[...g.nodes].map(([id,e])=>({...e.geometry,...result.positions.get(id),id})).sort((a,b)=>a.x-b.x);
 for(const p of boxes)assert.ok(Number.isFinite(p.x)&&Number.isFinite(p.y));
 for(let i=0;i<boxes.length;i++)for(let j=i+1;j<boxes.length&&boxes[j].x<boxes[i].x+boxes[i].w-1e-7;j++){
  const a=boxes[i],b=boxes[j];if(pinned.has(a.id)&&pinned.has(b.id))continue;
  assert.ok(a.y+a.h<=b.y+1e-7||b.y+b.h<=a.y+1e-7,'overlap '+a.id+' '+b.id);
 }
});
test('radial root is central in a star',()=>{
 const s=fixture(6);s.elements=s.elements.filter(e=>e.kind==='shape');
 for(let i=1;i<6;i++)s.elements.push({id:'star'+i,kind:'connector',layerId:'a',from:'0',to:String(i)});
 const g=buildGraph(s),{positions}=radialLayout(g,{root:'0'}),center=id=>{const p=positions.get(id),b=g.nodes.get(id).geometry;return {x:p.x+b.w/2,y:p.y+b.h/2};};
 const hub=center('0'),distances=[1,2,3,4,5].map(i=>{const p=center(String(i));return Math.hypot(p.x-hub.x,p.y-hub.y);});
 assert.ok(Math.max(...distances)-Math.min(...distances)<1e-6);
});

test('radial root appears only once, even when it is not the highest-degree node',()=>{
 const s=fixture(4);s.elements=s.elements.filter(e=>e.kind==='shape');
 s.elements.push({id:'a',kind:'connector',layerId:'a',from:'0',to:'1'});
 s.elements.push({id:'b',kind:'connector',layerId:'a',from:'0',to:'2'});
 s.elements.push({id:'c',kind:'connector',layerId:'a',from:'0',to:'3'});
 const g=buildGraph(s);
 const {positions}=radialLayout(g,{root:'3'});
 assert.equal(positions.size,4);
 assert.deepEqual([...positions.keys()].sort(),[...g.nodes.keys()].sort());
});

test('layered layout places the selected root on the first row',()=>{
 const s=fixture(9),g=buildGraph(s),{positions}=layeredLayout(g,{root:'4'});
 assert.ok(positions.get('4').y<positions.get('3').y);assert.ok(positions.get('3').y<positions.get('2').y);
});


test('auto layout retains endpoints of custom routes, even on hidden edge layers',()=>{
 const s=fixture(9);s.layers.push({id:'hidden',visible:false,opacity:1});
 s.elements.push({kind:'connector',id:'manual',layerId:'hidden',from:'2',to:'3',connection:{mode:'manual',waypoints:[{x:12,y:20}]}});
 const graph=buildGraph(s,{includeCollapsed:true}),pins=graphLayoutPins(s,graph);
 assert.deepEqual([...pins].sort(),['2','3']);
 for(const layout of [clusterLayout,radialLayout,forceLayout,layeredLayout]){
  const result=layout(graph,{pinned:pins});assert.ok(!result.positions.has('2'));assert.ok(!result.positions.has('3'));
 }
});
test('radial layout packs disconnected components in rows rather than an unusable long strip',()=>{
 const s=fixture(2000);s.elements=s.elements.filter(e=>e.kind==='shape');const {positions}=radialLayout(buildGraph(s));
 const boxes=[...positions.values()];assert.equal(positions.size,2000);
 assert.ok(Math.max(...boxes.map(b=>b.x))<20000);
 assert.ok(Math.max(...boxes.map(b=>b.y))>0);
});
