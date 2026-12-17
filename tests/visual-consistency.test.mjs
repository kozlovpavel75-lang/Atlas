import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {contrastRatio,contrastColor,contrastOutline,textContour} from '../src/core/color-contrast.mjs';
import {builtinStyles,SLIDE_THEMES} from '../src/core/presentation.mjs';
import {createProject,MODULES} from '../src/core/project.mjs';
import {makeStarter} from '../src/core/wizard.mjs';
import {renderSheet} from '../src/core/render.mjs';
import {ProjectHistory} from '../src/core/history.mjs';
import {UI_THEMES,readTheme,writeTheme} from '../src/studio/ui-theme.mjs';
const photo={data:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jM1sAAAAASUVORK5CYII=',fit:'contain',layout:'avatar'};

test('contrast calculation chooses readable alternatives and preserves valid colors',()=>{
 assert.equal(contrastRatio('#000000','#ffffff'),21);
 assert.equal(contrastRatio('#123456','#123456'),1);
 assert.equal(contrastOutline('#ffffff'),'#000000');
 assert.equal(contrastOutline('#000000'),'#ffffff');
 assert.equal(contrastColor('#123456','#ffffff'),'#123456');
 assert.ok(contrastRatio(contrastColor('#ededed','#ffffff'),'#ffffff')>=4.5);
 assert.throws(()=>contrastRatio('transparent','#ffffff'));
});
test('all 88 module/preset combinations produce readable starter text and connectors',()=>{
 for(const preset of builtinStyles())for(const module of MODULES){
  const p=createProject('Test',module),s=makeStarter({module,name:'Template',styleId:preset.id});p.sheets=[s];
  for(const e of s.elements){
   if(e.kind==='shape')assert.ok(contrastRatio(e.style.ink,e.shape==='text'?'#ffffff':e.style.fill)>=4.5,preset.id+' '+module+' '+e.shape);
   if(e.kind==='connector')assert.ok(contrastRatio(e.style.stroke,'#ffffff')>=3,preset.id+' '+module);
  }
  for(const target of ['screen','export'])assert.match(renderSheet(p,s.id,{target}).svg,/<svg/);
  assert.equal(p.entities.length+p.events.length+p.relations.length,0);
 }
});
test('slide titles and secondary captions have sufficient contrast on every slide theme',()=>{
 for(const [name,t] of Object.entries(SLIDE_THEMES)){
  assert.ok(contrastRatio(t.ink,t.paper)>=4.5,name+' title');
  assert.ok(contrastRatio(t.muted,t.paper)>=4.5,name+' caption');
 }
});
test('transparent text keeps chosen ink but has contrast contour on low-contrast paper or gradients',()=>{
 const p=createProject('Text','FREE'),s=p.sheets[0];s.elements.push({id:'text',kind:'shape',shape:'text',label:'Test label',layerId:s.layers[0].id,geometry:{x:0,y:0,w:300,h:100},style:{fill:'#ffffff',stroke:'#cccccc',ink:'#ffffff',opacity:1},resourceIds:[]});
 for(const target of ['screen','export']){
  const svg=renderSheet(p,s.id,{target}).svg;assert.match(svg,/<text[^>]+fill="#ffffff"[^>]+stroke="#000000"[^>]*>Test label<\/text>/);
 }
 s.backgrounds={screen:{kind:'solid',color:'#142c42'},export:{kind:'gradient',color:'#111111',gradient:{from:'#111111',to:'#ffffff',angle:0}}};
 assert.deepEqual(textContour('#ffffff',s.backgrounds,'screen',14),{});
 assert.equal(textContour('#ffffff',s.backgrounds,'export',14).stroke,'#000000');
 assert.doesNotMatch(renderSheet(p,s.id,{target:'screen'}).svg,/<text[^>]+stroke="#000000"/);
 assert.match(renderSheet(p,s.id,{target:'export'}).svg,/<text[^>]+stroke="#000000"/);
});
test('minimal portrait stays round or square on a large graph, returns actual photo at usable magnification and exports full detail',()=>{
 const p=createProject('Large','LINK'),s=p.sheets[0],layerId=s.layers[0].id;
 for(let i=0;i<85;i++)s.elements.push({id:'n'+i,kind:'shape',shape:'round',layerId,label:'Node '+i,geometry:{x:i%10*160,y:Math.floor(i/10)*140,w:120,h:112},resourceIds:[]});
 for(const [i,minimalShape] of [[0,'circle'],[1,'square']]){
  Object.assign(s.elements[i],{label:'Person '+i,photo,cardDisplay:{mode:'minimal',minimalShape,summary:'Not on canvas',fields:[]}});
 }
 const h=new ProjectHistory(p),screen=(pixelsPerUnit,selection=[])=>renderSheet(h.project,s.id,{pixelsPerUnit,selection}).svg;
 const actual=screen(1);assert.match(actual,/<clipPath id="[^"]+-minimal-photo"><ellipse/);assert.match(actual,/<clipPath id="[^"]+-minimal-photo"><rect/);
 assert.equal((actual.match(/data-card-view="minimal"/g)||[]).length,2);
 assert.equal((actual.match(/<image /g)||[]).length,2);assert.doesNotMatch(actual,/Not on canvas/);
 const distant=screen(.2);assert.equal((distant.match(/data-card-view="minimal"/g)||[]).length,2);assert.doesNotMatch(distant,/<image /);
 assert.match(screen(.2,['n0']),/<image /);
 assert.equal((renderSheet(h.project,s.id,{target:'export',pixelsPerUnit:.2}).svg.match(/<image /g)||[]).length,2);
});
test('all five UI themes persist locally and corrupt/unavailable storage falls back safely',()=>{
 const values=new Map(),storage=()=>({getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v)});
 assert.equal(readTheme(storage),'brass');
 for(const [id] of UI_THEMES){assert.equal(writeTheme(id,storage),id);assert.equal(readTheme(storage),id);}
 assert.equal(writeTheme('unknown',storage),'brass');values.set('atlas.uiTheme','invalid');assert.equal(readTheme(storage),'brass');
 const blocked=()=>{throw Error('storage not allowed');};assert.equal(readTheme(blocked),'brass');assert.equal(writeTheme('light',blocked),'light');
});
test('UI CSS text and status palette maintains contrast in all theme surfaces',()=>{
 const css=readFileSync(new URL('../src/studio/workspace.mjs',import.meta.url),'utf8');
 for(const [id] of UI_THEMES){
  const vars={};
  for(const m of css.matchAll(/(?:^|\n)(body(?:\[data-ui-theme=[a-z]+\]|:not\(\[data-ui-theme\]\))?(?:,body\[data-ui-theme=[a-z]+\])?)\s*\{([^}]+)\}/g)){
   if(m[1]!=='body'&&!m[1].includes('[data-ui-theme='+id+']'))continue;
   for(const [,name,value] of m[2].matchAll(/--([a-z-]+):\s*(#[a-f\d]{6}|#[a-f\d]{3})(?![a-f\d])/gi))vars[name]=value.length===4?'#'+Array.from(value.slice(1),c=>c+c).join(''):value;
  }
  for(const surface of ['chrome','base','panel','surface','control'])for(const fg of ['fg','muted','danger','warning','success']){
   const ratio=contrastRatio(vars[fg],vars[surface]);assert.ok(ratio>=4.5,id+' '+surface+' '+fg+' '+ratio);
  }
  for(const bg of ['accent','accent-light'])assert.ok(contrastRatio(vars['on-accent'],vars[bg])>=4.5,id+' '+bg);
 }
});
