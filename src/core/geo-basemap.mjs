import {projectGeo,validateGeoView} from './geo.mjs';
// One bounded, self-contained raster per sheet; only bounded PNG data.
// Bounds refer to corners of an already north-up Web Mercator image. No reprojection.
export function validateBasemap(b){
  if(!b||typeof b!=='object'||Array.isArray(b)||Object.keys(b).some(k=>!['data','west','south','east','north','opacity','attribution','visible'].includes(k)))throw Error('Invalid basemap');
  if(typeof b.data!=='string'||b.data.length>2800000||!/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(b.data))throw Error('Invalid or oversized raster');
  const header=atob(b.data.slice(22,22+44)),u32=i=>header.charCodeAt(i)*16777216+header.charCodeAt(i+1)*65536+header.charCodeAt(i+2)*256+header.charCodeAt(i+3);
  if(header.length<24||header.slice(0,8)!=='\x89PNG\r\n\x1a\n'||u32(8)!==13||header.slice(12,16)!=='IHDR')throw Error('Invalid PNG header');
  const w=u32(16),h=u32(20);if(!w||!h||w>4096||h>4096||w*h>8000000)throw Error('PNG pixel limit');
  if(![b.west,b.south,b.east,b.north,b.opacity].every(Number.isFinite)||b.west>=b.east||b.south>=b.north||b.east-b.west>180||b.opacity<0||b.opacity>1||typeof b.visible!=='boolean'||typeof b.attribution!=='string'||!b.attribution.trim()||b.attribution.length>500)throw Error('Invalid raster bounds or attribution');
  projectGeo([b.west,b.north]);projectGeo([b.east,b.south]);return b;
}
export function basemapBox(b){validateBasemap(b);const a=projectGeo([b.west,b.north]),z=projectGeo([b.east,b.south]);return {x:a.x,y:a.y,w:z.x-a.x,h:z.y-a.y};}
export function setBasemap(h,{revision,sheetId,basemap}){if(h.project.revision!==revision)throw Error('Stale revision');const s=h.project.sheets.find(s=>s.id===sheetId);if(s?.module!=='GEO')throw Error('GEO sheet required');const {basemap:old,...rest}=s;return h.commit('GEO basemap',[{action:'replace',collection:'sheets',id:s.id,record:basemap===null?rest:{...rest,...(basemap.visible?{geoOnline:false}:{}),basemap:structuredClone(validateBasemap(basemap))}}]);}


// Persist view/mode independently of transient tile/cache data.
export function setGeoView(h,{revision,sheetId,view}){
 if(h.project.revision!==revision)throw Error('Stale revision');
 const s=h.project.sheets.find(s=>s.id===sheetId);if(s?.module!=='GEO')throw Error('GEO sheet required');
 return h.commit('GEO saved view',[{action:'replace',collection:'sheets',id:s.id,record:{...s,geoView:structuredClone(validateGeoView(view))}}]);
}
export function setGeoMode(h,{revision,sheetId,mode}){
 if(h.project.revision!==revision)throw Error('Stale revision');
 const s=h.project.sheets.find(s=>s.id===sheetId);if(s?.module!=='GEO'||!['online','overview','grid','offline'].includes(mode))throw Error('Invalid GEO map mode');
 const record={...s,geoOnline:mode==='online',...(['online','overview','grid'].includes(mode)?{geoOverview:mode!=='grid',...(s.basemap?{basemap:{...s.basemap,visible:false}}:{})}:{})};
 return h.commit('GEO map mode',[{action:'replace',collection:'sheets',id:s.id,record}]);
}
export function geoOnlineAllowed(s,protectedFile=false){return s.module==='GEO'&&!protectedFile&&s.geoOnline!==false&&s.geoOverview!==false&&!s.basemap?.visible;}
