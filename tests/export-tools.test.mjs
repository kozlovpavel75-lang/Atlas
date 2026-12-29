import test from 'node:test';
import assert from 'node:assert/strict';
import {createProject,makeEntity,entityView} from '../src/core/project.mjs';
import {ProjectHistory} from '../src/core/history.mjs';
import {printTiles,rasterSize,rasterPdf,graphML,drawio,readGraphML,insertGraph} from '../src/core/export-tools.mjs';
const b={x:-40,y:20,w:2000,h:1000};
test('A4/A3 print dimensions, fit and tiles cover full bounds',()=>{const f=printTiles(b,{paper:'A4',landscape:true,dpi:300});assert.equal(f.length,1);assert.ok(f[0].pw>f[0].ph);assert.ok(f[0].pixelWidth>f[0].pixelHeight);const t=printTiles(b,{mode:'tile'});assert.ok(t.length>1);assert.equal(t.reduce((n,p)=>n+p.bounds.w*p.bounds.h,0),b.w*b.h);assert.throws(()=>printTiles({...b,w:100000,h:100000},{mode:'tile'}),/48/);});
test('raster limits preserve aspect',()=>{assert.deepEqual(rasterSize(b,2000),{width:2000,height:1000});assert.throws(()=>rasterSize({...b,h:100000},8000));});
test('PDF byte offsets and dimensions with synthetic RGB JPEG header',()=>{const jpeg=new Uint8Array([255,216,255,192,0,11,8,0,10,0,20,3,0,0,0,255,217]);const [p]=printTiles(b);const bytes=rasterPdf([{...p,jpeg},{...p,jpeg}]),s=new TextDecoder('latin1').decode(bytes);assert.match(s,/\/Count 2/);assert.match(s,/\/Width 20 \/Height 10/);const x=Number(s.match(/startxref\n(\d+)/)[1]);assert.equal(s.slice(x,x+4),'xref');for(const m of s.matchAll(/^(\d{10}) 00000 n $/gm))assert.match(s.slice(+m[1],+m[1]+12),/^\d+ 0 obj/);assert.throws(()=>rasterPdf([{...p,jpeg:new Uint8Array(20)}]));});
test('editable exports omit hidden elements, private data and escape text',()=>{const p=createProject('Private','LINK'),s=p.sheets[0],e=makeEntity('<A & B>');e.description='SECRET';p.entities.push(e);const n=entityView(e.id,s.layers[0].id,{x:0,y:0,w:100,h:80});s.elements=[n,{...n,id:'hidden',labelOverride:'HIDDEN',style:{opacity:0}}];for(const x of [graphML(p,s.id),drawio(p,s.id)]){assert.match(x,/&lt;A &amp; B&gt;/);assert.doesNotMatch(x,/SECRET|HIDDEN|Private/);}s.elements.push({id:'unsupported',kind:'visual',layerId:s.layers[0].id,resourceIds:[]});assert.throws(()=>graphML(p,s.id),/simple shapes/);});
test('editable graph insertion remaps IDs, keeps undirected edges and atomic undo',()=>{const h=new ProjectHistory(createProject('P')),nodes=['a','b'].map(id=>({id,label:id,shape:'rect',geometry:{x:0,y:0,w:100,h:80}})),edges=[{from:'a',to:'b',label:'edge',directed:false}];assert.throws(()=>readGraphML('<!DOCTYPE graphml>',()=>{throw Error('must not parse');}),/Unsafe/);assert.throws(()=>insertGraph(h,{revision:0,graph:{nodes,edges:[{...edges[0],to:'absent'}]}}));const id=insertGraph(h,{revision:0,graph:{nodes,edges}}),s=h.project.sheets.find(s=>s.id===id);assert.equal(s.elements.length,3);assert.equal(s.elements[2].from,s.elements[0].id);assert.equal(s.elements[2].legacy.arrow,false);assert.equal(h.project.entities.length,0);h.undo();assert.equal(h.project.sheets.length,1);});


import {cropExportSvg,maxRasterWidth,editableGraph} from '../src/core/export-tools.mjs';
import {renderSheet} from '../src/core/render.mjs';
import {printDocument} from '../desktop/vector-pdf.mjs';
test('large map can fit a print page and raster preview returns feasible width',()=>{
 const world={x:-1800000,y:-1800000,w:3600000,h:3600000};assert.equal(printTiles(world).length,1);assert.deepEqual(rasterSize(world,2400),{width:2400,height:2400});
 const tall={x:0,y:0,w:100,h:700};const max=maxRasterWidth(tall);assert.ok(max<2400);assert.doesNotThrow(()=>rasterSize(tall,max));assert.throws(()=>rasterSize(tall,max+1),/Maximum width/);
});
test('print overlaps are physical millimeters, cover the complete sheet, and tile grid is ordered',()=>{
 const pages=printTiles(b,{mode:'tile',overlap:5}),first=pages[0],second=pages[1];assert.ok(first.columns>1);assert.equal(first.row,1);assert.equal(second.column,2);
 const overlap=first.bounds.x+first.bounds.w-second.bounds.x;assert.ok(Math.abs(overlap*.75*25.4/72-5)<1e-8);
 for(let row=1;row<=first.rows;row++){const tiles=pages.filter(p=>p.row===row);assert.ok(Math.abs(tiles.at(-1).bounds.x+tiles.at(-1).bounds.w-(b.x+b.w))<1e-8);}
 assert.ok(Math.abs(pages.at(-1).bounds.y+pages.at(-1).bounds.h-(b.y+b.h))<1e-8);
 assert.throws(()=>printTiles(b,{mode:'tile',overlap:11}),/Invalid print/);
});
test('print crop preserves map labels, map geometry, nested viewports and source SVG byte-for-byte',()=>{
 const p=createProject('Map','GEO'),s=p.sheets[0];s.elements=[{id:'marker',kind:'geo',layerId:s.layers[0].id,label:'Marker',geometry:{type:'Point',coordinates:[30,50]},resourceIds:[],style:{fill:'#29777a',stroke:'#244250',opacity:1}}];
 const rendered=renderSheet(p,s.id,{target:'export'}),f=rendered.bounds,tile={x:f.x+f.w/4,y:f.y+f.h/4,w:f.w/2,h:f.h/2},cropped=cropExportSvg(rendered,tile);
 assert.ok(cropped.startsWith('<svg xmlns="http://www.w3.org/2000/svg" viewBox="'+[tile.x,tile.y,tile.w,tile.h].join(' ')+'"'));
 assert.equal(cropped.slice(cropped.indexOf('>')+1),rendered.svg.slice(rendered.svg.indexOf('>')+1));assert.match(cropped,/Marker/);
 const nested={bounds:b,svg:'<svg viewBox="-40 20 2000 1000" width="2000" height="1000"><svg viewBox="0 0 10 20" width="10" height="20"/></svg>'};
 assert.match(cropExportSvg(nested,{x:0,y:20,w:100,h:100}),/<svg viewBox="0 20 100 100" width="100" height="100"><svg viewBox="0 0 10 20" width="10" height="20"/);
 assert.throws(()=>cropExportSvg(rendered,{...tile,x:f.x-10}),/outside/);
});
test('vector print document keeps a separate, correctly sized crop on each page',()=>{
 const p=createProject('Flow','FLOW'),s=p.sheets[0];s.elements=[{id:'a',kind:'shape',shape:'rect',layerId:s.layers[0].id,label:'A',geometry:{x:0,y:0,w:1900,h:1000},resourceIds:[]}];
 const r=renderSheet(p,s.id,{target:'export'}),pages=printTiles(r.bounds,{mode:'tile'}).map(a=>({...a,svg:cropExportSvg(r,a.bounds)})),html=printDocument(pages);
 const images=[...html.matchAll(/data:image\/svg\+xml;base64,([A-Za-z0-9+/=]+)/g)].map(m=>Buffer.from(m[1],'base64').toString());
 assert.equal(images.length,pages.length);assert.notEqual(images[0].slice(0,images[0].indexOf('>')),images[1].slice(0,images[1].indexOf('>')));assert.ok(images.every(x=>x.slice(x.indexOf('>'))===images[0].slice(images[0].indexOf('>'))));
});
test('editable export respects explicit arrow direction and legacy shapes and rejects rich cards',()=>{
 const p=createProject('P','FLOW'),s=p.sheets[0],layerId=s.layers[0].id;s.elements=[{id:'a',kind:'shape',legacy:{kind:'diamond'},label:'A',layerId,geometry:{x:0,y:0,w:100,h:80},resourceIds:[]},{id:'b',kind:'shape',shape:'rect',label:'B',layerId,geometry:{x:200,y:0,w:100,h:80},resourceIds:[]},{id:'e',kind:'connector',from:'a',to:'b',layerId,label:'Edge',resourceIds:[],connection:{mode:'straight',waypoints:[],arrow:'start'}}];
 let graph=editableGraph(p,s.id);assert.equal(graph.nodes[0].shape,'diamond');assert.deepEqual(graph.edges[0],{from:'n1',to:'n0',label:'Edge',directed:true});
 s.elements[2].connection.arrow='none';assert.match(graphML(p,s.id),/directed="false"/);s.elements[2].connection.arrow='both';assert.throws(()=>editableGraph(p,s.id),/simple shapes/);s.elements[2].connection.arrow='end';s.elements[0].cardDisplay={mode:'minimal'};assert.throws(()=>editableGraph(p,s.id),/simple shapes/);
});
test('GraphML key scopes and duplicate semantic aliases are enforced',()=>{
 const ns='http://graphml.graphdrawing.org/xmlns';
 const el=(localName,attrs={},children=[],textContent='')=>({localName,namespaceURI:ns,children,textContent,getAttribute:k=>attrs[k]??null});
 const parseWith=(keys,nodeData,edgeData=[])=>()=>({querySelector:()=>null,documentElement:el('graphml',{},[...keys,el('graph',{edgedefault:'directed'},[el('node',{id:'a'},nodeData),el('node',{id:'b'}),el('edge',{source:'a',target:'b'},edgeData)])])});
 const k1=el('key',{id:'n','attr.name':'label',for:'node'}),k2=el('key',{id:'n2','attr.name':'label',for:'node'}),d1=el('data',{key:'n'},[],'Label'),d2=el('data',{key:'n2'},[],'Duplicate');
 assert.equal(readGraphML('ok',parseWith([k1],[d1])).nodes[0].label,'Label');
 assert.throws(()=>readGraphML('ok',parseWith([k1,k2],[d1,d2])),/Invalid GraphML data/);assert.throws(()=>readGraphML('ok',parseWith([k1],[],[d1])),/Invalid GraphML data/);
});

test('Draw.io export preserves multiline whitespace in XML attributes rather than flattening it',()=>{
 const p=createProject('P','FLOW'),s=p.sheets[0];s.elements=[{id:'node',kind:'shape',shape:'rect',label:'A\nB\tC',layerId:s.layers[0].id,geometry:{x:0,y:0,w:100,h:80},resourceIds:[]}];assert.match(drawio(p,s.id),/value="A&#10;B&#9;C"/);
 s.elements[0].label='x'.repeat(1001);assert.throws(()=>graphML(p,s.id),/1000 characters/);
});

import {outputSize,sizedSvg} from '../src/core/export-tools.mjs';
import {papers,screens,sizeLabel} from '../src/core/composition.mjs';
test('screen presets provide exact landscape and portrait output without changing the viewBox',()=>{
 const svg='<svg viewBox="10 20 780 480" width="780" height="480"><image width="50" height="60"/></svg>';
 const widths=[1920,2560,3840,5120,6144,7680];
 assert.deepEqual(Object.keys(screens).map(id=>outputSize(id).width),widths);
 for(const id of Object.keys(screens)){
  const {width,height}=outputSize(id);
  assert.equal(width*9,height*16);
  assert.deepEqual(outputSize(id,false),{width:height,height:width});
  assert.deepEqual(rasterSize({...b,w:16,h:9},width),{width,height});
  const result=sizedSvg(svg,id,true);
  assert.ok(result.includes('width="'+width+'" height="'+height+'"'));
  assert.ok(result.includes('viewBox="10 20 780 480"')&&result.includes('<image width="50" height="60"/>'));
  assert.ok(sizeLabel(id).includes(width+' × '+height));
 }
 assert.equal(sizedSvg(svg,'native',false),svg);
 assert.throws(()=>rasterSize({...b,w:1,h:1},8192));
});
test('A5 through A0 retain physical SVG size, raster resolution and vector paper size',()=>{
 assert.deepEqual(papers,['A5','A4','A3','A2','A1','A0']);
 for(const id of papers)for(const land of [true,false]){
  const [page]=printTiles(b,{paper:id,landscape:land});
  const mm=[page.pw,page.ph].map(v=>Math.round(v*25.4/72));
  const [width,height]=mm.map(v=>Math.round(v*150/25.4));
  assert.deepEqual(outputSize(id,land,150),{width,height});
  assert.ok(sizedSvg('<svg width="1" height="2"></svg>',id,land).includes('width="'+mm[0]+'mm" height="'+mm[1]+'mm"'));
 }
 assert.deepEqual(outputSize('A4',false,300),{width:2480,height:3508});
 assert.throws(()=>outputSize('A0',true,300),/DPI/);
});
