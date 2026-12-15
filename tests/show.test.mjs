import test from 'node:test';
import assert from 'node:assert/strict';
import {createProject,makeEntity,entityView} from '../src/core/project.mjs';
import {buildShow,showHtml} from '../src/core/show.mjs';
const setup=()=>{const p=createProject('Private','LINK'),s=p.sheets[0],a=makeEntity('Alpha'),b=makeEntity('Beta');a.description='PRIVATE NOTE';p.entities=[a,b];const v=entityView(a.id,s.layers[0].id,{x:0,y:0,w:100,h:80}),w=entityView(b.id,s.layers[0].id,{x:200,y:0,w:100,h:80});s.elements=[v,w,{id:'edge',kind:'connector',layerId:s.layers[0].id,from:v.id,to:w.id,label:'Edge',resourceIds:[]}];return {p,s,v,w};};
const step=(s,extra={})=>({sheetId:s.id,mode:'full',seconds:2,effect:'fade',caption:'Caption',...extra});
const svg=f=>decodeURIComponent(f.uri.split(',').slice(1).join(','));
test('progressive reveal cumulative, stable viewport, edges require both endpoints, no project mutation',()=>{const {p,s,v,w}=setup(),before=JSON.stringify(p),show=buildShow(p,[step(s,{mode:'reveal',ids:[v.id]}),step(s,{mode:'reveal',ids:[w.id]})]);const a=svg(show.frames[0]),b=svg(show.frames[1]);assert.match(a,/Alpha/);assert.doesNotMatch(a,/Beta|Edge/);assert.match(b,/Beta/);assert.match(b,/Edge/);assert.equal(a.match(/viewBox="[^"]+"/)[0],b.match(/viewBox="[^"]+"/)[0]);assert.equal(JSON.stringify(p),before);});
test('multiple sheets and privacy: HTML embeds rendered content only',()=>{const {p,s}=setup(),t=createProject('Other','GEO').sheets[0];p.sheets.push(t);const show=buildShow(p,[step(s,{caption:'</script><script>alert(1)</script>'}),step(t)]),html=showHtml('<ATLAS>',show);assert.equal(show.frames.length,2);assert.match(html,/default-src 'none'/);assert.match(html,/&lt;ATLAS&gt;/);assert.doesNotMatch(html,/PRIVATE NOTE|<script>alert\(1\)/);assert.match(html,/\\u003c\/script>/);});
test('reject stale IDs, invalid durations and TIME progressive reveal',()=>{const {p,s}=setup();assert.throws(()=>buildShow(p,[step(s,{mode:'reveal',ids:['absent']})]),/Missing/);assert.throws(()=>buildShow(p,[step(s,{seconds:0})]));const t=createProject('Time','TIME');assert.throws(()=>buildShow(t,[step(t.sheets[0],{mode:'reveal',ids:['x']})]),/unavailable/);});
test('HTML rejects invalid frame data and oversized presentations',()=>{const {p,s}=setup();assert.throws(()=>buildShow(p,Array.from({length:33},()=>step(s))),/32/);assert.throws(()=>showHtml('X',{frames:[{uri:'https://example.org'}]}));});

test('presentation settings survive the container and support undo after reopening', async()=>{
  const {p,s}=setup();
  const {ProjectHistory}=await import('../src/core/history.mjs');
  const {replaceShowSteps}=await import('../src/core/show-settings.mjs');
  const {encodeProject,decodeProject}=await import('../src/core/container.mjs');
  const h=new ProjectHistory(p);
  replaceShowSteps(h,[step(s,{ids:[]})]);
  const restored=await decodeProject(await encodeProject(h.project,{history:h.snapshot()}));
  assert.equal(buildShow(restored.project,restored.project.presentations[0].steps).frames[0].caption,'Caption');
  const next=ProjectHistory.restore(restored.project,restored.history);
  assert.equal(next.undo(),true);
  assert.deepEqual(next.project.presentations,[]);
  assert.equal(next.redo(),true);
  assert.equal(next.project.presentations[0].steps.length,1);
});
