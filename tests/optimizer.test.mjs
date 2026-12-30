import {parseDatabasePackage,insertDatabasePackage} from '../src/core/package-import.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {Worker} from 'node:worker_threads';
import {optimize} from '../desktop/optimizer.mjs';
import {createProject,validateProject} from '../src/core/project.mjs';
import {renderSheet} from '../src/core/render.mjs';
import {ProjectHistory} from '../src/core/history.mjs';
import {activeLayoutPath,routeClear,bridgePath} from '../src/core/routing.mjs';
import {modes} from '../src/core/composition.mjs';

function sample(count){
 const p=createProject('Контроль','LINK'),s=p.sheets[0],layerId=s.layers[0].id;
 const nodes=Array.from({length:count},(_,i)=>({id:crypto.randomUUID(),kind:'shape',shape:'rect',layerId,resourceIds:[],
  label:'Олександр Петренко № '+i,cardDisplay:{mode:'detailed',summary:'Країна: UKR · місце народження: Дніпро',fields:[]},
  geometry:{x:i*410,y:0,w:320,h:310}}));
 const links=nodes.slice(1).map((e,i)=>({id:crypto.randomUUID(),kind:'connector',layerId,label:'Ділові партнери',resourceIds:[],
  from:nodes[i%3?Math.floor(i/3):0].id,to:e.id,connection:{mode:'straight',waypoints:[],arrow:'end'}}));
 for(let i=0;i<count-5;i+=3)links.push({...links[i],id:crypto.randomUUID(),from:nodes[i].id,to:nodes[i+5].id,label:'Обраний до міської ради'});
 s.elements=[...nodes,...links];return p;
}
const job=(p,mode='auto')=>({sheet:p.sheets[0],entities:p.entities,mode,frame:{paper:'A3',landscape:true,margin:10}});
function apply(p,result){
 const s=p.sheets[0],changes=new Map(result.changes.map(e=>[e.id,e]));
 const elements=s.elements.map(e=>{
  const item={...e,...changes.get(e.id)};if(item.layoutRoute===null)delete item.layoutRoute;return item;
 });
 const record={...s,elements,printFrame:result.frame};
 const h=new ProjectHistory(p);h.commit('Оптимізація',[{collection:'sheets',action:'replace',record,id:s.id}]);
 const next=JSON.parse(JSON.stringify(h.project));validateProject(next);
 h.undo();assert.deepEqual(h.project.sheets[0].elements,s.elements);
 return next;
}
for(const n of [10,30,50,100,200])test('Dense layout, export and undo · '+n,{timeout:90000},async t=>{
 const p=sample(n),result=await optimize(job(p)),next=apply(p,result),s=next.sheets[0];
 assert.deepEqual(result.errors,[]);assert.ok(result.attempts>=7);
 const cards=s.elements.filter(e=>e.kind==='shape'),paths=s.elements.filter(e=>e.layoutRoute);
 assert.ok(paths.length>=.95*(s.elements.length-n));
 for(const [i,{geometry:a}] of cards.entries())for(const {geometry:b} of cards.slice(i+1))
  assert.ok(a.x+a.w<=b.x||b.x+b.w<=a.x||a.y+a.h<=b.y||b.y+b.h<=a.y);
 for(const e of paths){
  assert.equal(e.connection.arrow,'end');
  assert.ok(routeClear(e.layoutRoute.points,cards.filter(c=>c.id!==e.from&&c.id!==e.to).map(c=>c.geometry),4));
 }
 const r=renderSheet(next,s.id,{target:'export'});
 assert.match(r.svg,/Ділові/);
 assert.equal((r.svg.match(/<title>Ділові партнери<\/title>/g)??[]).length,n-1);
 const conflicts=r.warnings.filter(w=>w.startsWith('Caption overlap:')).length;
 t.diagnostic(JSON.stringify({mode:result.type,routes:paths.length,conflicts,shared:result.shared}));
 assert.ok(conflicts<=Math.ceil(paths.length*.05));
 assert.ok(!r.warnings.some(w=>w.includes('overflow')||w.includes('truncated')));
});
test('All explicit modes preserve fixed cards and manual routes',async()=>{
 const p=sample(10),s=p.sheets[0];s.elements[1].pinned=true;
 s.elements[10].connection={mode:'manual',waypoints:[{x:150,y:-100}]};
 for(const mode of Object.keys(modes).slice(2)){
  const result=await optimize(job(p,mode)),after=apply(p,result);
  for(const i of [0,1,10])assert.deepEqual(after.sheets[0].elements[i],s.elements[i]);
  assert.ok(result.routed>0);
 }
});
test('A stale optimized route is invalidated when a card moves',async()=>{
 const p=sample(10),s=apply(p,await optimize(job(p,'force'))).sheets[0];
 const e=s.elements.find(e=>e.layoutRoute),a=s.elements.find(n=>n.id===e.from).geometry,b=s.elements.find(n=>n.id===e.to).geometry;
 assert.ok(activeLayoutPath(e,a,b,()=>[]));
 assert.equal(activeLayoutPath(e,{...a,x:a.x+1},b,()=>[]),undefined);
 assert.equal(activeLayoutPath(e,a,b,()=>[{x:a.x-100,y:a.y-100,w:a.w+200,h:a.h+200}]),undefined);
 assert.match(bridgePath([{x:0,y:10},{x:100,y:10}],new Map([[1,[50]]])),/ Q /);
});
test('Worker runs isolated, with selection respected',async()=>{
 const p=sample(10),input=job(p,'tree');
 input.ids=p.sheets[0].elements.slice(0,3).map(n=>n.id);
 const worker=new Worker(new URL('../desktop/optimizer.mjs',import.meta.url),{workerData:{atlasLayout:true,input}});
 try{
  const response=await new Promise((resolve,reject)=>{worker.once('message',resolve);worker.once('error',reject)});
  assert.ok(response.result,response.error);
  assert.equal(response.result.changes.filter(e=>e.geometry).length,3);
 }finally{await worker.terminate();}
});

import {encodeProject,decodeProject} from '../src/core/container.mjs';
test('Photo, long Ukrainian titles, route and custom text survive a real .atlas round trip',async()=>{
 const p=sample(10),s=p.sheets[0],node=s.elements[2];
 node.photo={layout:'avatar',fit:'cover',data:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII='};
 node.label='Координатор відділу міжнародного співробітництва';
 s.elements[3].designCustom=true;s.elements[3].appearance={fontSize:16};
 const optimized=apply(p,await optimize({...job(p,'tree'),keepCustom:true}));
 const {project}=await decodeProject(await encodeProject(optimized));
 const saved=project.sheets[0];
 assert.deepEqual(saved.elements[2].photo,node.photo);
 assert.equal(saved.elements[3].appearance.fontSize,16);
 assert.deepEqual(saved.elements.find(e=>e.layoutRoute),optimized.sheets[0].elements.find(e=>e.layoutRoute));
 const r=renderSheet(project,saved.id,{target:'export'});
 assert.ok(!r.warnings.some(w=>w.includes('overflow: '+node.id)));
 assert.ok(r.svg.includes(node.label));
});

test('Imported people get ordinary cards and uncropped portraits, legacy conversion respects custom shapes',async()=>{
 const h=new ProjectHistory(createProject('База','LINK'));
 const logo='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=';
 const pkg=parseDatabasePackage({entities:[1,2,3,4].map(id=>({id,entity_type:14,title:'Особа '+id,logo}))});
 const {sheetId}=insertDatabasePackage(h,{revision:h.project.revision,pkg});
 const p=structuredClone(h.project),sheet=p.sheets.find(s=>s.id===sheetId);
 const [old,custom,locked,manual]=sheet.elements;
 assert.equal(old.shape,'round');
 assert.equal(old.photo.fit,'contain');
 assert.equal(old.cardDisplay.mode,'detailed');
 for(const card of sheet.elements)card.shape='person';
 custom.designCustom=true;
 locked.designLocked=true;
 p.entities.find(e=>e.id===manual.fact.id).tags=[];
 const result=await optimize({...job(p,'grid'),sheet});
 assert.deepEqual(result.changes.filter(c=>c.shape).map(c=>[c.id,c.shape]),[[old.id,'round']]);
 assert.equal(old.shape,'person');
});

import {a2Request,a2Pages} from '../src/core/a2-print.mjs';
import {printDocument} from '../desktop/vector-pdf.mjs';
test('A2 overview keeps the visible graph, minimum point size and a separate link index',async()=>{
 const p=sample(121),s=p.sheets[0];
 s.elements[0].label='Картка <1> & тест';
 s.elements[1].cardDisplay.summary='SECRET';
 const before=structuredClone(p),job=a2Request(p,s);
 assert.ok(!JSON.stringify(job).includes('SECRET'));
 const result=await optimize(structuredClone(job));
 assert.equal(result.boxes.size,121);
 assert.equal(result.paths.size,s.elements.length-121);
 const pages=a2Pages(job,result,(s,size)=>s.length*size*.55);
 assert.ok(pages.length>=2);
 assert.match(pages[0].svg,/&lt;1&gt; &amp;/);
 assert.equal((pages[0].svg.match(/<polyline /g)||[]).length,2*result.paths.size);
 assert.equal((pages.slice(1).map(a=>a.svg).join('').match(/Ділові партнери/g)||[]).length,120);
 assert.match(printDocument(pages),/ATLAS/);
 for(const page of pages){
  assert.ok(Math.abs(page.pw*25.4/72-594)<.01&&Math.abs(page.ph*25.4/72-420)<.01);
  for(const m of page.svg.matchAll(/font-size="([\d.]+)"/g))assert.ok(+m[1]>=10);
 }
 assert.deepEqual(p,before);
 s.layers[0].visible=false;
 assert.throws(()=>a2Request(p,s));
 const large=sample(122);
 assert.throws(()=>a2Request(large,large.sheets[0]));
});

test('Auto alternatives are isolated proposals, skipped for manual or partial layouts',async()=>{
 const p=sample(12),input={...job(p),compare:true},copy=structuredClone(input);
 const result=await optimize(input);
 assert.deepEqual(input,copy);
 assert.deepEqual(result.errors,[]);
 assert.ok(result.alternatives.some(x=>x.method==='compact'));
 for(const variant of result.alternatives)apply(p,variant);
 assert.deepEqual((await optimize({...input,mode:'grid'})).alternatives,[]);
 assert.deepEqual((await optimize({...input,ids:[input.sheet.elements[0].id]})).alternatives,[]);
 input.sheet.elements[12].connection={mode:'manual',waypoints:[{x:50,y:50}]};
 assert.deepEqual((await optimize(input)).alternatives,[]);
});
