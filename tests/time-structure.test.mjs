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

import {timelineRange,timelineTicks,clipTimelineBounds} from '../src/core/time-structure.mjs';
import {encodeProject,decodeProject} from '../src/core/container.mjs';
test('fractional precision follows recorded digits and approximate date need not invent an end',()=>{
 const a=Date.parse('2026-12-17T09:15:30.100+02:00');
 assert.deepEqual(dateBounds({kind:'exact',start:'2026-12-17T09:15:30.1+02:00'}),[a,a+99]);
 assert.deepEqual(dateBounds({kind:'exact',start:'2026-12-17T09:15:30.10+02:00'}),[a,a+9]);
 assert.deepEqual(dateBounds({kind:'exact',start:'2026-12-17T09:15:30.100+02:00'}),[a,a]);
 assert.deepEqual(dateBounds({kind:'approximate',start:'2026-12'}),dateBounds({kind:'exact',start:'2026-12'}));
 assert.throws(()=>dateBounds({kind:'interval',start:'2026-12'}));
 assert.equal(dateBounds({kind:'exact',start:'2026-12-17T09:15+02:00'})[0],dateBounds({kind:'exact',start:'2026-12-17T07:15Z'})[0]);
});
test('automatic local offsets reject nonexistent daylight-saving time, not an explicit offset',()=>{
 const old=process.env.TZ;
 try{
  process.env.TZ='Europe/Kyiv';
  assert.equal(localEventOffset('2026-03-29','03:30'),'');
  assert.equal(localEventOffset('2026-03-29','04:30'),'+03:00');
  assert.equal(composeEventInstant({date:'2026-03-29',time:'03:30',zone:'+02:00'}),'2026-03-29T03:30+02:00');
 }finally{if(old===undefined)delete process.env.TZ;else process.env.TZ=old;}
});
test('filtered scale clips long intervals while retaining original endpoints and precise ticks',()=>{
 const rows=[{bounds:dateBounds({kind:'interval',start:'2025',end:'2027'})}];
 const settings={from:'2026-12-17T09:15:00.000+02:00',to:'2026-12-17T09:15:00.004+02:00'};
 const range=timelineRange(rows,settings),ticks=timelineTicks(range,10);
 assert.equal(range.span,4);assert.equal(ticks.length,5);
 assert.equal(new Set(ticks.map(t=>t.label)).size,5);
 assert.equal(ticks[0].label,'2026-12-17 07:15:00.000');assert.equal(ticks.at(-1).label,'2026-12-17 07:15:00.004');
 assert.deepEqual(clipTimelineBounds(rows[0].bounds,range),{start:range.start,end:range.end,before:true,after:true});
 assert.equal(clipTimelineBounds([0,1],range),null);
 assert.equal(timelineTicks({start:range.start,end:range.start,span:1}).length,1);
});
test('event photos and reliability render in all card views; exact filter survives native roundtrip',async()=>{
 const h=new ProjectHistory(createProject('T','TIME')),s=h.project.sheets[0],req=()=>({revision:h.project.revision,sheetId:s.id,layerId:s.layers[0].id});
 const date={kind:'interval',start:'2026-12-17T09:00+02:00',end:'2026-12-17T12:00+02:00'};
 addEvent(h,{...req(),label:'Portrait event',date,category:'Public category',description:'PRIVATE NOTES',confidence:'confirmed',photoData:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jM1sAAAAASUVORK5CYII='});
 const settings={from:'2026-12-17T10:00+02:00',to:'2026-12-17T11:00+02:00',compact:true};
 setTimelineSettings(h,{...req(),settings});
 for(const mode of ['cards','scale','lanes']){
  setTimelineView(h,{...req(),mode});
  const r=renderSheet(h.project,s.id,{target:'export'});
  assert.match(r.svg,/<image[^>]+clip-path=/);assert.match(r.svg,/Підтверджено/);assert.match(r.svg,/Public category/);assert.doesNotMatch(r.svg,/PRIVATE NOTES|NaN|Infinity|data-element/);
  if(mode!=='cards'){assert.match(r.svg,/data-clipped="start"/);assert.match(r.svg,/data-clipped="end"/);}
  assert.match(r.svg,/2026-12-17 09:00\+02:00/);assert.match(r.svg,/2026-12-17 12:00\+02:00/);
 }
 const {project}=await decodeProject(await encodeProject(h.project));
 assert.deepEqual(project.sheets[0].timelineSettings,settings);assert.deepEqual(project.events[0].date,date);
});
test('density distinguishes carried-in intervals from starts within the selected period',()=>{
 const settings={from:'2026-12-17T09:00Z',to:'2026-12-17T12:00Z'},rows=[
  {bounds:dateBounds({kind:'interval',start:'2026-12-17T08:00Z',end:'2026-12-17T10:00Z'})},
  {bounds:dateBounds({kind:'exact',start:'2026-12-17T10:30Z'})},{bounds:null}];
 const data=timelineDensity(rows,12,settings);
 assert.equal(data.carriedIn,1);assert.equal(data.unknown,1);assert.equal(data.bins.reduce((n,b)=>n+b.count,0),1);
 assert.equal(data.bins[0].start,dateBounds({kind:'exact',start:settings.from})[0]);
 assert.equal(data.bins.at(-1).end,dateBounds({kind:'exact',start:settings.to})[1]);
});
test('duplicate views of the same event do not inflate temporal overlap pairs',()=>{
 const bounds=[0,10],rows=[{id:'a1',event:{id:'a'},bounds},{id:'a2',event:{id:'a'},bounds},{id:'b1',event:{id:'b'},bounds}];
 assert.deepEqual(temporalOverlaps(rows),{pairs:[['a1','b1']],truncated:false});
});
test('dense lane cards have distinct tracks and warnings are independent of viewport',()=>{
 const h=new ProjectHistory(createProject('T','TIME')),s=h.project.sheets[0],req=()=>({revision:h.project.revision,sheetId:s.id,layerId:s.layers[0].id});
 for(let i=0;i<14;i++)addEvent(h,{...req(),label:'Long title '.repeat(38)+i,date:{kind:'exact',start:'2026-12-17T09:00Z'},category:'Same category'});
 setTimelineView(h,{...req(),mode:'lanes'});
 const full=renderSheet(h.project,s.id),partial=renderSheet(h.project,s.id,{viewport:{x:0,y:0,w:1440,h:400}}),bounds=renderSheet(h.project,s.id,{boundsOnly:true});
 assert.deepEqual(full.warnings,partial.warnings);assert.deepEqual(full.warnings,bounds.warnings);
 const cards=[...full.svg.matchAll(/data-kind="time"[^>]*><title>.*?<\/title><rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"/g)];
 assert.equal(cards.length,14);
 const ys=cards.map(c=>Number(c[2]));assert.ok(ys.slice(1).every((y,i)=>y-ys[i]>=136));
 assert.ok(full.warnings.length===14);
});

test('STRUCTURE centers parent rank and orders siblings without overlaps in both orientations',()=>{
 const p=createProject('Hierarchy','STRUCTURE'),s=p.sheets[0];p.entities=['Root','Left','Right','Left child','Right child'].map(makeEntity);s.elements=p.entities.map((e,i)=>entityView(e.id,s.layers[0].id,{x:[0,50,300,400,0][i],y:[0,50,300,400,0][i],w:[150,260,100,90,120][i],h:[80,90,120,70,100][i]}));
 const h=new ProjectHistory(p),[a,b,c,d,e]=s.elements,req=()=>({revision:h.project.revision,sheetId:s.id,layerId:s.layers[0].id});for(const [from,to] of [[a,b],[a,c],[b,d],[c,e]])structureRelation(h,{...req(),from:from.id,to:to.id,type:'direct'});
 for(const horizontal of [false,true]){layoutStructure(h,{...req(),horizontal});const by=id=>h.project.sheets[0].elements.find(e=>e.id===id).geometry,root=by(a.id),left=by(b.id),right=by(c.id),lc=by(d.id),rc=by(e.id);if(horizontal){assert.ok(left.y+left.h<right.y);assert.ok(lc.y<rc.y);assert.ok(root.x+root.w<left.x);}else{assert.ok(left.x+left.w<right.x);assert.ok(lc.x<rc.x);assert.equal(root.x+root.w/2,(left.x+right.x+right.w)/2);assert.ok(root.y+root.h<left.y);}h.undo();}
});
