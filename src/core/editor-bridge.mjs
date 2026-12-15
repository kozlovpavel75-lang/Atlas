// Transitional adapter: the 0.2 renderer understands only validated v1 JSON.
// Never project a richer document into that renderer and silently lose data.
import { isDeepStrictEqual } from 'node:util';
import { open } from 'node:fs/promises';
import { decodeProject, encodeProject } from './container.mjs';
import { migrateLegacySession } from './legacy.mjs';
const MAGIC=Buffer.from('ATLAS2\r\n');
export const LEGACY_LIMIT=48*1024*1024;
const limit=64*1024*1024;
const fail=message=>{throw new Error(message);};
const textOf=bytes=>new TextDecoder('utf-8',{fatal:true}).decode(bytes);
function checkLegacyShape(p){
  if(!p||p.version!==1||!Array.isArray(p.sheets)||!p.sheets.length||p.sheets.length>40||!p.assets||typeof p.assets!=='object'||Array.isArray(p.assets))fail('Invalid legacy project');
  for(const s of p.sheets){
    if(!s||!Array.isArray(s.layers)||!s.layers.length||s.layers.length>80)fail('Invalid legacy layers');
    if(s.type==='flow'){
      if(!Array.isArray(s.nodes)||!Array.isArray(s.edges)||s.nodes.length>4000||s.edges.length>8000)fail('Invalid legacy flow');
    }else if(s.type==='geo'){
      if(!Array.isArray(s.features)||!Array.isArray(s.rasters)||s.features.length>8000||s.rasters.length>12)fail('Invalid legacy geography');
    }else fail('Unsupported legacy sheet');
  }
  return p;
}
function parseLegacy(text){
  if(typeof text!=='string'||Buffer.byteLength(text)>LEGACY_LIMIT)fail('Legacy editor file exceeds 48 MiB');
  return checkLegacyShape(JSON.parse(text));
}
function capture(old){
  const s=migrateLegacySession(old);
  return {project:s.project,blobs:new Map(s.project.resources.map(r=>[r.id,s.readResource(r.id)]))};
}
export async function encodeEditorDocument(text){
  const old=parseLegacy(text),{project,blobs}=capture(old);
  return encodeProject(project,{blobs,limit});
}
export async function decodeEditorDocument(bytes){
  if(!(bytes instanceof Uint8Array)||bytes.byteLength>limit)fail('Editor file exceeds memory budget');
  const data=Buffer.isBuffer(bytes)?bytes:Buffer.from(bytes);
  if(!data.subarray(0,8).equals(MAGIC)){
    const text=textOf(data);parseLegacy(text);return text;
  }
  if(data[9]===1)fail('Protected project requires the new editor; it will not be opened in legacy autosave');
  const {project,blobs,history}=await decodeProject(data,{limit});
  if(history!==undefined||project.revision!==0||project.entities.length||project.relations.length||project.events.length||project.sources.length)fail('Project requires the new editor; conversion would lose data');
  const assets=Object.fromEntries(project.resources.map(r=>{
    if(r.kind!=='legacy-image'||r.storage!=='binary'||!['image/png','image/jpeg','image/webp'].includes(r.mime))fail('Unsupported legacy resource');
    return [r.id,{...r.legacy,data:'data:'+r.mime+';base64,'+blobs.get(r.id).toString('base64')}];
  }));
  const sheets=project.sheets.map(s=>{
    const base={...s.legacySettings,id:s.id,name:s.name,layers:s.layers};
    if(s.module==='FLOW')return {...base,type:'flow',nodes:s.elements.filter(e=>e.kind==='shape').map(e=>e.legacy),edges:s.elements.filter(e=>e.kind==='connector').map(e=>e.legacy)};
    if(s.module==='GEO')return {...base,type:'geo',features:s.elements.filter(e=>e.kind==='geo').map(e=>e.legacy),rasters:s.elements.filter(e=>e.kind==='raster').map(e=>e.legacy)};
    fail('Unsupported legacy module');
  });
  const text=JSON.stringify({version:1,id:project.id,title:project.title,sheets,assets});
  const roundtrip=capture(parseLegacy(text));
  if(!isDeepStrictEqual(roundtrip.project,project)||!isDeepStrictEqual(roundtrip.blobs,blobs))fail('Project requires the new editor; conversion would lose data');
  return text;
}
export async function readEditorDocument(filename){
  const handle=await open(filename,'r');
  try{
    const stat=await handle.stat();if(!stat.isFile()||stat.size>limit)fail('Invalid or oversized project file');
    const chunks=[];let total=0;
    for await(const chunk of handle.createReadStream({autoClose:false})){total+=chunk.length;if(total>limit)fail('Editor file exceeds memory budget');chunks.push(chunk);}
    return await decodeEditorDocument(Buffer.concat(chunks));
  }finally{await handle.close();}
}
// Legacy originals and richer projects must never be overwritten by the adapter.
export async function assertEditorOverwrite(filename){
  let handle;
  try{handle=await open(filename,'r');}catch(e){if(e.code==='ENOENT')return;throw e;}
  try{const head=Buffer.alloc(10);const {bytesRead}=await handle.read(head,0,10,0);if(bytesRead!==10||!head.subarray(0,8).equals(MAGIC)||head[9]!==0)fail('Choose a new filename; original or protected project will not be overwritten');}
  finally{await handle.close();}
  await readEditorDocument(filename);
}
