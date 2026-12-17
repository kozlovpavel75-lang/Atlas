import test from 'node:test';
import assert from 'node:assert/strict';
import {createProject,makeEntity,entityView} from '../src/core/project.mjs';
import {ProjectHistory} from '../src/core/history.mjs';
import {compareSheets,makeTemplate,insertTemplate,preflight} from '../src/core/review.mjs';
const setup=()=>{const p=createProject('Private','LINK'),s=p.sheets[0],e=makeEntity('Secret Alice');p.entities.push(e);const v=entityView(e.id,s.layers[0].id,{x:0,y:0,w:100,h:80});v.shape='rect';s.elements.push(v);return {p,s,e,v};};
test('comparison separates fact changes from frame changes, handles removals/additions',()=>{const {p,s,v}=setup(),b=structuredClone(p);b.entities[0].label='Changed';b.sheets[0].elements[0].geometry.x=30;let r=compareSheets(p,s.id,b,s.id);assert.equal(r.rows[0].factsChanged,true);assert.equal(r.rows[0].appearanceChanged,true);b.sheets[0].elements=[];assert.equal(compareSheets(p,s.id,b,s.id).rows[0].status,'removed');assert.equal(compareSheets(b,s.id,p,s.id).rows[0].status,'added');});
test('different projects require explicit manual matching, same project unique fact matched',()=>{const {p,s,v}=setup(),b=structuredClone(p);b.sheets[0].elements[0].id='different';assert.equal(compareSheets(p,s.id,b,s.id).rows[0].status,'unchanged');b.id='other';assert.equal(compareSheets(p,s.id,b,s.id).rows.length,2);assert.equal(compareSheets(p,s.id,b,s.id,{pairs:[[v.id,'different']]}).rows[0].status,'unchanged');assert.throws(()=>compareSheets(p,s.id,b,s.id,{pairs:[[v.id,'absent']]}));});
test('template omits names and original IDs and rehydrates safe editable placeholders',()=>{const {p,s,v}=setup(),t=makeTemplate(p,s.id);assert.doesNotMatch(JSON.stringify(t),/Secret Alice|Private/);assert.ok(!JSON.stringify(t).includes(v.id));const h=new ProjectHistory(p);t.nodes[0].label='Injected';const id=insertTemplate(h,{revision:0,template:t});assert.equal(h.project.sheets[1].id,id);assert.equal(h.project.sheets[1].elements[0].label,'Заповніть 1');assert.equal(h.project.sheets[1].elements[0].fact,undefined);h.undo();assert.equal(h.project.sheets.length,1);});
test('template rejects unsupported components and invalid nodes atomically',()=>{const {p,s}=setup(),t=makeTemplate(p,s.id),h=new ProjectHistory(p);t.nodes[0].geometry.w=-1;assert.throws(()=>insertTemplate(h,{revision:0,template:t}));assert.equal(h.project.revision,0);s.elements[0].shape='image';assert.throws(()=>makeTemplate(p,s.id));});
test('preflight finds privacy, hidden records and overlaps without mutating',()=>{const {p,s,v}=setup();s.elements.push({...structuredClone(v),id:'another'},{...structuredClone(v),id:'hidden',style:{opacity:0}});const before=JSON.stringify(p),r=preflight(p,s.id);for(const code of ['privacy','hidden','overlap'])assert.ok(r.some(f=>f.code===code));assert.equal(JSON.stringify(p),before);});


test('preflight uses renderer font warnings and ignores hidden group-member overlap',()=>{
 const {p,s,v}=setup();s.elements.push({...structuredClone(v),id:'another',parentGroupId:'group'}, {id:'group',kind:'group',layerId:v.layerId,collapsed:true,label:'Hidden group',resourceIds:[]});
 v.geometry={x:0,y:0,w:20000,h:80};const r=preflight(p,s.id);
 assert.ok(r.some(f=>f.code==='hidden'));assert.ok(!r.some(f=>f.code==='overlap'||f.code==='geometry'));assert.ok(!r.some(f=>f.code==='text-fit'));
});
