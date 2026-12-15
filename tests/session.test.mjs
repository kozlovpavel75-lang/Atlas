import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createProject,makeEntity} from '../src/core/project.mjs';
import {ProjectHistory} from '../src/core/history.mjs';
import {ProjectSession} from '../src/core/session.mjs';
import {encodeProject,decodeProject,readProjectFile} from '../src/core/container.mjs';
const fixture=()=>{const p=createProject('Session','LINK');p.entities.push(makeEntity('PRIVATE-ORIGINAL'));return p;};
const rename=(p,label)=>({action:'replace',collection:'entities',id:p.entities[0].id,record:{...p.entities[0],label}});
const temp=async t=>{const dir=await mkdtemp(path.join(tmpdir(),'atlas-session-'));t.after(()=>rm(dir,{recursive:true,force:true}));return dir;};
test('history persists undo and redo stacks across reopen',async t=>{
  const dir=await temp(t),file=path.join(dir,'project.atlas'),s=new ProjectSession(fixture());
  s.commit('Edit 1',[rename(s.project,'B')]);s.commit('Edit 2',[rename(s.project,'C')]);s.undo();await s.save(file);
  const r=await ProjectSession.open(file);assert.equal(r.project.entities[0].label,'B');assert.equal(r.canRedo,true);assert.equal(r.canUndo,true);r.redo();assert.equal(r.project.entities[0].label,'C');r.undo();r.undo();assert.equal(r.project.entities[0].label,'PRIVATE-ORIGINAL');assert.equal(r.journal.at(-1).action,'undo');
});
test('encrypted session and recovery contain no plaintext historical labels',async t=>{
  const dir=await temp(t),file=path.join(dir,'secret.atlas'),password='test password',s=new ProjectSession(fixture(),{password});s.commit('PRIVATE-JOURNAL',[rename(s.project,'PRIVATE-CURRENT')]);await s.save(file);const recovery=await s.recover(dir);
  for(const f of [file,recovery]){const bytes=await readFile(f);for(const marker of ['PRIVATE-ORIGINAL','PRIVATE-CURRENT','PRIVATE-JOURNAL'])assert.equal(bytes.includes(Buffer.from(marker)),false);const r=await ProjectSession.open(f,{password});r.undo();assert.equal(r.project.entities[0].label,'PRIVATE-ORIGINAL');}
  await assert.rejects(ProjectSession.open(file,{password:'bad'}),/Wrong password/);
});
test('history can be omitted intentionally and earlier containers still open',async t=>{
  const dir=await temp(t),file=path.join(dir,'no-history.atlas'),p=fixture(),s=new ProjectSession(p);s.commit('Edit',[rename(s.project,'B')]);await s.save(file,{includeHistory:false});const r=await ProjectSession.open(file);assert.equal(r.canUndo,false);assert.equal(r.project.entities[0].label,'B');assert.equal((await readProjectFile(file)).history,undefined);assert.deepEqual((await decodeProject(await encodeProject(p))).project,p);
});
test('saved history rejects wrong revision, invalid operations and excessive budget',async()=>{
  const h=new ProjectHistory(fixture());h.commit('Edit',[rename(h.project,'B')]);const snapshot=h.snapshot();assert.throws(()=>ProjectHistory.restore(h.project,{...snapshot,revision:0}),/Invalid saved history/);assert.throws(()=>ProjectHistory.restore(h.project,{...snapshot,bytes:1}),/Invalid saved history/);const malformed=structuredClone(snapshot);malformed.undo[0].ops[0].id='missing';await assert.rejects(encodeProject(h.project,{history:malformed}),/Unknown record/);
});
test('session queues writes with captured revisions and recovers after failure',async t=>{
  const dir=await temp(t),file=path.join(dir,'queued.atlas'),s=new ProjectSession(fixture());s.commit('First',[rename(s.project,'B')]);const first=s.save(file);s.commit('Second',[rename(s.project,'C')]);const second=s.save(file);await Promise.all([first,second]);assert.equal((await ProjectSession.open(file)).project.entities[0].label,'C');await assert.rejects(s.save(path.join(dir,'missing','x.atlas')));await s.save(file);assert.equal((await ProjectSession.open(file)).canUndo,true);
});
test('binary attachment history cannot be saved without versioned bytes',async()=>{
  const p=fixture(),resource={id:'attachment',kind:'image',storage:'binary'};p.resources.push(resource);const h=new ProjectHistory(p);h.commit('Delete',[{action:'remove',collection:'resources',id:resource.id}]);await assert.rejects(encodeProject(h.project,{history:h.snapshot()}),/versioned attachments/);const s=new ProjectSession(p,{blobs:new Map([[resource.id,Buffer.from('bytes')]])});assert.throws(()=>s.commit('Delete',[{action:'remove',collection:'resources',id:resource.id}]),/versioned attachments/);
});
