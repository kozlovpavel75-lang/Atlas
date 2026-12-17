import { open, realpath, readdir, rm, lstat } from 'node:fs/promises';
import { createHash, randomUUID } from 'node:crypto';
import path from 'node:path';
import { decodeProject, encodeProject, writeAtomic, saveRecovery } from '../src/core/container.mjs';
import { migrateLegacySession } from '../src/core/legacy.mjs';
import { selectBlobs } from '../src/core/resources.mjs';
const LIMIT=64*1024*1024;
const digest=b=>createHash('sha256').update(b).digest('hex');
function checkPassword(p){if(p!==undefined&&(typeof p!=='string'||!p.length||Buffer.byteLength(p)>1024))throw Error('Invalid password');}
async function readBytes(filename){const f=await open(filename,'r');try{const s=await f.stat();if(!s.isFile()||s.size>LIMIT)throw Error('Invalid or oversized project');let size=0;const chunks=[];for await(const c of f.createReadStream({autoClose:false})){size+=c.length;if(size>LIMIT)throw Error('Project exceeds limit');chunks.push(c);}return Buffer.concat(chunks);}finally{await f.close();}}
// One active document per authorized desktop window. Paths and resource bytes stay in main.
export class StudioFiles {
  #active=null; #busy=false;
  async #run(fn){if(this.#busy)throw Error('File operation already in progress');this.#busy=true;try{return await fn();}finally{this.#busy=false;}}
  clear(){if(this.#busy)throw Error('File operation already in progress');this.#active=null;}
  async load(filename,password,{recovery=false}={}){return this.#run(async()=>{
    checkPassword(password);
    const bytes=await readBytes(filename);
    let decoded, legacy=false;
    if(bytes.subarray(0,8).toString()==='ATLAS2\r\n'){
      decoded=await decodeProject(bytes,{password,limit:LIMIT});
    }else{
      if(recovery||password!==undefined)throw Error('Unsupported or truncated ATLAS container');
      const {readLegacyProject}=await import('./legacy-import.mjs');
      const migrated=migrateLegacySession(readLegacyProject(bytes));
      const project=migrated.project;
      decoded={project,blobs:new Map(project.resources.map(({id})=>[id,migrated.readResource(id)]))};
      legacy=true;
    }
    const token=randomUUID();
    this.#active={token,filename:recovery||legacy?null:path.resolve(filename),hash:digest(bytes),projectId:decoded.project.id,password,blobs:decoded.blobs};
    return {token,project:decoded.project,history:decoded.history,protected:password!==undefined,legacy};
  });}
  #capture(request){
    if(!request||typeof request!=='object'||Object.keys(request).some(k=>!['token','project','history','password'].includes(k))||!request.project||!request.history)throw Error('Invalid save request');
    const {token,project,history,password}=request;
    checkPassword(password);
    const existing=token===null?null:this.#active;
    if(token!==null&&(!existing||existing.token!==token||existing.projectId!==project.id))throw Error('Stale project session');
    if(existing&&password!==undefined)throw Error('Password changes require a separate migration');
    return {existing,project,history,key:existing?existing.password:password};
  }
  get filename(){return this.#active?.filename??null;}
  async checkpoint(root,request,{allowDraft=false}={}){return this.#run(async()=>{
    const {existing,project,history,key}=this.#capture(request);
    if(!existing&&(!allowDraft||this.#active||key!==undefined))throw Error('Save the project before creating recovery snapshots');
    const blobs=selectBlobs(project,history,existing?.blobs??new Map());
    await saveRecovery(root,project,{blobs,history,password:key,limit:LIMIT,keep:3});
    return true;
  });}
  async save(filename,request,{draftRoot}={}){return this.#run(async()=>{
    const {existing,project,history,key}=this.#capture(request);
    if(path.extname(filename).toLowerCase()!=='.atlas')throw Error('Expected .atlas extension');
    const target=path.resolve(filename);
    const blobs=selectBlobs(project,history,existing?.blobs??new Map());
    const bytes=await encodeProject(project,{blobs,history,password:key,limit:LIMIT});
    let disk;try{disk=await readBytes(target);}catch(e){if(e.code!=='ENOENT')throw e;}
    if(disk&&(!existing||target!==existing.filename||digest(disk)!==existing.hash))throw Error('Choose a new filename; existing or modified project will not be overwritten');
    await writeAtomic(target,bytes);
    const next=existing?.token??randomUUID();this.#active={token:next,filename:target,hash:digest(bytes),projectId:project.id,password:key,blobs};let draftCleanupFailed=false;if(draftRoot){try{await clearDraftRecovery(draftRoot,project.id);}catch{draftCleanupFailed=true;}}return {token:next,protected:key!==undefined,...(draftCleanupFailed?{draftCleanupFailed:true}:{})};
  });}
}

const projectId=/^[A-Za-z0-9_-]{1,128}$/;
const recoveryName=/^\d{13}-[a-f0-9]{16}\.atlas$/;
export async function findRecovery(root){
  let folders;
  try { folders=await readdir(root,{withFileTypes:true}); }
  catch (error) { if(error.code==='ENOENT')return null; throw error; }
  let latest;
  for(const folder of folders){
    if(!folder.isDirectory()||!projectId.test(folder.name))continue;
    const entries=await readdir(path.join(root,folder.name),{withFileTypes:true});
    for(const file of entries){
      if(file.isFile()&&recoveryName.test(file.name)&&(!latest||file.name>latest.name))latest={folder:folder.name,name:file.name};
    }
  }
  return latest?path.join(root,latest.folder,latest.name):null;
}
export async function checkedRecoveryPath(root,filename){
  const base=await realpath(root),candidate=await realpath(filename);
  const [folder,name,...more]=path.relative(base,candidate).split(path.sep);
  if(more.length||!projectId.test(folder)||!recoveryName.test(name??''))throw Error('Invalid recovery file');
  return candidate;
}



// Draft snapshots are kept separately; remove only recognized files after a successful manual save.
export async function clearDraftRecovery(root,id){
 if(!projectId.test(id))throw Error('Invalid project ID');
 const dir=path.join(root,id);let stat;try{stat=await lstat(dir);}catch(e){if(e.code==='ENOENT')return;throw e;}
 if(!stat.isDirectory()||stat.isSymbolicLink())throw Error('Invalid draft folder');
 for(const entry of await readdir(dir,{withFileTypes:true}))if(entry.isFile()&&recoveryName.test(entry.name))await rm(path.join(dir,entry.name));
}
export async function latestRecovery(roots){
 const paths=(await Promise.all(roots.map(findRecovery))).filter(Boolean);
 return paths.sort((a,b)=>path.basename(b).localeCompare(path.basename(a)))[0]??null;
}
