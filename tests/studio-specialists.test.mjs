import {test} from 'node:test';
import assert from 'node:assert/strict';
import {projectPlan,bpmnGraph} from '../src/core/flow-plan.mjs';
import {validateInfoFree} from '../src/core/info-free.mjs';
import {renderVisual} from '../src/core/info-free-render.mjs';
import {detectDiagram,matchDiagramWords,insertGraph} from '../src/core/export-tools.mjs';
import {createProject} from '../src/core/project.mjs';
import {ProjectHistory} from '../src/core/history.mjs';
import {timelineGaps} from '../src/core/time-structure.mjs';
test('angled contours, curved contours and elbow links',()=>{
 const width=340,height=210,rgba=new Uint8Array(width*height*4).fill(255);
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  const d=Math.abs(x-64)/46+Math.abs(y-54)/32,r=Math.hypot((x-258)/54,(y-156)/34);
  if(Math.abs(d-1)<.05||Math.abs(r-1)<.04||y>=53&&y<=55&&x>=110&&x<=259||x>=257&&x<=259&&y>=54&&y<=122){
   const offset=(y*width+x)*4;rgba.fill(0,offset,offset+3);
  }
 }
 const g=detectDiagram(width,height,rgba);
 assert.deepEqual(g.nodes.map(n=>n.shape),['diamond','ellipse']);
 assert.equal(g.edges.length,1);
});
test('OCR sorts words, ignores outliers and flags uncertain text',()=>{
 const nodes=[{geometry:{x:0,y:0,w:200,h:100}}];
 const row=(x,c,t)=>[5,1,1,1,1,1,x,10,30,15,c,t].join('\t');
 const tsv=[row(77,60,'етап'),row(5,90,'Перший'),row(240,98,'outside')].join('\n');
 assert.deepEqual(matchDiagramWords(nodes,tsv),[{text:'Перший етап',uncertain:true}]);
});
test('nested intervals have no false gaps',()=>{
 const D=86400000;
 const rows=[[0,5*D-1],[D,2*D-1],[8*D,9*D]].map(bounds=>({bounds,event:{label:'record'}}));
 assert.deepEqual(timelineGaps(rows).map(g=>g.days),[3]);assert.equal(timelineGaps(rows,4).length,0);
});
test('plan projection uses calibration and omits hidden walls',()=>{
 const wall={kind:'planMark',mark:'wall',layerId:'a',points:[[0,0],[40,0]]};
 const s={planScale:.1,layers:[{id:'a',visible:true,opacity:1}],elements:[wall,{...wall,layerId:'b'}]};
 assert.equal(projectPlan(s)[0].points[1][0],4);
 const p=projectPlan(s,{iso:true,height:3});assert.equal(p.length,1);
 assert.equal(p[0].points[3][1],-3);
});
for(const type of ['ishikawa','sankey'])test(type+' renders escaped annotations',()=>{
 const visual={type,unit:'',fill:'#ffffff',color:'#113345',rows:[{label:'<A> → B',value:3},{label:'C → B',value:2}]};
 const e={kind:'visual',label:'Chart',geometry:{x:0,y:0,w:720,h:360},visual};
 validateInfoFree({elements:[e]});
 const svg=renderVisual(e,false,false,'test');
 assert.ok(svg.includes('&lt;A&gt;'));assert.ok(!/NaN|Infinity|<A>/.test(svg));
 if(type==='sankey'){visual.rows[0].value=-1;assert.throws(()=>validateInfoFree({elements:[e]}));}
});
test('BPMN roles, transition and undo',()=>{
 const ns='http://www.omg.org/spec/BPMN/20100524/MODEL';
 const el=(localName,props)=>({namespaceURI:ns,localName,getAttribute:key=>props[key]??null});
 const children=[el('startEvent',{id:'A'}),el('endEvent',{id:'B'}),el('sequenceFlow',{sourceRef:'A',targetRef:'B'})];
 const parse=()=>({documentElement:el('definitions',{}),querySelector:()=>null,getElementsByTagNameNS:(_,key)=>key==='process'?[{children}]:[]});
 const graph=bpmnGraph('fixture',parse),h=new ProjectHistory(createProject('FLOW','FLOW'));
 insertGraph(h,{revision:0,graph,bpmn:true});
 const [a,b,e]=h.project.sheets[1].elements;
 assert.equal(a.process.role,'start');assert.equal(b.process.role,'end');assert.equal(e.from,a.id);
 h.undo();assert.equal(h.project.sheets.length,1);
 assert.throws(()=>bpmnGraph('<!DOCTYPE invalid>',parse));
});

function plot(type,rows){
 const visual={type,rows,unit:'',fill:'#ffffff',color:'#176666'};
 const e={kind:'visual',label:'Chart',geometry:{x:0,y:0,w:1800,h:4350},visual};
 validateInfoFree({elements:[e]});
 return renderVisual(e,false,false,'demo');
}
test('full routes conserve volume and merge at the same stage',()=>{
 const svg=plot('sankey',[{label:'A -> B → X',value:6},{label:'C → B → Y',value:4}]);
 assert.match(svg,/<title>B · 10<\/title>/);
 assert.equal(svg.match(/stroke-opacity=".48"/g).length,4);
 assert.doesNotMatch(svg,/NaN|Infinity/);
 for(const label of ['A → → C','A',Array(13).fill('a').join('→')])
  assert.throws(()=>plot('sankey',[{label,value:1}]));
});
test('grouped cause branches include every reason and escape XML',()=>{
 const rows=Array.from({length:100},(_,i)=>({label:'Ризики :: <'+i+'>',value:1}));
 const svg=plot('ishikawa',rows);
 assert.equal(svg.match(/<title>Ризики<\/title>/g).length,1);
 assert.match(svg,/&lt;99&gt;/);
 assert.throws(()=>plot('ishikawa',[...rows,rows[0]]));
});
test('BPMN lane assignment and conditions survive insertion and undo',()=>{
 const ns='http://www.omg.org/spec/BPMN/20100524/MODEL';
 const el=(localName,attrs={},children=[],textContent='')=>({namespaceURI:ns,localName,children,textContent,getAttribute:key=>attrs[key]??null});
 const lane=el('lane',{id:'L',name:'Контроль'},[el('flowNodeRef',{},[],'A')]);
 const process=el('process',{},[el('laneSet',{},[lane]),el('task',{id:'A'}),el('endEvent',{id:'B'}),el('sequenceFlow',{sourceRef:'A',targetRef:'B',name:'Так'},[el('conditionExpression',{},[],'x > 3')])]);
 const parse=()=>({documentElement:el('definitions'),querySelector:()=>null,getElementsByTagNameNS:(_,key)=>key==='process'?[process]:[]});
 const graph=bpmnGraph('test',parse),h=new ProjectHistory(createProject('FLOW','FLOW'));
 insertGraph(h,{revision:0,graph,bpmn:true});
 const [l,a,b,edge]=h.project.sheets[1].elements;
 assert.equal(l.kind,'flowLane');assert.equal(l.label,a.process.assignee);
 assert.ok(a.geometry.y>l.geometry.y&&b.geometry.y>l.geometry.y+l.geometry.h);
 assert.equal(edge.label,'Так [x > 3]');
 h.undo();assert.equal(h.project.sheets.length,1);
});

import {textOps} from '../src/core/text-selection.mjs';
import {addEvent} from '../src/core/time-structure.mjs';
import {renderSheet} from '../src/core/render.mjs';
test('partial text selection preserves other fields, skips locked views',()=>{
 const layers=[{id:'a',visible:true,opacity:1},{id:'b',visible:true,opacity:1,locked:true}];
 const shape={id:'one',layerId:'a',kind:'shape',cardDisplay:{mode:'detailed',fields:['A','B']},appearance:{fontSize:12,cardText:[{part:'field:A',weight:700,size:9,ink:'#123456'}]}};
 const s={id:'s',layers,elements:[shape,{...shape,id:'two',layerId:'b'}]};
 const hits=new Map(['one','two'].map(id=>[id,new Set(['field:A'])]));
 const ops=textOps(s,['one','two'],'picked',{size:18},hits);
 assert.equal(ops.length,1);assert.equal(ops[0].record.appearance.fontSize,12);
 assert.deepEqual(ops[0].record.appearance.cardText,[{part:'field:A',weight:700,size:18,ink:'#123456'}]);
 assert.equal(shape.appearance.cardText[0].size,9);
});
test('timeline titles, printed output and grouped undo in all card views',()=>{
 for(const mode of ['scale','cards','lanes']){
  const p=createProject('T','TIME');p.sheets[0].timelineView=mode;
  const h=new ProjectHistory(p),s=p.sheets[0];
  for(const label of ['East','West'])addEvent(h,{revision:h.project.revision,sheetId:s.id,layerId:s.layers[0].id,label,date:{kind:'exact',start:'2026-01-10'}});
  const sheet=h.project.sheets[0];
  h.commit('Titles',textOps(sheet,sheet.elements.map(e=>e.id),'title',{size:19,italic:true,fontFamily:'Georgia'}));
  const svg=renderSheet(h.project,s.id,{target:'export'}).svg;
  assert.equal(svg.match(/font-size="19"/g)?.length,2);
  assert.equal(svg.match(/font-style="italic"/g)?.length,2);
  assert.doesNotMatch(svg,/data-text-part|NaN/);
  h.undo();assert.ok(h.project.sheets[0].elements.every(e=>!e.appearance));
 }
});

import {lessons,matches} from '../src/studio/guide-lessons.mjs';
import {illustration} from '../src/studio/guide-figures.mjs';
import {isStudioAsset} from '../desktop/studio-assets.cjs';
test('offline guide covers every canvas, with illustrations and searchable steps',()=>{
 for(const file of ['guide','guide-lessons','guide-figures'])assert.ok(isStudioAsset('/studio/'+file+'.mjs'));
 const ids=new Set(lessons.map(l=>l.id));
 assert.equal(ids.size,lessons.length);
 for(const id of ['LINK','GEO','TIME','STRUCTURE','FLOW','PLAN','INFO','FREE','causes'])assert.ok(ids.has(id));
 for(const l of lessons)for(const [i,[title,body]] of l.steps.entries()){
  assert.ok(title&&body&&l.result);
  assert.match(illustration(l.id,i),/<text /);
 }
 assert.deepEqual(lessons.filter(l=>matches('размер ШРИФТА',Object.values(l))).map(l=>l.id),['type']);
 assert.ok(matches('зв’язків',"Граф зв'язків"));
 assert.equal(illustration('type',1,21).split('font-size="21"').length-1,3);
});
