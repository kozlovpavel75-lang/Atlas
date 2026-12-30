import test from 'node:test';
import assert from 'node:assert/strict';
import {compactBoxes,communityLabels} from '../desktop/layout-options.mjs';
import {preferLayout,layoutQuality,rankLayout} from '../src/studio/design.mjs';
import {similarName,similarSuggestions,duplicateSuggestions} from '../src/core/text-parser.mjs';
import {geoLabelAnchors,geoLabelLayout} from '../src/core/geo-labels.mjs';
import {routeLabelPosition} from '../src/core/routing.mjs';

test('HiGHS compacts spacing without resizing, mutating, or parsing project identifiers',async()=>{
 const boxes=new Map([['a + x',{x:-50,y:5,w:80,h:25}],['b',{x:300,y:5,w:60,h:25}]]);
 const saved=structuredClone(boxes);
 const out=await compactBoxes(boxes,[{from:'a + x',to:'b'}],20,1.4);
 assert.deepEqual(boxes,saved);
 assert.equal(out.get('b').x-out.get('a + x').x,100);
 assert.equal(out.get('a + x').w,80);
 assert.equal(await compactBoxes(boxes,[],400,1.4),null);
});

test('Louvain groups two triangles, ignores duplicate arrows, preserves graph records',async()=>{
 const nodes=Array.from('abcdef',id=>({id}));
 const edges=['ab','bc','ca','de','ef','fd','cd','dc'].map(([from,to])=>({from,to}));
 const graph={edges},saved=structuredClone(graph);
 const groups=await communityLabels(graph,nodes);
 assert.equal(groups.get('a'),groups.get('c'));
 assert.equal(groups.get('d'),groups.get('f'));
 assert.notEqual(groups.get('a'),groups.get('f'));
 assert.deepEqual(graph,saved);
});

test('Smaller printed type, cut text or more collisions veto even a cheaper alternative',()=>{
 const info={cost:100,missing:0,crossings:5,shared:0,frame:{paper:'A2',landscape:true,margin:10}};
 const result={svg:'<text font-size="20"/><text font-size="10"/>',warnings:[],bounds:{w:1000}};
 const q=layoutQuality(result,info);
 assert.ok(q.size>16&&q.size<17);
 assert.ok(preferLayout({...q,crossings:4},q));
 for(const key of ['labels','cut','missing','fallback','crossings','shared'])assert.equal(preferLayout({...q,cost:1,[key]:q[key]+1},q),false);
 assert.equal(preferLayout({...q,size:q.size-.01,crossings:0},q),false);
});

test('Name hints never expand exact duplicates or compare phone numbers',()=>{
 const p={entities:[{label:'Петренко',id:'1'}]},rows=[{label:'Петрнеко'}];
 assert.ok(similarName('петренко','петренка'));
 assert.ok(!similarName('123456','123457'));
 assert.deepEqual(similarSuggestions(p,rows),[{label:'Петрнеко',existing:'Петренко'}]);
 assert.deepEqual(duplicateSuggestions(p,rows),[]);
 assert.deepEqual(similarSuggestions(p,[{label:'ПЕТРЕНКО'}]),[]);
});

test('Concave polygon gets an interior candidate without moving manual offsets',()=>{
 const ring=[[0,0],[200,0],[200,40],[40,40],[40,200],[0,200],[0,0]].map(([x,y])=>({x,y}));
 const view={x:-200,y:-200,w:600,h:600};
 const anchors=geoLabelAnchors('Polygon',ring,view),a=anchors[0];
 assert.ok(a.automatic&&a.x>0&&a.y>0&&(a.x<40||a.y<40));
 const label=geoLabelLayout(view,1,s=>s.length*7).place('A',anchors,{size:12,gap:10,offset:[8,10]});
 assert.deepEqual(label.anchor,anchors[1]);
});

test('Extended caption finds a free slot between obstacles without changing the route',()=>{
 const p=[{x:0,y:0},{x:400,y:0}];
 const obs=[{x:-100,y:-500,w:240,h:1000},{x:190,y:-500,w:310,h:1000}];
 const label=routeLabelPosition(p,{w:40,h:20},{extended:true,obstacles:()=>obs});
 assert.ok(label.x>=140&&label.x+40<=190);
 assert.equal(label.leader,undefined);
});

test('Both alternatives must clear the original baseline, independent of order',()=>{
 const base={labels:0,cut:0,missing:0,fallback:0,crossings:170,shared:1,cost:400,size:3};
 const grouped={...base,crossings:155,shared:0};
 const compact={...base,crossings:155,size:3.6};
 for(const options of [[grouped,compact],[compact,grouped]]){
  const winner=options.filter(q=>preferLayout(q,base)).sort((a,b)=>rankLayout(a,b,true))[0];
  assert.equal(winner,compact);
 }
});
