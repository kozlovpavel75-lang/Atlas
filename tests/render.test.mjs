import test from 'node:test';
import assert from 'node:assert/strict';
import {createProject,makeEntity,entityView} from '../src/core/project.mjs';
import {renderSheet} from '../src/core/render.mjs';
import {ProjectHistory} from '../src/core/history.mjs';
import {executeCommand} from '../src/core/commands.mjs';
import {executeGroupCommand} from '../src/core/groups.mjs';
import {executePresentationCommand} from '../src/core/presentation.mjs';
const setup=()=>{const p=createProject('P','LINK'),s=p.sheets[0],l=s.layers[0].id;const a=makeEntity('<script>alert(1)</script>'),b=makeEntity('B');p.entities.push(a,b);const v=entityView(a.id,l,{x:0,y:0,w:220,h:90}),w=entityView(b.id,l,{x:300,y:0,w:220,h:90});s.elements.push(v,w);return {p,s,v,w};};
test('shared renderer escapes labels and never includes private metadata',()=>{const {p,s,v}=setup();p.entities[0].description='PRIVATE-DESCRIPTION';const r=renderSheet(p,s.id,{selection:[v.id]});assert.match(r.svg,/&lt;script&gt;/);assert.doesNotMatch(r.svg,/<script>|PRIVATE-DESCRIPTION/);assert.match(r.svg,/data-editor/);const out=renderSheet(p,s.id,{target:'export'});assert.doesNotMatch(out.svg,/data-editor|data-element|PRIVATE-DESCRIPTION/);});
test('SVG uses separate backgrounds and safe appearance IDs',()=>{const {p,s,v}=setup();s.backgrounds={screen:{kind:'dots',color:'#ffffff',grid:{color:'#123456',step:20,opacity:.2}},export:{kind:'solid',color:'#eeeeee'}};v.appearance={gradient:{from:'#ffffff',to:'#aaaaaa',angle:45},shadow:{color:'#000000',radius:10,opacity:.4,dx:3,dy:4}};const r=renderSheet(p,s.id);assert.match(r.svg,/<pattern/);assert.match(r.svg,/<linearGradient/);assert.match(r.svg,/<filter/);const out=renderSheet(p,s.id,{target:'export'});assert.doesNotMatch(out.svg,/<pattern/);assert.match(out.svg,/fill="#eeeeee"/);});
test('collapsed groups hide internal labels, retain outside edge and hide hidden layers',()=>{const {p,s,v,w}=setup();const h=new ProjectHistory(p);const run=(type,fields)=>executeCommand(h,{type,revision:h.project.revision,sheetId:s.id,...fields});const c=run('shape',{layerId:s.layers[0].id,shape:'rect',label:'Outside',geometry:{x:700,y:0,w:150,h:80}}).createdId;run('connect',{layerId:s.layers[0].id,from:v.id,to:c});run('connect',{layerId:s.layers[0].id,from:v.id,to:w.id});const g=(type,fields)=>executeGroupCommand(h,{type,revision:h.project.revision,sheetId:s.id,...fields});const id=g('group',{ids:[v.id,w.id],label:'Group'}).createdId;g('collapseGroup',{groupId:id,collapsed:true});const r=renderSheet(h.project,s.id);assert.doesNotMatch(r.svg,new RegExp('data-element="'+v.id+'"'));assert.equal((r.svg.match(/data-kind="connector"/g)||[]).length,1);assert.match(r.svg,/Group/);const hidden=structuredClone(h.project);hidden.sheets[0].layers[0].visible=false;assert.doesNotMatch(renderSheet(hidden,s.id).svg,/data-element/);});
test('legend renders counts and text without unsafe markup',()=>{const {p,s}=setup();const h=new ProjectHistory(p);executePresentationCommand(h,{type:'legend',revision:0,sheetId:s.id,legend:{mode:'manual',scope:'sheet',ids:[],dimensions:['symbol'],rows:[{label:'<unsafe>',color:'#123456',symbol:'rect'}],position:{x:50,y:200},visible:true,pinned:false}});const svg=renderSheet(h.project,s.id).svg;assert.match(svg,/&lt;unsafe&gt;/);assert.doesNotMatch(svg,/<unsafe>/);});
test('unsupported visual data and text overflow are explicitly reported',()=>{const {p,s,v}=setup();v.geometry.w=20;v.geometry.h=20;s.elements.push({id:'geo',kind:'geo',layerId:s.layers[0].id,resourceIds:[],geometry:{type:'Point',coordinates:[1,1]}});const r=renderSheet(p,s.id);assert.ok(r.warnings.some(w=>w.startsWith('Text overflow')));assert.ok(r.warnings.some(w=>w.startsWith('Unsupported element')));});


test('large typography wraps against actual font size and warns rather than drawing beyond bounds',()=>{
 const {p,s,v}=setup();p.entities[0].label='Long text that will not fit the large font';v.geometry={x:0,y:0,w:150,h:75};v.appearance={fontSize:32,fontWeight:700};
 const r=renderSheet(p,s.id,{target:'export'});
 assert.match(r.svg,/font-size="32"/);assert.match(r.svg,/…/);assert.ok(r.warnings.includes('Text overflow: '+v.id));
});
test('slide header wraps using measured widths and tiny valid frames retain a positive art area',()=>{
 const {p,s}=setup();s.slideFrame={w:600,h:360,margin:90,theme:'ink',title:'A wide title that needs several lines',subtitle:'Subtitle',footer:'Footer'};
 const full=renderSheet(p,s.id,{target:'export'}),boundsOnly=renderSheet(p,s.id,{target:'export',boundsOnly:true});
 assert.deepEqual(full.bounds,{x:0,y:0,w:600,h:360});assert.deepEqual(full.warnings,boundsOnly.warnings);
 assert.match(full.svg,/<svg x="90" y="\d+" width="420" height="[1-9]\d*"/);
 assert.match(full.svg,/Subtitle|Slide/);assert.match(full.svg,/Footer/);
});
test('detailed portrait card keeps source count visible, reports clipped visible fields and omits private ones',()=>{
 const {p,s,v}=setup();const fact=p.entities[0];fact.label='Visible title';fact.category='Особа';fact.confidence='confirmed';fact.cardFields=[{name:'公開',value:'Visible '.repeat(80)},{name:'Private',value:'SECRET'}];p.sources.push({id:'src',title:'Source'});fact.sourceIds=['src'];
 v.geometry={x:0,y:0,w:290,h:176};v.shape='round';v.cardDisplay={mode:'detailed',summary:'',fields:['公開']};
 const out=renderSheet(p,s.id,{target:'export'});assert.match(out.svg,/Підтверджено/);assert.match(out.svg,/Джерел: 1/);assert.doesNotMatch(out.svg,/SECRET/);assert.ok(out.warnings.includes('Card details overflow: '+v.id));
});

test('export includes full halo and displaced shadow extents, even on distant cards',()=>{
 const p=createProject('P','FLOW'),s=p.sheets[0],layerId=s.layers[0].id;s.elements=[{id:'a',kind:'shape',shape:'rect',label:'A',layerId,geometry:{x:-900000,y:0,w:100,h:80},appearance:{shadow:{color:'#202020',opacity:1,radius:80,dx:-100,dy:0}},resourceIds:[]},{id:'b',kind:'shape',shape:'rect',label:'B',layerId,geometry:{x:900000,y:0,w:100,h:80},resourceIds:[]}];
 const r=renderSheet(p,s.id,{target:'export'});assert.ok(r.bounds.w>1800000);assert.ok(r.bounds.x<=-900000-276);assert.match(r.svg,/filterUnits="userSpaceOnUse"/);assert.deepEqual(renderSheet(p,s.id,{target:'export',boundsOnly:true}).bounds,r.bounds);
});

test('Link overview fits a multiline name in screen pixels and keeps the document unchanged',()=>{
 const {p,s,v}=setup();
 p.entities[0].label='Коваленко Олена Іванівна';
 v.geometry={x:0,y:0,w:520,h:410};
 v.appearance={fontSize:14};
 const saved=structuredClone(p);
 const render=(z,extra={})=>renderSheet(p,s.id,{pixelsPerUnit:z,...extra}).svg;
 const output=render(.3);
 assert.match(output,/data-card-view="overview"/);
 assert.match(output,/aria-label="Коваленко Олена Іванівна"/);
 const lines=[...output.matchAll(/<text [^>]*font-size="([\d.]+)"[^>]*>(Коваленко[^<]*|Олена[^<]*|Іванівна)<\/text>/g)];
 assert.ok(lines.length>=2);
 assert.equal(lines.map(m=>m[2]).join(' '),p.entities[0].label);
 assert.ok(lines.every(m=>Number(m[1])*.3>=11));
 assert.match(render(.04),/>К[^<]*<\/text>/);
 assert.doesNotMatch(render(1),/data-card-view="overview"/);
 assert.equal(render(.04,{target:'export'}),render(1,{target:'export'}));
 assert.deepEqual(p,saved);
});
