import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile,writeFile,realpath} from 'node:fs/promises';
import path from 'node:path';
import {tmpdir} from 'node:os';
import {StudioFiles} from '../desktop/studio-files.mjs';
import {createProject,makeEntity} from '../src/core/project.mjs';
import {ProjectHistory} from '../src/core/history.mjs';
import {encodeProject} from '../src/core/container.mjs';
const temp=async t=>{const d=await mkdtemp(path.join(tmpdir(),'atlas-studio-'));t.after(()=>rm(d,{recursive:true,force:true}));return path.join(d,'p.atlas');};
const fixture=()=>{const h=new ProjectHistory(createProject('PRIVATE TITLE','FLOW'));h.commit('Add',[{action:'insert',collection:'entities',record:makeEntity('PRIVATE FACT')}]);return h;};
const req=(h,token=null,password)=>({project:h.project,history:h.snapshot(),token,password});
test('protected native save, reopen and history; subsequent save keeps password',async t=>{const f=await temp(t),s=new StudioFiles(),h=fixture(),saved=await s.save(f,req(h,null,'strong password'));assert.equal(saved.protected,true);assert.equal((await readFile(f)).includes(Buffer.from('PRIVATE FACT')),false);h.undo();await s.save(f,req(h,saved.token));await assert.rejects(s.load(f,'wrong'),/Wrong password/);const r=await s.load(f,'strong password');const restored=ProjectHistory.restore(r.project,r.history);assert.equal(restored.canRedo,true);restored.redo();assert.equal(restored.project.entities[0].label,'PRIVATE FACT');});
test('new save cannot overwrite existing file; externally changed file is preserved',async t=>{const f=await temp(t),s=new StudioFiles(),h=fixture();const saved=await s.save(f,req(h));await assert.rejects(s.save(f,req(h)),/new filename/);await writeFile(f,'external');await assert.rejects(s.save(f,req(h,saved.token)),/new filename/);assert.equal((await readFile(f)).toString(),'external');});
test('stale token and password changes are rejected',async t=>{const f=await temp(t),s=new StudioFiles(),h=fixture(),saved=await s.save(f,req(h));await assert.rejects(s.save(f,req(h,'stale')),/Stale/);await assert.rejects(s.save(f,req(h,saved.token,'new')),/migration/);s.clear();await assert.rejects(s.save(f,req(h,saved.token)),/Stale/);});
test('binary attachments retained in main and preserved on save',async t=>{const f=await temp(t),s=new StudioFiles(),p=createProject('P','FLOW');p.resources.push({id:'pic',kind:'image',storage:'binary'});await writeFile(f,await encodeProject(p,{blobs:new Map([['pic',Buffer.from('attachment')]])}));const r=await s.load(f),h=new ProjectHistory(r.project);assert.equal(Object.hasOwn(r,'blobs'),false);await s.save(f,req(h,r.token));const bytes=await readFile(f);assert.ok(bytes.includes(Buffer.from('attachment')));});
test('malformed history fails without changing file',async t=>{const f=await temp(t),s=new StudioFiles(),h=fixture(),saved=await s.save(f,req(h));const before=await readFile(f),bad=req(h,saved.token);bad.history.revision=0;await assert.rejects(s.save(f,bad),/Invalid saved history/);assert.deepEqual(await readFile(f),before);});

test('recovery keeps protected content and history, preserves the original and rotates copies',async t=>{
  const f=await temp(t),s=new StudioFiles(),h=fixture(),root=path.join(path.dirname(f),'recovery');
  const saved=await s.save(f,req(h,null,'backup passphrase')),original=await readFile(f);
  for(let i=0;i<4;i++){
    h.commit('Change '+i,[{action:'insert',collection:'entities',record:makeEntity('Recovery private text '+i)}]);
    await s.checkpoint(root,req(h,saved.token));
  }
  const {findRecovery,checkedRecoveryPath}=await import('../desktop/studio-files.mjs');
  const latest=await findRecovery(root),{readdir}=await import('node:fs/promises');
  assert.equal((await readdir(path.dirname(latest))).length,3);
  assert.equal(await checkedRecoveryPath(root,latest),await realpath(latest));
  await assert.rejects(checkedRecoveryPath(root,f),/Invalid recovery file/);
  assert.ok(!(await readFile(latest)).includes(Buffer.from('Recovery private text')));
  await assert.rejects(s.load(latest,'wrong',{recovery:true}),/Wrong password/);
  const opened=await s.load(latest,'backup passphrase',{recovery:true});
  assert.equal(s.filename,null);
  assert.equal(ProjectHistory.restore(opened.project,opened.history).canUndo,true);
  assert.deepEqual(await readFile(f),original);
  await assert.rejects(s.save(f,req(h,opened.token)),/new filename/);
});


test('opt-in new draft snapshots recover without a prior save, then disappear after protected save',async t=>{
 const f=await temp(t),root=path.join(path.dirname(f),'drafts'),other=path.join(path.dirname(f),'regular'),s=new StudioFiles(),h=fixture();
 await assert.rejects(s.checkpoint(root,req(h)),/Save the project/);
 await s.checkpoint(root,req(h),{allowDraft:true});
 const {latestRecovery,findRecovery}=await import('../desktop/studio-files.mjs');
 const filename=await latestRecovery([other,root]);assert.ok(filename);
 const fresh=new StudioFiles(),recovered=await fresh.load(filename,undefined,{recovery:true});assert.equal(recovered.project.id,h.project.id);
 const saved=await s.save(f,req(h,null,'secret'),{draftRoot:root});assert.equal(saved.protected,true);assert.equal(await findRecovery(root),null);
 await s.checkpoint(other,req(h,saved.token));assert.ok(await latestRecovery([root,other]));assert.ok(!(await readFile(f)).includes(Buffer.from('PRIVATE FACT')));
});
test('checkpoint rotation chooses newest revision with repeated clock timestamps',async t=>{
 const f=await temp(t),root=path.join(path.dirname(f),'recovery'),s=new StudioFiles(),h=fixture(),saved=await s.save(f,req(h));
 const actual=Date.now;Date.now=()=>1800000000000;
 try{for(let i=0;i<5;i++){h.commit('Change',[{action:'insert',collection:'entities',record:makeEntity('Item '+i)}]);await s.checkpoint(root,req(h,saved.token));}}finally{Date.now=actual;}
 const {findRecovery}=await import('../desktop/studio-files.mjs');const result=await new StudioFiles().load(await findRecovery(root),undefined,{recovery:true});assert.equal(result.project.revision,h.project.revision);
});
