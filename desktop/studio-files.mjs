import { open } from 'node:fs/promises';
import { createHash, randomUUID } from 'node:crypto';
import path from 'node:path';
import { decodeProject, encodeProject, writeAtomic } from '../src/core/container.mjs';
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
  async load(filename,password){return this.#run(async()=>{checkPassword(password);const bytes=await readBytes(filename);const decoded=await decodeProject(bytes,{password,limit:LIMIT});const token=randomUUID();this.#active={token,filename:path.resolve(filename),hash:digest(bytes),projectId:decoded.project.id,password,blobs:decoded.blobs};return {token,project:decoded.project,history:decoded.history,protected:password!==undefined};});}
  async save(filename,request){return this.#run(async()=>{
    if(!request||typeof request!=='object'||Object.keys(request).some(k=>!['token','project','history','password'].includes(k))||!request.project||!request.history)throw Error('Invalid save request');
    const {token,project,history,password}=request;checkPassword(password);
    const existing=token===null?null:this.#active;
    if(token!==null&&(!existing||existing.token!==token||existing.projectId!==project.id))throw Error('Stale project session');
    if(existing&&password!==undefined)throw Error('Password changes require a separate migration');
    if(path.extname(filename).toLowerCase()!=='.atlas')throw Error('Expected .atlas extension');
    const target=path.resolve(filename),key=existing?existing.password:password;
    const blobs=selectBlobs(project,history,existing?.blobs??new Map());
    const bytes=await encodeProject(project,{blobs,history,password:key,limit:LIMIT});
    let disk;try{disk=await readBytes(target);}catch(e){if(e.code!=='ENOENT')throw e;}
    if(disk&&(!existing||target!==existing.filename||digest(disk)!==existing.hash))throw Error('Choose a new filename; existing or modified project will not be overwritten');
    await writeAtomic(target,bytes);
    const next=existing?.token??randomUUID();this.#active={token:next,filename:target,hash:digest(bytes),projectId:project.id,password:key,blobs};return {token:next,protected:key!==undefined};
  });}
}
