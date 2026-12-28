import {test} from 'node:test';
import assert from 'node:assert/strict';
import {routeByLines,sectorZone,visibleKml,distanceMeters,bearing,geoMeasure} from '../src/core/geo.mjs';
const a=[30,50],b=[30.01,50],c=[30.02,50],d=[30.01,50.02];
const line=(...coordinates)=>({type:'LineString',coordinates});
test('shortest route follows shared vertices in both directions and reports snap offsets',()=>{
 const r=routeByLines([line(a,d,c),line(a,b),line(c,b)],[30.00001,50],c);
 assert.deepEqual(r.geometry,line(a,b,c));
 assert.ok(r.offsets[0]>0&&r.offsets[0]<1);
 assert.equal(geoMeasure(r.geometry).lengthMeters,r.meters);
 assert.deepEqual(routeByLines([line(a,b,c)],c,a).geometry,line(c,b,a));
});
test('a crossing does not create an implicit junction; refuse missing endpoints',()=>{
 assert.throws(()=>routeByLines([line(a,c),line(d,[30.01,49.99])],a,d),/різним/);
 assert.throws(()=>routeByLines([line(a,b)],a,c),/допуску/);
 assert.throws(()=>routeByLines([line(a,b)],a,a),/збігаються/);
});
test('sector uses clockwise degrees and metre radius across north',()=>{
 const ring=sectorZone(a,2500,0,60).coordinates[0];
 assert.deepEqual(ring[0],ring.at(-1));
 assert.ok(Math.abs(bearing(a,ring[1])-330)<1e-6);
 assert.ok(Math.abs(bearing(a,ring.at(-2))-30)<1e-6);
 for(const p of ring.slice(1,-1))assert.ok(Math.abs(distanceMeters(a,p)-2500)<1e-5);
 assert.throws(()=>sectorZone(a,10,0,0));
});
test('KML escapes labels and omits hidden geometry and metadata',()=>{
 const feature={kind:'geo',layerId:'l',label:'A & <B>',geometry:line(a,c),geoMeta:{private:'SECRET'}};
 const sheet={layers:[{id:'l',visible:true,opacity:1}],elements:[feature,{...feature,label:'HIDDEN',style:{opacity:0}},{...feature,label:'OTHER',layerId:'x'}]};
 const text=visibleKml({entities:[]},sheet);
 assert.match(text,/A &amp; &lt;B&gt;/);assert.match(text,/30,50 30.02,50/);assert.doesNotMatch(text,/SECRET|HIDDEN|OTHER/);
});
