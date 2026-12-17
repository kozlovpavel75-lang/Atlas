import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {migrateLegacySession} from '../src/core/legacy.mjs';
import {ProjectSession} from '../src/core/session.mjs';
const fixture=()=>({version:1,id:'p',title:'Схема',assets:{img:{name:'Карта',data:'data:image/png;base64,AA=='}},sheets:[{id:'g',type:'geo',name:'GEO',layers:[{id:'l',name:'Base',visible:true,locked:false,opacity:1}],center:[30,50],zoom:11,legend:true,features:[],rasters:[{id:'r',layerId:'l',assetId:'img',bbox:[29,49,31,51]}]}]});
test('legacy adapter separates binary assets, preserves geometry and does not change source',async t=>{
  const original=fixture(),before=structuredClone(original),s=migrateLegacySession(original);assert.deepEqual(original,before);assert.equal(s.project.resources[0].mime,'image/png');assert.equal(s.project.resources[0].legacy.data,undefined);assert.deepEqual(s.readResource('img'),Buffer.from([0]));assert.deepEqual(s.project.sheets[0].elements[0].legacy,original.sheets[0].rasters[0]);
  const dir=await mkdtemp(path.join(tmpdir(),'atlas-legacy-'));t.after(()=>rm(dir,{recursive:true,force:true}));const file=path.join(dir,'new.atlas');await s.save(file);const r=await ProjectSession.open(file);assert.deepEqual(r.project,s.project);assert.deepEqual(r.readResource('img'),Buffer.from([0]));
});
test('legacy adapter rejects noncanonical or unsupported embedded data',()=>{
  for(const data of ['data:image/png;base64,A','data:image/svg+xml;base64,AA==','data:image/png;base64,AB==']){const old=fixture();old.assets.img.data=data;assert.throws(()=>migrateLegacySession(old),/legacy/);}
});


test('supported legacy map view, circle and appearance remain editable in Studio',()=>{
 const legacy=fixture();legacy.sheets[0].features=[{id:'circle',layerId:'l',label:'Zone',geometry:{type:'Circle',coordinates:[30,50],radius:1000},fill:'#112233',stroke:'#223344',ink:'#334455',opacity:.7,properties:{},meta:{}}];
 const s=migrateLegacySession(legacy).project.sheets[0];assert.deepEqual(s.geoView.center,[30,50]);assert.ok(s.geoView.zoom>0);const e=s.elements[0];assert.equal(e.geometry.type,'Polygon');assert.equal(e.geoDraw.mode,'circle');assert.equal(e.style.opacity,.7);assert.deepEqual(e.legacy,legacy.sheets[0].features[0]);
});
