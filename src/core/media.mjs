import {uuid} from './ids.mjs';
const fail=m=>{throw Error(m);};
export const mediaHosts=['LINK','STRUCTURE','FLOW','PLAN','INFO','FREE'];
const box=g=>g&&[g.x,g.y,g.w,g.h].every(Number.isFinite)&&Math.abs(g.x)<=1e6&&Math.abs(g.y)<=1e6&&g.w>=1&&g.w<=10000&&g.h>=1&&g.h<=10000;
// Check dimensions before browser decoding. Header checks do not certify full image integrity.
export function imageDimensions(bytes){
 if(!(bytes instanceof Uint8Array)||bytes.length<24||bytes.length>6*1024*1024)fail('Image byte limit');let w,h;
 if([137,80,78,71,13,10,26,10].every((n,i)=>bytes[i]===n)){
 const d=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);if(d.getUint32(8)!==13||d.getUint32(12)!==0x49484452)fail('Invalid PNG header');w=d.getUint32(16);h=d.getUint32(20);
 }else if(bytes[0]===255&&bytes[1]===216){let i=2;while(i+4<bytes.length){if(bytes[i++]!==255)fail('Invalid JPEG header');while(bytes[i]===255)i++;const m=bytes[i++];if(m===218||m===217)break;const n=bytes[i]*256+bytes[i+1];if(n<2||i+n>bytes.length)fail('Invalid JPEG segment');if([192,193,194].includes(m)){if(n<8)fail('Invalid JPEG dimensions');h=bytes[i+3]*256+bytes[i+4];w=bytes[i+5]*256+bytes[i+6];break;}i+=n;}
 }else fail('PNG or JPEG required');if(!w||!h||w>4096||h>4096||w*h>8000000)fail('Image pixel limit');return {width:w,height:h};
}
export function validateMedia(e,s){
 if(e.kind!=='rasterImage')return;
 const v=e.image;if(!mediaHosts.includes(s.module)||!box(e.geometry)||typeof e.label!=='string'||e.label.length>200||!v||!['contain','cover'].includes(v.fit)||![0,90,180,270].includes(v.rotation)||!Number.isFinite(v.opacity)||v.opacity<0||v.opacity>1||typeof v.data!=='string'||v.data.length>2800000||!/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(v.data)||Object.keys(v).some(k=>!['fit','rotation','opacity','data'].includes(k)))fail('Invalid raster frame');
 const prefix=v.data.slice(22,66);let bytes;try{bytes=Uint8Array.from(atob(prefix),c=>c.charCodeAt(0));}catch{fail('Invalid PNG data');}if(bytes[0]!==137)fail('PNG required');imageDimensions(bytes);
}
export function putMedia(h,{revision,sheetId,layerId,id,label,geometry,data,fit='contain',rotation=0,opacity=1}){
 const p=h.project;if(p.revision!==revision)fail('Stale revision');const s=p.sheets.find(s=>s.id===sheetId);if(!s||!mediaHosts.includes(s.module))fail('Image host unavailable');const old=id===undefined?null:s.elements.find(e=>e.id===id);if(id!==undefined&&old?.kind!=='rasterImage')fail('Unknown image');const l=s.layers.find(l=>l.id===(old?.layerId??layerId));if(!l?.visible||l.locked||l.opacity===0)fail('Layer not editable');
 const e={...old,id:old?.id??uuid(),kind:'rasterImage',layerId:l.id,label,geometry,image:{data:data??old?.image.data,fit,rotation,opacity},resourceIds:[]};validateMedia(e,s);h.commit('Image frame',[{action:old?'replace':'insert',collection:'elements',sheetId,...(old?{id:old.id}:{}),record:e}]);return e.id;
}
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
export function renderMedia(e,editor,selected){const {x,y,w,h}=e.geometry,{data,fit,rotation,opacity}=e.image,side=rotation===90||rotation===270,iw=side?h:w,ih=side?w:h;return `<g${editor?' data-element="'+esc(e.id)+'" data-kind="rasterImage"':''}><g opacity="${opacity}" transform="translate(${x+w/2} ${y+h/2}) rotate(${rotation})"><image x="${-iw/2}" y="${-ih/2}" width="${iw}" height="${ih}" href="${esc(editor?data:pngForExport(data))}" preserveAspectRatio="${fit==='cover'?'xMidYMid slice':'xMidYMid meet'}"/></g>${editor&&selected?`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="none" stroke="#0d9b9f" stroke-dasharray="4 3" pointer-events="none"/>`:''}</g>`;}
export function planAngle(a,b,c){if([a,b,c].some(p=>!Array.isArray(p)||p.length!==2||p.some(n=>!Number.isFinite(n)||Math.abs(n)>1e7)))fail('Invalid angle points');const u=[a[0]-b[0],a[1]-b[1]],v=[c[0]-b[0],c[1]-b[1]],d=Math.hypot(...u)*Math.hypot(...v);if(!d)fail('Coincident angle points');return Math.atan2(Math.abs(u[0]*v[1]-u[1]*v[0]),u[0]*v[0]+u[1]*v[1])*180/Math.PI;}
// Match exact shared fact IDs, not labels. Include event participation as a separate reason.
export function relatedViews(p,sheetId,elementId){const s=p.sheets.find(s=>s.id===sheetId),e=s?.elements.find(e=>e.id===elementId);if(!e?.fact)return [];const f=e.fact,events=new Set(f.kind==='entity'?p.events.filter(x=>x.participantIds.includes(f.id)).map(x=>x.id):[]),out=[];for(const t of p.sheets)for(const v of t.elements){if(t.id===sheetId&&v.id===elementId)continue;if(v.fact?.kind===f.kind&&v.fact.id===f.id)out.push({sheetId:t.id,elementId:v.id,module:t.module,name:t.name,reason:'shared-fact'});else if(v.fact?.kind==='event'&&events.has(v.fact.id))out.push({sheetId:t.id,elementId:v.id,module:t.module,name:t.name,reason:'participant'});}return out;}

// Keep only the chunks necessary to decode pixels and transparency. In particular,
// text, EXIF, embedded profiles, unknown ancillary chunks and trailing data never leave via exports.
export function pngForExport(data){
  const prefix='data:image/png;base64,';
  if(typeof data!=='string'||!data.startsWith(prefix)||data.length>2800000)throw Error('Invalid export raster');
  const source=atob(data.slice(prefix.length));
  const signature='\x89PNG\r\n\x1a\n';
  if(!source.startsWith(signature))throw Error('Invalid PNG signature');
  const keep=new Set(['IHDR','PLTE','IDAT','IEND','tRNS']);
  const parts=[signature];
  let offset=signature.length,hasPixels=false;
  for(let i=0;i<16384&&offset+12<=source.length;i++){
    const length=source.charCodeAt(offset)*16777216+source.charCodeAt(offset+1)*65536
      +source.charCodeAt(offset+2)*256+source.charCodeAt(offset+3);
    const type=source.slice(offset+4,offset+8),end=offset+12+length;
    if(end>source.length||!(/^[A-Za-z]{4}$/).test(type)||(i===0)!==(type==='IHDR')
      ||(type==='tRNS'&&length>256)||(!keep.has(type)&&/^[A-Z]/.test(type)))throw Error('Invalid PNG chunk');
    if(keep.has(type))parts.push(source.slice(offset,end));
    if(type==='IDAT'&&length)hasPixels=true;
    if(type==='IEND'){
      if(length||!hasPixels)throw Error('Invalid PNG end');
      return prefix+btoa(parts.join(''));
    }
    offset=end;
  }
  throw Error('Incomplete or oversized PNG chunk list');
}
