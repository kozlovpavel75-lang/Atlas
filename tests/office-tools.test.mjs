import {test} from 'node:test';
import assert from 'node:assert/strict';
import {officePicture,labelTable} from '../src/core/export-tools.mjs';
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64');
for(const format of ['DOCX','PPTX'])test(format+' includes rendered picture without project records',()=>{
 const b=Buffer.from(officePicture(format,png,1,1));
 assert.equal(b.readUInt32LE(0),0x04034b50);assert.equal(b.readUInt32LE(b.length-22),0x06054b50);
 assert.ok(b.includes(png));assert.ok(b.includes('media/atlas.png'));assert.ok(!b.includes('TargetMode="External"'));
});
test('label export preserves Ukrainian text and avoids formulas',()=>{
 const labels=['Київ & Львів','=10+1','-2','abc; "title"'];
 assert.deepEqual(JSON.parse(new TextDecoder().decode(labelTable('JSON',labels))).map(x=>x.label),labels);
 assert.match(new TextDecoder().decode(labelTable('CSV',labels)),/"'=10\+1"/);
 const data=Buffer.from(labelTable('XLSX',labels)).toString();
 assert.ok(data.includes('Київ &amp; Львів'));assert.ok(data.includes('inlineStr'));assert.ok(!data.includes('<f>'));
});
import {detectDiagram,insertGraph} from '../src/core/export-tools.mjs';
import {ProjectHistory} from '../src/core/history.mjs';
import {createProject} from '../src/core/project.mjs';
test('bitmap diagram detects outlines, proposes lines and supports undo',()=>{
 const pixels=new Uint8Array(300*180*4).fill(255);
 function rect(x,y,w,h){for(let j=y;j<y+h;j++)for(let i=x;i<x+w;i++)pixels.fill(0,(j*300+i)*4,(j*300+i)*4+3);}
 for(const [x,y] of [[10,10],[160,10],[160,110]]){
  rect(x,y,90,50);rect(x,y+48,90,2);for(let j=y+2;j<y+48;j++)pixels.fill(255,4*(j*300+x+2),4*(j*300+x+88));
 }
 rect(100,33,60,2);rect(203,60,2,50);
 const graph=detectDiagram(300,180,pixels);
 assert.equal(graph.nodes.length,3);assert.equal(graph.edges.length,2);
 const h=new ProjectHistory(createProject('Test'));
 insertGraph(h,{revision:0,graph,picture:true});
 assert.equal(h.project.sheets[1].elements.length,5);h.undo();assert.equal(h.project.sheets.length,1);
});
