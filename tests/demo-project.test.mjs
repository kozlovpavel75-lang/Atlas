import test from 'node:test';
import assert from 'node:assert/strict';
import {createStudioDemo} from '../src/core/demo-project.mjs';
import {MODULES} from '../src/core/project.mjs';
import {renderSheet} from '../src/core/render.mjs';
import {encodeProject,decodeProject} from '../src/core/container.mjs';

test('all eight training sheets, shared fact, LIVE and SNAPSHOT load and render from one project',async()=>{
  const {project}=await decodeProject(await encodeProject(createStudioDemo()));
  assert.deepEqual(project.sheets.map(s=>s.module).sort(),[...MODULES].sort());
  const lab=project.entities.find(e=>e.label==='Навчальна лабораторія');
  assert.equal(project.sheets.filter(s=>s.elements.some(e=>e.fact?.id===lab.id)).length,3);
  for(const s of project.sheets)assert.match(renderSheet(project,s.id,{target:'export'}).svg,/<svg/);
  assert.ok(project.sheets.some(s=>s.elements.some(e=>e.mode==='live')));
  assert.ok(project.sheets.some(s=>s.elements.some(e=>e.mode==='snapshot')));
});
