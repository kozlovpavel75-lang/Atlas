import {formats,papers,screens} from './composition.mjs';
import {uuid} from './ids.mjs';
import {resolvedLabel} from './project.mjs';
const fail=m=>{throw Error(m);};
const enc=s=>new TextEncoder().encode(s);
const xml=s=>String(s).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g,'�').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
const xmlAttribute=s=>xml(s).replace(/\r/g,'&#13;').replace(/\n/g,'&#10;').replace(/\t/g,'&#9;');
const box=g=>g&&[g.x,g.y,g.w,g.h].every(Number.isFinite)&&g.w>0&&g.h>0&&g.w<=1e6&&g.h<=1e6&&Math.abs(g.x)<=1e7&&Math.abs(g.y)<=1e7;
// Geographic sheets may span the entire projected world, far beyond node size limits.
const exportBounds=g=>g&&[g.x,g.y,g.w,g.h].every(Number.isFinite)&&g.w>0&&g.h>0&&g.w<=1e8&&g.h<=1e8&&Math.abs(g.x)<=1e8&&Math.abs(g.y)<=1e8;
// Explicit print scaling: 96 diagram units per nominal inch, not a survey scale.
export function printTiles(bounds,{paper='A4',framed=false,landscape=false,dpi=150,mode='fit',scale=1,overlap=0}={}){
 if(!exportBounds(bounds)||!Object.hasOwn(formats,paper)||!/^A[0-5]$/.test(paper)||typeof landscape!=='boolean'||![96,150,300].includes(dpi)||!['fit','tile'].includes(mode)||!Number.isFinite(scale)||scale<.01||scale>10||!Number.isFinite(overlap)||overlap<0||overlap>10)fail('Invalid print options');
 let [w,h]=formats[paper];if(landscape)[w,h]=[h,w];const pw=w*72/25.4,ph=h*72/25.4,margin=framed&&mode==='fit'?0:10*72/25.4,innerW=pw-2*margin,innerH=ph-2*margin;
 const zoom=mode==='fit'?Math.min(innerW/bounds.w,innerH/bounds.h):scale*72/96,tileW=innerW/zoom,tileH=innerH/zoom,shared=mode==='tile'?overlap*72/25.4/zoom:0,stepX=tileW-shared,stepY=tileH-shared;
 const count=(length,tile,step)=>length<=tile?1:1+Math.ceil((length-tile)/step-1e-12),cols=mode==='fit'?1:count(bounds.w,tileW,stepX),rows=mode==='fit'?1:count(bounds.h,tileH,stepY);
 if(rows*cols>48)fail('Print limit: 48 pages; decrease scale');const pages=[];for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){const b={x:bounds.x+i*stepX,y:bounds.y+j*stepY,w:Math.min(tileW,bounds.w-i*stepX),h:Math.min(tileH,bounds.h-j*stepY)};const dw=b.w*zoom,dh=b.h*zoom;pages.push({bounds:b,pw,ph,x:mode==='fit'?Math.max(0,(pw-dw)/2):margin,y:mode==='fit'?Math.max(0,(ph-dh)/2):margin,w:dw,h:dh,pixelWidth:Math.max(1,Math.round(dw*dpi/72)),pixelHeight:Math.max(1,Math.round(dh*dpi/72)),row:j+1,column:i+1,rows,columns:cols});}return pages;
}
export const rasterLimit=36000000;
export function outputSize(id,landscape=true,dpi=150){
 if(Object.hasOwn(screens,id)){
  const [,w,h]=screens[id];
  return landscape?{width:w,height:h}:{width:h,height:w};
 }
 if(!papers.includes(id)||![96,150,300].includes(dpi))fail('Перевірте формат і роздільну здатність');
 const [w,h]=formats[id].map(mm=>Math.round(mm*dpi/25.4));
 if(w*h>rasterLimit||Math.max(w,h)>8192)fail('Зменште DPI або виберіть векторний PDF');
 return landscape?{width:h,height:w}:{width:w,height:h};
}
// Keep the original viewBox. A different target aspect adds space at the
// edges instead of cropping the diagram or distorting maps and photos.
export function sizedSvg(svg,id,landscape){
 if(!papers.includes(id)&&!Object.hasOwn(screens,id))return svg;
 const paper=papers.includes(id);
 const {width,height}=paper?{width:formats[id][landscape?1:0]+'mm',height:formats[id][landscape?0:1]+'mm'}:outputSize(id,landscape);
 return svg.replace(/^<svg\b[^>]*>/,root=>root.replace(/\s(?:width|height|preserveAspectRatio)="[^"]*"/g,'').slice(0,-1)+
  ' width="'+width+'" height="'+height+'" preserveAspectRatio="xMidYMid meet">');
}
export function maxRasterWidth(bounds){
 if(!exportBounds(bounds))fail('Invalid raster bounds');
 const ratio=bounds.h/bounds.w;
 let width=Math.min(8192,Math.floor(8192/ratio),Math.floor(Math.sqrt(rasterLimit/ratio)));
 while(width>0&&(Math.max(1,Math.round(width*ratio))>8192||width*Math.max(1,Math.round(width*ratio))>rasterLimit))width--;
 return width;
}
export function rasterSize(bounds,width){if(!exportBounds(bounds)||!Number.isInteger(width)||width<100||width>8192)fail('Invalid raster width');const height=Math.max(1,Math.round(width*bounds.h/bounds.w));if(height>8192||width*height>rasterLimit){const max=maxRasterWidth(bounds);fail('Raster exceeds 36 MP / 8192 px. '+(max>=100?'Maximum width: '+max+' px':'Use SVG or PDF'));}return {width,height};}
// Change only the root viewport; the original layout, map scale, labels,
// paint coordinates and nested component viewBoxes must remain identical.
export function cropExportSvg(rendered,bounds){
 if(!exportBounds(rendered?.bounds)||!exportBounds(bounds)||typeof rendered.svg!=='string'||!rendered.svg.startsWith('<svg '))fail('Invalid export graphic');
 const f=rendered.bounds,tolerance=Math.max(f.w,f.h)*1e-9;
 if(bounds.x<f.x-tolerance||bounds.y<f.y-tolerance||bounds.x+bounds.w>f.x+f.w+tolerance||bounds.y+bounds.h>f.y+f.h+tolerance)fail('Print tile outside sheet');
 const end=rendered.svg.indexOf('>');if(end<0)fail('Invalid export graphic');const root=rendered.svg.slice(0,end+1);
 if(!/\bviewBox="[^"]+"/.test(root)||!/\bwidth="[^"]+"/.test(root)||!/\bheight="[^"]+"/.test(root))fail('Missing export viewport');
 return root.replace(/\bviewBox="[^"]+"/,'viewBox="'+[bounds.x,bounds.y,bounds.w,bounds.h].join(' ')+'"').replace(/\bwidth="[^"]+"/,'width="'+bounds.w+'"').replace(/\bheight="[^"]+"/,'height="'+bounds.h+'"')+rendered.svg.slice(end+1);
}
// PDF 1.4, independent JPEG image XObjects, no metadata, scripts, links or attachments.
function jpegSize(b){if(!(b instanceof Uint8Array)||b.length<16||b[0]!==255||b[1]!==216||b.at(-2)!==255||b.at(-1)!==217)fail('Expected JPEG');let i=2;while(i+4<b.length){if(b[i++]!==255)fail('Invalid JPEG marker');while(b[i]===255)i++;const m=b[i++];if(m===218||m===217)break;const n=b[i]*256+b[i+1];if(n<2||i+n>b.length)fail('Invalid JPEG segment');if([192,193,194].includes(m)){if(n<8||b[i+2]!==8||b[i+7]!==3)fail('Expected 8-bit RGB JPEG');return {width:b[i+5]*256+b[i+6],height:b[i+3]*256+b[i+4]};}i+=n;}fail('Missing JPEG dimensions');}
export function rasterPdf(pages){if(!Array.isArray(pages)||!pages.length||pages.length>48)fail('Invalid PDF pages');let length=0;const chunks=[],offsets=[0],push=b=>{const data=typeof b==='string'?enc(b):b;length+=data.byteLength;if(length>80*1024*1024)fail('PDF exceeds 80 MiB');chunks.push(data);};const obj=(id,body,stream)=>{offsets[id]=length;push(id+' 0 obj\n'+body);if(stream){push('\nstream\n');push(stream);push('\nendstream');}push('\nendobj\n');};const number=n=>Number(n.toFixed(4));push('%PDF-1.4\n');obj(1,'<< /Type /Catalog /Pages 2 0 R >>');obj(2,'<< /Type /Pages /Count '+pages.length+' /Kids ['+pages.map((_,i)=>(3+i*3)+' 0 R').join(' ')+'] >>');for(const [i,p] of pages.entries()){const {pw,ph,x,y,w,h,jpeg}=p;if(![pw,ph,x,y,w,h].every(Number.isFinite)||pw<=0||ph<=0||pw>2000||ph>2000||x<0||y<0||w<=0||h<=0||x+w>pw+.001||y+h>ph+.001)fail('Invalid PDF page placement');const d=jpegSize(jpeg);if(!d.width||!d.height||d.width*d.height>rasterLimit)fail('JPEG size limit');const id=3+i*3;obj(id,'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+number(pw)+' '+number(ph)+'] /Resources << /XObject << /Im '+(id+1)+' 0 R >> >> /Contents '+(id+2)+' 0 R >>');obj(id+1,'<< /Type /XObject /Subtype /Image /Width '+d.width+' /Height '+d.height+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+jpeg.length+' >>',jpeg);const content=enc('q '+number(w)+' 0 0 '+number(h)+' '+number(x)+' '+number(ph-y-h)+' cm /Im Do Q\n');obj(id+2,'<< /Length '+content.length+' >>',content);}const xref=length;push('xref\n0 '+offsets.length+'\n0000000000 65535 f \n'+offsets.slice(1).map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n');const result=new Uint8Array(length);let at=0;for(const b of chunks){result.set(b,at);at+=b.length;}return result;}
// Narrow editable graph profile. Do not silently drop visible unsupported elements.
const shapes=['rect','round','ellipse','diamond','text'];
export function editableGraph(p,id){
 const s=p.sheets.find(s=>s.id===id);if(!s||!['LINK','FLOW','STRUCTURE','INFO','FREE','PLAN'].includes(s.module))fail('Editable graph unavailable');
 const items=new Map(s.elements.map(e=>[e.id,e])),layers=new Map(s.layers.map(l=>[l.id,l])),facts=new Map(p.entities.map(e=>[e.id,e])),relations=new Map(p.relations.map(r=>[r.id,r]));
 const shape=e=>e.shape??e.legacy?.kind??'rect',visible=e=>{if(!layers.get(e.layerId)?.visible||layers.get(e.layerId).opacity<=0||e.style?.opacity===0)return false;let a=items.get(e.parentGroupId);while(a){if(a.collapsed)return false;a=items.get(a.parentGroupId);}return true;};
 const es=s.elements.filter(visible);
 const supported=e=>{if(e.kind==='shape'){const fact=e.fact?.kind==='entity'?facts.get(e.fact.id):undefined;return box(e.geometry)&&shapes.includes(shape(e))&&!e.photo&&!e.photoData&&!fact?.photoData&&!['detailed','minimal'].includes(e.cardDisplay?.mode);}if(e.kind!=='connector')return false;const c=e.connection;return !c||(['auto','straight','orthogonal'].includes(c.mode)&&c.start===undefined&&c.end===undefined&&!c.waypoints.length&&c.arrow!=='both');};
 if(es.length>2000||es.some(e=>!supported(e)))fail('Editable export supports simple shapes and connectors only');
 const labelOf=e=>{const label=resolvedLabel(p,e);if(label.length>1000)fail('Editable graph label exceeds 1000 characters; use SVG or ATLAS');return label;};
 const nodes=es.filter(e=>e.kind==='shape').map((e,i)=>({id:'n'+i,original:e.id,label:labelOf(e),shape:shape(e),x:e.geometry.x,y:e.geometry.y,w:e.geometry.w,h:e.geometry.h})),ids=new Map(nodes.map(n=>[n.original,n.id]));
 const edges=es.filter(e=>e.kind==='connector'&&ids.has(e.from)&&ids.has(e.to)).map(e=>{const arrow=e.connection?.arrow??(e.legacy?.arrow===false||relations.get(e.fact?.id)?.direction==='undirected'?'none':'end'),reverse=arrow==='start';return {from:ids.get(reverse?e.to:e.from),to:ids.get(reverse?e.from:e.to),label:labelOf(e),directed:arrow!=='none'};});return {nodes,edges};
}
export function graphML(p,id){const g=editableGraph(p,id),keys=['label','shape','x','y','w','h'];return '<?xml version="1.0" encoding="UTF-8"?>\n<graphml xmlns="http://graphml.graphdrawing.org/xmlns">'+keys.map(k=>'<key id="'+k+'" for="'+(k==='label'?'all':'node')+'" attr.name="'+k+'" attr.type="'+(['x','y','w','h'].includes(k)?'double':'string')+'"/>').join('')+'<graph id="G" edgedefault="directed">'+g.nodes.map(n=>'<node id="'+n.id+'">'+keys.map(k=>'<data key="'+k+'">'+xml(n[k])+'</data>').join('')+'</node>').join('')+g.edges.map((e,i)=>'<edge id="e'+i+'" source="'+e.from+'" target="'+e.to+'" directed="'+e.directed+'"><data key="label">'+xml(e.label)+'</data></edge>').join('')+'</graph></graphml>';}
export function drawio(p,id){const g=editableGraph(p,id);return '<?xml version="1.0" encoding="UTF-8"?><mxfile><diagram name="ATLAS"><mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>'+g.nodes.map(n=>'<mxCell id="'+n.id+'" value="'+xmlAttribute(n.label)+'" vertex="1" parent="1" style="html=0;whiteSpace=wrap;'+({ellipse:'ellipse;',diamond:'rhombus;',round:'rounded=1;',text:'text;'}[n.shape]??'')+'"><mxGeometry x="'+n.x+'" y="'+n.y+'" width="'+n.w+'" height="'+n.h+'" as="geometry"/></mxCell>').join('')+g.edges.map((e,i)=>'<mxCell id="e'+i+'" value="'+xmlAttribute(e.label)+'" edge="1" parent="1" source="'+e.from+'" target="'+e.to+'" style="html=0;endArrow='+(e.directed?'classic':'none')+';"><mxGeometry relative="1" as="geometry"/></mxCell>').join('')+'</root></mxGraphModel></diagram></mxfile>';}
// GraphML DOM is supplied by a local XML parser. Flat graph and scalar keys only.
export function readGraphML(text,parse){if(typeof text!=='string'||text.length>2000000||/<\s*!(?:DOCTYPE|ENTITY)/i.test(text))fail('Unsafe or oversized XML');const doc=parse(text),root=doc.documentElement,ns='http://graphml.graphdrawing.org/xmlns';if(root?.localName!=='graphml'||root.namespaceURI!==ns||doc.querySelector('parsererror'))fail('Invalid GraphML');const children=(e,allowed)=>{const a=Array.from(e.children);if(a.some(c=>c.namespaceURI!==ns||!allowed.includes(c.localName)))fail('Unsupported GraphML construct');return a;};const top=children(root,['key','graph']),graphs=top.filter(e=>e.localName==='graph');if(graphs.length!==1)fail('Expected one flat graph');const keys=new Map();for(const k of top.filter(e=>e.localName==='key')){children(k,[]);const id=k.getAttribute('id'),name=k.getAttribute('attr.name'),scope=k.getAttribute('for')??'all';if(!id||keys.has(id)||!['label','shape','x','y','w','h'].includes(name)||!['all','node','edge'].includes(scope)||scope==='edge'&&name!=='label')fail('Unsupported GraphML key');keys.set(id,{name,scope});}const graph=graphs[0],direction=graph.getAttribute('edgedefault');if(!['directed','undirected'].includes(direction))fail('Invalid edge default');const all=children(graph,['node','edge']);if(all.length>2000)fail('Graph size limit');function data(e){const out=new Map();for(const d of children(e,['data'])){children(d,[]);const k=keys.get(d.getAttribute('key'));if(!k||k.scope!=='all'&&k.scope!==e.localName||e.localName==='edge'&&k.name!=='label'||out.has(k.name)||d.textContent.length>1000)fail('Invalid GraphML data');out.set(k.name,d.textContent);}return out;}
 const nodes=[],ids=new Set(),edges=[];for(const n of all.filter(e=>e.localName==='node')){const id=n.getAttribute('id'),d=data(n),i=nodes.length;if(!id||id.length>128||ids.has(id))fail('Invalid node ID');ids.add(id);const v=k=>d.has(k)?(d.get(k).trim()===''?NaN:Number(d.get(k))):({x:60+i%5*220,y:60+Math.floor(i/5)*130,w:180,h:80}[k]);const geometry={x:v('x'),y:v('y'),w:v('w'),h:v('h')},shape=d.get('shape')??'rect';if(!box(geometry)||!shapes.includes(shape))fail('Invalid graph geometry');nodes.push({id,label:d.get('label')??id,shape,geometry});}for(const e of all.filter(e=>e.localName==='edge')){const from=e.getAttribute('source'),to=e.getAttribute('target'),d=data(e),dir=e.getAttribute('directed');if(!ids.has(from)||!ids.has(to)||dir!==null&&!['true','false'].includes(dir))fail('Invalid graph edge');edges.push({from,to,label:d.get('label')??'',directed:dir===null?direction==='directed':dir==='true'});}return {nodes,edges};}
export function insertGraph(h,{revision,graph,picture=false,bpmn=false}){if(h.project.revision!==revision||!Array.isArray(graph?.nodes)||!Array.isArray(graph?.edges)||graph.nodes.length+graph.edges.length>2000)fail('Invalid graph or stale revision');const layerId=uuid(),ids=new Map();const nodes=graph.nodes.map(n=>{if(!n||typeof n.id!=='string'||!n.id||n.id.length>128||ids.has(n.id)||typeof n.label!=='string'||n.label.length>1000||!box(n.geometry)||!shapes.includes(n.shape))fail('Invalid graph node');const id=uuid();ids.set(n.id,id);const {x,y,w,h}=n.geometry;return {id,kind:'shape',layerId,label:n.label,shape:n.shape,...(bpmn?{process:{role:n.role,assignee:n.assignee??'',description:''}}:{}),geometry:{x,y,w,h},resourceIds:[]};});const edges=graph.edges.map(e=>{if(!e||!ids.has(e.from)||!ids.has(e.to)||typeof e.label!=='string'||e.label.length>1000||typeof e.directed!=='boolean')fail('Invalid graph edge');return {id:uuid(),kind:'connector',layerId,from:ids.get(e.from),to:ids.get(e.to),label:e.label,legacy:{arrow:e.directed},resourceIds:[]};});const lanes=bpmn?(graph.lanes??[]).map(l=>{
 if(!box(l.geometry))fail('Invalid lane bounds');
 return {id:uuid(),kind:'flowLane',layerId,label:l.label,geometry:{...l.geometry},resourceIds:[]};
}):[];
if(nodes.length+edges.length+lanes.length>2000)fail('Too many BPMN elements');
const s={id:uuid(),module:'FLOW',name:bpmn?'Процес BPMN':picture?'Схема із зображення':'Імпорт GraphML',layers:[{id:layerId,name:'Граф',visible:true,locked:false,opacity:1}],elements:[...lanes,...nodes,...edges]};h.commit(bpmn?'Імпорт BPMN':picture?'Схема із зображення':'GraphML import',[{action:'insert',collection:'sheets',record:s}]);return s.id;}


// Store-only ZIP for small, local Open XML packages. No external files,
// relationships, macros, user-provided paths or embedded project metadata.
function officeZip(parts){
 const table=Uint32Array.from({length:256},(_,i)=>{
  let n=i;for(let j=0;j<8;j++)n=n&1?0xedb88320^(n>>>1):n>>>1;return n;
 });
 const entries=Object.entries(parts).map(([name,value])=>{
  const data=typeof value==='string'?enc(value):value;
  let crc=-1;for(const byte of data)crc=table[(crc^byte)&255]^(crc>>>8);
  return {name:enc(name),data,crc:(crc^-1)>>>0};
 });
 const size=entries.reduce((n,e)=>n+76+2*e.name.length+e.data.length,22);
 if(size>100*1024*1024)fail('Документ перевищує 100 МіБ');
 const out=new Uint8Array(size),dv=new DataView(out.buffer);let i=0;
 const u16=n=>{dv.setUint16(i,n,true);i+=2;},u32=n=>{dv.setUint32(i,n,true);i+=4;},bytes=b=>{out.set(b,i);i+=b.length;};
 function header(e){
  u16(20);u16(0);u16(0);u16(0);u16(33);u32(e.crc);u32(e.data.length);u32(e.data.length);u16(e.name.length);u16(0);
 }
 for(const e of entries){e.at=i;u32(0x04034b50);header(e);bytes(e.name);bytes(e.data);}
 const start=i;
 for(const e of entries){
  u32(0x02014b50);u16(20);header(e);u16(0);u16(0);u16(0);u32(0);u32(e.at);bytes(e.name);
 }
 const length=i-start;
 u32(0x06054b50);u16(0);u16(0);u16(entries.length);u16(entries.length);u32(length);u32(start);u16(0);
 return out;
}
const officeNS='http://schemas.openxmlformats.org/',relNS=officeNS+'officeDocument/2006/relationships';
const drawingNS=officeNS+'drawingml/2006/main';
function rels(...pairs){
 return '<Relationships xmlns="'+officeNS+'package/2006/relationships">'+pairs.map(([type,target],i)=>'<Relationship Id="rId'+(i+1)+'" Type="'+relNS+'/'+type+'" Target="'+target+'"/>').join('')+'</Relationships>';
}
function officePack(main,types,files){
 const prefix='application/vnd.openxmlformats-officedocument.';
 const content='<Types xmlns="'+officeNS+'package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/>'+Object.entries(types).map(([name,type])=>'<Override PartName="/'+name+'" ContentType="'+prefix+type+'+xml"/>').join('')+'</Types>';
 return officeZip({'[Content_Types].xml':content,'_rels/.rels':rels(['officeDocument',main]),...files});
}
// Accept only the rendered PNG. Fit it into the target frame without stretching.
export function officePicture(format,png,width,height){
 if(!(png instanceof Uint8Array)||png.length<24||![137,80,78,71,13,10,26,10].every((v,i)=>png[i]===v)||![width,height].every(n=>Number.isInteger(n)&&n>0&&n<=8192))fail('Invalid PNG');
 const doc=format==='DOCX',landscape=width>=height;
 if(!doc&&format!=='PPTX')fail('Invalid document format');
 const pageW=doc?(landscape?16838:11906):19200,pageH=doc?(landscape?11906:16838):10800;
 const W=pageW*635,H=pageH*635,pad=doc?457200:152400;
 const k=Math.min((W-2*pad)/width,(H-2*pad-(doc?220000:0))/height),cx=Math.floor(k*width),cy=Math.floor(k*height);
 const extent=' cx="'+cx+'" cy="'+cy+'"';
 const offset=doc?'x="0" y="0"':'x="'+Math.floor((W-cx)/2)+'" y="'+Math.floor((H-cy)/2)+'"';
 const ns='xmlns:a="'+drawingNS+'" xmlns:r="'+relNS+'"';
 const pic=tag=>'<'+tag+':pic><'+tag+':nvPicPr><'+tag+':cNvPr id="2" name="ATLAS.png"/><'+tag+':cNvPicPr><a:picLocks noChangeAspect="1"/></'+tag+':cNvPicPr>'+(doc?'':'<p:nvPr/>')+'</'+tag+':nvPicPr><'+tag+':blipFill><a:blip r:embed="rId1"/><a:stretch><a:fillRect/></a:stretch></'+tag+':blipFill><'+tag+':spPr><a:xfrm><a:off '+offset+'/><a:ext'+extent+'/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></'+tag+':spPr></'+tag+':pic>';
 if(doc){
  const uri=officeNS+'drawingml/2006/picture';
  return officePack('word/document.xml',{'word/document.xml':'wordprocessingml.document.main'},{
   'word/document.xml':'<w:document xmlns:w="'+officeNS+'wordprocessingml/2006/main" xmlns:wp="'+officeNS+'drawingml/2006/wordprocessingDrawing" xmlns:pic="'+uri+'" '+ns+'><w:body><w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:drawing><wp:inline><wp:extent'+extent+'/><wp:docPr id="1" name="ATLAS"/><a:graphic><a:graphicData uri="'+uri+'">'+pic('pic')+'</a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p><w:sectPr><w:pgSz w:w="'+pageW+'" w:h="'+pageH+'" w:orient="'+(landscape?'landscape':'portrait')+'"/><w:pgMar w:top="720" w:bottom="720" w:left="720" w:right="720" w:header="0" w:footer="0" w:gutter="0"/><w:vAlign w:val="center"/></w:sectPr></w:body></w:document>',
   'word/media/atlas.png':png,'word/_rels/document.xml.rels':rels(['image','media/atlas.png'])
  });
 }
 const pns='xmlns:p="'+officeNS+'presentationml/2006/main" '+ns;
 const tree=body=>'<p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>'+body+'</p:spTree></p:cSld>';
 const master='ppt/slideMasters/slideMaster1.xml',layout='ppt/slideLayouts/slideLayout1.xml',slide='ppt/slides/slide1.xml',root='ppt/presentation.xml';
 return officePack(root,{[root]:'presentationml.presentation.main',[master]:'presentationml.slideMaster',[layout]:'presentationml.slideLayout',[slide]:'presentationml.slide'},{
  [root]:'<p:presentation '+pns+'><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:sldIdLst><p:sldId id="256" r:id="rId2"/></p:sldIdLst><p:sldSz cx="'+W+'" cy="'+H+'"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>',
  'ppt/_rels/presentation.xml.rels':rels(['slideMaster','slideMasters/slideMaster1.xml'],['slide','slides/slide1.xml']),
  [master]:'<p:sldMaster '+pns+'>'+tree('')+'<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst></p:sldMaster>',
  'ppt/slideMasters/_rels/slideMaster1.xml.rels':rels(['slideLayout','../slideLayouts/slideLayout1.xml']),
  [layout]:'<p:sldLayout '+pns+' type="blank" preserve="1">'+tree('')+'</p:sldLayout>',
  'ppt/slideLayouts/_rels/slideLayout1.xml.rels':rels(['slideMaster','../slideMasters/slideMaster1.xml']),
  [slide]:'<p:sld '+pns+'>'+tree(pic('p'))+'</p:sld>',
  'ppt/slides/_rels/slide1.xml.rels':rels(['image','../media/atlas.png'],['slideLayout','../slideLayouts/slideLayout1.xml']),
  'ppt/media/atlas.png':png
 });
}

// Export rendered text only. Never serialize records, private notes or IDs.
export function labelTable(format,labels){
 if(!Array.isArray(labels)||!labels.length||labels.length>100000||labels.some(v=>typeof v!=='string'||v.length>32767))fail('Потрібно від 1 до 100 000 підписів до 32 767 символів');
 if(labels.reduce((n,s)=>n+s.length,0)>8000000)fail('Забагато тексту для таблиці');
 if(format==='JSON')return enc(JSON.stringify(labels.map((label,i)=>({index:i+1,label})),null,2));
 if(format==='CSV'){
  const quote=s=>'"'+(/^\s*[=+@-]/.test(s)?"'":'')+s.replaceAll('"','""')+'"';
  return enc('\uFEFF№;Підпис\r\n'+labels.map((v,i)=>(i+1)+';'+quote(v)).join('\r\n'));
 }
 if(format!=='XLSX')fail('Invalid table format');
 const ns=officeNS+'spreadsheetml/2006/main';
 const cell=(pos,s)=>'<c r="'+pos+'" t="inlineStr"><is><t xml:space="preserve">'+xml(s)+'</t></is></c>';
 const rows=labels.map((v,i)=>'<row r="'+(i+2)+'"><c r="A'+(i+2)+'"><v>'+(i+1)+'</v></c>'+cell('B'+(i+2),v)+'</row>').join('');
 return officePack('xl/workbook.xml',{'xl/workbook.xml':'spreadsheetml.sheet.main','xl/worksheets/sheet1.xml':'spreadsheetml.worksheet'},{
  'xl/workbook.xml':'<workbook xmlns="'+ns+'" xmlns:r="'+relNS+'"><sheets><sheet name="ATLAS" sheetId="1" r:id="rId1"/></sheets></workbook>',
  'xl/_rels/workbook.xml.rels':rels(['worksheet','worksheets/sheet1.xml']),
  'xl/worksheets/sheet1.xml':'<worksheet xmlns="'+ns+'"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols><col min="1" max="1" width="10" customWidth="1"/><col min="2" max="2" width="70" customWidth="1"/></cols><sheetData><row r="1">'+cell('A1','№')+cell('B1','Підпис')+'</row>'+rows+'</sheetData><autoFilter ref="A1:B'+(labels.length+1)+'"/></worksheet>'
 });
}

// Local contour and line detection for high-contrast diagrams.
// Output is a proposal only. No automatic interpretation of arrow direction.
export function detectDiagram(width,height,rgba){
 if(![width,height].every(x=>Number.isInteger(x)&&x>0&&x<=2048)||rgba?.length!==4*width*height)fail('Некоректний розмір зображення');
 const mask=new Uint8Array(width*height);
 for(let i=0;i<mask.length;i++){
  const j=i*4;
  mask[i]=rgba[j+3]>100&&(rgba[j]*3+rgba[j+1]*6+rgba[j+2])<1580?1:0;
 }
 const ink=(x,y)=>x>=0&&y>=0&&x<width&&y<height&&mask[y*width+x];
 const runs=[],latest=new Map();
 for(let y=0;y<height;y++)for(let x=0;x<width;){
  if(!ink(x,y)){x++;continue;}
  const a=x;while(x<width&&ink(x,y))x++;
  if(x-a<30)continue;
  const key=a+','+x,previous=latest.get(key);
  if(previous&&previous.end===y-1){previous.end=y;continue;}
  const run={a,b:x-1,y,end:y};runs.push(run);latest.set(key,run);
  if(runs.length>3000)fail('Забагато ліній. Виріжте фрагмент схеми.');
 }
 const boxes=[];
 let work=0;
 function trace(horizontal,start,end,axis){
  let hits=0;
  if((work+=end-start)>12000000)fail('Зображення надто складне. Виберіть менший фрагмент.');
  for(let i=start;i<=end;i++){
   for(let j=axis-1;j<=axis+1;j++)if(horizontal?ink(i,j):ink(j,i)){hits++;break;}
  }
  return hits/(end-start+1)>.91;
 }
 for(let i=0;i<runs.length;i++){
  const top=runs[i];if(top.end-top.y>10)continue;
  for(let j=i+1;j<runs.length;j++){
   const bottom=runs[j];
   if(bottom.y-top.end<18||Math.abs(top.a-bottom.a)>3||Math.abs(top.b-bottom.b)>3)continue;
   if(!trace(false,top.end,bottom.y,top.a)||!trace(false,top.end,bottom.y,top.b))continue;
   if(boxes.some(b=>Math.abs(b.x-top.a)<5&&Math.abs(b.y-top.y)<5))break;
   boxes.push({x:top.a,y:top.y,w:top.b-top.a+1,h:bottom.end-top.y+1});break;
  }
  if(boxes.length>150)fail('Оберіть фрагмент до 150 блоків');
 }
 // Enclosed background regions recover sloping and curved borders.
 // Classify using horizontal spans so lettering inside does not shrink the area.
 const seen=new Uint8Array(mask.length),q=new Int32Array(mask.length);
 const left=new Int32Array(height),right=new Int32Array(height);
 for(let start=0;start<mask.length;start++){
  if(mask[start]||seen[start])continue;
  let front=0,tail=1,x0=width,x1=0,y0=height,y1=-1;
  q[0]=start;seen[start]=1;
  const visit=n=>{if(!mask[n]&&!seen[n]){seen[n]=1;q[tail++]=n;}};
  while(front<tail){
   const i=q[front++],x=i%width,y=(i/width)|0;
   if(y>y1){left[y]=width;right[y]=-1;y1=y;}
   left[y]=Math.min(left[y],x);right[y]=Math.max(right[y],x);
   x0=Math.min(x,x0);x1=Math.max(x,x1);y0=Math.min(y,y0);
   if(x)visit(i-1);if(x+1<width)visit(i+1);if(y)visit(i-width);if(y+1<height)visit(i+width);
  }
  const w=x1-x0+1,h=y1-y0+1;
  if(!x0||!y0||x1===width-1||y1===height-1||w<24||h<15||tail<w*h*.21||w>h*16||h>w*6)continue;
  if(boxes.some(b=>Math.abs(b.x+b.w/2-x0-w/2)<6&&Math.abs(b.y+b.h/2-y0-h/2)<6&&Math.abs(b.w-w)<16&&Math.abs(b.h-h)<16))continue;
  let area=0,error=0;
  for(let y=y0;y<=y1;y++){
   area+=right[y]-left[y]+1;
   error+=Math.abs(left[y]+right[y]-x0-x1);
  }
  const coverage=area/(w*h);
  if(coverage<.39||error>w*h*.23)continue;
  const shape=coverage<.64?'diamond':coverage<.875?'ellipse':coverage<.966?'round':'rect';
  boxes.push({x:x0-1,y:y0-1,w:w+2,h:h+2,shape});
  if(boxes.length>150)fail('Оберіть фрагмент до 150 блоків');
 }
 const nodes=boxes.map(({shape='rect',...geometry},i)=>({id:'b'+i,geometry,shape,label:'Блок '+(i+1)})),edges=[];

 for(let i=0;i<nodes.length;i++)for(let j=i+1;j<nodes.length;j++){
  const a=boxes[i],b=boxes[j];
  for(const horizontal of [true,false]){
   const [u,v,w,h]=horizontal?['x','y','w','h']:['y','x','h','w'];
   const [l,r]=a[u]<b[u]?[a,b]:[b,a],start=l[u]+l[w],end=r[u]-1;
   if(end-start<5)continue;
   const lo=Math.max(l[v],r[v])+4,hi=Math.min(l[v]+l[h],r[v]+r[h])-4;
   for(let k=lo;k<hi;k++)if((horizontal?ink(start,k):ink(k,start))&&trace(horizontal,start,end,k)){
    if(!boxes.some(c=>c!==a&&c!==b&&c[u]<end&&c[u]+c[w]>start&&c[v]<=k&&k<=c[v]+c[h]))
     edges.push({from:nodes[i].id,to:nodes[j].id,label:'',directed:false});
    break;
   }
  }
 }
 // Remove the interiors and outlines, then trace connected ink between ports.
 // A branch touching three or more blocks is ambiguous and requires manual review.
 const owners=new Uint16Array(mask.length);
 let touched=0;
 for(const [index,b] of boxes.entries()){
  const x0=Math.max(0,b.x-6),x1=Math.min(width,b.x+b.w+6),y0=Math.max(0,b.y-6),y1=Math.min(height,b.y+b.h+6);
  if((touched+=(x1-x0)*(y1-y0))>24000000)fail('Забагато вкладених контурів');
  for(let y=y0;y<y1;y++){
   owners.fill(index+1,y*width+x0,y*width+x1);
   if(y>=b.y-3&&y<b.y+b.h+3)mask.fill(0,y*width+Math.max(0,b.x-3),y*width+Math.min(width,b.x+b.w+3));
  }
 }
 const pairs=new Set(edges.map(e=>e.from+'>'+e.to));
 for(let start=0;start<mask.length;start++){
  if(!mask[start])continue;
  let n=1;q[0]=start;mask[start]=0;
  const ends=new Set();
  for(let j=0;j<n;j++){
   const i=q[j],x=i%width,y=Math.floor(i/width);
   if(owners[i])ends.add(owners[i]-1);
   for(let v=Math.max(0,y-1);v<=Math.min(height-1,y+1);v++)for(let u=Math.max(0,x-1);u<=Math.min(width-1,x+1);u++){
    const o=v*width+u;if(mask[o]){mask[o]=0;q[n++]=o;}
   }
  }
  if(n<5||ends.size!==2)continue;
  const [a,b]=[...ends].sort((a,b)=>a-b),from=nodes[a].id,to=nodes[b].id,key=from+'>'+to;
  if(!pairs.has(key)){pairs.add(key);edges.push({from,to,label:'',directed:false});}
 }
 return {nodes,edges};
}

// Tesseract TSV words are assigned only when their centre is inside a
// candidate. The smallest containing box wins for nested diagrams.
export function matchDiagramWords(nodes,tsv){
 const matches=nodes.map(()=>[]);
 if(typeof tsv!=='string'||tsv.length>2e6||nodes.length>150)fail('Перевищено обсяг OCR');
 for(const line of tsv.split(/\r?\n/)){
  const fields=line.split('\t');
  if(fields[0]!=='5'||fields.length!==12||!fields[11].trim())continue;
  const [x,y,w,h,confidence]=fields.slice(6,11).map(Number);
  if(![x,y,w,h,confidence].every(Number.isFinite)||w<=0||h<=0||confidence<30)continue;
  let index=-1,area=Infinity;
  nodes.forEach(({geometry:g},i)=>{
   const u=(x+w/2-g.x)/g.w,v=(y+h/2-g.y)/g.h;
   if(u>0&&u<1&&v>0&&v<1&&g.w*g.h<area){index=i;area=g.w*g.h;}
  });
  if(index>=0)matches[index].push({x,y,h,text:fields[11].trim(),confidence});
 }
 return matches.map(words=>{
  if(!words.length)return null;
  const lines=[];
  for(const word of words.sort((a,b)=>a.y-b.y)){
   const last=lines.at(-1);
   if(last&&word.y-last[0].y<Math.max(last[0].h,word.h)*.5)last.push(word);else lines.push([word]);
  }
  return {text:lines.map(row=>row.sort((a,b)=>a.x-b.x).map(w=>w.text).join(' ')).join(' ').slice(0,500),uncertain:words.some(w=>w.confidence<75)};
 });
}
