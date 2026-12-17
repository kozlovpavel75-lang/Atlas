import test from 'node:test';
import assert from 'node:assert/strict';
import {tileFor,tileBounds,tileUrl,OSM_ATTRIBUTION} from '../src/core/osm.mjs';
import {OsmService} from '../desktop/osm-service.mjs';
import {createProject} from '../src/core/project.mjs';
import {renderGeo} from '../src/core/geo-render.mjs';
const tile={z:2,x:2,y:1};
// Synthetic PNG header for transport validation only; no live service calls.
const bytes=Buffer.alloc(24);Buffer.from('89504e470d0a1a0a','hex').copy(bytes);bytes.writeUInt32BE(13,8);bytes.write('IHDR',12);bytes.writeUInt32BE(256,16);bytes.writeUInt32BE(256,20);
const response=(body=bytes,type='image/png')=>new Response(body,{headers:{'content-type':type}});
test('tile coordinates, bounds and fixed HTTPS URL',()=>{assert.deepEqual(tileFor(1,1,2),tile);assert.equal(tileBounds(tile).west,0);assert.equal(tileBounds(tile).east,90);assert.equal(tileUrl(tile),'https://tile.openstreetmap.org/2/2/1.png');assert.throws(()=>tileUrl({z:2,x:4,y:1}));assert.throws(()=>tileFor(180,0,2));assert.throws(()=>tileUrl({...tile,url:'https://example.org'}));});
test('consent, rate limiting and native request constraints',async()=>{let calls=0,now=0;const s=new OsmService(async(url,opts)=>{calls++;assert.equal(url,tileUrl(tile));assert.equal(opts.redirect,'error');assert.equal(opts.credentials,'omit');assert.match(opts.headers['User-Agent'],/ATLAS/);return response();},()=>now);await assert.rejects(s.view(tile),/consent/);assert.equal(calls,0);const r=await s.view(tile,{consent:true});assert.equal(r.attribution,OSM_ATTRIBUTION);await assert.rejects(s.view(tile,{consent:true}),/limit/);now+=1500;await s.view(tile,{consent:true});assert.equal(calls,2);});
test('rejects wrong media, malformed PNG and oversized responses',async()=>{for(const r of [()=>response(bytes,'text/html'),()=>response(Buffer.alloc(24)),()=>response(Buffer.alloc(513*1024))])await assert.rejects(new OsmService(async()=>r()).view(tile,{consent:true}));});
test('OSM raster is screen-only, never included in exported SVG or model',async()=>{const r=await new OsmService(async()=>response()).view(tile,{consent:true}),p=createProject('Map','GEO'),s=p.sheets[0];assert.match(renderGeo(p,s,{onlineRaster:r}).svg,/<image /);assert.match(renderGeo(p,s,{onlineRaster:r}).svg,/OpenStreetMap contributors/);assert.doesNotMatch(renderGeo(p,s,{target:'export',onlineRaster:r}).svg,/<image /);assert.equal(s.basemap,undefined);});

import {viewportTiles,validateTileBatch,tileKey} from '../src/core/osm.mjs';
test('viewport tiles are bounded, center-first and change zoom with the camera',()=>{const v={x:250000,y:-650000,w:100000,h:80000},a=viewportTiles(v,.01),b=viewportTiles({...v,w:1000,h:800},1);assert.ok(a.length>1&&a.length<=24);assert.ok(b[0].z>a[0].z);assert.equal(new Set(a.map(tileKey)).size,a.length);assert.throws(()=>validateTileBatch([...a.slice(0,4),a[0]]));});
test('visible tile batch requires consent and returns only requested PNGs',async()=>{const calls=[],s=new OsmService(async url=>{calls.push(url);return response();});const tiles=[{z:2,x:2,y:1},{z:2,x:2,y:2}];await assert.rejects(s.visible(tiles),/consent/);const r=await s.visible(tiles,{consent:true});assert.equal(r.length,2);assert.deepEqual(r.map(x=>x.tile),tiles);assert.equal(calls.length,2);const p=createProject('Map','GEO'),sh=p.sheets[0];assert.match(renderGeo(p,sh,{onlineRaster:r.map(x=>x.raster)}).svg,/data-osm-tiles/);assert.doesNotMatch(renderGeo(p,sh,{target:'export',onlineRaster:r.map(x=>x.raster)}).svg,/data-osm-tiles|<image /);});


import {liveMap} from '../src/studio/geo-live.mjs';
function fakeClock(){
 let time=0,next=0;const pending=new Map();
 return {now:()=>time,setTimer:(f,ms)=>{const id=++next;pending.set(id,{at:time+ms,f});return id;},clearTimer:id=>pending.delete(id),async advance(ms){
  const until=time+ms;
  while(true){const entry=[...pending].sort((a,b)=>a[1].at-b[1].at)[0];if(!entry||entry[1].at>until)break;pending.delete(entry[0]);time=entry[1].at;entry[1].f();for(let i=0;i<12;i++)await Promise.resolve();}
  time=until;for(let i=0;i<12;i++)await Promise.resolve();
 }};
}
const view={x:250000,y:-650000,w:10000,h:8000};
test('live viewport debounces pans, prioritizes visible tiles, and does not re-fetch cached viewport',async()=>{
 const clock=fakeClock(),calls=[],live=liveMap({visibleOsm:async tiles=>{calls.push(tiles);return tiles.map(tile=>({tile,raster:{key:tileKey(tile)}}));}},()=>{},clock);
 live.update('a',view,.02,true);live.update('a',{...view,x:500000},.02,true);await clock.advance(4000);
 assert.ok(calls.length);const expected=viewportTiles({...view,x:500000},.02).map(tileKey);
 assert.deepEqual(calls.flat().map(tileKey).sort(),expected.sort());assert.equal(live.state(),'online');
 const before=calls.length;live.update('a',{...view,x:500000},.02,true);await clock.advance(2000);assert.equal(calls.length,before);
 live.update('a',view,.02,false);assert.equal(live.tiles(),undefined);assert.equal(live.state(),'offline');
});
test('in-flight old scope and denied consent do not paint or trigger new requests',async()=>{
 const clock=fakeClock();let resolve,calls=0;const live=liveMap({visibleOsm:()=>{calls++;return new Promise(r=>resolve=r);}},()=>{},clock);
 live.update('a',view,.02,true);await clock.advance(200);assert.equal(calls,1);
 live.update('b',view,.02,false);resolve(viewportTiles(view,.02).map(tile=>({tile,raster:{key:tileKey(tile)}})));await clock.advance(1000);
 assert.equal(live.tiles(),undefined);assert.equal(calls,1);
 live.update('b',view,.02,true);await clock.advance(200);resolve(null);await clock.advance(1000);
 assert.equal(live.state(),'denied');live.update('b',{...view,x:500000},.02,true);await clock.advance(5000);assert.equal(calls,2);
});
test('failed viewport backs off; panning to a different viewport does not inherit old retry delay',async()=>{
 const clock=fakeClock(),calls=[],live=liveMap({visibleOsm:async tiles=>{calls.push(tiles);return []; }},()=>{},clock);
 live.update('a',view,.02,true);await clock.advance(1000);const before=calls.length;assert.ok(before>0);
 await clock.advance(1000);assert.equal(calls.length,before);
 live.update('a',{...view,x:600000},.02,true);await clock.advance(1000);assert.ok(calls.length>before);
 live.update('a',{...view,x:600000},.02,false);const stopped=calls.length;await clock.advance(1000000);assert.equal(calls.length,stopped);
});
test('tile service honours server retry-after and does not issue subsequent batches during cooldown',async()=>{
 let now=0,calls=0;const s=new OsmService(async()=>{calls++;return new Response('',{status:429,headers:{'retry-after':'120'}});},()=>now);
 const tiles=[{z:2,x:0,y:0},{z:2,x:1,y:0},{z:2,x:2,y:0},{z:2,x:3,y:0}];
 await s.visible(tiles,{consent:true});assert.equal(calls,2);now=60000;
 await assert.rejects(s.visible(tiles,{consent:true}),/cooldown/);assert.equal(calls,2);
 now=120000;await s.visible(tiles,{consent:true});assert.equal(calls,4);
});
