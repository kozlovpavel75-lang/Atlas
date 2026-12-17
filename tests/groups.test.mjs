import test from 'node:test';
import assert from 'node:assert/strict';
import {createProject,validateProject} from '../src/core/project.mjs';
import {ProjectSession} from '../src/core/session.mjs';
import {executeCommand} from '../src/core/commands.mjs';
import {executeGroupCommand,groupBounds,groupBoundsIndex} from '../src/core/groups.mjs';
import {encodeProject,decodeProject} from '../src/core/container.mjs';
const fixture=()=>{const s=new ProjectSession(createProject('P','FLOW')),sheet=s.project.sheets[0],run=(type,fields)=>executeCommand(s,{type,revision:s.project.revision,...fields}),group=(type,fields)=>executeGroupCommand(s,{type,revision:s.project.revision,sheetId:sheet.id,...fields});const ids=[0,50,100].map(x=>run('shape',{sheetId:sheet.id,layerId:sheet.layers[0].id,shape:'rect',label:'A',geometry:{x,y:0,w:20,h:20}}).createdId);return {s,run,group,ids,sheet};};
test('nested groups move atomically and compute bounds from descendants',()=>{const {s,group,ids}=fixture();const inner=group('group',{ids:ids.slice(0,2),label:'Inner'}).createdId,outer=group('group',{ids:[inner,ids[2]],label:'Outer'}).createdId;assert.deepEqual(groupBounds(s.project.sheets[0],outer,0),{x:0,y:0,w:120,h:20});group('moveGroup',{groupId:outer,dx:10,dy:30});assert.deepEqual(groupBounds(s.project.sheets[0],outer,0),{x:10,y:30,w:120,h:20});s.undo();assert.equal(groupBounds(s.project.sheets[0],inner,0).x,0);s.redo();assert.equal(groupBounds(s.project.sheets[0],inner,0).x,10);});
test('ungroup promotes direct children without deleting facts or figures',()=>{const {s,group,ids}=fixture();const inner=group('group',{ids:ids.slice(0,2),label:'Inner'}).createdId,outer=group('group',{ids:[inner,ids[2]],label:'Outer'}).createdId;group('ungroup',{groupId:inner});assert.equal(s.project.sheets[0].elements.find(e=>e.id===ids[0]).parentGroupId,outer);assert.equal(s.project.sheets[0].elements.length,4);s.undo();assert.equal(s.project.sheets[0].elements.find(e=>e.id===ids[0]).parentGroupId,inner);});
test('group collapse persists in container; invalid ancestry rejected',async()=>{const {s,group,ids}=fixture();const inner=group('group',{ids:ids.slice(0,2),label:'Inner'}).createdId;group('collapseGroup',{groupId:inner,collapsed:true});const {project}=await decodeProject(await encodeProject(s.project));assert.equal(project.sheets[0].elements.find(e=>e.id===inner).collapsed,true);const invalid=structuredClone(project);invalid.sheets[0].elements.find(e=>e.id===inner).parentGroupId=inner;assert.throws(()=>validateProject(invalid),/Cyclic/);invalid.sheets[0].elements.find(e=>e.id===inner).parentGroupId='missing';assert.throws(()=>validateProject(invalid),/Invalid parent/);});
test('deleting a group removes descendants and attached visual connectors, undo restores all',()=>{const {s,run,group,ids,sheet}=fixture();const inner=group('group',{ids:ids.slice(0,2),label:'Inner'}).createdId;run('connect',{sheetId:sheet.id,layerId:sheet.layers[0].id,from:ids[0],to:ids[2]});const before=s.project.sheets[0].elements;run('deleteViews',{sheetId:sheet.id,ids:[inner]});assert.deepEqual(s.project.sheets[0].elements.map(e=>e.id),[ids[2]]);s.undo();assert.deepEqual(s.project.sheets[0].elements,before);});
test('mixed ancestry and locked groups rejected without changes',()=>{const {s,group,ids,sheet}=fixture();const inner=group('group',{ids:ids.slice(0,2),label:'Inner'}).createdId;const before=s.project;assert.throws(()=>group('group',{ids:[ids[0],ids[2]],label:'Invalid'}),/siblings/);assert.equal(s.project,before);s.commit('Lock',[{action:'replace',collection:'layers',sheetId:sheet.id,id:sheet.layers[0].id,record:{...sheet.layers[0],locked:true}}]);assert.throws(()=>group('moveGroup',{groupId:inner,dx:10,dy:0}),/not editable/);});
test('named visual group and its colors undo together and reject invalid colors atomically',()=>{
 const {s,group,ids}=fixture(),before=s.project;
 const container={fill:'#d9ece3',stroke:'#598375',opacity:.48,padding:26,headerHeight:40,radius:16};
 assert.throws(()=>group('group',{ids:ids.slice(0,2),label:'Логістика',container:{...container,fill:'url(x)'}}));assert.equal(s.project,before);
 const id=group('group',{ids:ids.slice(0,2),label:'Логістика',container}).createdId;
 assert.deepEqual(s.project.sheets[0].elements.find(e=>e.id===id).container,container);
 s.undo();assert.deepEqual(s.project.sheets[0].elements,before.sheets[0].elements);s.redo();assert.equal(s.project.sheets[0].elements.find(e=>e.id===id).label,'Логістика');
});


test('single-pass group bounds preserve nested geometry and container padding',()=>{
 const {s,group,ids}=fixture();const inner=group('group',{ids:ids.slice(0,2),label:'Inner'}).createdId,outer=group('group',{ids:[inner,ids[2]],label:'Outer'}).createdId;
 const index=groupBoundsIndex(s.project.sheets[0]);assert.deepEqual(index.get(inner),{x:0,y:0,w:70,h:20});assert.deepEqual(index.get(outer),{x:0,y:0,w:120,h:20});assert.deepEqual(groupBounds(s.project.sheets[0],outer,10),{x:-10,y:-10,w:140,h:40});
});
