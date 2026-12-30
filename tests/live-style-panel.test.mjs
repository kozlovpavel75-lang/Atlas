import test from 'node:test';
import assert from 'node:assert/strict';
import {selectionPanel} from '../src/studio/selection-panel.mjs';
import {createProject,makeEntity,entityView} from '../src/core/project.mjs';
// Minimal DOM adapter exercises the actual panel event handlers without a browser dependency.
class Element {
 constructor(tag,text=''){this.tagName=tag;this.textContent=text;this.children=[];this.dataset={};this.value='';this.disabled=false;}
 append(...children){for(const c of children){c.parentElement=this;this.children.push(c);}}
 prepend(...children){for(const c of children)c.parentElement=this;this.children.unshift(...children);}
 after(c){this.parentElement.append(c);}
 replaceChildren(...children){this.children=[];this.append(...children);}
 setAttribute(k,v){this[k]=v;}
 get options(){return this.children;}
 get validity(){return {valid:!(this.type==='number'&&(this.value===''||!Number.isFinite(Number(this.value))||Number(this.value)<Number(this.min)||Number(this.value)>Number(this.max)))};}
 querySelectorAll(selector){return this.children.flatMap(c=>[...(selector.split(',').includes(c.tagName)?[c]:[]),...c.querySelectorAll(selector)]);}
 querySelector(selector){return this.children.find(c=>'#'+c.id===selector)||this.children.map(c=>c.querySelector(selector)).find(Boolean);}
}
test('live card input preserves controls, previews each field, commits on change and restores on Escape',()=>{
 const p=createProject('P','LINK'),s=p.sheets[0],f=makeEntity('ALTIS','Судно');p.entities.push(f);
 f.cardFields=[{name:'Port',value:'Cagliari'},{name:'Route',value:'L4'}];f.confidence='confirmed';
 const e=entityView(f.id,s.layers[0].id,{x:0,y:0,w:500,h:400});s.elements.push(e);
 e.cardDisplay={mode:'detailed',summary:'Ship',fields:['Port','Route']};
 const root=new Element('div'),right=new Element('aside'),context=new Element('div'),inspector=new Element('div'),basic=new Element('div');
 root.append(right,context,inspector);inspector.append(basic);
 for(const id of ['group','collapse','fitText','label','rename','detach']){const row=new Element('div'),c=new Element('input');c.id=id;row.append(c);basic.append(row);}
 const savedDocument=globalThis.document;
 globalThis.document={getElementById:id=>basic.querySelector('#'+id)};
 try{
 const calls=[];let cancels=0;
 const api={project:()=>p,selection:()=>[e.id],shapeTypes:{round:'Картка'},label:()=>'',editShapeStyle:(e,patch,preview)=>calls.push(structuredClone({patch,preview})),cancelStylePreview:()=>cancels++,openSelected(){},neighbour(){}};
 const refresh=selectionPanel({api,el:(t,v)=>new Element(t,v),button:(v,fn)=>Object.assign(new Element('button',v),{onclick:fn}),icon:()=>new Element('icon'),right,context,inspector,contextIcon:new Element('i'),contextMeta:new Element('div'),contextAction:new Element('button')});
 refresh(e,s,true);
 const props=root.children.at(-1),panel=props.children.find(c=>c.tagName==='details');
 const control=name=>panel.children.find(c=>c.tagName==='label'&&c.children[0].textContent===name).children[1];
 const part=control('Частина картки'),size=control('Розмір тексту'),width=control('Ширина'),ink=control('Колір тексту');
 assert.ok(part.options.some(o=>o.value==='field:Port'));
 part.value='field:Port';panel.onchange({target:part});
 size.value='28';panel.oninput({target:size});assert.equal(calls.at(-1).preview,true);
 assert.equal(calls.at(-1).patch.cardText[0].size,28);
 assert.equal(control('Розмір тексту'),size);
 panel.onchange({target:size});assert.equal(calls.at(-1).preview,false);
 part.value='field:Route';panel.onchange({target:part});
 size.value='19';panel.oninput({target:size});
 assert.equal(calls.at(-1).patch.cardText.length,2);
 panel.onkeydown({key:'Escape',preventDefault(){},stopPropagation(){}});
 assert.equal(cancels,1);assert.equal(part.value,'field:Port');assert.equal(size.value,'28');
 width.value='';panel.oninput({target:width});assert.equal(cancels,2);
 width.value='550';panel.onchange({target:width});assert.equal(calls.at(-1).patch.w,550);
 part.value='title';panel.onchange({target:part});ink.value='#452176';panel.oninput({target:ink});
 assert.equal(calls.at(-1).patch.ink,'#452176');
 assert.equal(calls.at(-1).patch.cardText.length,1);
 } finally{globalThis.document=savedDocument;}
});
