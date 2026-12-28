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
