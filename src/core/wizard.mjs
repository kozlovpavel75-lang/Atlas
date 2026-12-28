import {layoutObstacles,routedEndpoints} from './graph-layout.mjs';
import {uuid} from './ids.mjs';
import {createProject,MODULES,validateProject} from './project.mjs';
import {builtinStyles} from './presentation.mjs';
import {contrastColor} from './color-contrast.mjs';
import {groupBounds} from './groups.mjs';
import {extraBox} from './flow-plan-render.mjs';
const fail=m=>{throw Error(m);};
const catalog=[['LINK','Граф зв’язків',['Об’єкти','Зв’язки']],['GEO','Карта / маршрут',['Підкладка','Об’єкти','Маршрути']],['TIME','Хронологія',['Події','Контекст']],['STRUCTURE','Ієрархія',['Структура','Примітки']],['FLOW','Процес',['Блоки','Примітки']],['PLAN','План приміщення',['Контури','Розміри','Примітки']],['INFO','Інфографіка',['Композиція','Дані']],['FREE','Вільна композиція',['Основний шар','Примітки']]];
export const templates=()=>catalog.map(([module,name])=>({module,name}));
export function recommendModules(answers){if(!Array.isArray(answers)||answers.some(x=>!MODULES.includes(x)))fail('Invalid answers');const choices=[...new Set(answers)];return choices.length?{module:choices.length===1?choices[0]:'FREE',alternatives:choices,combined:choices.length>1}:{module:'FREE',alternatives:[],combined:false};}
// Starter sheets contain only explicitly marked decorative placeholders, never facts.
export function makeStarter({module,name,styleId='analytical',blank=false}){
 const item=catalog.find(c=>c[0]===module),preset=builtinStyles().find(s=>s.id===styleId);if(!item||!preset||typeof name!=='string'||!name.trim()||name.length>200||typeof blank!=='boolean')fail('Invalid starter options');
 const p=createProject('Preview',module),s=p.sheets[0];s.name=name.trim();if(blank)return s;
 s.layers=item[2].map(name=>({id:uuid(),name,visible:true,locked:false,opacity:1}));const layerId=s.layers[0].id;
 const shape=(label,x,y,w=200,h=82,shape='round')=>{const e={id:uuid(),kind:'shape',layerId,label,shape,geometry:{x,y,w,h},style:{...preset.style,...(shape==='text'?{ink:contrastColor(preset.style.ink,'#ffffff')}: {})},appearance:structuredClone(preset.appearance),resourceIds:[]};s.elements.push(e);return e.id;};
 const edge=(from,to)=>s.elements.push({id:uuid(),kind:'connector',layerId:s.layers[module==='LINK'?1:0].id,from,to,label:'',resourceIds:[],style:{stroke:contrastColor(preset.style.stroke,'#ffffff',3,['#54788e','#315b71']),opacity:1}});
 if(module==='LINK'||module==='STRUCTURE'){const a=shape('Заповніть: '+(module==='LINK'?'центр':'керівник'),320,60),b=shape('Заповніть: об’єкт 1',100,240),c=shape('Заповніть: об’єкт 2',540,240);edge(a,b);edge(a,c);}
 if(module==='FLOW'){const a=shape('Початок',300,60,180,70,'ellipse'),b=shape('Заповніть: дія',300,190),c=shape('Рішення?',300,330,200,100,'diamond'),d=shape('Варіант A',50,510),e=shape('Варіант B',550,510);edge(a,b);edge(b,c);edge(c,d);edge(c,e);}
 if(module==='PLAN'){s.elements.push({id:uuid(),kind:'planMark',layerId,mark:'room',label:'Приклад контуру · без масштабу',points:[[100,100],[500,100],[500,400],[100,400]],resourceIds:[]});}
 if(module==='INFO'||module==='FREE'){s.page={w:1200,h:900};shape('Заповніть: заголовок',60,50,1080,100,'text');shape('Заповніть: основний зміст',60,210,650,560);shape('Заповніть: деталі',760,210,380,560);}
 // GEO and TIME have prepared layers but no invented locations or dates.
 validateProject({...p,sheets:[s]});return s;
}
export function insertStarter(h,{revision,options}){if(h.project.revision!==revision)fail('Stale revision');const s=makeStarter(options);h.commit('Starter sheet',[{action:'insert',collection:'sheets',record:s}]);return s.id;}
const valid=g=>g&&[g.x,g.y,g.w,g.h].every(Number.isFinite)&&g.w>0&&g.h>0;
const overlaps=(a,b)=>a.x<b.x+b.w+24&&a.x+a.w+24>b.x&&a.y<b.y+b.h+24&&a.y+a.h+24>b.y;
export function previewLayout(p,sheetId,{mode='grid',ids}={}){
 const s=p.sheets.find(s=>s.id===sheetId);if(!s||!['LINK','STRUCTURE','FLOW','INFO','FREE'].includes(s.module))fail('Layout unavailable for this module');if(!['grid','horizontal','vertical','hierarchy'].includes(mode))fail('Unknown layout');const layers=new Map(s.layers.map(l=>[l.id,l])),visible=e=>layers.get(e.layerId)?.visible&&layers.get(e.layerId).opacity>0&&e.style?.opacity!==0;
 const all=s.elements.filter(e=>visible(e)&&['shape','visual'].includes(e.kind)&&valid(e.geometry));if(all.length>10000)fail('Layout limited to 10000 elements');const by=new Map(all.map(e=>[e.id,e]));if(ids!==undefined&&(!Array.isArray(ids)||new Set(ids).size!==ids.length||ids.some(id=>!by.has(id))))fail('Select shapes or visual components only');const chosen=ids===undefined?new Set(by.keys()):new Set(ids);
 const anchors=routedEndpoints(s);const moving=all.filter(e=>chosen.has(e.id)&&!anchors.has(e.id)&&!e.layoutPinned&&!e.pinned&&!e.parentGroupId&&!layers.get(e.layerId).locked),moveIds=new Set(moving.map(e=>e.id));const fixed=all.filter(e=>!moveIds.has(e.id)).map(e=>e.geometry);for(const e of s.elements.filter(visible)){const b=e.kind==='group'?groupBounds(s,e.id,24):extraBox(e);if(valid(b)&&e.kind!=='flowLane')fixed.push(b);}
 if(!moving.length)return {ops:[],warnings:['No editable objects']};const w=Math.max(...moving.map(e=>e.geometry.w))+60,h=Math.max(...moving.map(e=>e.geometry.h))+60;let bands=[moving],warnings=[];
 if(mode==='hierarchy'){const inDegree=new Map(moving.map(e=>[e.id,0])),out=new Map(moving.map(e=>[e.id,[]])),level=new Map(moving.map(e=>[e.id,0]));for(const e of s.elements.filter(e=>e.kind==='connector'&&visible(e)&&moveIds.has(e.from)&&moveIds.has(e.to))){out.get(e.from).push(e.to);inDegree.set(e.to,inDegree.get(e.to)+1);}const q=moving.filter(e=>!inDegree.get(e.id)).map(e=>e.id);for(let i=0;i<q.length;i++)for(const n of out.get(q[i])){level.set(n,Math.max(level.get(n),level.get(q[i])+1));inDegree.set(n,inDegree.get(n)-1);if(!inDegree.get(n))q.push(n);}if(q.length!==moving.length){warnings.push('Cycle: grid fallback');mode='grid';}else{const rows=new Map();for(const e of moving){const d=level.get(e.id);if(!rows.has(d))rows.set(d,[]);rows.get(d).push(e);}bands=[...rows].sort(([a],[b])=>a-b).map(([,r])=>r);}}
 const ops=[],index=layoutObstacles(fixed,w,h,overlaps);let y=40;for(const band of bands){const cols=mode==='vertical'?1:mode==='horizontal'||mode==='hierarchy'?band.length:Math.ceil(Math.sqrt(band.length));let bottom=y;for(const [i,e] of band.entries()){const g={...e.geometry,x:40+i%cols*w,y:y+Math.floor(i/cols)*h};let tries=0;while(index.intersects(g)){g.y+=h;if(++tries>600)fail('Unable to place without overlap');}if(Math.abs(g.x)>1e7||Math.abs(g.y)>1e7||s.page&&(g.x+g.w>s.page.w||g.y+g.h>s.page.h))fail('Layout exceeds page or canvas; use a larger page or fewer elements');index.add(g);bottom=Math.max(bottom,g.y+g.h);ops.push({action:'replace',collection:'elements',sheetId,id:e.id,record:{...e,geometry:g}});}y=bottom+60;}
 return {ops,warnings};
}
export function applyLayout(h,{revision,sheetId,mode,ids}){if(h.project.revision!==revision)fail('Stale revision');const r=previewLayout(h.project,sheetId,{mode,ids});if(r.ops.length)h.commit('Automatic layout',r.ops);return r;}

