import test from 'node:test';
import assert from 'node:assert/strict';
import {createProject,makeEntity,entityView} from '../src/core/project.mjs';
import {ProjectHistory} from '../src/core/history.mjs';
import {dateBounds,addEvent,timeline,temporalOverlaps,structureRelation,directLevels,layoutStructure} from '../src/core/time-structure.mjs';
test('date precision, UTC offsets and unknown dates',()=>{assert.equal(dateBounds({kind:'unknown'}),null);assert.equal(dateBounds({kind:'exact',start:'2024-02'})[1],Date.UTC(2024,2,1)-1);assert.equal(dateBounds({kind:'exact',start:'2024-02-01T03:00+03:00'})[0],Date.UTC(2024,1,1));assert.throws(()=>dateBounds({kind:'exact',start:'2024-02-30'}));assert.throws(()=>dateBounds({kind:'exact',start:'2024-01-01T12:00'}));assert.throws(()=>dateBounds({kind:'approximate',start:'2025',end:'2024'}));});
test('events, unknown dates, time filters, overlap and undo',()=>{const h=new ProjectHistory(createProject('T','TIME')),s=h.project.sheets[0],add=(label,date)=>addEvent(h,{revision:h.project.revision,sheetId:s.id,layerId:s.layers[0].id,label,date});add('A',{kind:'exact',start:'2024-02'});add('B',{kind:'interval',start:'2024-02-15',end:'2024-03-01'});add('C',{kind:'unknown'});const r=timeline(h.project,h.project.sheets[0]);assert.equal(r.at(-1).bounds,null);assert.equal(temporalOverlaps(r).pairs.length,1);assert.equal(timeline(h.project,h.project.sheets[0],{from:'2024-02',to:'2024-02'}).length,2);h.undo();assert.equal(h.project.events.length,2);});
test('hierarchy creates facts atomically and rejects cycles',()=>{const p=createProject('S','STRUCTURE'),s=p.sheets[0];p.entities=['A','B','C'].map(makeEntity);s.elements=p.entities.map((e,i)=>entityView(e.id,s.layers[0].id,{x:i*10,y:0,w:100,h:80}));const h=new ProjectHistory(p),[a,b,c]=s.elements,rel=(from,to)=>structureRelation(h,{revision:h.project.revision,sheetId:s.id,layerId:s.layers[0].id,from:from.id,to:to.id,type:'direct'});rel(a,b);rel(b,c);assert.throws(()=>rel(c,a),/cycle/);const d=directLevels(h.project.relations);assert.equal(d.levels.get(c.fact.id),2);layoutStructure(h,{revision:2,sheetId:s.id});assert.equal(h.project.sheets[0].elements[2].geometry.y,420);h.undo();assert.equal(h.project.sheets[0].elements[2].geometry.y,0);});
import {knownOwnership} from '../src/core/time-structure.mjs';
import {renderSheet} from '../src/core/render.mjs';
test('ownership path products are explicitly partial and cycles rejected',()=>{const p=createProject('P','STRUCTURE');p.entities=['A','B','C'].map(label=>({...makeEntity(label),id:label}));const r=(from,to,weight)=>({from,to,weight,type:'structure:ownership',weightUnit:'%',validFrom:'2020-01-01',confidence:'confirmed'});p.relations=[r('A','B',50),r('B','C',40)];assert.equal(knownOwnership(p,'A','C','2026-01-01').knownPercent,20);assert.equal(knownOwnership(p,'A','C','2026-01-01').status,'partial');p.relations.push(r('C','A',10));assert.equal(knownOwnership(p,'A','C','2026-01-01').status,'insufficient');});
test('timeline renders unknown and uncertain dates without editor identifiers on export',()=>{const h=new ProjectHistory(createProject('T','TIME')),s=h.project.sheets[0];addEvent(h,{revision:0,sheetId:s.id,layerId:s.layers[0].id,label:'<A>',date:{kind:'approximate',start:'2024',end:'2025'}});addEvent(h,{revision:1,sheetId:s.id,layerId:s.layers[0].id,label:'B',date:{kind:'unknown'}});const r=renderSheet(h.project,s.id,{target:'export'});assert.match(r.svg,/&lt;A&gt;/);assert.match(r.svg,/Дата невідома/);assert.match(r.svg,/приблизно/);assert.doesNotMatch(r.svg,/data-element/);});

import {updateEvent,setTimelineView} from '../src/core/time-structure.mjs';
test('event edits persist details and toggle timeline view with undo',()=>{const h=new ProjectHistory(createProject('T','TIME')),s=h.project.sheets[0],id=addEvent(h,{revision:0,sheetId:s.id,layerId:s.layers[0].id,label:'A',date:{kind:'exact',start:'2024-01-01'},category:'Report',color:'#123456'});updateEvent(h,{revision:1,sheetId:s.id,id,label:'B',date:{kind:'unknown'},description:'Private',category:'Meeting',color:'#123456'});assert.equal(h.project.events[0].label,'B');assert.doesNotMatch(renderSheet(h.project,s.id,{target:'export'}).svg,/Private/);setTimelineView(h,{revision:2,sheetId:s.id,mode:'scale'});assert.equal(h.project.sheets[0].timelineView,'scale');h.undo();assert.equal(h.project.sheets[0].timelineView,undefined);h.undo();assert.equal(h.project.events[0].label,'A');});

test('timeline keeps insertion order for events at the same time',()=>{const h=new ProjectHistory(createProject('T','TIME')),s=h.project.sheets[0];for(const label of ['One','Two','Three'])addEvent(h,{revision:h.project.revision,sheetId:s.id,layerId:s.layers[0].id,label,date:{kind:'exact',start:'2026-12-16'}});assert.deepEqual(timeline(h.project,h.project.sheets[0]).map(r=>r.event.label),['One','Two','Three']);});

test('horizontal thematic lanes render categories, date anchors and clean export',()=>{const h=new ProjectHistory(createProject('T','TIME')),s=h.project.sheets[0];for(const [label,category] of [['One','Logistics'],['Two','Finance'],['Three','Logistics']])addEvent(h,{revision:h.project.revision,sheetId:s.id,layerId:s.layers[0].id,label,category,date:{kind:'exact',start:'2026-12-16'}});setTimelineView(h,{revision:h.project.revision,sheetId:s.id,mode:'lanes'});const r=renderSheet(h.project,s.id,{target:'export'});assert.match(r.svg,/Тематичні смуги/);assert.match(r.svg,/Logistics/);assert.match(r.svg,/Finance/);assert.doesNotMatch(r.svg,/NaN|Infinity|data-element/);assert.ok(r.bounds.w===1440);});

test('event presentation fields and explicit links survive history and export',()=>{const h=new ProjectHistory(createProject('T','TIME')),s=h.project.sheets[0],req=()=>({revision:h.project.revision,sheetId:s.id,layerId:s.layers[0].id});const a=addEvent(h,{...req(),label:'A',date:{kind:'exact',start:'2026-01-01'},confidence:'confirmed'});const b=addEvent(h,{...req(),label:'B',date:{kind:'exact',start:'2026-02-01'},relatedEventIds:[h.project.events[0].id]});setTimelineView(h,{...req(),mode:'lanes'});const svg=renderSheet(h.project,s.id,{target:'export'}).svg;assert.match(svg,/Явний зв’язок подій/);assert.match(svg,/Підтверджено/);assert.doesNotMatch(svg,/data-element|NaN|Infinity/);assert.throws(()=>updateEvent(h,{...req(),id:a,label:'A',date:{kind:'unknown'},relatedEventIds:[h.project.events[0].id]}));});

import {timelineDensity,compareTimelinePeriods,setTimelineSettings} from '../src/core/time-structure.mjs';
test('timeline filters and density preserve events and count date starts',()=>{const h=new ProjectHistory(createProject('T','TIME')),s=h.project.sheets[0],req=()=>({revision:h.project.revision,sheetId:s.id,layerId:s.layers[0].id});for(const [label,day,category] of [['A','2026-01-01','X'],['B','2026-02-01','Y']])addEvent(h,{...req(),label,date:{kind:'exact',start:day},category});setTimelineSettings(h,{revision:h.project.revision,sheetId:s.id,settings:{from:'2026-01-01',to:'2026-01-31',compareFrom:'2026-02-01',compareTo:'2026-02-28'}});const p=h.project,sh=p.sheets[0];assert.equal(timeline(p,sh,sh.timelineSettings).length,1);assert.equal(timelineDensity(timeline(p,sh)).bins.reduce((n,b)=>n+b.count,0),2);assert.equal(compareTimelinePeriods(p,sh).b,1);assert.equal(p.events.length,2);});


import {splitEventInstant,composeEventInstant,localEventOffset} from '../src/core/time-structure.mjs';
test('event editor preserves date-only, partial dates, offsets, seconds and milliseconds',()=>{
  for(const value of ['2026','2026-12','2026-12-17','2026-12-17T00:00Z','2026-12-17T12:34:00+02:00','2026-12-17T23:59:32.123-05:30']){
    assert.equal(composeEventInstant(splitEventInstant(value)),value);
  }
  assert.deepEqual(splitEventInstant('2026-12-17T00:00Z'),{date:'2026-12-17',time:'00:00',zone:'Z',raw:''});
  assert.equal(composeEventInstant({date:'2026-12-17',time:'',zone:'+02:00'}),'2026-12-17');
  assert.equal(composeEventInstant({date:'2026-12-17',time:'09:15',zone:'UTC'}),'2026-12-17T09:15Z');
  assert.match(localEventOffset('2026-12-17','09:15'),/^[+-]\d{2}:\d{2}$/);
  assert.throws(()=>composeEventInstant({date:'2026-12-17',time:'09:15'}));
  assert.throws(()=>composeEventInstant({date:'2026-12-17',time:'25:00',zone:'Z'}));
  assert.throws(()=>composeEventInstant({date:'2026-12-17',time:'09:15',zone:'nonsense'}));
});
test('time interval displays both original clocks and offsets on timeline cards, scale and compact lanes',()=>{
  const h=new ProjectHistory(createProject('T','TIME')),s=h.project.sheets[0],req=()=>({revision:h.project.revision,sheetId:s.id,layerId:s.layers[0].id});
  addEvent(h,{...req(),label:'Time window',date:{kind:'interval',start:'2026-12-17T09:15:30.123+02:00',end:'2026-12-17T10:45:59.999+02:00'}});
  setTimelineSettings(h,{...req(),settings:{compact:true}});
  for(const mode of ['cards','scale','lanes']){
    setTimelineView(h,{...req(),mode});
    const svg=renderSheet(h.project,s.id,{target:'export'}).svg.replace(/<title>.*?<\/title>/g,'');
    assert.match(svg,/2026-12-17 09:15:30\.123\+02:00/);
    assert.match(svg,/2026-12-17 10:45:59\.999\+02:00/);
  }
});
