import {test} from 'node:test';
import assert from 'node:assert/strict';
import {compareStaffing} from '../src/core/time-structure.mjs';
import {importFlow} from '../src/core/flow-plan.mjs';
import {ProjectHistory} from '../src/core/history.mjs';
import {createProject} from '../src/core/project.mjs';
test('two-date staffing excludes undated or hidden appointments and compares IDs',()=>{
 const entities=['position','A','B'].map(id=>({id,label:id}));
 const relations=['A','B','B'].map((to,i)=>({from:'position',to,type:'structure:appointment',id:'r'+i,...[{validTo:'2025-12-31'},{validFrom:'2026-01-01'},{}][i]}));
 const s={module:'STRUCTURE',layers:[{id:'l',visible:true,opacity:1}],elements:[...entities.map(e=>({id:e.id,kind:'shape',layerId:'l',fact:{id:e.id,kind:'entity'}})),...relations.map(r=>({...r,kind:'connector',layerId:'l',fact:{id:r.id,kind:'relation'}}))]};
 const compare=()=>compareStaffing({entities,relations},s,'2025-12-31','2026-01-01');
 assert.deepEqual(compare().rows,[{name:'position',before:['A'],after:['B'],changed:true}]);assert.equal(compare().undated,1);
 s.layers[0].visible=false;assert.equal(compare().rows.length,0);
});
test('offline PlantUML profile creates editable nodes and rejects directives atomically',()=>{
 const h=new ProjectHistory(createProject('Flow','FLOW')),s=h.project.sheets[0];
 const parse=text=>importFlow(h,{revision:h.project.revision,sheetId:s.id,layerId:s.layers[0].id,text});
 parse('@startuml\nleft to right direction\nrectangle "Заявка" as A\ncomponent "Перевірка" as B\nA --> B\n@enduml');
 const [a,b,e]=h.project.sheets[0].elements;
 assert.equal(e.from,a.id);assert.equal(e.to,b.id);assert.ok(b.geometry.x>a.geometry.x);
 assert.throws(()=>parse('@startuml\n!include external\n@enduml'),/PlantUML/);
 h.undo();assert.equal(h.project.sheets[0].elements.length,0);
});
import {roomSchedule} from '../src/core/flow-plan.mjs';
test('room totals require calibration, ignore hidden layers, square the scale',()=>{
 const room={kind:'planMark',mark:'room',layerId:'l',points:[[0,0],[40,0],[40,30],[0,30]]};
 const s={module:'PLAN',layers:[{id:'l',visible:true,opacity:1}],elements:[room,{...room,layerId:'other'}]};
 assert.throws(()=>roomSchedule(s));s.planScale=.1;
 assert.equal(roomSchedule(s).area,12);assert.equal(roomSchedule(s).rooms[0].meters,14);
});
