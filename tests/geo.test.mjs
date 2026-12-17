import test from 'node:test';
import assert from 'node:assert/strict';
import {createProject,makeEntity} from '../src/core/project.mjs';
import {ProjectHistory} from '../src/core/history.mjs';
import {parseCoordinate,projectGeo,inverseGeo,distanceMeters,bearing,geoMeasure,circleZone,parseGeoJSON,addGeo,exportGeoJSON,nearby} from '../src/core/geo.mjs';
import {renderGeo} from '../src/core/geo-render.mjs';
const point=(x,y,label='Point')=>({label,geometry:{type:'Point',coordinates:[x,y]}});
const setup=()=>{const h=new ProjectHistory(createProject('GEO','GEO')),s=h.project.sheets[0];return {h,s,add:features=>addGeo(h,{revision:h.project.revision,sheetId:s.id,layerId:s.layers[0].id,features})};};
test('DD, DMS and compact coordinates are explicit latitude-first',()=>{assert.deepEqual(parseCoordinate('50.25, 26.5'),[26.5,50.25]);assert.deepEqual(parseCoordinate('501500N 0263000E'),[26.5,50.25]);assert.deepEqual(parseCoordinate(`50°15'0"N 26°30'0"E`),[26.5,50.25]);assert.throws(()=>parseCoordinate('91,20'),/range/);assert.throws(()=>parseCoordinate('506000N 0263000E'),/DMS/);});
test('Mercator round-trip and spherical measurements',()=>{const p=[26.5,50.25],q=inverseGeo(projectGeo(p));assert.ok(Math.abs(q[1]-p[1])<1e-9);assert.ok(Math.abs(distanceMeters([0,0],[1,0])-111195)<1);assert.equal(bearing([0,0],[1,0]),90);assert.equal(bearing(p,p),null);assert.throws(()=>projectGeo([0,90]),/Mercator/);});
test('radius polygon has correct radial distance and approximate area',()=>{const c=circleZone([26,50],1000);assert.equal(c.coordinates[0].length,73);assert.ok(Math.abs(distanceMeters([26,50],c.coordinates[0][0])-1000)<.01);assert.ok(Math.abs(geoMeasure(c).areaSquareMeters-Math.PI*1e6)<10000);});
test('GeoJSON rejects unsupported CRS, multi-geometries and antimeridian crossings',()=>{const j=f=>JSON.stringify({type:'FeatureCollection',features:[{type:'Feature',geometry:f}]});assert.throws(()=>parseGeoJSON(j({type:'MultiPoint',coordinates:[[0,0]]})),/Unsupported/);assert.throws(()=>parseGeoJSON(j({type:'LineString',coordinates:[[179,0],[-179,0]]})),/Antimeridian/);assert.throws(()=>parseGeoJSON('{"type":"FeatureCollection","crs":{},"features":[]}'),/WGS84/);});
test('batch insert atomic, undo and export retain coordinates, nearest point',()=>{const {h,s,add}=setup();assert.throws(()=>add([point(0,0),point(1,99)]));assert.equal(h.project.revision,0);add([point(26,50,'Near'),point(27,50,'Far')]);const sheet=h.project.sheets[0];assert.equal(exportGeoJSON(h.project,sheet).features.length,2);assert.equal(nearby(h.project,sheet,[26,50],1000)[0].label,'Near');h.undo();assert.equal(h.project.sheets[0].elements.length,0);});
test('offline SVG includes escaped labels and export excludes editor identifiers',()=>{const {h,add}=setup();add([point(26,50,'<script>'),{label:'Zone',geometry:circleZone([26,50],500)}]);const s=h.project.sheets[0],r=renderGeo(h.project,s);assert.match(r.svg,/&lt;script&gt;/);assert.match(r.svg,/Natural Earth/);assert.match(r.svg,/<polygon/);assert.doesNotMatch(renderGeo(h.project,s,{target:'export'}).svg,/data-element/);assert.equal(r.warnings.length,0);});

test('crowded map gives the selected point a caption and retains every point and full name',()=>{
  const {h,add}=setup();
  const names=Array.from({length:12},(_,i)=>'Позначка на спільних координатах '+i);
  const ids=add(names.map(name=>point(30.52,50.45,name)));
  const s=h.project.sheets[0],a=projectGeo([30.52,50.45]);
  const viewport={x:a.x-20000,y:a.y-15000,w:40000,h:30000};
  const svg=renderGeo(h.project,s,{viewport,pixelsPerUnit:.02,selection:[ids.at(-1)]}).svg;
  assert.equal((svg.match(/data-kind="geo"/g)??[]).length,names.length);
  assert.ok((svg.match(/data-geo-caption="feature"/g)??[]).length<names.length);
  assert.ok(svg.includes(`data-geo-caption="feature" data-element="${ids.at(-1)}"`));
  for(const name of names)assert.ok(svg.includes(`<title>${name}</title>`));
  const exported=renderGeo(h.project,s,{viewport,target:'export'}).svg;
  assert.doesNotMatch(exported,/data-geo-caption|data-element/);
  for(const name of names)assert.ok(exported.includes(`<title>${name}</title>`));
});

test('a route gets its caption on the visible segment when neither endpoint is on screen',()=>{
  const {h,add}=setup();
  const [id]=add([{label:'Маршрут через екран',geometry:{type:'LineString',coordinates:[[20,49],[40,49]]}}]);
  const a=projectGeo([30,49]),viewport={x:a.x-15000,y:a.y-8000,w:30000,h:16000};
  const {svg}=renderGeo(h.project,h.project.sheets[0],{viewport,pixelsPerUnit:.024});
  const match=svg.match(new RegExp(`data-geo-caption="feature" data-element="${id}" opacity="1"><title>[^<]+</title><line x1="([^"]+)" y1="([^"]+)"`));
  assert.ok(match);
  assert.match(svg,/довжина лінії/);
  assert.ok(Math.abs(Number(match[1])-a.x)<6000);
  assert.ok(Math.abs(Number(match[2])-a.y)<2000);
});

import {geoDrawing,translateGeo,geoVertex,updateGeo,validateGeoDrawing} from '../src/core/geo.mjs';
test('map drawing creates georeferenced lines, polygons, rectangles, circles and arrow styles',()=>{const {h,s,add}=setup(),a=projectGeo([30,50]),b=projectGeo([30.01,50.01]),c=projectGeo([30.015,50.003]);const line=geoDrawing('arrow',[a,b,c]),polygon=geoDrawing('polygon',[a,b,c]),rect=geoDrawing('rectangle',[a,b]),circle=geoDrawing('circle',[a,b]);assert.equal(line.type,'LineString');assert.equal(polygon.coordinates[0].length,4);assert.equal(rect.coordinates[0].length,5);assert.equal(circle.coordinates[0].length,73);const [id]=add([{label:'Arrow',geometry:line,geoDraw:{mode:'arrow',width:3,fillOpacity:.25,dash:'dash'}}]);const r=renderGeo(h.project,h.project.sheets[0],{selection:[id],pixelsPerUnit:1});assert.match(r.svg,/data-geo-vertex/);assert.match(r.svg,/stroke-dasharray/);assert.match(r.svg,/rotate\(/);assert.doesNotMatch(renderGeo(h.project,h.project.sheets[0],{target:'export'}).svg,/data-geo-vertex/);const moved=translateGeo(line,10,20);assert.ok(Math.abs(projectGeo(moved.coordinates[0]).x-a.x-10)<1e-6);updateGeo(h,{revision:h.project.revision,sheetId:s.id,id,geometry:moved});h.undo();assert.deepEqual(h.project.sheets[0].elements[0].geometry,line);const edited=geoVertex(polygon,0,{x:a.x+5,y:a.y});assert.deepEqual(edited.coordinates[0][0],edited.coordinates[0].at(-1));});

test('thematic map marker and caption settings validate',()=>{const g={type:'Point',coordinates:[30,50]};assert.doesNotThrow(()=>validateGeoDrawing({mode:'pin',width:3,fillOpacity:.2,dash:'solid',marker:'warehouse',captionOffset:[20,-40]},g));assert.throws(()=>validateGeoDrawing({mode:'pin',width:3,fillOpacity:.2,dash:'solid',marker:'unknown'},g));});
test('thematic pins receive non-overlapping captions without a manual offset',()=>{
 const {h,add}=setup();
 for(const marker of ['pin','warehouse','hub'])add([{...point(30+['pin','warehouse','hub'].indexOf(marker)*.6,50,marker),geoDraw:{mode:'pin',marker,width:3,fillOpacity:.2,dash:'solid'}}]);
 const s=h.project.sheets[0],svg=renderGeo(h.project,s).svg;
 for(const e of s.elements)assert.ok(svg.includes(`data-geo-caption="feature" data-element="${e.id}"`),e.label);
 assert.doesNotMatch(renderGeo(h.project,s,{target:'export'}).svg,/data-element/);
});


import {geoCircleSpec,GEO_WORLD,clampGeoPoint} from '../src/core/geo.mjs';
test('decimal comma pairs and decimal hemisphere coordinates do not swap axes',()=>{
 assert.deepEqual(parseCoordinate('50,25; 26,5'),[26.5,50.25]);
 assert.deepEqual(parseCoordinate('50.25N 26.5E'),[26.5,50.25]);
 assert.deepEqual(parseCoordinate('−50.25, 26.5'),[26.5,-50.25]);
 assert.throws(()=>parseCoordinate('50E 26N'));
});
test('rectangle resize and circle resize/move preserve drawing semantics',()=>{
 const a=projectGeo([30,50]),b=projectGeo([30.02,50.01]),r=geoDrawing('rectangle',[a,b]),q=geoVertex(r,1,projectGeo([30.03,49.99]),'rectangle'),ring=q.coordinates[0];
 assert.equal(new Set(ring.map(p=>p[0])).size,2);assert.equal(new Set(ring.map(p=>p[1])).size,2);assert.deepEqual(ring[0],ring[4]);
 const c=circleZone([30,50],1000),resized=geoVertex(c,0,projectGeo([30,50.02]),'circle'),spec=geoCircleSpec(resized);
 assert.ok(Math.abs(spec.center[0]-30)<1e-8&&Math.abs(spec.center[1]-50)<1e-8);
 const moved=translateGeo(c,200,80000,'circle');assert.ok(Math.abs(geoCircleSpec(moved).radius-1000)<.001);
});
test('map edge rendering, viewport center and extreme zoom never yield invalid coordinates',()=>{
 const {h,add}=setup();add([point(180,85.05112878,'Edge')]);
 const s=h.project.sheets[0],r=renderGeo(h.project,s,{viewport:{x:GEO_WORLD-100,y:-GEO_WORLD-1000,w:1000,h:1000},pixelsPerUnit:.5});
 assert.doesNotMatch(r.svg,/NaN|Infinity/);assert.doesNotThrow(()=>inverseGeo(clampGeoPoint({x:1e8,y:-1e8})));
 assert.throws(()=>inverseGeo({x:0,y:GEO_WORLD+10}),/Mercator/);
});
test('explicit circle uses only four resize handles',()=>{
 const {h,add}=setup(),[id]=add([{label:'Circle',geometry:circleZone([30,50],1000),geoDraw:{mode:'circle',width:2,fillOpacity:.3,dash:'solid'}}]);
 const r=renderGeo(h.project,h.project.sheets[0],{selection:[id]});assert.equal((r.svg.match(/data-geo-vertex=/g)||[]).length,4);
});
