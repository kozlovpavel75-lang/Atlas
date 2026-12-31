import test from 'node:test';
import assert from 'node:assert/strict';
import {analyticalGroups,groupPages} from '../src/core/analytical-groups.mjs';
import {createProject,validateProject} from '../src/core/project.mjs';
import {encodeProject,decodeProject} from '../src/core/container.mjs';
import {isStudioAsset} from '../desktop/studio-assets.cjs';

function sample(count,pairs){
 const p=createProject('Project','LINK'),s=p.sheets[0],layerId=s.layers[0].id;
 const common={layerId,resourceIds:[]};
 for(let i=0;i<count;i++)s.elements.push({...common,kind:'shape',shape:'rect',id:'n'+i,label:'Example & <item> '+i,geometry:{x:i*150,y:0,w:120,h:60}});
 pairs.forEach(([from,to,arrow='end',label='Same'],i)=>s.elements.push({...common,id:'e'+i,kind:'connector',label,from:'n'+from,to:'n'+to,connection:{mode:'straight',waypoints:[],arrow}}));
 return p;
}
const measure=(t,s)=>t.length*s*.57;
test('visible graph only, both endpoints, reversed and parallel links, manual reassignment',async()=>{
 const p=sample(7,[[1,0],[2,0],[0,3,'start'],[3,0],[4,0,'both'],[5,6,'none'],[6,0]]);
 const s=p.sheets[0];s.elements.at(-1).style={opacity:0};
 const initial=structuredClone(s),model=analyticalGroups(p,s);
 assert.equal(model.links.length,6);
 assert.deepEqual(model.nodes.get('n3').links.map(e=>e.id),['e2','e3']);
 assert.equal(model.nodes.get('n3').links.length,2);
 assert.equal(model.nodes.get('n4').links[0].arrow,'↔');
 const pages=groupPages(model,{measure});
 assert.match(pages[0].svg,/&amp; &lt;item&gt;/);
 assert.equal((pages[0].svg.match(/Same/g)||[]).length,12);
 assert.deepEqual(initial,s);
 s.analyticalView={paper:'A2',landscape:true,moves:[['n3',null]]};
 const restored=(await decodeProject(await encodeProject(p))).project;
 const view=analyticalGroups(restored,restored.sheets[0],restored.sheets[0].analyticalView.moves);
 assert.equal(view.nodes.get('n3').group,null);
 assert.equal(view.links.length,6);
 assert.deepEqual(s.elements,initial.elements);
 s.analyticalView.moves=[['a',{}]];
 assert.throws(()=>validateProject(p));
});
test('different topologies, multiple pages and no card split at a column boundary',()=>{
 for(const [n,pairs] of [[1,[]],[17,[]],[121,Array.from({length:120},(_,i)=>[i,i+1])],[60,Array.from({length:59},(_,i)=>[i+1,0])]]){
  const p=sample(n,pairs),model=analyticalGroups(p,p.sheets[0]);
  for(const paper of ['A5','A2','A0']){
   const pages=groupPages(model,{measure,paper,landscape:false});
   const ids=pages.flatMap(page=>page.hits.map(h=>h.id).filter(Boolean));
   assert.equal(new Set(ids).size,n);assert.equal(ids.length,n);
   for(const page of pages){
    assert.ok(page.hits.every(h=>h.y+h.h<=page.ph-36));
    assert.ok([...page.svg.matchAll(/font-size="([\d.]+)"/g)].every(m=>+m[1]>=10));
   }
  }
 }
});
test('all print and group modules resolve in desktop',()=>{
 for(const path of ['/core/a2-print.mjs','/core/analytical-groups.mjs','/studio/analytical-groups.mjs'])assert.ok(isStudioAsset(path));
});
test('outgoing star keeps directions on leaf cards and all links fit',()=>{
 const p=sample(121,Array.from({length:120},(_,i)=>[0,i+1]));
 const model=analyticalGroups(p,p.sheets[0]);
 const pages=groupPages(model,{measure});
 assert.equal((pages.map(p=>p.svg).join('').match(/← [^<]*[0-9]{3}</g)||[]).length,120);
 assert.ok(model.links.every(e=>e.from==='n0'&&e.arrow==='→'));
});
test('Both endpoints display the same record, with relative directions and no inferred neighbours',()=>{
 const p=sample(5,[[0,1,'end','Дружній зв’язок'],[2,1,'end',"Дружній зв'язок"],[2,3,'end','Бізнес-партнери'],[4,1,'start','Володіє'],[0,4,'none','Інше'],[2,4,'both','Обмін'],[1,4,'end','Батько']]);
 const s=p.sheets[0],before=structuredClone(p);
 const model=analyticalGroups(p,s);
 const row=(i,id)=>model.nodes.get('n'+i).links.find(l=>l.id==='e'+id);
 assert.equal(model.links.length,7);
 assert.equal(model.links[0].arrow,'→');
 for(const [i,[a,b,left,right]] of [[0,1,'↔','↔'],[2,1,'↔','↔'],[2,3,'↔','↔'],[4,1,'←','→'],[0,4,'—','—'],[2,4,'↔','↔'],[1,4,'→','←']].entries()){
  assert.deepEqual([row(a,i).arrow,row(b,i).arrow],[left,right]);
  assert.equal(row(a,i).to,'n'+b);
  assert.equal(row(b,i).to,'n'+a);
  assert.equal(row(a,i).status,row(b,i).status);
 }
 assert.ok(!model.nodes.get('n1').links.some(e=>e.to==='n3'));
 assert.deepEqual(p,before);
});
test('Large hubs retain both references across column and page breaks',()=>{
 const p=sample(142,Array.from({length:141},(_,i)=>[i+1,0,'end','Володіє']));
 const model=analyticalGroups(p,p.sheets[0]),pages=groupPages(model,{paper:'A5',measure});
 const svg=pages.map(p=>p.svg).join('');
 assert.equal((svg.match(/← [0-9]{3}/g)??[]).length,141);
 assert.equal((svg.match(/→ [^<]*[0-9]{3}</g)??[]).length,141);
 assert.equal(model.links.length,141);
 assert.ok(pages.every(page=>page.hits.every(h=>h.y+h.h<=page.ph-36)));
});
test('A long incoming contact list continues under the same code without losing statuses',()=>{
 const p=sample(85,Array.from({length:84},(_,i)=>[i+1,0,'end','Owner '+(i+1)+' record']));
 const model=analyticalGroups(p,p.sheets[0]);
 const pages=groupPages(model,{paper:'A5',measure,landscape:true});
 const hits=pages.flatMap(page=>page.hits.filter(h=>h.id==='n0'));
 assert.ok(hits.length>1);
 const svg=pages.map(page=>page.svg).join('');
 assert.equal((svg.match(/← [^<]*[0-9]{3}</g)??[]).length,84);
 assert.equal((svg.match(/→ [^<]*[0-9]{3}</g)??[]).length,84);
 assert.equal((svg.match(/Owner \d+ record/g)??[]).length,168);
});

test('Overview targets the correct detail sheets and includes selected fields only on request',async()=>{
 const {groupBundle}=await import('../src/core/analytical-groups.mjs');
 const {printDocument}=await import('../desktop/vector-pdf.mjs');
 const p=sample(42,Array.from({length:41},(_,i)=>[i+1,i%2,'end','Контакт']));
 const s=p.sheets[0],e=s.elements[0];
 e.cardDisplay={mode:'detailed',summary:'Опис <приклад>',fields:['Місто']};
 e.card={category:'Особа',confidence:'confirmed',fields:[{name:'Місто',value:'Київ'},{name:'Зайве',value:'Не показувати'}]};
 const model=analyticalGroups(p,s),snapshot=structuredClone(model);
 assert.doesNotMatch(groupPages(model,{measure})[0].svg,/Опис|Київ/);
 for(const paper of ['A5','A4','A3','A2','A1','A0'])for(const landscape of [true,false]){
  const pages=groupBundle(model,{measure,paper,landscape});
  assert.doesNotThrow(()=>printDocument(pages));
  const svg=pages.map(x=>x.svg).join('');
  assert.match(svg,/Опис &lt;приклад&gt;/);assert.match(svg,/Київ/);
  assert.doesNotMatch(svg,/Не показувати/);
  assert.equal((svg.match(/[→←] (?:Example )?[0-9]{3}/g)??[]).length,82);
  assert.ok([...svg.matchAll(/font-size="([\d.]+)"/g)].every(m=>Number(m[1])>=10));
  const hits=pages.flatMap(p=>p.hits);
  assert.ok(hits.some(h=>h.jump!=null));
  for(const hit of hits.filter(h=>h.jump!=null)){
   assert.ok(pages[hit.jump].hits.some(h=>h.group===hit.group&&h.id!=null&&h.jump==null));
  }
  assert.equal(new Set(hits.filter(h=>h.id!=null&&h.jump==null).map(h=>h.id)).size,42);
 }
 assert.deepEqual(model,snapshot);
});
