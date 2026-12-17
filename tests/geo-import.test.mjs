import test from 'node:test';
import assert from 'node:assert/strict';
import {parseTable,importGeoResponse} from '../src/core/geo-import.mjs';
import {renderGeo} from '../src/core/geo-render.mjs';
import {addGeo,exportGeoJSON} from '../src/core/geo.mjs';
import {ProjectHistory} from '../src/core/history.mjs';
import {createProject,validateProject} from '../src/core/project.mjs';
import {encodeProject,decodeProject} from '../src/core/container.mjs';
test('CSV quoting, BOM, explicit axes, metadata and invalid rows',()=>{const r=importGeoResponse('\uFEFFname;lat;lon;note\r\n"A; B";50;26;"two\nlines"','CSV',{delimiter:';'});assert.equal(r.features[0].label,'A; B');assert.deepEqual(r.features[0].geometry.coordinates,[26,50]);assert.equal(r.features[0].geoMeta.fields[0].value,'two\nlines');assert.throws(()=>parseTable('a,b\n"bad'));assert.throws(()=>importGeoResponse('x,y\n50,26','CSV'),/columns/);assert.throws(()=>importGeoResponse('lat,lon\n,26','CSV'),/decimal/);});
test('TXT coordinate list preserves coordinate convention',()=>{const r=importGeoResponse('501500N 0263000E\n50,30','TXT');assert.deepEqual(r.features.map(f=>f.geometry.coordinates),[[26.5,50.25],[30,50]]);});
test('Nominatim centroids, reference and skipped malformed result',()=>{const r=importGeoResponse(JSON.stringify([{lat:'50',lon:'26',display_name:'Place',osm_type:'way',osm_id:42,type:'city'},{lat:'',lon:'26'}]),'Nominatim');assert.equal(r.features.length,1);assert.equal(r.features[0].geoMeta.reference,'way/42');assert.ok(r.warnings.some(w=>w.includes('centroids')));assert.ok(r.warnings.some(w=>w.includes('Record 2')));});
test('Overpass explicit geometry only and incomplete response warning',()=>{const r=importGeoResponse(JSON.stringify({remark:'timeout',elements:[{type:'node',id:1,lat:50,lon:26,tags:{name:'A'}},{type:'way',id:2,geometry:[{lat:50,lon:26},{lat:51,lon:27}],timestamp:'2020-01-01T00:00:00Z'},{type:'relation',id:3,center:{lat:50,lon:26}}]}),'Overpass');assert.equal(r.features.length,2);assert.equal(r.features[1].geometry.type,'LineString');assert.equal(r.features[1].geoMeta.fields[0].key,'recordTimestamp');assert.ok(r.warnings.some(w=>w.includes('incomplete')));});
test('OSRM import retains route estimates and rejects encoded geometry',()=>{const r=importGeoResponse(JSON.stringify({code:'Ok',routes:[{geometry:{type:'LineString',coordinates:[[26,50],[27,51]]},distance:120000,duration:7200},{geometry:'abc',distance:10,duration:10}]}),'OSRM');assert.equal(r.features.length,1);assert.equal(r.features[0].geoMeta.fields[1].value,7200);assert.ok(r.warnings.some(w=>w.includes('actual movement')));});
test('OHsome source metadata persists and exports, undo removes imported data',async()=>{const r=importGeoResponse(JSON.stringify({type:'FeatureCollection',features:[{type:'Feature',geometry:{type:'Point',coordinates:[26,50]},properties:{'@osmId':'node/1','@validFrom':'2020-01-01T00:00:00Z',name:'A',extra:{a:1}}}]}),'OHsome');assert.ok(r.warnings.some(w=>w.includes('ownership')));const h=new ProjectHistory(createProject('P','GEO')),s=h.project.sheets[0];addGeo(h,{revision:0,sheetId:s.id,layerId:s.layers[0].id,features:r.features});const p=h.project,decoded=await decodeProject(await encodeProject(p));assert.deepEqual(decoded.project,p);const out=exportGeoJSON(p,p.sheets[0]);assert.equal(out.features[0].properties.atlasGeoMeta.reference,'node/1');assert.deepEqual(importGeoResponse(JSON.stringify(out),'GeoJSON').features[0].geoMeta,r.features[0].geoMeta);assert.match(renderGeo(p,p.sheets[0],{target:'export'}).svg,/OpenStreetMap contributors/);const bad=structuredClone(p);bad.sheets[0].elements[0].geoMeta.fields[0].value={x:1};assert.throws(()=>validateProject(bad),/GEO field/);h.undo();assert.equal(h.project.sheets[0].elements.length,0);});


test('coordinate CSV accepts decimal commas and reports physical lines after blank and multiline records',()=>{
 const text='name;lat;lon;note\r\n\r\nA;50,5;26,25;"first\r\nsecond"\r\nB;51;27;last';
 const r=importGeoResponse(text,'CSV',{delimiter:';'});assert.deepEqual(r.features.map(f=>f.geometry.coordinates),[[26.25,50.5],[27,51]]);
 assert.deepEqual(r.features.map(f=>f.geoMeta.reference),['row 3','row 5']);assert.throws(()=>importGeoResponse(text.replace('B;51;27;last','B;bad;27;last'),'CSV',{delimiter:';'}),/Row 5/);
});
test('native GeoJSON roundtrip preserves map drawing form, style, and source metadata',()=>{
 const h=new ProjectHistory(createProject('P','GEO')),s=h.project.sheets[0];const feature={label:'Pin',geometry:{type:'Point',coordinates:[30,50]},style:{fill:'#123456',stroke:'#abcdef',opacity:.5},geoDraw:{mode:'pin',width:3,fillOpacity:.3,dash:'solid',captionOffset:[10,20]},geoMeta:{provider:'CSV',attribution:'',reference:'row 8',fields:[]}};
 addGeo(h,{revision:0,sheetId:s.id,layerId:s.layers[0].id,features:[feature]});const out=exportGeoJSON(h.project,h.project.sheets[0]),decoded=importGeoResponse(JSON.stringify(out),'GeoJSON');assert.deepEqual(decoded.features[0],feature);
 out.features[0].properties.atlasDraw.mode='line';const bad=importGeoResponse(JSON.stringify(out),'GeoJSON');assert.equal(bad.features.length,0);assert.ok(bad.warnings.some(w=>w.includes('type mismatch')));
});
