import test from 'node:test';
import assert from 'node:assert/strict';
import {buildGraph,analyzeGraph,neighborhood,shortestPath,graphBrokers,filterGraph} from '../src/core/graph-intelligence.mjs';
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

test('Brokers and bridges are identified on a 3000-node chain without recursion',()=>{
 const g=buildGraph(fixture(3000)),result=graphBrokers(g);
 assert.equal(result.articulation.size,2997);assert.equal(result.bridges.length,2998);
 assert.ok(result.articulation.has('1'));assert.ok(!result.articulation.has('0'));assert.ok(!result.articulation.has('2999'));
});
test('A closed cycle has no articulation nodes or bridges',()=>{
 const s=fixture(5);s.elements.push({id:'closing',kind:'connector',layerId:'a',from:'3',to:'0'});
 const a=graphBrokers(buildGraph(s));assert.equal(a.articulation.size,0);assert.equal(a.bridges.length,0);
});
test('Filters combine normalized labels, categories, tags and relation types without editing the project',()=>{
 const s=fixture(6);s.elements[0].label='Альфа';s.elements[0].shape='person';s.elements[1].label='Бета';s.elements[1].shape='person';s.elements[2].shape='organization';
 s.elements.find(e=>e.id==='e0').label='Співпраця';
 const before=structuredClone(s),g=buildGraph(s);
 assert.deepEqual([...filterGraph(g,{query:'АЛЬФА'}).nodes],['0']);
 assert.deepEqual([...filterGraph(g,{category:'person',relation:'Співпраця'}).nodes],['0','1']);
 assert.deepEqual([...filterGraph(g,{category:'person',relation:'Співпраця'}).edges],['e0']);
 assert.deepEqual([...filterGraph(g,{mode:'isolated'}).nodes],['5']);
 assert.deepEqual([...filterGraph(g,{mode:'brokers'}).nodes],['1','2','3']);
 assert.deepEqual(s,before);
});


test('graph analysis and filters exclude transparent shapes, transparent edges and collapsed members',()=>{
 const s=fixture(7);s.elements[1].style={opacity:0};s.elements[3].parentGroupId='group';s.elements[4].parentGroupId='group';
 s.elements.push({id:'group',kind:'group',layerId:'a',collapsed:true});
 s.elements.find(e=>e.id==='e4').style={opacity:0};
 const g=buildGraph(s);assert.deepEqual([...g.nodes.keys()],['0','2','5','6']);assert.equal(g.edges.size,0);
 assert.ok(!filterGraph(g,{query:'1'}).nodes.has('1'));
 const layout=buildGraph(s,{includeCollapsed:true});assert.ok(layout.nodes.has('3'));assert.ok(!layout.nodes.has('1'));assert.ok(!layout.edges.has('e4'));
});
