import test from 'node:test';
import assert from 'node:assert/strict';
import {crc32} from 'node:zlib';
import {parseCoordinate} from '../src/core/geo.mjs';
import {utmToWgs84} from '../src/core/utm.mjs';
import {validateBasemap,setBasemap,basemapBox} from '../src/core/geo-basemap.mjs';
import {renderGeo} from '../src/core/geo-render.mjs';
import {createProject,validateProject} from '../src/core/project.mjs';
import {ProjectHistory} from '../src/core/history.mjs';
import {encodeProject,decodeProject} from '../src/core/container.mjs';
const raster={data:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jL1sAAAAASUVORK5CYII=',west:30,east:31,south:50,north:51,opacity:.6,attribution:'Local <source>',visible:true};
test('UTM known WGS84 reference in both hemispheres',()=>{for(const [z,h,x,y,lon,lat] of [[36,'N',285015.7632651729,5542944.018649102,30,50],[34,'S',219700.01049519266,6344714.145576467,18,-33],[31,'N',500000,0,3,0]]){const p=utmToWgs84(z,h,x,y);assert.ok(Math.abs(p[0]-lon)<1e-6&&Math.abs(p[1]-lat)<1e-6);}assert.ok(Math.abs(parseCoordinate('UTM 36N 285015.763 5542944.019')[1]-50)<1e-6);});
test('invalid UTM and non-raster URLs rejected',()=>{assert.throws(()=>utmToWgs84(0,'N',500000,0));assert.throws(()=>utmToWgs84(36,'Q',500000,0));assert.throws(()=>validateBasemap({...raster,data:'https://example.org/map.png'}));assert.throws(()=>validateBasemap({...raster,data:'data:image/svg+xml;base64,AAAA'}));assert.throws(()=>validateBasemap({...raster,east:20}));});
test('raster stored in project and included in viewport and escaped attribution',async()=>{const h=new ProjectHistory(createProject('Map','GEO')),id=h.project.sheets[0].id;setBasemap(h,{revision:0,sheetId:id,basemap:raster});const p=h.project,s=p.sheets[0],b=basemapBox(raster),r=renderGeo(p,s,{target:'export'});assert.ok(r.bounds.x<=b.x&&r.bounds.w>=b.w);assert.match(r.svg,/<image /);assert.match(r.svg,/Local &lt;source&gt;/);assert.deepEqual((await decodeProject(await encodeProject(p))).project,p);h.undo();assert.equal(h.project.sheets[0].basemap,undefined);h.redo();assert.deepEqual(h.project.sheets[0].basemap,raster);});
test('hidden raster excluded and wrong module rejected',()=>{const p=createProject('Map','GEO');p.sheets[0].basemap={...raster,visible:false};assert.doesNotMatch(renderGeo(p,p.sheets[0]).svg,/<image /);p.sheets[0].module='LINK';assert.throws(()=>validateProject(p),/requires GEO/);});

test('basemap SVG export removes PNG metadata and trailing bytes without modifying the project',()=>{
  const chunk=(name,payload)=>{
    const type=Buffer.from(name),bytes=Buffer.from(payload),size=Buffer.alloc(4),crc=Buffer.alloc(4);
    size.writeUInt32BE(bytes.length);
    crc.writeUInt32BE(crc32(Buffer.concat([type,bytes])));
    return Buffer.concat([size,type,bytes,crc]);
  };
  const image=Buffer.from(raster.data.split(',')[1],'base64'),end=image.length-12;
  const embedded=Buffer.concat([image.subarray(0,end),chunk('tEXt','Comment\0PRIVATE'),image.subarray(end),Buffer.from('TRAILER')]);
  const p=createProject('Map','GEO'),s=p.sheets[0];
  s.basemap={...raster,data:'data:image/png;base64,'+embedded.toString('base64')};
  const svg=renderGeo(p,s,{target:'export'}).svg;
  assert.equal(svg.match(/data:image\/png;base64,[^"]+/)[0],raster.data);
  assert.equal(Buffer.from(s.basemap.data.split(',')[1],'base64').includes(Buffer.from('PRIVATE')),true);
  assert.ok(renderGeo(p,s).svg.includes(embedded.toString('base64')));
});


import {setGeoMode,setGeoView,geoOnlineAllowed} from '../src/core/geo-basemap.mjs';
import {geoCamera,geoViewFromCamera,constrainGeoCamera,GEO_MAX_ZOOM} from '../src/core/geo.mjs';
test('map preference and saved view persist in native project and undo atomically',async()=>{
 const h=new ProjectHistory(createProject('Geo','GEO')),id=h.project.sheets[0].id,req=()=>({revision:h.project.revision,sheetId:id});
 assert.equal(geoOnlineAllowed(h.project.sheets[0]),true);
 setGeoView(h,{...req(),view:{center:[30.5234,50.4501],zoom:3}});
 setGeoMode(h,{...req(),mode:'offline'});
 assert.equal(geoOnlineAllowed(h.project.sheets[0]),false);
 assert.equal(geoOnlineAllowed({...h.project.sheets[0],geoOnline:true},true),false);
 const {project}=await decodeProject(await encodeProject(h.project));assert.deepEqual(project,h.project);
 h.undo();assert.equal(geoOnlineAllowed(h.project.sheets[0]),true);
 setBasemap(h,{...req(),basemap:raster});assert.equal(geoOnlineAllowed(h.project.sheets[0]),false);
 setGeoMode(h,{...req(),mode:'online'});assert.equal(h.project.sheets[0].basemap.visible,false);
 assert.equal(geoOnlineAllowed(h.project.sheets[0]),true);h.undo();assert.equal(h.project.sheets[0].basemap.visible,true);
 assert.throws(()=>setGeoView(h,{...req(),view:{center:[0,90],zoom:1}}),/Mercator/);
});
test('saved camera retains geographical center across sizes and clamps world bounds',()=>{
 const v={center:[30,50],zoom:2.5},a=geoCamera(v,900,700),b=geoCamera(v,500,300);
 for(const [camera,w,h] of [[a,900,700],[b,500,300]]){
  const q=geoViewFromCamera(camera,w,h);assert.ok(Math.abs(q.center[0]-30)<1e-9&&Math.abs(q.center[1]-50)<1e-9);assert.equal(q.zoom,2.5);
 }
 const c=constrainGeoCamera({x:1e10,y:-1e10,zoom:GEO_MAX_ZOOM},900,600);assert.ok(Number.isFinite(c.x)&&Number.isFinite(c.y));
 assert.doesNotThrow(()=>geoViewFromCamera(c,900,600));
});
