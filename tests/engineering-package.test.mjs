import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rm,cp} from 'node:fs/promises';
import path from 'node:path';
import {tmpdir} from 'node:os';
import {createRequire} from 'node:module';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {stageEngineering,prepareEngineeringTree,PACKAGE_DOCS,VERSION} from '../scripts/stage-engineering.mjs';
import {StudioFiles} from '../desktop/studio-files.mjs';
import {createProject,makeEntity} from '../src/core/project.mjs';
import {ProjectHistory} from '../src/core/history.mjs';
import {encodeProject,decodeProject} from '../src/core/container.mjs';
const {profilePaths,prepareProfile}=createRequire(import.meta.url)('../desktop/profile.cjs');
const temp=async t=>{const p=await mkdtemp(path.join(tmpdir(),'atlas-engineering-test-'));t.after(()=>rm(p,{recursive:true,force:true}));return p;};
const app=(root,exePath)=>{const calls={};return {calls,getPath:k=>k==='exe'?exePath:root,setPath:(k,v)=>{calls[k]=v;},setAppLogsPath:v=>{calls.logs=v;}};};
test('standard profile isolated; portable paths follow relocated executable',async t=>{const root=await temp(t),a=path.join(root,'A','ATLAS.exe'),b=path.join(root,'B','ATLAS.exe');assert.equal(profilePaths({exePath:a,appData:root,portable:false}).userData,path.join(root,'ATLAS Engineering','profile'));for(const exe of [a,b]){await mkdir(path.dirname(exe));await writeFile(path.join(path.dirname(exe),'portable.mode'),'');const fake=app(root,exe),r=prepareProfile(fake);assert.equal(r.portable,true);assert.equal(fake.calls.userData,path.join(path.dirname(exe),'data','profile'));assert.equal(fake.calls.sessionData,path.join(path.dirname(exe),'data','session'));}});
test('portable preparation fails rather than using standard if data path is blocked',async t=>{const root=await temp(t);await writeFile(path.join(root,'portable.mode'),'');await writeFile(path.join(root,'data'),'not a directory');const fake=app(root,path.join(root,'ATLAS.exe'));assert.throws(()=>prepareProfile(fake));assert.deepEqual(fake.calls,{});});
test('staging copies required trees without legacy build, empty destination only (fixture)',async t=>{const root=await temp(t),dest=path.join(root,'stage'),repo=path.join(root,'repo');await mkdir(dest);const files=['desktop/profile.cjs','desktop/main.cjs','desktop/preload.cjs','src/studio/index.html','src/core/project.mjs',...PACKAGE_DOCS.map(name=>'docs/'+name)];for(const f of [...files,'dist/index.html']){const target=path.join(repo,f);await mkdir(path.dirname(target),{recursive:true});await writeFile(target,f);}await writeFile(path.join(repo,'desktop/legacy-import.mjs'),'export function readLegacyProject() {}');await writeFile(path.join(repo,'package.json'),JSON.stringify({devDependencies:{electron:'45.7.0'},dependencies:{legacy:'1.0.0'}}));const result=await prepareEngineeringTree(repo,dest);assert.equal(result.electronVersion,'45.7.0');const p=JSON.parse(await readFile(path.join(dest,'package.json'),'utf8'));assert.equal(p.atlasEngineering,true);assert.equal(p.main,'desktop/main.cjs');assert.equal(p.dependencies,undefined);for(const f of files)assert.equal(await readFile(path.join(dest,f),'utf8'),f);await assert.rejects(readFile(path.join(dest,'dist/index.html')),e=>e.code==='ENOENT');await assert.rejects(prepareEngineeringTree(repo,dest),/empty/);});
test('protected project with embedded resource moves to new path, history and bytes survive',async t=>{const root=await temp(t),a=path.join(root,'one.atlas'),b=path.join(root,'two.atlas');const p=createProject('Portable','INFO');p.resources.push({id:'attachment',kind:'image',storage:'binary'});const h=new ProjectHistory(p);h.commit('fact',[{action:'insert',collection:'entities',record:makeEntity('Synthetic fact')}]);const blobs=new Map([['attachment',Buffer.from('synthetic bytes')]]),password='portable test';await writeFile(a,await encodeProject(h.project,{password,blobs,history:h.snapshot()}));await cp(a,b);await rm(a);const s=new StudioFiles(),opened=await s.load(b,password),restored=ProjectHistory.restore(opened.project,opened.history);assert.equal(restored.project.entities[0].label,'Synthetic fact');restored.undo();await s.save(b,{token:opened.token,project:restored.project,history:restored.snapshot()});const decoded=await decodeProject(await readFile(b),{password});assert.equal(decoded.blobs.get('attachment').toString(),'synthetic bytes');assert.equal(ProjectHistory.restore(decoded.project,decoded.history).canRedo,true);});


// The full production-stage test is never silently skipped on Windows CI.
test('real source staging bundles the legacy importer and reads the historical fixture',async t=>{
 try{await import('rolldown');}catch(e){
  if(process.env.ATLAS_REQUIRE_PACKAGING_DEPS==='1'||e.code!=='ERR_MODULE_NOT_FOUND'||!e.message.includes("'rolldown'"))throw e;
  t.skip('rolldown not installed; full bundling runs in Windows CI');return;
 }
 const root=fileURLToPath(new URL('../',import.meta.url)),dest=await temp(t);
 const result=await stageEngineering(root,dest);
 assert.equal(result.version,VERSION);
 const importer=await import(pathToFileURL(path.join(dest,'desktop','legacy-import.mjs')).href);
 const legacy=importer.readLegacyProject(await readFile(path.join(root,'examples','atlas-demo.atlas')));
 assert.ok(legacy);
 // The actual staged main-process loader must migrate the legacy file without
 // accessing the checkout or importing the old Vite renderer.
 const {StudioFiles:StagedFiles}=await import(pathToFileURL(path.join(dest,'desktop','studio-files.mjs')).href);
 const opened=await new StagedFiles().load(path.join(root,'examples','atlas-demo.atlas'));
 assert.equal(opened.legacy,true);
 assert.equal(opened.project.version,2);
});
