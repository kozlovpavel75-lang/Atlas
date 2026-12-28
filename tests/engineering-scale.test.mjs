import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {StudioFiles,findRecovery} from '../desktop/studio-files.mjs';
import {createProject,validateProject} from '../src/core/project.mjs';
import {createStudioDemo} from '../src/core/demo-project.mjs';
import {arrangeGraph} from '../src/core/composition.mjs';
import {collectSheets,pasteSheets,executeSheetOperation} from '../src/core/project-workspace.mjs';
import {ProjectHistory} from '../src/core/history.mjs';
import {rememberDesign,recallDesign} from '../src/core/presentation.mjs';
import {readContainerBytes,encodeProject,decodeProject} from '../src/core/container.mjs';
function chain(n){
 const nodes=Array.from({length:n},(_,i)=>({id:'s'+i,kind:'shape',layerId:'l',resourceIds:[],geometry:{x:1,y:2,w:120,h:60}}));
 const edges=nodes.map((e,i)=>({id:'e'+i,kind:'connector',layerId:'l',resourceIds:[],from:e.id,to:nodes[(i+1)%n].id}));
 return {layers:[{id:'l',visible:true,opacity:1}],elements:nodes.concat(edges)};
}
for(const mode of ['auto','tree','ellipse','grid'])test('10k cycle / '+mode,()=>{
 const s=chain(10000);s.elements[0].pinned=true;
 const layout=arrangeGraph(s,{mode,ratio:1.55});
 assert.equal(layout.elements[0],s.elements[0]);
 assert.equal(layout.sampleSize,360);
 const boxes=layout.elements.slice(0,10000).map(e=>e.geometry);
 const cells=new Set();
 for(const b of boxes){
  assert.ok(Number.isFinite(b.x+b.y));
  const k=Math.floor(b.x/120)+':'+Math.floor(b.y/60);
  assert.ok(!cells.has(k));cells.add(k);
 }
 assert.equal(s.elements[1].geometry.x,1);
});
test('bounded layout and cyclic components',()=>{
 assert.throws(()=>arrangeGraph(chain(10001),{mode:'grid'}),/10 000/);
 assert.equal(arrangeGraph(chain(801),{mode:'tree'}).elements.length,1602);
});
test('sheet copy retains named designs and independent element IDs',()=>{
 const p=createStudioDemo(),s=p.sheets.find(s=>s.module==='LINK');
 p.sheets[p.sheets.indexOf(s)]=rememberDesign(s,'Original');
 const h=new ProjectHistory(p);
 const r=executeSheetOperation(h,{revision:p.revision,sheetId:s.id,type:'duplicate'});
 const copy=h.project.sheets.find(t=>t.id===r.activeId);
 assert.ok(copy.designVariants[0].entries.every((e,i)=>e.id===copy.elements[i].id&&e.id!==s.elements[i].id));
 const edited=structuredClone(copy),node=edited.elements.find(e=>e.kind==='shape'&&!e.pinned&&!e.layoutPinned);
 const x=node.geometry.x;node.geometry.x+=70;
 assert.equal(recallDesign(edited,0).elements.find(e=>e.id===node.id).geometry.x,x);
});
test('all demo sheets transfer independently and undo/redo as one edit',async()=>{
 const p=createStudioDemo(),original=JSON.stringify(p);
 for(const sheet of p.sheets){
  const h=new ProjectHistory(createProject('Target')),data=collectSheets(p,sheet.id);
  const {activeId}=pasteSheets(h,data,0);assert.notEqual(activeId,sheet.id);
  assert.equal(h.project.sheets.length,1+data.sheets.length);
  assert.ok(h.project.sheets.some(s=>s.id===activeId));
  validateProject(h.project);assert.throws(()=>pasteSheets(h,data,0));
  h.undo();assert.equal(h.project.sheets.length,1);assert.equal(h.project.entities.length,0);
  h.redo();validateProject(h.project);
  const reopened=await decodeProject(await encodeProject(h.project,{history:h.snapshot()}));
  assert.deepEqual(reopened.project,h.project);
 }
 assert.equal(JSON.stringify(p),original);
});
test('binary dependencies are never silently dropped',()=>{
 const p=createProject('Test'),s=p.sheets[0];p.resources.push({id:'asset',storage:'binary'});
 s.elements.push({resourceIds:['asset']});
 assert.throws(()=>collectSheets(p,s.id),/бінарні/);
});
test('desktop saves, reopens and recovers above 64 MiB with overwrite protection',{timeout:60000},async()=>{
 const root=await mkdtemp(path.join(tmpdir(),'atlas-scale-'));
 try{
  const p=createProject('Large'),file=path.join(root,'demo.atlas'),store=new StudioFiles();
  const h=new ProjectHistory(p),history=h.snapshot();
  p.resources.push({id:'large',storage:'binary'});
  const bytes=await encodeProject(p,{history,blobs:new Map([['large',Buffer.alloc(64*1024*1024,3)]])});
  await writeFile(file,bytes);
  await assert.rejects(readContainerBytes(file,64*1024*1024),/budget/);
  const {token,project}=await store.load(file);
  await store.save(file,{token,project,history});
  await store.checkpoint(root,{token,project,history});
  const found=await findRecovery(root);
  assert.ok(found);
  await writeFile(file,'modified');
  await assert.rejects(store.save(file,{token,project,history}),/overwritten/);
  const recovered=await store.load(typeof found==='string'?found:found.filename,undefined,{recovery:true});
  assert.deepEqual(recovered.project,project);assert.equal(store.filename,null);
 }finally{await rm(root,{recursive:true,force:true});}
});
import {layoutLink} from '../src/core/link-layout.mjs';
import {previewLayout} from '../src/core/wizard.mjs';
test('LINK and quick layout respect pinned endpoints above 500 shapes',()=>{
 const p=createProject('chain','LINK'),s=p.sheets[0];
 Object.assign(s,chain(1200));s.elements[1200].connection={mode:'manual',waypoints:[{x:3,y:4}]};
 s.elements[3].layoutPinned=true;
 const ops=previewLayout(p,s.id).ops;
 assert.equal(ops.length,1197);
 assert.ok(ops.every(o=>!['s0','s1','s3'].includes(o.id)));
 const h=new ProjectHistory(p);
 assert.ok(layoutLink(h,{revision:0,sheetId:s.id,mode:'grid'}));
 for(const i of [0,1,3])assert.equal(h.project.sheets[0].elements[i].geometry.x,1);
 h.undo();assert.deepEqual(h.project.sheets,p.sheets);
});
