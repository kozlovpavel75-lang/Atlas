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
