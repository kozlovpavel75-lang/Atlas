import {test,expect} from '@playwright/test';
import {isStudioAsset} from '../desktop/studio-assets.cjs';
import path from 'node:path';

test.beforeEach(async({page})=>{
 await page.setViewportSize({width:1366,height:768});
 await page.route('http://atlas.test/**',async route=>{
  const file=new URL(route.request().url()).pathname;
  if(!isStudioAsset(file))return route.abort();
  await route.fulfill({path:path.resolve('src'+file),contentType:file.endsWith('.html')?'text/html; charset=utf-8':'text/javascript; charset=utf-8'});
 });
});
test('Start, example and compact toolbar in all eight modules',async({page})=>{
 await page.addInitScript(()=>{window.atlasStudio={clear:async()=>{},checkpoint:async()=>{}};});
 await page.goto('http://atlas.test/studio/index.html');
 await expect(page.locator('[data-start=nativeOpen]')).toBeVisible();
 await page.click('[data-start=demo]');
 const tabs=page.locator('#tabs button');
 await expect(tabs).toHaveCount(8);
 for(const tab of await tabs.all()){
  await tab.click();
  await page.click('#workspacePanels');
  await expect(page.locator('#taskHome')).toBeVisible();
  await expect.poll(()=>page.locator('.canvas-toolbar').evaluate(e=>e.offsetHeight)).toBeLessThan(60);
 }
});
test('Quick actions, group preview, keyboard search and export presets',async({page})=>{
 await page.goto('http://atlas.test/studio/index.html');
 await page.click('#workspacePanels');
 await page.click('#taskGroups');
 await expect(page.locator('#atlasGroups output')).toContainText('Карток');
 await page.click('#atlasGroups #close');
 await page.keyboard.press('Control+f');
 await page.fill('.atlas-search input','друк');
 await page.keyboard.press('Enter');
 await page.click('[data-pick="PDF-вектор"]');
 await expect(page.locator('#ex-paper')).toBeVisible();
 await expect(page.locator('#ex-map')).toBeHidden();
 await expect(page.locator('#ex-scale')).toBeHidden();
 await page.click('[data-pick="PNG"]');
 await expect(page.locator('#ex-size')).toBeVisible();
 await expect(page.locator('#ex-paper')).toBeHidden();
 await page.click('#taskBack');
 await page.click('[data-task=ex-imports]');
 await expect(page.locator('#ex-imports > details').first()).toBeVisible();
});

test('Theme, undo and inspector details stay accessible',async({page})=>{
 await page.goto('http://atlas.test/studio/index.html');
 await page.click('.view-settings > summary');
 await page.selectOption('#schemeTheme','warm');
 await page.click('#undo');
 await expect(page.locator('#schemeTheme')).toHaveValue('');
 await page.locator('#canvas [data-element]:has(text)').first().click();
 await page.click('#workspaceProperties');
 const style=page.locator('.panel.right [data-live-style]');
 await expect(style.locator('label').filter({hasText:'Розмір тексту'})).toBeVisible();
 const width=style.locator('label').filter({hasText:'Ширина'}).locator('input');
 await expect(width).toBeHidden();
 await style.locator('details summary').click();
 await expect(width).toBeVisible();
});

test('readout on zoom',async({page})=>{
 await page.addInitScript(()=>{window.atlasStudio={clear:async()=>{},checkpoint:async()=>{}};});
 await page.goto('http://atlas.test/studio/index.html');
 await page.click('[data-start=demo]'); await page.locator('#tabs button').filter({hasText:'Співпраця'}).first().click({timeout:4000});
 const canvas=page.locator('#canvas');
 await canvas.hover();
 for(let k=0;k<4;k++){await page.mouse.wheel(0,240);await page.waitForTimeout(80);}
 const node=canvas.locator('[data-card-view=overview]').first();
 await node.hover({timeout:4000});
 await expect(page.locator('#atlasReadout')).toBeVisible();
 await page.mouse.move(1,1);
 await expect(page.locator('#atlasReadout')).toBeHidden();
});

test('paper suggestion previews the smallest readable sheet without changing the project',async({page})=>{
 await page.route('http://atlas.test/blank',r=>r.fulfill({contentType:'text/html',body:'<body></body>'}));
 await page.goto('http://atlas.test/blank');
 await page.evaluate(async()=>{
  const {createProject}=await import('/core/project.mjs');
  const {openDesign}=await import('/studio/design.mjs');
  const project=createProject('Paper','LINK'),sheet=project.sheets[0];
  sheet.printFrame={paper:'A0',margin:10,landscape:true};
  sheet.elements.push({id:'one',kind:'shape',layerId:sheet.layers[0].id,label:'Назва',shape:'rect',resourceIds:[],geometry:{x:0,y:0,w:200,h:380}});
  window.source=sheet;
  openDesign({project,sheet,selection:[],measure:t=>t.length*7,save:s=>{window.applied=s;}});
 });
 const advice=page.locator('#paperAdvice');
 await expect(advice).toContainText('A5');
 await expect(page.locator('#df')).toHaveValue('A0');
 await advice.click();
 await expect(page.locator('#df')).toHaveValue('A5');
 await expect(page.locator('#do')).toHaveValue('tall');
 expect(await page.evaluate(()=>[window.source.printFrame.paper,!!window.applied])).toEqual(['A0',false]);
 await page.selectOption('#df','4K');
 await expect(advice).toBeHidden();
 await page.selectOption('#df','A4');
 await expect(page.locator('#designApply')).toBeEnabled();
 await page.click('#designApply');
 expect(await page.evaluate(()=>window.applied.printFrame.paper)).toBe('A4');
});
