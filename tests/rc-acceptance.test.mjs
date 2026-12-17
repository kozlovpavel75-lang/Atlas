import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,readdir,readFile,rename,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {createHash} from 'node:crypto';
import {ProjectHistory} from '../src/core/history.mjs';
import {createProject,MODULES,validateProject} from '../src/core/project.mjs';
import {renderSheet} from '../src/core/render.mjs';
import {buildShow,showHtml} from '../src/core/show.mjs';
import {encodeProject,decodeProject} from '../src/core/container.mjs';
import {executeSheetOperation} from '../src/core/project-workspace.mjs';
import {StudioFiles,findRecovery,checkedRecoveryPath} from '../desktop/studio-files.mjs';
import {prepareEngineeringTree,PACKAGE_DOCS,VERSION} from '../scripts/stage-engineering.mjs';
const run=promisify(execFile),root=fileURLToPath(new URL('../',import.meta.url));
let folder,demo,source;
before(async()=>{
 folder=await mkdtemp(path.join(tmpdir(),'atlas-rc-'));
 demo=path.join(folder,'Навчальний проєкт MAYAK.atlas');
 await run(process.execPath,[path.join(root,'scripts','create-feature-demo.mjs'),demo]);
 source=(await decodeProject(await readFile(demo))).project;
});
after(async()=>{if(folder)await rm(folder,{recursive:true,force:true});});
const digest=b=>createHash('sha256').update(b).digest('hex');
const svgDigest=(p,id,options)=>{const result=renderSheet(p,id,options);
 assert.match(result.svg,/^<svg[\s\S]*<\/svg>$/);
 assert.doesNotMatch(result.svg,/(?:x|y|width|height|cx|cy|rx|ry)="(?:NaN|[-+]?Infinity)"/);
 assert.doesNotMatch(result.svg,/<(?:script|foreignObject)\b|(?:href|src)="https?:\/\//i);
 return digest(result.svg);
};
const renderAll=p=>p.sheets.map(s=>[s.id,svgDigest(p,s.id,{target:'screen'}),svgDigest(p,s.id,{target:'export'})]);
const request=(h,token,password)=>({token,project:h.project,history:h.snapshot(),...(password?{password}:{})});

test('release demo covers all eight modules, twelve sheets, thirteen frames and exact save/reopen SVGs',async()=>{
 assert.equal(source.sheets.length,12);assert.deepEqual([...new Set(source.sheets.map(s=>s.module))].sort(),[...MODULES].sort());
 validateProject(source);
 const before=renderAll(source);
 const packed=await encodeProject(source),decoded=(await decodeProject(packed)).project;
 assert.deepEqual(decoded,source);assert.deepEqual(renderAll(decoded),before);
 const show=buildShow(source,source.presentations[0].steps),after=buildShow(decoded,decoded.presentations[0].steps);
 assert.equal(show.frames.length,13);assert.deepEqual(after,show);
 const html=showHtml(source.title,show);
 assert.match(html,/default-src 'none'/);assert.doesNotMatch(html,/<script src=|<link rel=/);
});
test('protected demo persists sheet edits, recovery, Unicode path relocation and undo/redo',async()=>{
 const h=new ProjectHistory(source),id=source.sheets[0].id,originalName=source.sheets[0].name;
 const ref=renderAll(h.project),secret='synthetic acceptance password';
 const files=new StudioFiles(),saved=path.join(folder,'Захищений проєкт.atlas'),recovery=path.join(folder,'Відновлення');
 const base=await files.save(saved,request(h,null,secret));
 const renameSheet=()=>executeSheetOperation(h,{revision:h.project.revision,sheetId:id,type:'rename',name:'Перевірка 12'});
 renameSheet();const expected=renderAll(h.project);
 await files.checkpoint(recovery,request(h,base.token));
 await files.save(saved,request(h,base.token));
 const snapshot=await checkedRecoveryPath(recovery,await findRecovery(recovery));
 const recovered=await new StudioFiles().load(snapshot,secret,{recovery:true});
 assert.deepEqual(recovered.project,h.project);assert.equal(recovered.protected,true);
 const migrated=path.join(folder,'Перенесена копія.atlas');await rename(saved,migrated);
 const reopenedFiles=new StudioFiles();
 await assert.rejects(reopenedFiles.load(migrated,'wrong password'),/Wrong password/);
 const reopened=await reopenedFiles.load(migrated,secret),restored=ProjectHistory.restore(reopened.project,reopened.history);
 assert.deepEqual(renderAll(restored.project),expected);assert.equal(restored.project.sheets[0].name,'Перевірка 12');
 assert.ok(restored.undo());assert.equal(restored.project.sheets[0].name,originalName);assert.deepEqual(renderAll(restored.project),ref);
 assert.ok(restored.redo());assert.deepEqual(renderAll(restored.project),expected);
 await reopenedFiles.save(migrated,request(restored,reopened.token));
 const bytes=await readFile(migrated);assert.equal(bytes.includes(Buffer.from('Перевірка 12')),false);
 assert.equal((await decodeProject(bytes,{password:secret})).history.revision,restored.project.revision);
});
test('3000-node document with 2999 connections can be edited, checkpointed and reopened without loss',async()=>{
 const p=createProject('RC load','LINK'),s=p.sheets[0],layerId=s.layers[0].id;
 for(let i=0;i<3000;i++){
  s.elements.push({id:'n'+i,kind:'shape',shape:'round',label:'Object '+i,layerId,geometry:{x:i%50*180,y:Math.floor(i/50)*100,w:120,h:64},resourceIds:[]});
  if(i)s.elements.push({id:'e'+i,kind:'connector',layerId,from:'n'+(i-1),to:'n'+i,resourceIds:[]});
 }
 const h=new ProjectHistory(p),ops=h.project.sheets[0].elements.filter(e=>e.kind==='shape').map(e=>({action:'replace',collection:'elements',sheetId:s.id,id:e.id,record:{...e,geometry:{...e.geometry,x:e.geometry.x+15}}}));
 const initial=renderAll(h.project);assert.ok(h.commit('Move 3000 objects',ops));const changed=renderAll(h.project);
 const files=new StudioFiles(),filename=path.join(folder,'Large.atlas'),saved=await files.save(filename,request(h,null));
 const reopened=await new StudioFiles().load(filename),restored=ProjectHistory.restore(reopened.project,reopened.history);
 assert.equal(restored.project.sheets[0].elements.length,5999);assert.deepEqual(renderAll(restored.project),changed);
 assert.ok(restored.undo());assert.deepEqual(renderAll(restored.project),initial);assert.ok(restored.redo());assert.deepEqual(renderAll(restored.project),changed);
 await files.checkpoint(path.join(folder,'large-recovery'),request(h,saved.token));
});
test('actual release source tree and package metadata stage without touching the legacy Vite build',async()=>{
 const dest=path.join(folder,'stage');await mkdir(dest);
 const result=await prepareEngineeringTree(root,dest);
 assert.equal(result.version,VERSION);
 const metadata=JSON.parse(await readFile(path.join(dest,'package.json'),'utf8'));
 assert.equal(metadata.atlasEngineering,true);assert.equal(metadata.version,VERSION);assert.equal(metadata.main,'desktop/main.cjs');assert.equal(metadata.dependencies,undefined);
 async function verify(relative){
  for(const x of await readdir(path.join(root,relative),{withFileTypes:true})){
   const child=path.join(relative,x.name);
   if(x.isDirectory())await verify(child);else assert.equal(digest(await readFile(path.join(root,child))),digest(await readFile(path.join(dest,child))),child);
  }
 }
 for(const entry of ['desktop','src/core','src/studio'])await verify(entry);
 for(const name of PACKAGE_DOCS)assert.deepEqual(await readFile(path.join(dest,'docs',name)),await readFile(path.join(root,'docs',name)));
 assert.deepEqual((await readdir(dest)).sort(),['desktop','docs','package.json','src']);
 await assert.rejects(prepareEngineeringTree(root,dest),/empty/);
});
