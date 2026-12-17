import test from 'node:test';
import assert from 'node:assert/strict';
import {deflateRawSync} from 'node:zlib';
import {docxText,extractDocument,runLocal} from '../desktop/document-import.mjs';
import {parseSmartPaste} from '../src/core/smart-paste.mjs';
import {applyBrief} from '../src/core/text-parser.mjs';
import {createProject} from '../src/core/project.mjs';
import {ProjectHistory} from '../src/core/history.mjs';
function zip(xml){const name=Buffer.from('word/document.xml'),raw=Buffer.from(xml),compressed=deflateRawSync(raw);let crc=0xffffffff;for(const x of raw){crc^=x;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}crc=(crc^0xffffffff)>>>0;const local=Buffer.alloc(30),central=Buffer.alloc(46),end=Buffer.alloc(22);local.writeUInt32LE(0x04034b50);local.writeUInt16LE(8,8);local.writeUInt32LE(crc,14);local.writeUInt32LE(compressed.length,18);local.writeUInt32LE(raw.length,22);local.writeUInt16LE(name.length,26);central.writeUInt32LE(0x02014b50);central.writeUInt16LE(8,10);central.writeUInt32LE(crc,16);central.writeUInt32LE(compressed.length,20);central.writeUInt32LE(raw.length,24);central.writeUInt16LE(name.length,28);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(1,8);end.writeUInt16LE(1,10);end.writeUInt32LE(central.length+name.length,12);end.writeUInt32LE(local.length+name.length+compressed.length,16);return Buffer.concat([local,name,compressed,central,name,end]);}
test('DOCX body and table paragraphs, escaped XML, deleted content omitted',()=>{const doc=zip('<w:document><w:body><w:p><w:r><w:t>А &amp; B</w:t></w:r><w:del><w:r><w:t>old</w:t></w:r></w:del><w:r><w:tab/><w:t>C</w:t></w:r></w:p><w:tbl><w:tr><w:tc><w:p><w:r><w:t>Table</w:t></w:r></w:p></w:tc></w:tr></w:tbl></w:body></w:document>');assert.equal(docxText(doc),'А & B\tC\nTable');});
test('DOCX rejects unsupported declarations, broken archive and oversized XML',()=>{assert.throws(()=>docxText(zip('<!DOCTYPE x [<!ENTITY x SYSTEM "file:///x">]>')),/XML/);assert.throws(()=>docxText(Buffer.alloc(22)),/ZIP/);assert.throws(()=>docxText(zip('x'.repeat(4*1024*1024+1))),/entry/);});
test('PDF and OCR dispatch fixed arguments and explicit limits',async()=>{const calls=[],run=async(exe,args,data)=>{calls.push({exe,args,data});return Buffer.from('A\r\nB\fC');},tools={pdf:'pdf',ocr:'ocr'};const p=await extractDocument(Buffer.from('%PDF-1.7'),'.pdf',{tools,run});assert.equal(p.text,'A\nB\nC');assert.deepEqual(calls[0].args,['-f','1','-l','50','-layout','-enc','UTF-8','-','-']);assert.match(p.warnings[0],/pages 1–50/);const o=await extractDocument(Buffer.from('89504e470d0a1a0a','hex'),'.png',{tools,run,language:'eng'});assert.equal(o.method,'Tesseract OCR');assert.deepEqual(calls[1].args,['stdin','stdout','-l','eng','--psm','6']);await assert.rejects(extractDocument(Buffer.from('invalid'),'.pdf',{tools,run}),/signature/);await assert.rejects(extractDocument(Buffer.from('89504e470d0a1a0a','hex'),'.png',{tools,run,language:'bad'}),/language/);});
test('subprocess handles stdout, failure, timeout and output limits',async()=>{const r=await runLocal(process.execPath,['-e','process.stdin.pipe(process.stdout)'],Buffer.from('local'));assert.equal(r.toString(),'local');await assert.rejects(runLocal(process.execPath,['-e','process.exit(1)'],Buffer.alloc(0)),/failed/);await assert.rejects(runLocal(process.execPath,['-e','setTimeout(()=>{},5000)'],Buffer.alloc(0),{timeout:50}),/timed out/);await assert.rejects(runLocal(process.execPath,['-e','process.stdout.write("long")'],Buffer.alloc(0),{maxBytes:2}),/limit/);});
test('explicit TSV clipboard headers and source offsets, no automatic approval',()=>{const text='from\tto\trelation\r\nA\tB\towns\r\nA\t\tbad';const r=parseSmartPaste(text);assert.equal(r.format,'TSV relation');assert.equal(r.rows.length,1);assert.equal(r.rows[0].accepted,false);assert.equal(text.slice(r.rows[0].start,r.rows[0].end),'A\tB\towns');assert.equal(r.warnings.length,1);assert.equal(parseSmartPaste('Person: Alice').format,'text');assert.equal(parseSmartPaste('constructor').format,'text');});
test('TSV events, entities and coordinates use same reviewed import',()=>{const h=new ProjectHistory(createProject('P'));const rows=['date\tevent\n2026-01-01\tMeeting','name\tcategory\nAlice\tperson','lat\tlon\n50\t26'].flatMap(text=>parseSmartPaste(text).rows.map(r=>({...r,accepted:true})));assert.equal(applyBrief(h,{revision:0,rows}).length,3);assert.equal(h.project.sources.length,3);assert.equal(h.project.events[0].label,'Meeting');h.undo();assert.equal(h.project.sources.length,0);});

test('PDF OCR processes only blank pages in source order',async()=>{
  const calls=[],png=Buffer.from('89504e470d0a1a0a','hex');
  const run=async(exe,args,input)=>{
    calls.push({exe,args});
    if(exe==='pdf')return Buffer.from('First page\f\fThird page\f');
    if(exe==='raster')return png;
    assert.deepEqual(input,png);
    return Buffer.from('Second page OCR');
  };
  const result=await extractDocument(Buffer.from('%PDF-1.7'),'.pdf',{tools:{pdf:'pdf',raster:'raster',ocr:'ocr'},run,language:'eng'});
  assert.equal(result.method,'PDF text + Tesseract OCR');
  assert.equal(result.text,'First page\nSecond page OCR\nThird page');
  assert.deepEqual(calls[1].args,['-f','2','-l','2','-scale-to','1800','-singlefile','-png','-']);
});


test('DOCX accepts alternate OOXML prefix, quoted angle brackets, CDATA and skips moved-out text',()=>{
 const xml='<x:document xmlns:x="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><x:body><x:p><x:r a="1 > 0"><x:t>One</x:t></x:r><x:del/><x:moveFrom><x:r><x:t>deleted</x:t></x:r></x:moveFrom><x:r><x:br/><x:t><![CDATA[Two & <three>]]></x:t></x:r></x:p></x:body></x:document>';
 assert.equal(docxText(zip(xml)),'One\nTwo & <three>');
 assert.throws(()=>docxText(zip('<w:p><w:t>&#1;</w:t></w:p>')),/Invalid XML character/);
 assert.throws(()=>docxText(zip('<w:p><w:t>&unknown;</w:t></w:p>')),/Invalid XML entity/);
});
test('blank scanned PDF pages are reported instead of falsely counted as OCR successes',async()=>{
 const run=async exe=>exe==='pdf'?Buffer.from('First\f\f'):exe==='raster'?Buffer.from('89504e470d0a1a0a','hex'):Buffer.from('  ');
 const result=await extractDocument(Buffer.from('%PDF-1.7'),'.pdf',{tools:{pdf:'pdf',raster:'raster',ocr:'ocr'},run,language:'eng'});
 assert.equal(result.method,'PDF text layer');assert.ok(result.warnings.some(w=>w.includes('still have no extracted text')));
});
