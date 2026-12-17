import {inflateRawSync} from 'node:zlib';
import {spawn} from 'node:child_process';
import {open} from 'node:fs/promises';
import path from 'node:path';
const MAX=16*1024*1024, XML=4*1024*1024, TEXT=200000;
const fail=m=>{throw Error(m);};
const utf8=b=>new TextDecoder('utf-8',{fatal:true}).decode(b);
const crcTable=Uint32Array.from({length:256},(_,i)=>{for(let n=0;n<8;n++)i=(i>>>1)^((i&1)?0xedb88320:0);return i;});
function crc32(b){let c=0xffffffff;for(const x of b)c=(c>>>8)^crcTable[(c^x)&255];return (c^0xffffffff)>>>0;}
// Read exactly word/document.xml from a bounded, single-disk, non-ZIP64 archive.
export function docxText(bytes){
  const b=Buffer.from(bytes);if(b.length>MAX||b.length<22)fail('Invalid DOCX size');let end=-1;
  for(let i=b.length-22;i>=Math.max(0,b.length-65557);i--)if(b.readUInt32LE(i)===0x06054b50&&i+22+b.readUInt16LE(i+20)===b.length){end=i;break;}
  if(end<0||b.readUInt16LE(end+4)||b.readUInt16LE(end+6))fail('Unsupported ZIP archive');
  const count=b.readUInt16LE(end+10),size=b.readUInt32LE(end+12),start=b.readUInt32LE(end+16);if(count!==b.readUInt16LE(end+8)||count>4096||start+size!==end)fail('Invalid ZIP directory');let i=start,xml;
  for(let j=0;j<count;j++){
    if(i+46>end||b.readUInt32LE(i)!==0x02014b50)fail('Invalid ZIP entry');const flags=b.readUInt16LE(i+8),method=b.readUInt16LE(i+10),crc=b.readUInt32LE(i+16),compressed=b.readUInt32LE(i+20),length=b.readUInt32LE(i+24),n=b.readUInt16LE(i+28),x=b.readUInt16LE(i+30),c=b.readUInt16LE(i+32),at=b.readUInt32LE(i+42),next=i+46+n+x+c;
    if(next>end)fail('Invalid ZIP directory');const name=b.subarray(i+46,i+46+n).toString('utf8');i=next;
    if(name!=='word/document.xml')continue;if(xml!==undefined||flags&1||![0,8].includes(method)||length>XML||at+30>start||b.readUInt32LE(at)!==0x04034b50)fail('Unsupported DOCX document entry');
    const localName=b.readUInt16LE(at+26),localExtra=b.readUInt16LE(at+28),data=at+30+localName+localExtra;
    if(data+compressed>start||b.readUInt16LE(at+8)!==method||b.subarray(at+30,at+30+localName).toString('utf8')!==name)fail('Invalid DOCX entry bounds');
    const part=b.subarray(data,data+compressed),raw=method===0?part:inflateRawSync(part,{maxOutputLength:XML});if(raw.length!==length||crc32(raw)!==crc)fail('DOCX integrity check failed');xml=utf8(raw);
  }
  if(i!==end||xml===undefined)fail('Missing DOCX document');if(/<!DOCTYPE|<!ENTITY/i.test(xml))fail('Unsupported XML declarations');
  const entity=s=>s.replace(/&(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);|&/g,m=>{const known={'&amp;':'&','&lt;':'<','&gt;':'>','&quot;':'"','&apos;':"'"};if(known[m]!==undefined)return known[m];if(!m.startsWith('&#'))fail('Invalid XML entity');const x=m[2]==='x'?parseInt(m.slice(3,-1),16):Number(m.slice(2,-1));if(!Number.isInteger(x)||x<=0||x>0x10ffff||x>=0xd800&&x<=0xdfff||x<32&&![9,10,13].includes(x)||x===0xfffe||x===0xffff)fail('Invalid XML character');return String.fromCodePoint(x);});
  const parts=[];let paragraph=false,inText=false,deleted=0,total=0;const push=v=>{total+=v.length;if(total>TEXT)fail('Extracted text exceeds 200000 characters');parts.push(v);};
  // Word normally uses w:, but the OOXML namespace is authoritative. Keep
  // accepting old fixtures/documents with the conventional undeclared prefix.
  const namespace=/xmlns:([A-Za-z_][\w.-]*)\s*=\s*["'](?:http:\/\/schemas\.openxmlformats\.org\/wordprocessingml\/2006\/main|http:\/\/purl\.oclc\.org\/ooxml\/wordprocessingml\/main)["']/g;
  const prefixes=new Set(['w']);for(const match of xml.matchAll(namespace))prefixes.add(match[1]);
  // Tokenize quoted attributes, comments and CDATA without expanding entities.
  const tokens=/<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<\?[\s\S]*?\?>|<(?:[^<>"']|"[^"]*"|'[^']*')*>|[^<]+/g;
  let offset=0;
  for(const match of xml.matchAll(tokens)){
    if(match.index!==offset)fail('Malformed document XML');const v=match[0];offset+=v.length;
    if(v.startsWith('<!--')||v.startsWith('<?'))continue;
    if(v.startsWith('<![CDATA[')){if(paragraph&&inText&&!deleted)push(v.slice(9,-3));continue;}
    if(!v.startsWith('<')){if(paragraph&&inText&&!deleted)push(entity(v));continue;}
    const tag=/^<(\/)?([A-Za-z_][\w.-]*):([A-Za-z_][\w.-]*)(?:\s|\/|>)/.exec(v);if(!tag||!prefixes.has(tag[2]))continue;
    const closing=!!tag[1],single=v.endsWith('/>'),name=tag[3];
    if(name==='del'||name==='moveFrom'){if(closing)deleted=Math.max(0,deleted-1);else if(!single)deleted++;continue;}if(deleted)continue;
    if(name==='p'){if(closing||single){if(paragraph||single)push('\n');paragraph=false;inText=false;}else paragraph=true;}
    else if(name==='t')inText=!closing&&!single&&paragraph;
    else if(paragraph&&!closing&&['tab','br','cr'].includes(name))push(name==='tab'?'\t':'\n');
  }
  if(offset!==xml.length)fail('Malformed document XML');
  return parts.join('').trim();
}
export function toolPaths(platform,root){return platform==='win32'?{pdf:path.join(root,'tools','poppler','pdftotext.exe'),raster:path.join(root,'tools','poppler','pdftoppm.exe'),ocr:path.join(root,'tools','tesseract','tesseract.exe'),tessdata:path.join(root,'tools','tesseract','tessdata')}:{pdf:'/usr/bin/pdftotext',raster:'/usr/bin/pdftoppm',ocr:'/usr/bin/tesseract'};}
// Fixed executable and arguments chosen by the caller in main, never renderer.
export function runLocal(exe,args,input,{timeout=30000,maxBytes=800000}={}){return new Promise((resolve,reject)=>{
  const child=spawn(exe,args,{shell:false,windowsHide:true,stdio:['pipe','pipe','pipe'],env:{...process.env,OMP_THREAD_LIMIT:'2'}});let done=false,total=0;const chunks=[];
  const finish=(err,value)=>{if(done)return;done=true;clearTimeout(timer);if(err){child.kill();reject(err);}else resolve(value);};const timer=setTimeout(()=>finish(Error('Local extraction timed out')),timeout);
  child.on('error',e=>finish(Error(e.code==='ENOENT'?'Local extraction tool not installed':'Local extraction failed')));child.stdin.on('error',()=>{});child.stderr.resume();child.stdout.on('data',v=>{total+=v.length;if(total>maxBytes)finish(Error('Extracted output exceeds limit'));else if(!done)chunks.push(v);});child.on('close',code=>{if(code!==0)finish(Error('Local tool failed; check file and language packs'));else finish(null,Buffer.concat(chunks));});child.stdin.end(input);
});}
function ocrArguments(language,tools){
  if(!['eng','ukr','rus','ukr+rus+eng'].includes(language))fail('Invalid OCR language');
  return ['stdin','stdout','-l',language,'--psm','6',...(tools.tessdata?['--tessdata-dir',tools.tessdata]:[])];
}
async function pdfText(bytes,{tools,language,run,warnings}){
  const end=Date.now()+30000;
  const extracted=utf8(await run(tools.pdf,['-f','1','-l','50','-layout','-enc','UTF-8','-','-'],bytes));
  warnings.push('PDF text layer limited to pages 1–50.');
  const pages=extracted.split('\f');
  if(pages.length>1&&pages.at(-1)==='')pages.pop();
  const scans=pages.flatMap((page,i)=>page.trim()?[]:[i]);
  let recognized=0;
  if(!scans.length)return {text:extracted,method:'PDF text layer'};
  if(!tools.raster||!tools.ocr){
    warnings.push('No PDF OCR: install Poppler and Tesseract with the selected language packs.');
    return {text:extracted,method:'PDF text layer'};
  }
  const args=ocrArguments(language,tools);
  for(const i of scans.slice(0,5)){
    try {
      if(end<=Date.now())throw Error('Time limit');
      const page=String(i+1);
      const png=await run(tools.raster,['-f',page,'-l',page,'-scale-to','1800','-singlefile','-png','-'],bytes,{
        timeout:Math.max(1,end-Date.now()),maxBytes:8*1024*1024,
      });
      if(png.subarray(0,8).toString('hex')!=='89504e470d0a1a0a')throw Error('No raster');
      if(end<=Date.now())throw Error('Time limit');
      const text=utf8(await run(tools.ocr,args,png,{timeout:Math.max(1,end-Date.now())}));
      if(text.trim()){pages[i]=text;recognized++;}else warnings.push('OCR returned no text for page '+(i+1)+'.');
    }catch{
      warnings.push('OCR incomplete at page '+(i+1)+'. Check the local tools, language packs and document.');
      break;
    }
  }
  if(scans.length>5)warnings.push('OCR limited to the first five pages without a text layer.');
  const remaining=scans.filter(i=>!pages[i].trim()).length;if(remaining)warnings.push(remaining+' page(s) still have no extracted text.');
  if(recognized)warnings.push('OCR text can contain errors. Compare scanned pages with the original.');
  return {text:pages.join('\n'),method:recognized?'PDF text + Tesseract OCR':'PDF text layer'};
}
export async function extractDocument(bytes,extension,{tools=toolPaths(process.platform,process.cwd()),language='ukr+rus+eng',run=runLocal}={}){
  if(!(bytes instanceof Uint8Array)||!bytes.length||bytes.length>MAX)fail('Document limit: 16 MiB');const b=Buffer.from(bytes),warnings=[];let text,method;
  if(extension==='.docx'){text=docxText(b);method='DOCX body paragraphs';warnings.push('Only standard body paragraphs and table text; headers, footnotes, embedded images and formatting omitted.');}
  else if(extension==='.pdf'){if(b.subarray(0,5).toString()!=='%PDF-')fail('Invalid PDF signature');({text,method}=await pdfText(b,{tools,language,run,warnings}));}
  else if(['.png','.jpg','.jpeg'].includes(extension)){if(extension==='.png'?b.subarray(0,8).toString('hex')!=='89504e470d0a1a0a':b.subarray(0,3).toString('hex')!=='ffd8ff')fail('Invalid image signature');const args=ocrArguments(language,tools);text=utf8(await run(tools.ocr,args,b));method='Tesseract OCR';warnings.push('OCR may misread text; single text block mode. Check against the original. No shape or connector recognition.');}
  else fail('Unsupported document format');text=text.replace(/\r\n?/g,'\n').replace(/\f/g,'\n').trim();if(text.length>TEXT)fail('Extracted text exceeds 200000 characters');if(!text)warnings.push('No text extracted');return {text,method,warnings};
}
export async function readDocument(filename,options){const f=await open(filename,'r');try{const stat=await f.stat();if(!stat.isFile()||stat.size>MAX)fail('Document limit: 16 MiB');const chunks=[];let n=0;for await(const chunk of f.createReadStream({autoClose:false})){n+=chunk.length;if(n>MAX)fail('Document limit: 16 MiB');chunks.push(chunk);}return {...await extractDocument(Buffer.concat(chunks),path.extname(filename).toLowerCase(),options),name:path.basename(filename)};}finally{await f.close();}}

