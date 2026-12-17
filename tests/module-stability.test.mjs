import test from 'node:test';
import assert from 'node:assert/strict';
import {createProject} from '../src/core/project.mjs';
import {ProjectHistory} from '../src/core/history.mjs';
import {temporalOverlaps,timeline} from '../src/core/time-structure.mjs';
import {renderLanes} from '../src/core/time-render.mjs';
import {geoDrawing,geoVertex,parseGeoJSON,exportGeoJSON} from '../src/core/geo.mjs';
import {checkFlow,openingOnWall,importFlow,validatePlanDrawing} from '../src/core/flow-plan.mjs';
import {renderVisual,visualWarnings} from '../src/core/info-free-render.mjs';
const layer={id:'l',visible:true,opacity:.5};
test('TIME scans large sparse intervals without false truncation and limits only actual excess',()=>{
 const rows=Array.from({length:3000},(_,i)=>({id:String(i),event:{id:String(i)},bounds:[i*10,i*10+5]}));
 assert.deepEqual(temporalOverlaps(rows),{pairs:[],truncated:false});
 assert.deepEqual(temporalOverlaps([rows[0],{...rows[1],bounds:[2,3]}],1),{pairs:[['0','1']],truncated:false});
});
test('TIME view opacity and viewport retain explicit offscreen links',()=>{
 const events=Array.from({length:25},(_,i)=>({id:'f'+i,label:'Event '+i,date:{kind:'exact',start:'2026-01-01'},participantIds:[],sourceIds:[],category:'A',...(i===0?{relatedEventIds:['f24']}:{})}));
 const s={name:'Timeline',module:'TIME',layers:[layer],elements:events.map((f,i)=>({id:'v'+i,kind:'time',layerId:'l',fact:{kind:'event',id:f.id},style:{opacity:i===1?0:.5}}))};
 const p={events,entities:[]};assert.equal(timeline(p,s).length,24);assert.equal(timeline(p,s)[0].opacity,.25);
 const r=renderLanes(p,s,{viewport:{x:0,y:800,w:1440,h:280}});assert.match(r.svg,/Явний зв’язок подій/);assert.doesNotMatch(r.svg,/data-element="v24"/);assert.ok((r.svg.match(/data-element=/g)||[]).length<5);
});
test('GEO retains exported provenance and visible custom name',()=>{
 const geometry={type:'Point',coordinates:[30,50]},geoMeta={provider:'GeoJSON',reference:'local',attribution:'source',fields:[{key:'x',value:4}]};
 const out=exportGeoJSON({entities:[{id:'f',label:'Shared'}]},{layers:[layer],elements:[{kind:'geo',layerId:'l',geometry,labelOverride:'Local',fact:{kind:'entity',id:'f'},geoMeta}]});
 assert.deepEqual(parseGeoJSON(JSON.stringify(out)),[{label:'Local',geometry,geoMeta}]);
});
test('GEO rejects newly drawn crossed rings and collapsed vertices',()=>{
 const pts=[[0,0],[100,100],[0,100],[100,0]].map(([x,y])=>({x,y}));assert.throws(()=>geoDrawing('polygon',pts),/перетинає/);
 const g=geoDrawing('rectangle',[{x:0,y:0},{x:100,y:100}]);assert.throws(()=>geoVertex(g,1,{x:0,y:0}),/збігаються/);
});
test('FLOW excludes hidden branches and parallel duplicates; import follows declared direction',()=>{
 const n=(id,role)=>({id,kind:'shape',layerId:'l',process:{role}}),e=(id,to)=>({id,kind:'connector',layerId:'l',from:'a',to});
 const warnings=checkFlow({layers:[layer],elements:[n('a','decision'),n('b','end'),{...n('c','end'),style:{opacity:0}},e('x','b'),e('y','b'),e('z','c')]});assert.ok(warnings.includes('Decision needs branches: a'));assert.ok(!warnings.some(w=>w.endsWith(': c')));
 for(const dir of ['LR','TD']){const h=new ProjectHistory(createProject('P','FLOW')),s=h.project.sheets[0];importFlow(h,{revision:0,sheetId:s.id,layerId:s.layers[0].id,text:'flowchart '+dir+'\nB[Second]\nA[First]\nA --> B'});const [b,a]=h.project.sheets[0].elements;assert.ok(dir==='LR'?a.geometry.x<b.geometry.x:a.geometry.y<b.geometry.y);}
});
test('PLAN opening on parallel wall is not blocked by nearby opening, but refuses same-wall overlap',()=>{
 const wall=y=>({kind:'planMark',mark:'wall',points:[[0,y],[200,y]]}),door={kind:'planMark',mark:'door',points:[[60,0],[100,0]]};
 assert.equal(openingOnWall([wall(0),door],[80,0],{width:40}),null);
 assert.deepEqual(openingOnWall([wall(0),wall(8),door],[80,8],{width:40}).points,[[60,8],[100,8]]);
 assert.throws(()=>validatePlanDrawing('wall',[[0,0],[1,1],[2,2]]));
});
test('INFO small charts report insufficient size rather than overflowing plots; table omits complete rows',()=>{
 const e={id:'v',label:'Long title',geometry:{x:0,y:0,w:100,h:70},visual:{type:'bar',unit:'',color:'#246b87',rows:[{label:'A',value:5}]}};
 assert.match(renderVisual(e,false,false,'x'),/Збільште/);assert.ok(visualWarnings(e).length);
 const table={...e,geometry:{...e.geometry,w:300,h:120},visual:{...e.visual,type:'table',rows:Array.from({length:10},(_,i)=>({label:'Row '+i,value:i}))}};
 const svg=renderVisual(table,false,false,'t');assert.match(svg,/… \+8/);assert.doesNotMatch(svg,/Row 9/);assert.ok(visualWarnings(table).length);
});
