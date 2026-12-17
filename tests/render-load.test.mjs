import test from 'node:test';
import assert from 'node:assert/strict';
import {createProject} from '../src/core/project.mjs';
import {renderSheet} from '../src/core/render.mjs';
function graph(n){const p=createProject('Load','FLOW'),s=p.sheets[0],layerId=s.layers[0].id;for(let i=0;i<n;i++){s.elements.push({id:'n'+i,kind:'shape',layerId,label:'Node '+i,geometry:{x:i%100*180,y:Math.floor(i/100)*100,w:120,h:64},resourceIds:[]});if(i)s.elements.push({id:'e'+i,kind:'connector',layerId,from:'n'+(i-1),to:'n'+i,resourceIds:[]});}return {p,s};}
test('viewport culls only plain unselected shapes; export and full preview remain complete',()=>{const {p,s}=graph(5),far=s.elements.find(e=>e.id==='n4');far.appearance={halo:{color:'#123456',radius:20,opacity:.5}};const viewport={x:0,y:0,w:130,h:80};const r=renderSheet(p,s.id,{viewport,selection:['n3']});assert.match(r.svg,/data-element="n0"/);assert.doesNotMatch(r.svg,/data-element="n2"/);assert.match(r.svg,/data-element="n3"/);assert.match(r.svg,/data-element="n4"/);assert.match(r.svg,/data-element="e3"/);const full=renderSheet(p,s.id);assert.match(full.svg,/data-element="n2"/);assert.match(renderSheet(p,s.id,{target:'export',viewport}).svg,/Node 2/);});
test('large graph culls offscreen connections but preserves crossings and full export',()=>{
  const {p,s}=graph(250),viewport={x:0,y:0,w:300,h:200};
  s.elements.push({id:'cross',kind:'connector',layerId:s.layers[0].id,from:'n1',to:'n249',resourceIds:[]});
  const screen=renderSheet(p,s.id,{viewport}),full=renderSheet(p,s.id,{target:'export',viewport});
  assert.match(screen.svg,/data-element="cross"/);
  assert.doesNotMatch(screen.svg,/data-element="e99"/);
  assert.ok(screen.warnings.filter(w=>w.startsWith('Route fallback')).length<20);
  assert.equal(full.warnings.filter(w=>w.startsWith('Route fallback')).length,250);
  assert.ok((screen.svg.match(/data-kind="shape"/g)||[]).length<20);
});
test('layer buckets preserve layer ordering and hidden elements',()=>{const {p,s}=graph(4);const l={id:'second',name:'Other',visible:true,locked:false,opacity:1};s.layers.push(l);s.elements.find(e=>e.id==='n0').layerId=l.id;const a=renderSheet(p,s.id).svg;assert.ok(a.indexOf('data-element="n0"')>a.indexOf('data-element="n3"'));l.visible=false;assert.doesNotMatch(renderSheet(p,s.id).svg,/data-element="n0"/);});

test('low-zoom canvas keeps selectable objects without painting text; export keeps its text',()=>{
  const {p,s}=graph(8),viewport={x:0,y:0,w:1500,h:150};
  const screen=renderSheet(p,s.id,{viewport,pixelsPerUnit:.08});
  assert.match(screen.svg,/data-element="n5"/);
  assert.doesNotMatch(screen.svg,/Node 5|clipPath/);
  const full=renderSheet(p,s.id,{target:'export',viewport,pixelsPerUnit:.08});
  assert.match(full.svg,/Node 5/);
  assert.doesNotMatch(full.svg,/data-element/);
});

test('tiny unlabeled connections stay selectable on screen and keep their arrow on export',()=>{
  const {p,s}=graph(3),viewport={x:0,y:0,w:600,h:150};
  for(const node of s.elements.filter(e=>e.kind==='shape'))Object.assign(node.geometry,{w:8,h:6});
  s.elements.find(e=>e.id==='e2').label='Reviewed';
  const screen=renderSheet(p,s.id,{viewport,pixelsPerUnit:1}).svg;
  assert.match(screen,/<path data-element="e1" data-kind="connector"/);
  assert.match(screen,/<g data-element="e2" data-kind="connector"/);
  assert.match(screen,/Reviewed/);
  assert.match(renderSheet(p,s.id,{viewport,pixelsPerUnit:1,selection:['e1']}).svg,/<g data-element="e1"/);
  const svg=renderSheet(p,s.id,{target:'export',viewport,pixelsPerUnit:1}).svg;
  assert.equal((svg.match(/M 0 0 L -10 -4 L -10 4 Z/g)??[]).length,2);
  assert.doesNotMatch(svg,/data-editor-paper/);
});


test('large LINK spatial routing keeps obstacles and crossing edges visible',()=>{
 const p=createProject('Spatial','LINK'),s=p.sheets[0],layerId=s.layers[0].id;
 const node=(id,x,y,w=100,h=70)=>({kind:'shape',id,layerId,label:id,geometry:{x,y,w,h},resourceIds:[]});
 s.elements.push(node('a',0,0),node('b',400,0),node('block',200,-10,100,100),{id:'line',kind:'connector',layerId,from:'a',to:'b',resourceIds:[]});
 const viewport={x:0,y:-150,w:550,h:300};
 const route=svg=>svg.match(/data-element="line"[\s\S]*?<path[^>]*d="([^"]+)"/)?.[1];
 const small=renderSheet(p,s.id,{viewport,selection:['line'],pixelsPerUnit:1});
 for(let i=0;i<300;i++)s.elements.push(node('far'+i,10000+i*100,12000));
 const large=renderSheet(p,s.id,{viewport,selection:['line'],pixelsPerUnit:1});
 assert.ok(route(small.svg));assert.equal(route(large.svg),route(small.svg));
 assert.doesNotMatch(large.svg,/data-element="far0"/);assert.ok(!large.warnings.includes('Route fallback: line'));
});
