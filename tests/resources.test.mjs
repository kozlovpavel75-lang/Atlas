import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createProject} from '../src/core/project.mjs';
import {ProjectSession} from '../src/core/session.mjs';
import {readProjectFile} from '../src/core/container.mjs';
const resource=id=>({id,kind:'image',storage:'binary',name:id});
const add=id=>({action:'insert',collection:'resources',record:resource(id)});
const remove=id=>({action:'remove',collection:'resources',id});
const bytes=(id,value)=>new Map([[id,Buffer.from(value)]]);
const temp=async t=>{const dir=await mkdtemp(path.join(tmpdir(),'atlas-res-'));t.after(()=>rm(dir,{recursive:true,force:true}));return path.join(dir,'p.atlas');};
test('deleted resource can be restored across encrypted save and reopen',async t=>{
  const file=await temp(t),password='password test',s=new ProjectSession(createProject('P'),{password});
  s.commit('Add',[add('v1')],{blobs:bytes('v1','PRIVATE-OLD-BYTES')});s.commit('Delete',[remove('v1')]);
  assert.throws(()=>s.readResource('v1'),/Unknown current/);await s.save(file);
  assert.equal((await readFile(file)).includes(Buffer.from('PRIVATE-OLD-BYTES')),false);
  const r=await ProjectSession.open(file,{password});r.undo();assert.equal(r.readResource('v1').toString(),'PRIVATE-OLD-BYTES');r.redo();assert.throws(()=>r.readResource('v1'),/Unknown current/);
});
test('replacement uses new ID, undo and redo retain both versions',async t=>{
  const file=await temp(t),s=new ProjectSession(createProject('P'));
  s.commit('Add',[add('v1')],{blobs:bytes('v1','old')});s.commit('Replace',[remove('v1'),add('v2')],{blobs:bytes('v2','new')});s.undo();await s.save(file);
  const r=await ProjectSession.open(file);assert.equal(r.readResource('v1').toString(),'old');r.redo();assert.equal(r.readResource('v2').toString(),'new');r.undo();assert.equal(r.readResource('v1').toString(),'old');
});
test('omitting history removes unused old binary contents',async t=>{
  const file=await temp(t),s=new ProjectSession(createProject('P'));s.commit('Add',[add('v1')],{blobs:bytes('v1','PRIVATE-REMOVED-BYTES')});s.commit('Delete',[remove('v1')]);await s.save(file,{includeHistory:false});assert.equal((await readFile(file)).includes(Buffer.from('PRIVATE-REMOVED-BYTES')),false);assert.equal((await readProjectFile(file)).blobs.size,0);
});
test('invalid transactions do not modify resources, and byte copies are isolated',()=>{
  const s=new ProjectSession(createProject('P'));assert.throws(()=>s.commit('Missing',[add('v1')]),/Missing binary/);assert.equal(s.project.resources.length,0);
  const input=bytes('v1','original');s.commit('Add',[add('v1')],{blobs:input});input.get('v1').fill(0);s.readResource('v1').fill(0);assert.equal(s.readResource('v1').toString(),'original');
  assert.throws(()=>s.commit('Reuse',[remove('v1'),add('v1')],{blobs:bytes('v1','bad')}),/already retained/);assert.equal(s.readResource('v1').toString(),'original');
});
test('new branch after undo discards old redo bytes',async t=>{
  const file=await temp(t),s=new ProjectSession(createProject('P'));s.commit('Add',[add('v1')],{blobs:bytes('v1','discarded')});s.undo();s.commit('Add new',[add('v2')],{blobs:bytes('v2','kept')});await s.save(file);const r=await readProjectFile(file);assert.deepEqual([...r.blobs.keys()],['v2']);
});
