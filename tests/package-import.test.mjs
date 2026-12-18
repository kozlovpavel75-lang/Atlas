import test from 'node:test';
import assert from 'node:assert/strict';
import {createProject,validateProject} from '../src/core/project.mjs';
import {ProjectHistory} from '../src/core/history.mjs';
import {parseDatabasePackage,insertDatabasePackage} from '../src/core/package-import.mjs';
import {renderSheet} from '../src/core/render.mjs';
import {applyDiagramTheme,DIAGRAM_THEMES} from '../src/core/presentation.mjs';
import {encodeProject,decodeProject} from '../src/core/container.mjs';

const TINY_PNG='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jL1sAAAAASUVORK5CYII=';

const SAMPLE_PACKAGE={
  entities:{
    ids:[28269,28263,28266],
    entities:{
      '28263':{
        id:28263,
        entity_type:14,
        country:'UKR',
        title:'Фотоненко Святослав Ярославович',
        logo:'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=',
        is_init:true,
        description:'Опис об\'єкта тест\nмоб.номер 0933333333\nАдреса: м. Київ, вул. Перша, буд. 2, кв. 3',
        alternativeTitles:['ІНПП: 33344456'],
      },
      '28266':{
        id:28266,
        entity_type:16,
        country:'UKR',
        title:'ТОВ "ПРОТОН"',
        logo:'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=',
        is_init:false,
        description:'код: 3274586722\nюр.адреса: м. Київ, вул. Всесвітня, буд. 42\nУстановчий капітал: 100 грн',
        alternativeTitles:['код: 3274586722'],
      },
      '28269':{
        id:28269,
        entity_type:14,
        country:'UKR',
        title:'Електроненко Мар\'яна Борисівна',
        logo:'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=',
        is_init:true,
        description:'моб. телефон: 380505050505',
        alternativeTitles:['ІНПП: 333444657'],
      },
    },
  },
  relationships:{
    ids:['41284','41286','41288'],
    entities:{
      '41284':{
        id:'41284',
        entity_id_1:28263,
        entity_id_2:28266,
        relationship_type_id:1,
        brief:'Власник ТОВ "ПРОТОН" (з 2026)',
        description:'Фотоненко Святослав Ярославович власник ТОВ "ПРОТОН" з 01.01.2026 року',
      },
      '41286':{
        id:'41286',
        entity_id_1:28266,
        entity_id_2:28269,
        relationship_type_id:5,
        brief:'Фактично керує ТОВ "ПРОТОН"',
        description:'Електроненко Мар\'яна Борисівна фактично керує ТОВ "ПРОТОН"',
      },
      '41288':{
        id:'41288',
        entity_id_1:28269,
        entity_id_2:28263,
        relationship_type_id:10,
        brief:'Коханка',
        description:'Електроненко Мар\'яна Борисівна коханка Фотоненко Святослав Ярославович',
      },
    },
  },
};

test('database JSON package imports entities, relationships, photos, renders SVG, themes and undoes atomically',async()=>{
  const pkg=parseDatabasePackage(JSON.stringify(SAMPLE_PACKAGE));
  assert.equal(pkg.entities.length,3);
  assert.equal(pkg.relationships.length,3);
  const company=pkg.entities.find(e=>e.extId==='28266');
  assert.equal(company.category,'Організація');
  assert.equal(company.shape,'round');
  assert.ok(company.fields.some(f=>f.name==='код'&&f.value==='3274586722'));

  const h=new ProjectHistory(createProject('Import Test','LINK'));
  const before=structuredClone(h.project);
  const res=insertDatabasePackage(h,{
    revision:h.project.revision,
    pkg,
    sheetName:'База 650',
    photosByExternalId:{'28263':TINY_PNG,'28266':TINY_PNG,'28269':TINY_PNG},
  });
  assert.equal(res.entitiesCount,3);
  assert.equal(res.relationsCount,3);
  assert.equal(res.photosCount,3);
  validateProject(h.project);

  const sheet=h.project.sheets.find(s=>s.id===res.sheetId);
  assert.equal(sheet.module,'LINK');
  assert.equal(sheet.name,'База 650');
  assert.equal(sheet.elements.filter(e=>e.kind==='shape').length,3);
  assert.equal(sheet.elements.filter(e=>e.kind==='connector').length,3);

  const svg=renderSheet(h.project,res.sheetId,{target:'export'}).svg;
  assert.ok(svg.includes('Фотоненко Святослав Ярославович'));
  assert.ok(svg.includes('ПРОТОН'));
  assert.ok(svg.includes('Коханка'));
  assert.ok(svg.includes('data:image/png;base64,'));
  assert.ok(!svg.includes('NaN'));

  for(const themeId of Object.keys(DIAGRAM_THEMES)){
    applyDiagramTheme(h,{revision:h.project.revision,sheetId:res.sheetId,themeId});
    const themedSvg=renderSheet(h.project,res.sheetId,{target:'export'}).svg;
    assert.ok(!themedSvg.includes('NaN'));
    h.undo();
  }

  const reopened=(await decodeProject(await encodeProject(h.project))).project;
  assert.equal(reopened.entities.length,3);
  assert.equal(reopened.relations.length,3);

  h.undo();
  assert.deepEqual(h.project.entities,before.entities);
  assert.deepEqual(h.project.relations,before.relations);
  assert.equal(h.project.sheets.length,before.sheets.length);
});

test('database JSON package rejects malformed JSON or empty entities',()=>{
  assert.throws(()=>parseDatabasePackage('{bad json'),/Некоректний JSON/);
  assert.throws(()=>parseDatabasePackage('{}'),/жодного об’єкта/);
});
