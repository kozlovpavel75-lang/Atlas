import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createProject, makeEntity } from '../src/core/project.mjs';
import { encodeProject, decodeProject, saveProjectFile, readProjectFile, saveRecovery, writeAtomic } from '../src/core/container.mjs';

const password='example-strong-passphrase';
const fixture=()=>{
  const project=createProject('Приватний проєкт','GEO');
  const entity=makeEntity('SECRET-ENTITY-TEST');
  project.entities.push(entity);
  project.resources.push({id:'photo',kind:'attachment',name:'SECRET-FILE',storage:'binary'});
  entity.resourceIds.push('photo');
  return {project,blobs:new Map([['photo',Buffer.from('SECRET-BINARY-TEST')]])};
};
const temporary=async t=>{const dir=await mkdtemp(path.join(tmpdir(),'atlas-test-'));t.after(()=>rm(dir,{recursive:true,force:true}));return dir;};

test('plain portable container preserves Unicode, metadata and binary attachment',async()=>{
  const {project,blobs}=fixture();const bytes=await encodeProject(project,{blobs});
  const decoded=await decodeProject(bytes);assert.deepEqual(decoded.project,project);assert.deepEqual(decoded.blobs,blobs);
});
test('password protects manifest and binary data; random salt and nonce',async()=>{
  const {project,blobs}=fixture();const a=await encodeProject(project,{blobs,password});const b=await encodeProject(project,{blobs,password});
  for(const marker of ['SECRET-ENTITY-TEST','SECRET-FILE','SECRET-BINARY-TEST','Приватний проєкт'])assert.equal(a.includes(Buffer.from(marker)),false);
  assert.notDeepEqual(a,b);const decoded=await decodeProject(a,{password});assert.deepEqual(decoded.project,project);assert.deepEqual(decoded.blobs,blobs);
  await assert.rejects(decodeProject(a),/password/);await assert.rejects(decodeProject(a,{password:'incorrect'}),/Wrong password/);
  a[a.length-1]^=1;await assert.rejects(decodeProject(a,{password}),/damaged/);
});
test('plain corruption, truncation, unknown version and unexpected downgrade rejected',async()=>{
  const {project,blobs}=fixture();const original=await encodeProject(project,{blobs});const damaged=Buffer.from(original);damaged[60]^=1;
  await assert.rejects(decodeProject(damaged),/checksum/);await assert.rejects(decodeProject(original.subarray(0,20)),/truncated/);
  const unknown=Buffer.from(original);unknown[8]=99;await assert.rejects(decodeProject(unknown),/Unsupported/);
  await assert.rejects(decodeProject(original,{password}),/Expected an encrypted/);
});
test('missing and unexpected binary attachments cannot be saved',async()=>{
  const {project,blobs}=fixture();await assert.rejects(encodeProject(project),/Missing binary/);
  blobs.set('orphan',Buffer.from('bad'));await assert.rejects(encodeProject(project,{blobs}),/Unexpected binary/);
});
test('invalid references, unsafe JSON, non-finite numbers and budget rejected',async()=>{
  const {project,blobs}=fixture();const bytes=await encodeProject(project,{blobs});
  await assert.rejects(decodeProject(bytes,{limit:128}),/budget/);await assert.rejects(encodeProject(project,{blobs,limit:128}),/budget/);
  project.entities[0].sourceIds=['missing'];await assert.rejects(encodeProject(project,{blobs}),/Missing reference/);project.entities[0].sourceIds=[];
  project.entities[0].fields=[JSON.parse('{"__proto__":{"bad":true}}')];await assert.rejects(encodeProject(project,{blobs}),/Unsafe JSON key/);
  project.entities[0].fields=[Infinity];await assert.rejects(encodeProject(project,{blobs}),/Invalid JSON value/);
});
test('atomic save and transfer to another directory; failed validation preserves previous file',async t=>{
  const dir=await temporary(t),{project,blobs}=fixture(),file=path.join(dir,'demo.atlas');
  await saveProjectFile(file,project,{blobs});const before=await readFile(file);
  project.entities[0].sourceIds=['missing'];await assert.rejects(saveProjectFile(file,project,{blobs}),/Missing reference/);assert.deepEqual(await readFile(file),before);
  const other=path.join(dir,'new-machine');await mkdir(other);const moved=path.join(other,'demo.atlas');await writeFile(moved,before);
  assert.deepEqual((await readProjectFile(moved)).blobs,blobs);await assert.rejects(readProjectFile(moved,{limit:128}),/budget/);
  assert.deepEqual((await readdir(dir)).sort(),['demo.atlas','new-machine']);
});
test('failed rename cleans temporary file',async t=>{
  const dir=await temporary(t),target=path.join(dir,'directory');await mkdir(target);await assert.rejects(writeAtomic(target,Buffer.from('data')));
  assert.deepEqual(await readdir(dir),['directory']);
});
test('encrypted recovery snapshots rotate, open independently and do not accept plain backups',async t=>{
  const dir=await temporary(t),{project,blobs}=fixture();
  for(let i=0;i<3;i++){project.revision=i;await saveRecovery(dir,project,{blobs,password,keep:2});}
  const base=path.join(dir,project.id),names=await readdir(base);assert.equal(names.length,2);
  const revisions=[];for(const name of names){const file=path.join(base,name);assert.equal((await readFile(file)).includes(Buffer.from('SECRET-BINARY-TEST')),false);const item=await readProjectFile(file,{password});revisions.push(item.project.revision);assert.deepEqual(item.blobs,blobs);}
  assert.deepEqual(revisions.sort(),[1,2]);await assert.rejects(saveRecovery(dir,project,{blobs,keep:2}),/protection changed/);
  assert.equal((await readdir(base)).length,2);
});
test('plain recovery cannot silently become encrypted with old plain copies remaining',async t=>{
  const dir=await temporary(t),{project,blobs}=fixture();await saveRecovery(dir,project,{blobs});
  await assert.rejects(saveRecovery(dir,project,{blobs,password}),/protection changed/);
});
