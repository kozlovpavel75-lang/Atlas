import test from 'node:test';
import assert from 'node:assert/strict';
import {buildGraph,analyzeGraph,neighborhood,shortestPath} from '../src/core/graph-intelligence.mjs';
const fixture=n=>({layers:[{id:'a',visible:true,opacity:1},{id:'b',visible:false,opacity:1}],elements:[...Array.from({length:n},(_,i)=>({id:String(i),kind:'shape',layerId:'a'})),...Array.from({length:n-2},(_,i)=>({id:'e'+i,kind:'connector',layerId:'a',from:String(i),to:String(i+1)})),{id:'hidden',kind:'connector',layerId:'b',from:'0',to:String(n-1)}]});
for(const n of [100,300,1000,3000])test('Graph analysis '+n+' nodes',()=>{
 const sheet=fixture(n),before=structuredClone(sheet),g=buildGraph(sheet),a=analyzeGraph(g);
 assert.equal(g.nodes.size,n);assert.equal(a.components.length,2);assert.deepEqual(a.isolated,[String(n-1)]);
 assert.equal(a.ranking[0].degree,2);assert.equal(neighborhood(g,'0',2).size,3);
 assert.equal(shortestPath(g,'0',String(n-2)).length,n-1);assert.equal(shortestPath(g,'0',String(n-1)),null);
 assert.deepEqual(sheet,before);
});
test('Duplicate links do not inflate degree and invalid endpoints are ignored',()=>{
 const s=fixture(5);s.elements.push({kind:'connector',layerId:'a',from:'0',to:'1'},{kind:'connector',layerId:'a',from:'0',to:'missing'});
 const g=buildGraph(s);assert.equal(g.adjacency.get('0').size,1);assert.throws(()=>neighborhood(g,'missing'));assert.throws(()=>neighborhood(g,'0',-1));
});
