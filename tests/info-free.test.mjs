import test from 'node:test';
import assert from 'node:assert/strict';
import {createProject} from '../src/core/project.mjs';
import {ProjectHistory} from '../src/core/history.mjs';
import {putVisual,setPage,kpiValue} from '../src/core/info-free.mjs';
import {renderSheet} from '../src/core/render.mjs';
const setup=(m='INFO')=>{const h=new ProjectHistory(createProject('P',m)),s=h.project.sheets[0];return {h,s,req:()=>({revision:h.project.revision,sheetId:s.id,layerId:s.layers[0].id})};};
const v={type:'bar',unit:'count',color:'#28758a',fill:'#dbe9ef',rows:[{label:'<A>',value:10},{label:'B',value:20}]};
const g={x:20,y:20,w:400,h:240};
test('editable charts render without markup injection, preserve data and undo',()=>{const {h,s,req}=setup();const id=putVisual(h,{...req(),label:'Chart',geometry:g,visual:v});for(const type of ['bar','line','pie','donut','table']){putVisual(h,{...req(),id,label:'Chart',geometry:g,visual:{...v,type}});const r=renderSheet(h.project,s.id);assert.match(r.svg,/&lt;A&gt;/);assert.doesNotMatch(r.svg,/<A>/);}h.undo();assert.equal(h.project.sheets[0].elements[0].visual.type,'donut');});
test('KPI sum mean and explicit denominator',()=>{assert.equal(kpiValue({...v,aggregate:'sum'}),30);assert.equal(kpiValue({...v,aggregate:'mean'}),15);assert.equal(kpiValue({...v,aggregate:'percent',denominator:60}),50);const {h,req}=setup();assert.throws(()=>putVisual(h,{...req(),label:'KPI',geometry:g,visual:{...v,type:'kpi',aggregate:'percent',denominator:0}}));assert.equal(h.project.revision,0);});
test('free paths support cubic curves and reject invalid points',()=>{const {h,s,req}=setup('FREE');putVisual(h,{...req(),label:'Curve',geometry:g,visual:{type:'bezier',unit:'',color:v.color,fill:v.fill,points:[[0,0],[0,.8],[1,.2],[1,1]]}});assert.match(renderSheet(h.project,s.id).svg,/ C 0 192 400 48 400 240/);assert.throws(()=>putVisual(h,{...req(),label:'Bad',geometry:g,visual:{type:'polyline',unit:'',color:v.color,fill:v.fill,points:[[0,0],[2,1]]}}));});
test('page export bounds and overflow warning',()=>{const {h,s,req}=setup();setPage(h,{...req(),page:{w:794,h:1123}});putVisual(h,{...req(),label:'Outside',geometry:{...g,x:900},visual:v});const r=renderSheet(h.project,s.id,{target:'export'});assert.match(r.svg,/viewBox="0 0 794 1123"/);assert.ok(r.warnings.some(w=>w.includes('outside page')));assert.doesNotMatch(r.svg,/data-element/);});
test('pie negative values rejected atomically',()=>{const {h,req}=setup();assert.throws(()=>putVisual(h,{...req(),label:'Bad',geometry:g,visual:{...v,type:'pie',rows:[{label:'x',value:-1}]}}),/Pie/);assert.equal(h.project.revision,0);});

import {renderVisual} from '../src/core/info-free-render.mjs';
test('Studio chart renderer handles zero and signed values with finite geometry and clean export',()=>{for(const values of [[0,0],[-9,-2],[-4,8],[1,9]]){const e={id:'studio-chart',label:'Chart',geometry:{x:0,y:0,w:400,h:260},visual:{type:'bar',color:'#246b87',fill:'#e8eff3',unit:'',rows:values.map((value,i)=>({label:'Row '+i,value}))}};const svg=renderVisual(e,false,false,'astudio');assert.doesNotMatch(svg,/NaN|Infinity|data-element/);assert.match(svg,/stroke="#e1e8ed"/);assert.match(svg,/rx="10"/);}});
