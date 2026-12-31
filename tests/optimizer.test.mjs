import {suggestPaper,layoutQuality,fillTypography,expandCards} from '../src/studio/design.mjs';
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


test('Adaptive page sizing is opt-in at worker boundary and leaves manual layouts alone',async()=>{
 const p=sample(9),input={...job(p),adaptive:true,compare:true},before=structuredClone(input);
 const proposals=(await optimize(input)).alternatives.filter(a=>a.method==='adaptive');
 assert.equal(proposals.length,3);
 const rotate=await optimize({...input,autoOrientation:true});
 assert.equal(rotate.alternatives.filter(a=>a.method==='adaptive').length,6);
 for(const option of proposals){
  const sheet=apply(p,option).sheets[0],captions=[];
  renderSheet({...p,sheets:[sheet]},sheet.id,{target:'export',onCaption:b=>captions.push(b)});
  const expanded=expandCards(option,p.sheets[0],captions,true);
  const fitted=fillTypography(expanded,p.sheets[0],p,s=>s.length*7.5,true);
  const result=apply(p,fitted).sheets[0];
  const shapes=result.elements.filter(e=>e.kind==='shape');
  for(const [i,{geometry:a}] of shapes.entries())for(const {geometry:b} of shapes.slice(i+1))
   assert.ok(a.x+a.w<=b.x||b.x+b.w<=a.x||a.y+a.h<=b.y||b.y+b.h<=a.y);
  for(const e of result.elements.filter(e=>e.layoutRoute)){
   const g=id=>shapes.find(n=>n.id===id).geometry;
   assert.ok(activeLayoutPath(e,g(e.from),g(e.to),()=>shapes.filter(n=>n.id!==e.from&&n.id!==e.to).map(n=>n.geometry)));
  }
 }
 assert.deepEqual(input,before);
 for(const override of [{mode:'circle'},{adaptive:false},{ids:[input.sheet.elements[0].id]}]){
  const r=await optimize({...input,...override});
  assert.ok(!r.alternatives.some(a=>a.method==='adaptive'));
 }
});

test('Adaptive cards fill spare print space and respect screen orientation and custom styling',async()=>{
 const p=sample(6),s=p.sheets[0];
 s.elements=s.elements.slice(0,6);
 for(const e of s.elements){delete e.cardDisplay;e.label='АТЛАС';}
 const input={...job(p),adaptive:true,keepCustom:true};
 for(const frame of [{paper:'A2',margin:10,landscape:true},{paper:'FHD',margin:0,landscape:false},null]){
  const r=await optimize({...input,frame,canvasRatio:.65});
  const options=r.alternatives.filter(a=>a.method==='adaptive');
  assert.ok(options.length);
  const metrics=info=>{
   const next=apply(p,info);
   return layoutQuality(renderSheet(next,s.id,{target:'export'}),info);
  };
  if(frame){
   const start=metrics(r),scores=options.map(metrics);
   assert.ok(scores.some(q=>q.fill>start.fill&&q.size>start.size&&!q.cut),JSON.stringify({start,scores}));
  }else assert.ok(options.every(o=>!o.frame));
 }
 s.elements[0].designCustom=true;
 const custom=(await optimize(input)).alternatives[0].changes.find(e=>e.id===s.elements[0].id);
 assert.equal(custom.geometry.w,s.elements[0].geometry.w);
 assert.equal(custom.geometry.h,s.elements[0].geometry.h);
});

test('smallest readable paper uses actual captions, one margin and both orientations',()=>{
 const result={bounds:{w:5000,h:5000},contentBounds:{x:0,y:0,w:500,h:260},svg:'<text font-size="30">A</text><text font-size="10">B</text>'};
 for(const [width,paper] of [[500,'A5'],[700,'A4'],[1100,'A3'],[1500,'A2'],[2200,'A1'],[3200,'A0'],[4000,undefined]]){
  result.contentBounds.w=width;
  const pick=suggestPaper(result,10,false);
  assert.equal(pick?.frame.paper,paper);
  if(pick){assert.ok(pick.pt>=9);assert.equal(pick.frame.landscape,true);}
 }
 result.contentBounds={x:30,y:-100,w:260,h:500};
 assert.deepEqual(suggestPaper(result).frame,{paper:'A5',landscape:false,margin:10});
 assert.equal(suggestPaper(result,20).frame.paper,'A4');
 assert.equal(suggestPaper({...result,svg:'<svg/>'}),null);
});

test('paper suggestion survives actual SVG export with same geometry',()=>{
 for(const count of [1,4,12,30]){
  const p=sample(count),s=p.sheets[0];
  const render=()=>renderSheet(p,s.id,{target:'export'});
  const r=render(),pick=suggestPaper(r);
  if(!pick){assert.ok(count>=12);continue;}
  s.printFrame=pick.frame;
  const q=layoutQuality(render(),{frame:pick.frame});
  assert.ok(Math.abs(q.size-pick.pt)<1e-6);
  assert.deepEqual(suggestPaper(render()),pick);
 }
});

test('groups use actual page counts, with no fixed A2 default',async()=>{
 const {analyticalGroups,groupPaper,groupPages}=await import('../src/core/analytical-groups.mjs');
 const measure=(t,size)=>t.length*size*.55;
 for(const count of [2,22,56]){
  const p=sample(count),model=analyticalGroups(p,p.sheets[0]);
  const choice=groupPaper(model,measure);
  assert.equal(choice.count,1);
  if(count===2)assert.equal(choice.paper,'A5');
  assert.equal(groupPages(model,{...choice,measure}).length,1);
  for(const paper of ['A5','A4','A3','A2','A1','A0']){
   if(paper===choice.paper)break;
   for(const landscape of [true,false])assert.ok(groupPages(model,{paper,landscape,measure}).length>1);
  }
 }
});

test('independent engines return routable positions and keep user content intact',async()=>{
 const p=sample(13),s=p.sheets[0];
 s.elements=s.elements.filter(e=>e.kind==='shape'||e.to!==s.elements[12].id&&e.from!==s.elements[12].id);
 const input={...job(p),portfolio:true},before=structuredClone(input);
 const result=await optimize(input);
 assert.deepEqual(input,before);
 assert.deepEqual(result.errors,[]);
 assert.deepEqual(result.alternatives.map(a=>a.method),['dot','sfdp','cola','pack']);
 for(const option of result.alternatives){
  const next=apply(p,option);
  assert.deepEqual(next.sheets[0].elements.map(e=>e.label),s.elements.map(e=>e.label));
  const boxes=option.changes.map(e=>e.geometry).filter(Boolean);
  for(const [i,a] of boxes.entries())for(const b of boxes.slice(i+1))
   assert.ok(a.x+a.w<=b.x||a.y+a.h<=b.y||b.x+b.w<=a.x||b.y+b.h<=a.y);
 }
 s.elements[0].pinned=true;
 assert.equal((await optimize({...job(p),portfolio:true})).alternatives.length,0);
});

test('profiles preserve data, protect pinned cards and restore full detail',async()=>{
 const {profiledSheet}=await import('../src/studio/design.mjs');
 const {layoutCard}=await import('../src/core/render.mjs');
 const {rememberDesign,recallDesign}=await import('../src/core/presentation.mjs');
 const p=sample(18),s=p.sheets[0];
 s.elements[15].pinned=true;s.elements[16].designCustom=true;
 const balanced=profiledSheet(s,'balanced',true,true),brief=profiledSheet(s,'presentation',true,true);
 assert.ok(balanced.elements.some(e=>e.layoutDetail));
 assert.ok(!balanced.elements[0].layoutDetail);
 for(const index of [15,16])assert.equal(brief.elements[index],s.elements[index]);
 assert.equal(layoutCard(brief.elements[17]).cardDisplay.mode,'compact');
 assert.deepEqual(brief.elements[17].cardDisplay,s.elements[17].cardDisplay);
 const restored=profiledSheet(brief,'detailed',true,true);
 assert.deepEqual(restored,s);
 const saved=rememberDesign(brief,'Short');
 assert.equal(recallDesign({...restored,designVariants:saved.designVariants},0).elements[17].layoutDetail,'name');
 validateProject({...p,sheets:[saved]});
});
test('shared captions separate direction and status and retain a full key',async()=>{
 const {sharedCaptions}=await import('../src/core/render.mjs');
 const rows=Array.from({length:6},(_,i)=>({from:'a',to:i,id:i,layoutCodes:true,confidence:i===4?'confirmed':'unverified'}));
 rows[5].connection={arrow:'start'};
 const group=list=>sharedCaptions(list,()=> 'same caption',e=>e);
 assert.deepEqual([...group(rows).values()],['[1] same caption','[1]','[1]','[1]']);
 assert.equal(group(rows.slice(1)).get(1),'[1] same caption');
 assert.equal(group(rows.slice(2)).size,0);
});

test('portfolio weighs readability and shared segments but rejects lost content',async()=>{
 const {portfolioRank}=await import('../src/studio/design.mjs');
 const base={cut:0,missing:0,fallback:0,labels:0,size:4,mean:5.4,fill:.28,crossings:205,shared:0,cost:2000};
 const larger={...base,size:4.8,mean:6.4,fill:.25,crossings:201,shared:2};
 assert.ok(portfolioRank(larger,base,9,167)<0);
 for(const issue of ['cut','missing','fallback','labels'])assert.ok(portfolioRank({...larger,[issue]:1},base,9,167)>0);
});

test('local refinement uses the winning geometry and never edits the input or pinned routes',async()=>{
 const p=sample(18),input={...job(p),portfolio:true,adaptive:true,keepCustom:true};
 const first=await optimize(input);
 const print=first.alternatives.find(a=>a.print);
 assert.ok(print);
 for(const patch of print.changes){
  if(patch.geometry){
   assert.ok(patch.appearance.fontSize>=36);
   assert.ok(patch.appearance.cardText.every(t=>t.size>=30));
  }else assert.equal(patch.appearance.fontSize,27);
 }
 const request={...input,refine:first.changes},snapshot=structuredClone(request);
 const result=await optimize(request);
 assert.deepEqual(request,snapshot);
 assert.deepEqual(result.errors,[]);
 assert.ok(result.tested>0);
 assert.deepEqual(result.alternatives[0].changes.filter(e=>e.geometry).map(e=>e.geometry),
  first.changes.filter(e=>e.geometry).map(e=>e.geometry));
 assert.ok(result.alternatives.some(a=>a.method==='local'));
 assert.ok(result.alternatives.some(a=>a.method==='tight'));
 for(const option of result.alternatives){
  const next=apply(p,option),items=next.sheets[0].elements,shapes=items.filter(e=>e.kind==='shape');
  for(const [i,{geometry:a}] of shapes.entries())for(const {geometry:b} of shapes.slice(i+1))
   assert.ok(a.x+a.w<=b.x||a.y+a.h<=b.y||b.x+b.w<=a.x||b.y+b.h<=a.y);
  for(const e of items.filter(e=>e.layoutRoute)){
   const others=shapes.filter(n=>n.id!==e.from&&n.id!==e.to).map(n=>n.geometry);
   assert.ok(routeClear(e.layoutRoute.points,others,4));
  }
 }
 assert.equal((await optimize({...request,ids:[input.sheet.elements[0].id]})).attempts,0);
 input.sheet.elements[0].pinned=true;
 assert.equal((await optimize(request)).attempts,0);
});

test('shared trunks are temporary and only join matching clear terminal segments',async()=>{
 const {fanRoutes}=await import('../src/core/render.mjs');
 const items=new Map(),paths=new Map(),codes=new Map();
 for(const id of [1,2,3]){
  items.set(id,{id,from:id,to:0,layoutRoute:{fan:true}});
  paths.set(id,[{x:160,y:id*40},{x:0,y:id*40}]);
  codes.set(id,id===1?'[1] partners':'[1]');
 }
 const original=structuredClone(paths);
 assert.equal(fanRoutes(paths,items,codes,new Map([[4,{x:22,y:55,w:22,h:10}]])).size,0);
 codes.set(3,'[2]');
 assert.equal(fanRoutes(paths,items,codes,new Map()).size,0);
 assert.deepEqual(paths,original);
 codes.set(3,'[1]');
 assert.equal(fanRoutes(paths,items,codes,new Map()).size,3);
 for(const id of paths.keys()){
  assert.deepEqual(paths.get(id)[0],original.get(id)[0]);
  assert.deepEqual(paths.get(id).at(-1),original.get(2).at(-1));
 }
});

test('a smaller readable paper wins over slight cosmetic gains, never over clipped text',async()=>{
 const {portfolioRank}=await import('../src/studio/design.mjs');
 const a={paperRank:1,cut:0,missing:0,fallback:0,labels:0,size:9,mean:11,fill:.47,crossings:4,shared:0,cost:200};
 const b={...a,paperRank:2,fill:.53,crossings:3};
 assert.ok(portfolioRank(a,b,9,12)<0);
 assert.ok(portfolioRank({...a,cut:1},b,9,12)>0);
});

test('Uniform cards reflow long titles before routing, including alternative layouts',async()=>{
 const p=sample(14),s=p.sheets[0];
 s.elements[1].shape='person';
 s.elements[2].label='Регіональне управління міжнародного транспортного сполучення';
 s.elements[3].cardDisplay={mode:'compact',summary:''};
 const input={...job(p),uniform:true,adaptive:true,portfolio:true,compare:true},before=structuredClone(input);
 const result=await optimize(input);
 assert.deepEqual(input,before);
 const pass=await optimize({...input,refine:result.changes});
 assert.ok(pass.alternatives.length&&result.alternatives.some(a=>a.method==='adaptive'));
 for(const candidate of [result,...result.alternatives,...pass.alternatives]){
  const cards=candidate.changes.filter(e=>e.geometry);
  assert.equal(cards.length,14);
  assert.equal(new Set(cards.map(e=>[e.geometry.w,e.geometry.h,e.shape,e.appearance.fontSize].join())).size,1);
  assert.equal(cards[0].shape,'round');
  const out=apply(p,candidate);
  assert.equal(out.sheets[0].elements[2].label,s.elements[2].label);
  assert.ok(!renderSheet(out,s.id,{target:'export'}).warnings.some(w=>w.startsWith('Card title overflow')));
 }
});

test('Uniform layout preserves fixed geometry, custom designs and source fields',async()=>{
 const {profiledSheet}=await import('../src/studio/design.mjs');
 const p=sample(15),s=p.sheets[0];
 s.elements[1].pinned=true;s.elements[2].designCustom=true;s.elements[3].designLocked=true;
 const preview=profiledSheet(s,'balanced',true,true,true);
 assert.equal(preview.elements[0].layoutDetail,'name');
 assert.deepEqual(profiledSheet(preview,'detailed',true,true,true),s);
 const result=await optimize({...job(p),uniform:true,keepCustom:true});
 const out=apply(p,result).sheets[0];
 assert.deepEqual(out.elements[1],s.elements[1]);
 for(const i of [2,3])for(const key of ['w','h'])assert.equal(out.elements[i].geometry[key],s.elements[i].geometry[key]);
 assert.equal(out.elements[4].shape,'round');
});

test('Editor reveals shortened card summaries without embedding them in the simplified export',()=>{
 const p=sample(2),s=p.sheets[0],n=s.elements[0];
 n.cardDisplay.summary='Контроль <деталей>';n.layoutDetail='name';
 for(const pixelsPerUnit of [.12,1])assert.match(renderSheet(p,s.id,{pixelsPerUnit}).svg,/Контроль &lt;деталей&gt;/);
 assert.doesNotMatch(renderSheet(p,s.id,{target:'export'}).svg,/Контроль/);
});
