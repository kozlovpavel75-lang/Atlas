// Main-process storage prototype; no renderer or network dependencies.
import { createHash, createCipheriv, createDecipheriv, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { open, rename, rm, mkdir, readdir } from 'node:fs/promises';
import path from 'node:path';
import { validateProject } from './project.mjs';
import { ProjectHistory } from './history.mjs';
import { retainedBinaryIds } from './resources.mjs';

const MAGIC = Buffer.from('ATLAS2\r\n');
const HEADER = 38; // magic(8), envelope version(1), encrypted flag(1), salt(16), nonce(12)
const derive = promisify(scrypt);
const digest = bytes => createHash('sha256').update(bytes).digest();
export const DEFAULT_LIMIT = 512 * 1024 * 1024;
const fail = message => { throw new Error(message); };
function limitOf(limit = DEFAULT_LIMIT) {
  if (!Number.isSafeInteger(limit) || limit < 128 || limit > 0x7fffffff) fail('Invalid memory budget');
  return limit;
}
function budget(size, limit) { if (size > limit) fail('Project exceeds configured memory budget'); }
function passwordBytes(password) {
  if (typeof password !== 'string' || !password.length || Buffer.byteLength(password) > 1024) fail('A valid password is required');
  return Buffer.from(password, 'utf8');
}
async function keyFor(password, salt) {
  const bytes = passwordBytes(password);
  try { return await derive(bytes, salt, 32, {N:131072,r:8,p:1,maxmem:256*1024*1024}); }
  finally { bytes.fill(0); }
}
function checkJson(value, depth=0, ancestors=new Set()) {
  if (depth > 64) fail('Excessive JSON nesting');
  if (value===null || ['string','boolean'].includes(typeof value) || (typeof value==='number' && Number.isFinite(value))) return;
  if (!value || typeof value!=='object' || ancestors.has(value)) fail('Invalid JSON value');
  if (!Array.isArray(value) && ![Object.prototype,null].includes(Object.getPrototypeOf(value))) fail('Non-JSON object');
  ancestors.add(value);
  for (const [k,v] of Object.entries(value)) {
    if (['__proto__','constructor','prototype'].includes(k)) fail('Unsafe JSON key');
    checkJson(v,depth+1,ancestors);
  }
  ancestors.delete(value);
}
function pack(project, blobs, limit, history) {
  checkJson(project); validateProject(project);
  if (history!==undefined) { checkJson(history); ProjectHistory.restore(project,history); }
  if (!(blobs instanceof Map)) fail('Expected resource map');
  const ids=retainedBinaryIds(project,history), entries=[], chunks=[];
  let size=0;
  for (const [id, bytes] of blobs) {
    if (!ids.delete(id) || !(bytes instanceof Uint8Array)) fail('Unexpected binary resource');
    size+=bytes.byteLength; budget(size,limit);
    const chunk=Buffer.from(bytes);
    entries.push({id,length:chunk.length,sha256:digest(chunk).toString('hex')}); chunks.push(chunk);
  }
  if (ids.size) fail('Missing binary resource');
  const manifest=Buffer.from(JSON.stringify({project,entries,...(history===undefined?{}:{history})}),'utf8');
  budget(4+manifest.length+size+HEADER+32,limit);
  const n=Buffer.alloc(4); n.writeUInt32BE(manifest.length);
  return Buffer.concat([n,manifest,...chunks]);
}
function unpack(payload,limit) {
  budget(payload.length,limit);
  if (payload.length<4) fail('Truncated payload');
  const length=payload.readUInt32BE(0);
  if (length>payload.length-4) fail('Truncated manifest');
  const manifest=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(payload.subarray(4,4+length)));
  checkJson(manifest);
  const {project,entries,history}=manifest;
  validateProject(project);
  if (!Array.isArray(entries)) fail('Invalid resource manifest');
  const ids=retainedBinaryIds(project,history), blobs=new Map();
  let cursor=4+length;
  for (const e of entries) {
    if (!e || !ids.delete(e.id) || !Number.isSafeInteger(e.length) || e.length<0 || e.length>payload.length-cursor || !/^[a-f0-9]{64}$/.test(e.sha256)) fail('Invalid resource entry');
    const bytes=payload.subarray(cursor,cursor+e.length); cursor+=e.length;
    if (digest(bytes).toString('hex')!==e.sha256) fail('Resource checksum mismatch');
    blobs.set(e.id,Buffer.from(bytes));
  }
  if (ids.size || cursor!==payload.length) fail('Incomplete or trailing resource data');
  if (history!==undefined) ProjectHistory.restore(project,history);
  return {project,blobs,...(history===undefined?{}:{history})};
}
export async function encodeProject(project,{blobs=new Map(),password,limit,history}={}) {
  limit=limitOf(limit);
  const payload=pack(project,blobs,limit,history), header=Buffer.alloc(HEADER);
  MAGIC.copy(header); header[8]=1; header[9]=password===undefined?0:1;
  if (!header[9]) return Buffer.concat([header,payload,createHash('sha256').update(header).update(payload).digest()]);
  randomBytes(16).copy(header,10); randomBytes(12).copy(header,26);
  const key=await keyFor(password,header.subarray(10,26));
  try {
    const cipher=createCipheriv('aes-256-gcm',key,header.subarray(26,38)); cipher.setAAD(header);
    return Buffer.concat([header,cipher.update(payload),cipher.final(),cipher.getAuthTag()]);
  } finally { key.fill(0); payload.fill(0); }
}
export async function decodeProject(bytes,{password,limit}={}) {
  limit=limitOf(limit);
  if (!(bytes instanceof Uint8Array)) fail('Invalid container');
  budget(bytes.byteLength,limit);
  const input=Buffer.isBuffer(bytes)?bytes:Buffer.from(bytes);
  if (input.length<HEADER+16 || !input.subarray(0,8).equals(MAGIC) || input[8]!==1 || ![0,1].includes(input[9])) fail('Unsupported or truncated ATLAS container');
  const header=input.subarray(0,HEADER), encrypted=!!header[9];
  if (!encrypted) {
    if (password!==undefined) fail('Expected an encrypted project');
    if (input.length<HEADER+32 || header.subarray(10).some(b=>b!==0)) fail('Invalid plain header');
    if (!timingSafeEqual(digest(input.subarray(0,-32)),input.subarray(-32))) fail('Container checksum mismatch');
    return unpack(input.subarray(HEADER,-32),limit);
  }
  const key=await keyFor(password,header.subarray(10,26));
  let part, last, payload;
  try {
    try {
      const cipher=createDecipheriv('aes-256-gcm',key,header.subarray(26,38)); cipher.setAAD(header); cipher.setAuthTag(input.subarray(-16));
      part=cipher.update(input.subarray(HEADER,-16)); last=cipher.final(); payload=Buffer.concat([part,last]);
    } catch { fail('Wrong password or damaged encrypted project'); }
    return unpack(payload,limit);
  } finally { key.fill(0); part?.fill(0); last?.fill(0); payload?.fill(0); }
}
export async function writeAtomic(destination,bytes) {
  const tmp=path.join(path.dirname(destination),'.atlas-'+randomBytes(16).toString('hex')+'.tmp');
  let created=false;
  try {
    const handle=await open(tmp,'wx',0o600); created=true;
    try { await handle.writeFile(bytes); await handle.sync(); } finally { await handle.close(); }
    await rename(tmp,destination); created=false;
    // Windows directory handles are not portable; sync directory on POSIX.
    if (process.platform!=='win32') { const dir=await open(path.dirname(destination),'r'); try { await dir.sync(); } finally { await dir.close(); } }
  } finally { if (created) await rm(tmp,{force:true}); }
}
export async function saveProjectFile(destination,project,options={}) {
  await writeAtomic(destination,await encodeProject(project,options));
}
// Read once into a bounded allocation. Never decode a partial or growing file.
export async function readContainerBytes(filename, limit=DEFAULT_LIMIT) {
  limitOf(limit);
  const handle=await open(filename,'r');
  try {
    const stat=await handle.stat();
    if(!stat.isFile())fail('Not a regular file');
    budget(stat.size,limit);
    const bytes=Buffer.allocUnsafe(stat.size);
    for(let offset=0;offset<bytes.length;){
      const {bytesRead}=await handle.read(bytes,offset,Math.min(1024*1024,bytes.length-offset),offset);
      if(!bytesRead)fail('Project changed during read');
      offset+=bytesRead;
    }
    const after=await handle.stat();
    if(after.size!==stat.size||after.mtimeMs!==stat.mtimeMs)fail('Project changed during read');
    return bytes;
  } finally { await handle.close(); }
}
export async function readProjectFile(filename,options={}) {
  return decodeProject(await readContainerBytes(filename,options.limit),options);
}
// Caller serializes saves, owns this directory and manages password changes.
// Each recovery file uses the same encryption setting as its current project.
const RECOVERY=/^\d{13}-[a-f0-9]{16}\.atlas$/;
export async function saveRecovery(root,project,{keep=3,...options}={}) {
  if (!Number.isInteger(keep)||keep<1||keep>100) fail('Invalid recovery retention');
  validateProject(project);
  const bytes=await encodeProject(project,options);
  const dir=path.join(root,project.id); await mkdir(dir,{recursive:true,mode:0o700});
  const existing=(await readdir(dir)).filter(n=>RECOVERY.test(n));
  for (const n of existing) {
    const f=await open(path.join(dir,n),'r');
    try {
      const h=Buffer.alloc(10); const {bytesRead}=await f.read(h,0,h.length,0);
      if (bytesRead!==10 || !h.subarray(0,8).equals(MAGIC) || h[8]!==1 || h[9]!==bytes[9]) fail('Recovery protection changed; explicitly migrate or remove old snapshots first');
    } finally { await f.close(); }
  }
  // A monotonic filename orders snapshots even during rapid saves or clock rollback.
  const stamp=existing.reduce((latest,n)=>Math.max(latest,Number(n.slice(0,13))+1),Date.now());
  const name=String(stamp).padStart(13,'0')+'-'+randomBytes(8).toString('hex')+'.atlas';
  await writeAtomic(path.join(dir,name),bytes);
  const names=(await readdir(dir)).filter(n=>RECOVERY.test(n)&&n!==name).sort().reverse();
  for (const n of names.slice(keep-1)) await rm(path.join(dir,n));
  return path.join(dir,name);
}

