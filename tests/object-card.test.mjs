import test from 'node:test';
import assert from 'node:assert/strict';
import {createProject,validateProject} from '../src/core/project.mjs';
import {ProjectHistory} from '../src/core/history.mjs';
import {executeCommand} from '../src/core/commands.mjs';
import {SHAPE_NAMES,perimeter,shapeContains} from '../src/core/canvas.mjs';
import {saveObjectCard,objectCard,compactCardLayout,fitCompactTitle,cardDisplayForShape} from '../src/core/object-card.mjs';
import {renderSheet} from '../src/core/render.mjs';
import {encodeProject,decodeProject} from '../src/core/container.mjs';
function setup(module='LINK'){const h=new ProjectHistory(createProject('Test',module));const s=h.project.sheets[0];return {h,s,add:(shape='round')=>executeCommand(h,{type:'shape',revision:h.project.revision,sheetId:s.id,layerId:s.layers[0].id,shape,label:'Name',newEntity:module==='LINK',geometry:{x:20,y:20,w:200,h:100}}).createdId};}
test('small rounded shapes do not hit unrelated canvas coordinates',()=>{assert.equal(shapeContains({x:0,y:0,w:20,h:15},'round',{x:1000,y:1000}),false);});
test('all new shapes are accepted and rendered with finite boundary anchors',()=>{const {h,s,add}=setup();for(const shape of Object.keys(SHAPE_NAMES)){add(shape);const p=perimeter({x:0,y:0,w:200,h:100},shape,{x:180,y:90});assert.ok(Number.isFinite(p.x)&&Number.isFinite(p.y));}assert.ok(renderSheet(h.project,s.id,{target:'export'}).svg.includes('<polygon'));});
test('card fields live with the shared entity, local cards remain local and undo is atomic',()=>{for(const module of ['LINK','FLOW']){const {h,s,add}=setup(module);const id=add(),card={category:'Person',description:'Private note',tags:['test'],confidence:'confirmed',fields:[{name:'Role',value:'Example'}]};saveObjectCard(h,{revision:h.project.revision,sheetId:s.id,id,label:'Changed',shape:'hexagon',card});const e=h.project.sheets[0].elements[0];assert.deepEqual(objectCard(h.project,e),card);assert.equal(e.shape,'hexagon');assert.ok(!renderSheet(h.project,s.id,{target:'export'}).svg.includes('Private note'));validateProject(h.project);assert.ok(h.undo());assert.equal(h.project.sheets[0].elements[0].shape,'round');}});
test('block photo is clipped into SVG and invalid image data is rejected',()=>{const {h,s,add}=setup();const id=add(),card={category:'',description:'',tags:[],confidence:'unverified',fields:[]};const photo={data:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jM1sAAAAASUVORK5CYII=',fit:'cover',layout:'avatar'};const input={revision:h.project.revision,sheetId:s.id,id,label:'Name',shape:'round',card};assert.throws(()=>saveObjectCard(h,{...input,photo:{...photo,data:'https://invalid.test/photo'}}));saveObjectCard(h,{...input,photo});const svg=renderSheet(h.project,s.id,{target:'export'}).svg;assert.match(svg,/<image/);assert.match(svg,/clip-path/);});
test('only explicitly chosen card fields appear in exported detailed card',()=>{const {h,s,add}=setup();const id=add(),card={category:'Person',description:'Private note',tags:[],confidence:'confirmed',fields:[{name:'Role',value:'Analyst'},{name:'Private',value:'SECRET'}]};saveObjectCard(h,{revision:h.project.revision,sheetId:s.id,id,label:'Name',shape:'round',card,display:{mode:'detailed',summary:'',fields:['Role']}});const svg=renderSheet(h.project,s.id,{target:'export'}).svg;assert.match(svg,/Role: Analyst/);assert.doesNotMatch(svg,/SECRET|Private note/);});



const photoFixture={data:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jM1sAAAAASUVORK5CYII=',fit:'cover',layout:'background'};
const cardFixture={category:'Unique category',description:'Private notes',tags:['Secret tag'],confidence:'confirmed',fields:[{name:'Role',value:'Analyst'}]};
test('minimal photo modes render only the portrait and name, in both editor and export',()=>{
 const {h,s,add}=setup(),id=add(),input={sheetId:s.id,id,label:'Іван Петренко',shape:'round',card:cardFixture,photo:photoFixture};
 for(const minimalShape of ['circle','square']){
  saveObjectCard(h,{...input,revision:h.project.revision,display:{mode:'minimal',minimalShape,summary:'Hidden summary',fields:['Role'],layout:'banner'}});
  for(const target of ['screen','export']){
   const {svg,warnings}=renderSheet(h.project,s.id,{target});
   assert.match(svg,/data-card-view="minimal"/);assert.match(svg,/Іван Петренко/);
   assert.match(svg,/<image[^>]+preserveAspectRatio="xMidYMid slice"[^>]+clip-path=/);
   assert.doesNotMatch(svg,/Unique category|Private notes|Secret tag|Hidden summary|Analyst|Підтверджено/);
   assert.match(svg,new RegExp('<clipPath id="[^"]+-minimal-photo"><'+(minimalShape==='circle'?'ellipse':'rect')));
   assert.deepEqual(warnings,[]);
   const text=svg.match(/<text[^>]+y="([\d.]+)"[^>]*>Іван Петренко<\/text>/),im=svg.match(/<image[^>]+y="([\d.]+)"[^>]+height="([\d.]+)"/);
   assert.ok(text&&im&&Number(text[1])>Number(im[1])+Number(im[2]),'name is below portrait');
  }
 }
});
test('switching modes preserves photo, hidden settings, geometry, undo and native container roundtrip',async()=>{
 const {h,s,add}=setup(),id=add(),input={sheetId:s.id,id,label:'Name',shape:'round',card:cardFixture,photo:photoFixture};
 const display={mode:'detailed',minimalShape:'square',summary:'Summary',fields:['Role'],layout:'banner'};
 saveObjectCard(h,{...input,revision:h.project.revision,display});const geometry={...h.project.sheets[0].elements[0].geometry};
 for(const mode of ['minimal','compact','detailed']){
  saveObjectCard(h,{...input,revision:h.project.revision,display:{...display,mode}});
  const e=h.project.sheets[0].elements[0];assert.deepEqual(e.geometry,geometry);assert.deepEqual(e.photo,photoFixture);assert.deepEqual(e.cardDisplay,{...display,mode});
  const loaded=(await decodeProject(await encodeProject(h.project))).project;assert.deepEqual(loaded,h.project);
 }
 assert.ok(h.undo());assert.equal(h.project.sheets[0].elements[0].cardDisplay.mode,'compact');
 assert.ok(h.undo());assert.equal(h.project.sheets[0].elements[0].cardDisplay.mode,'minimal');
 assert.ok(h.redo());assert.equal(h.project.sheets[0].elements[0].cardDisplay.mode,'compact');
});
test('minimal without photo has a visible placeholder, and invalid crop or non-card shape is rejected',()=>{
 const {h,s,add}=setup(),id=add(),input={sheetId:s.id,id,revision:h.project.revision,label:'Name',shape:'round',card:cardFixture,display:{mode:'minimal',summary:''}};
 assert.throws(()=>saveObjectCard(h,{...input,display:{...input.display,minimalShape:'triangle'}}),/Invalid card display/);
 assert.throws(()=>saveObjectCard(h,{...input,shape:'diamond'}),/прямокутної/);
 saveObjectCard(h,input);const {svg}=renderSheet(h.project,s.id,{target:'export'});assert.match(svg,/<circle cx="32" cy="23"/);assert.doesNotMatch(svg,/<image/);
 assert.equal(cardDisplayForShape({...input.display,minimalShape:'square'},'diamond').mode,'compact');
});
test('normal portrait text and fit command share layout and never overlap the photo',()=>{
 const {h,s,add}=setup(),id=add(),title='Довге ім’я особи з кількома словами та додатковою назвою',photo={...photoFixture,layout:'avatar'};
 saveObjectCard(h,{revision:h.project.revision,sheetId:s.id,id,label:title,shape:'diamond',card:cardFixture,photo});
 const p=structuredClone(h.project),e=p.sheets[0].elements[0],before={...e.geometry},measure=t=>Array.from(t).length*7.5;
 e.geometry=fitCompactTitle(e,title,measure);const a=compactCardLayout(e);
 assert.ok(e.geometry.w>=before.w&&e.geometry.h>=before.h);assert.ok(a.shift>=a.size);
 assert.ok(a.left+a.shift+a.width<=e.geometry.x+e.geometry.w);
 assert.ok(!renderSheet(p,s.id,{target:'export',measure}).warnings.includes('Text overflow: '+id));
});
test('duplicate field names are rejected on edit and ambiguous legacy selections are not exported',()=>{
 const {h,s,add}=setup(),id=add(),input={sheetId:s.id,id,revision:h.project.revision,label:'Name',shape:'round',card:cardFixture,display:{mode:'detailed',summary:'',fields:['Role']}};
 assert.throws(()=>saveObjectCard(h,{...input,card:{...cardFixture,fields:[...cardFixture.fields,{name:'Role',value:'PRIVATE VALUE'}]}}),/унікальними/);
 saveObjectCard(h,input);const p=structuredClone(h.project);p.entities[0].cardFields.push({name:'Role',value:'PRIVATE VALUE'});
 const r=renderSheet(p,s.id,{target:'export'});assert.doesNotMatch(r.svg,/PRIVATE VALUE|Analyst/);assert.ok(r.warnings.includes('Card ambiguous field omitted: '+id));
});
