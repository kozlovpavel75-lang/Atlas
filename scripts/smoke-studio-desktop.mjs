import { _electron } from 'playwright';
import { createRequire } from 'node:module';
import { crc32, deflateSync } from 'node:zlib';
import { deepEqual, equal, match, doesNotMatch, ok } from 'node:assert/strict';
import { copyFile, mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { decodeProject } from '../src/core/container.mjs';

const require = createRequire(import.meta.url);
const packaged = process.env.ATLAS_TEST_EXE;
const scratch = await mkdtemp(path.join(tmpdir(), 'atlas-studio-desktop-'));
const paths = {
  save: path.join(scratch, 'protected.atlas'),
  relocated: path.join(scratch, 'relocated.atlas'),
  export: path.join(scratch, 'sheet.svg'),
  pdf: path.join(scratch, 'sheet.pdf'),
  png: path.join(scratch, 'sheet.png'),
  jpg: path.join(scratch, 'sheet.jpg'),
  legacy: path.resolve('examples/atlas-demo.atlas'),
  migrated: path.join(scratch, 'migrated.atlas'),
};
const status = (window, text) => window.getByRole('status').filter({ hasText: text }).waitFor();
const password = 'test-only passphrase';
function fixtureTile() {
  const head=Buffer.alloc(13);
  head.writeUInt32BE(256,0);head.writeUInt32BE(256,4);head[8]=8;head[9]=0;
  function chunk(name,data) {
    const type=Buffer.from(name),length=Buffer.alloc(4),crc=Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    crc.writeUInt32BE(crc32(Buffer.concat([type,data])));
    return Buffer.concat([length,type,data,crc]);
  }
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',head),
    chunk('IDAT',deflateSync(Buffer.alloc(257*256))),chunk('IEND',Buffer.alloc(0)),
  ]).toString('base64');
}
let app;
let passed = 0;
function check(scenario) { passed++; console.log('PASS ' + scenario); }
try {
  const headless = process.platform === 'linux' ? ['--headless', '--ozone-platform=headless'] : [];
  app = await _electron.launch({
    executablePath: packaged ?? require('electron'),
    args: packaged ? [] : [...headless, '--user-data-dir=' + path.join(scratch, 'state'), '.'],
    timeout: 30000,
  });
  const window = await app.firstWindow();
  window.setDefaultTimeout(8500);
  await window.clock.install();
  await window.reload();
  const errors = [];
  const requests = [];
  window.on('pageerror', error => errors.push(error.message));
  window.on('request', request => { if (/^(https?|wss?):/.test(request.url())) requests.push(request.url()); });
  window.on('dialog', d => { void d.accept().catch(() => {}); });
  await app.evaluate(({ dialog }, files) => {
    globalThis.atlasTestFiles = { ...files, read: files.relocated, write: files.save, saves: 0 };
    dialog.showSaveDialog = async (_win, options) => {
      const f = globalThis.atlasTestFiles;
      f.saves++;
      return { canceled: false, filePath: options.defaultPath.endsWith('.atlas') ? f.write : options.defaultPath.endsWith('.pdf') ? f.pdf : options.defaultPath.endsWith('.png') ? f.png : options.defaultPath.endsWith('.jpg') ? f.jpg : f.export };
    };
    dialog.showOpenDialog = async (_win, options) => ({ canceled: false, filePaths: [
      options.title?.includes('копії') ? options.defaultPath : globalThis.atlasTestFiles.read,
    ] });
  }, paths);
  const fileMenu=async()=>{
    const menu=window.locator('#nativeOptions');
    if(!await menu.evaluate(node=>node.open))await menu.locator('summary').click();
  };
  await window.locator('.module-picker[open] [data-pick-module="FLOW"]').click();
  await window.locator('#nativeSave:visible').waitFor();
  await window.evaluate(() => { window.confirm = () => true; });
  equal(window.url(), 'atlas://studio/studio/index.html');
  if (packaged) {
    const profile = await app.evaluate(({app}) => ({
      appData: app.getPath('appData'), userData: app.getPath('userData'), session: app.getPath('sessionData'),
    }));
    const base=process.env.ATLAS_TEST_PORTABLE==='1'?path.join(path.dirname(packaged),'data'):path.join(profile.appData,'ATLAS Engineering');
    equal(path.resolve(profile.userData).toLowerCase(),path.join(base,'profile').toLowerCase());
    equal(path.resolve(profile.session).toLowerCase(),path.join(base,'session').toLowerCase());
  }
  deepEqual(await window.evaluate(() => [typeof window.atlasStudio.open, typeof window.require, typeof window.process]), ['function', 'undefined', 'undefined']);
  ok(await window.evaluate(async () => {
    try { await window.atlasDesktop.openProject(); return false; }
    catch { return true; }
  }));
  check('new default renderer, isolated preload and rejected legacy IPC');
  await window.locator('[data-tool="rect"]').click();
  const canvas = window.locator('#canvas');
  await canvas.click({ position: { x: 180, y: 140 } });
  await window.locator('#canvasLabel').fill('Protected demonstration');
  await window.locator('#canvasLabel').press('Enter');
  // Verify the actual renderer at common Windows display scales without
  // modifying the saved diagram or its history.
  const originalBounds=await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].getBounds());
  const propertiesButton=window.locator('#workspaceProperties');
  const propertiesWasOpen=(await propertiesButton.getAttribute('aria-pressed'))==='true';
  if(!propertiesWasOpen)await propertiesButton.click();
  try {
    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setSize(1000,720));
    for(const scale of [1,1.25,1.5]){
      await app.evaluate(({BrowserWindow},scale)=>BrowserWindow.getAllWindows()[0].webContents.setZoomFactor(scale),scale);
      await window.clock.runFor(100);
      const inspector=window.locator('.panel.right');
      await inspector.waitFor({state:'visible'});
      const label=inspector.locator('label.field').filter({hasText:'Ширина'}).first();
      const advanced=label.locator('xpath=ancestor::details[not(@open)][1]');
      if(await advanced.count())await advanced.last().locator(':scope > summary').click();
      await label.waitFor({state:'visible'});
      ok(await label.evaluate(e=>{const span=e.querySelector('span'),input=e.querySelector('input');return span.getBoundingClientRect().width>=62&&input.getBoundingClientRect().width>=60;}));
      await window.locator('#shapePicker summary').click();
      await window.clock.runFor(60);
      await window.waitForFunction(()=>{
        const e=document.querySelector('#shapePicker[open] > div');
        if(!e)return false;
        const b=e.getBoundingClientRect(),a=e.closest('.stage').getBoundingClientRect();
        return b.left>=a.left-1&&b.right<=a.right+1&&b.top>=a.top-1&&b.bottom<=a.bottom+1&&b.height>50;
      },null,{timeout:4000});
      await window.keyboard.press('Escape');
      equal(await window.locator('#shapePicker').evaluate(e=>e.open),false);
      ok(await window.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1&&document.querySelector('.stage').getBoundingClientRect().width>160));
    }
  } finally {
    await app.evaluate(({BrowserWindow},bounds)=>{const w=BrowserWindow.getAllWindows()[0];w.webContents.setZoomFactor(1);w.setBounds(bounds);},originalBounds);
    await window.clock.runFor(100);
    if(!propertiesWasOpen&&(await propertiesButton.getAttribute('aria-pressed'))==='true')await propertiesButton.click();
    await window.clock.runFor(100);
    await window.waitForFunction(()=>{const c=document.querySelector('#canvas'),svg=c?.querySelector('svg');if(!c||!svg)return false;const w=Number((svg.getAttribute('viewBox')||'').split(' ')[2]);return Math.abs(w-c.clientWidth)<=2;});
  }
  check('responsive inspector and shape picker at 100, 125 and 150 percent zoom');
  const viewBox=async()=>(await canvas.locator('svg').getAttribute('viewBox')).split(' ').map(Number);
  const cameraArea=await canvas.boundingBox();
  const empty=[cameraArea.x+cameraArea.width*.55,cameraArea.y+cameraArea.height*.68];
  const pan=async(button,dx,dy)=>{
    const before=await viewBox();
    await window.mouse.move(...empty);
    await window.mouse.down({button});
    await window.mouse.move(empty[0]+dx,empty[1]+dy,{steps:4});
    await window.mouse.up({button});
    await window.clock.runFor(32);
    const after=await viewBox();
    equal(after[2],before[2]);
    ok(Math.sign(before[0]-after[0])===Math.sign(dx));
    ok(Math.sign(before[1]-after[1])===Math.sign(dy));
  };
  await window.locator('#textMarquee').click();
  const firstText=canvas.locator('[data-kind="shape"] text[data-text-part="title"]').first();
  const lineBox=await firstText.boundingBox();
  const oldFont=await firstText.getAttribute('font-size');
  await window.mouse.move(lineBox.x+2,lineBox.y+2);
  await window.mouse.down();
  await window.mouse.move(lineBox.x+lineBox.width-1,lineBox.y+lineBox.height-1,{steps:4});
  await window.mouse.up();
  equal(await window.locator('#textScope').inputValue(),'picked');
  await window.locator('#quickSize').fill('17');
  await window.locator('#quickSize').press('Enter');
  equal(await firstText.getAttribute('font-size'),'17');
  await window.keyboard.press('Control+z');equal(await firstText.getAttribute('font-size'),oldFont);
  await window.keyboard.press('Escape');
  await window.clock.runFor(100);
  check('marquee inside card changes only picked text and undoes cleanly');
  const cameraRevision=await window.locator('#rev').textContent();
  const beforeBox=await viewBox();
  await window.mouse.move(...empty);await window.mouse.down();
  await window.mouse.move(empty[0]+55,empty[1]+30,{steps:4});
  await window.mouse.up();await window.clock.runFor(32);
  deepEqual(await viewBox(),beforeBox,'Empty drag selects without panning');
  await window.locator('#canvasPan').click();
  await pan('left',55,30);
  await window.locator('[data-tool="select"]').click();
  await pan('middle',-30,-15);
  await window.keyboard.down('Space');
  await pan('left',-20,-10);
  await window.keyboard.up('Space');
  const beforeZoom=await viewBox();
  await window.locator('#zoom').hover();
  await window.mouse.wheel(0,-120);
  await window.clock.runFor(32);
  ok((await viewBox())[2]<beforeZoom[2]);
  const beforeSide=await viewBox();
  await window.mouse.move(...empty);
  await window.keyboard.down('Shift');
  await window.mouse.wheel(0,100);
  await window.keyboard.up('Shift');
  await window.clock.runFor(32);
  const afterSide=await viewBox();
  equal(afterSide[2],beforeSide[2]);
  ok(afterSide[0]>beforeSide[0]);
  equal(await window.locator('#rev').textContent(),cameraRevision);
  await window.locator('#fit').click();
  check('canvas mouse navigation pans, zooms over controls, fits and preserves graph data');
  await fileMenu();
  await window.locator('#filePassword').fill(password);
  await window.locator('#nativeSave').click();
  await status(window, 'Проєкт збережено');
  const bytes = await readFile(paths.save);
  equal(bytes.subarray(0, 8).toString(), 'ATLAS2\r\n');
  equal(bytes[9], 1);
  ok(!bytes.includes(Buffer.from('Protected demonstration')));
  await copyFile(paths.save, paths.relocated);
  check('native encrypted save and portable file copy');

  await fileMenu();
  await window.locator('#filePassword').fill('wrong');
  await window.locator('#nativeOpen').click();
  await status(window, 'Wrong password');
  await fileMenu();
  await window.locator('#filePassword').fill(password);
  await window.locator('#nativeOpen').click();
  await status(window, 'Проєкт відкрито');
  await window.locator('#undo').click();
  await window.locator('#redo').click();
  await window.locator('#nativeSave').click();
  await status(window, 'Проєкт збережено');
  equal(await app.evaluate(() => globalThis.atlasTestFiles.saves), 1);
  match(JSON.stringify((await decodeProject(await readFile(paths.relocated), { password })).project), /Protected demonstration/);
  check('wrong and correct passwords, persisted undo/redo, direct save');

  await window.locator('#outputMenu summary').click();
  await window.locator('#export').click();
  await status(window, 'Експорт завершено');
  const svg = await readFile(paths.export, 'utf8');
  match(svg, /<svg.*Protected demonstration/s);
  doesNotMatch(svg, /data-element|test-only passphrase/);
  check('native SVG save and inspection');

  await window.locator('#outputMenu summary').click();
  await window.locator('#exportMore').click();
  const saveExport=async(timeout=20000)=>{
    const before=await app.evaluate(()=>globalThis.atlasTestFiles.saves);
    await window.locator('#ex-save').click();
    const result=window.locator('#ex-result');
    try{await result.filter({hasText:'Експорт завершено'}).waitFor({timeout});}
    catch(error){console.error('Export panel:',await result.textContent());throw error;}
    equal(await app.evaluate(()=>globalThis.atlasTestFiles.saves),before+1,'Each export must complete a new native save');
  };
  await window.locator('#ex-format').selectOption('PDF-вектор');
  await saveExport();
  const pdf = (await readFile(paths.pdf)).toString('latin1');
  match(pdf, /^%PDF-/);
  match(pdf, /\/Type \/Font/);
  doesNotMatch(pdf, /\/Subtype \/Image|\/EmbeddedFiles/);
  check('vector PDF contains font objects and no page raster or embedded documents');
  const controls=['#loupeToggle','#rv-split','#show-gif','#show-mp4','#geo-network','#geo-loadpack','#geo-animate','#ts-staff','#ts-gaps','#fp-rooms','#fp-views','#fp-bpmn','#ex-scan','#parser-columns','#compareFacts'];
  for(const id of controls)equal(await window.locator(id).count(),1,id);
  const helpBadge=window.locator('#loupeToggle .atlas-question');
  await helpBadge.hover();
  const contextTip=window.locator('#atlas-context-tip');
  await contextTip.waitFor({state:'visible',timeout:3000});
  match(await contextTip.innerText(),/втричі/);
  await helpBadge.click();
  equal(await window.locator('#loupeToggle').getAttribute('aria-pressed'),'false');
  await window.keyboard.press('Escape');
  equal(await contextTip.count(),0);
  const guideCanvas=await window.locator('#canvas').innerHTML();
  await window.locator('#loupeToggle').press('F1');
  const manual=window.locator('#atlasGuide');
  ok(await manual.isVisible());
  match(await window.locator('#guideContext').innerText(),/втричі/);
  await window.locator('#guideSearch').fill('размер шрифта');
  equal(await window.locator('#guideTopics [aria-current=true]').getAttribute('data-lesson'),'type');
  await window.locator('#guideSize').press('ArrowRight');
  equal(await window.locator('#guideImage text[font-size="19"]').count(),3);
  await window.locator('#guideNext').click();
  match(await window.locator('#guideCount').innerText(),/Крок 2/);
  await window.locator('#guideSearch').fill('zzznonesuch123');
  ok(await window.locator('#guideEmpty').isVisible());
  await window.keyboard.press('Escape');
  ok(!await manual.isVisible());
  await window.locator('#openGuide').click();
  equal(await window.locator('#guideTopics button').count(),16);
  await window.locator('#guideClose').click();
  equal(await window.locator('#canvas').innerHTML(),guideCanvas);
  check('illustrated manual, F1, search, sample-only font editing and return');
  await window.locator('#loupeToggle').click();
  equal(await window.locator('#loupeToggle').getAttribute('aria-pressed'),'true');
  await window.locator('#loupeToggle').click();
  check('dev.59 module controls and magnifier toggle');
  const beforeTheme=await window.locator('#canvas').innerHTML();
  await window.locator('.view-settings > summary').click();
  await window.locator('#schemeTheme').selectOption('warm');
  await window.locator('.view-settings > summary').click();
  equal(await window.locator('#schemeTheme').inputValue(),'warm');
  ok(await window.locator('#canvas').innerHTML()!==beforeTheme);
  await window.locator('#undo').click();
  equal(await window.locator('#schemeTheme').inputValue(),'');
  check('whole-sheet theme updates from one selector and undo restores it');
  await window.locator('#designStudio').click();
  await window.locator('#df').selectOption('A3');
  await window.locator('#optimizeLayout').click();
  await window.waitForFunction(()=>document.querySelector('#atlasDesign output')?.innerText.includes('Конфлікти підписів')&&!document.querySelector('#designApply').disabled,null,{timeout:90000});
  await window.locator('#extraLayout summary').click();
  const fitLayout=window.locator('#fitLayout');
  equal(await fitLayout.isChecked(),false);
  await fitLayout.check();
  equal(await window.locator('#dm').inputValue(),'auto');
  await window.locator('#dm').selectOption('column');
  await window.waitForFunction(()=>document.querySelector('#atlasDesign output').textContent.includes('Автопідбір увімкнено')&&!document.querySelector('#designApply').disabled);
  await window.locator('#atlasDesign figure img').click();
  equal(await window.locator('#atlasDesign figure.enlarged').count(),1);
  await fitLayout.uncheck();
  await window.locator('#dm').selectOption('circle');
  await window.locator('#atlasDesign [data-theme="signature"]').click();
  await window.waitForFunction(()=>document.querySelector('#atlasDesign img')?.naturalWidth>0&&!document.querySelector('#designApply').disabled);
  equal(await window.locator('#schemeTheme').inputValue(),'');
  await window.locator('#designClose').click();
  equal(await window.locator('#schemeTheme').inputValue(),'');
  check('Design preview renders a fitted circle and cancels without changing the sheet');
  // Export tiled vector PDF and verify the actual number of printed pages.
  const printDetails=window.locator('#ex-mode').locator('xpath=ancestor::details[1]');
  if(!await printDetails.evaluate(e=>e.open))await printDetails.locator('summary').click();
  await window.locator('#ex-mode').selectOption('tile');
  await window.locator('#ex-scale').fill('2');
  await window.locator('#ex-overlap').fill('5');
  await window.locator('#ex-preview').click();
  const preview=await window.locator('#ex-result').textContent();
  const pages=Number(preview.match(/Сторінок: (\d+)/)?.[1]);ok(pages>1);
  await saveExport();
  const tiled=(await readFile(paths.pdf)).toString('latin1');
  const counts=[...tiled.matchAll(/\/Count\s+(\d+)/g)].map(m=>Number(m[1]));
  ok(counts.includes(pages));
  await window.locator('#ex-overlap').fill('0');
  await window.locator('#ex-mode').selectOption('fit');
  equal(await window.locator('#ex-overlap').isVisible(),false);
  await window.locator('#ex-format').selectOption('PNG');
  await window.locator('#ex-size').selectOption('8K');
  await window.locator('#ex-landscape').check();
  await window.locator('#ex-preview').click();
  match(await window.locator('#ex-result').innerText(),/7680 × 4320/);
  await window.locator('#ex-size').selectOption('custom');
  await window.locator('#ex-width').fill('1200');
  await saveExport();
  const png=await readFile(paths.png);equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a');equal(png.readUInt32BE(16),1200);
  await window.locator('#ex-format').selectOption('JPG');
  await saveExport();
  const jpg=await readFile(paths.jpg);equal(jpg.subarray(0,3).toString('hex'),'ffd8ff');
  check('tiled PDF page count and requested PNG/JPG dimensions and format');


  await app.evaluate(() => {
    globalThis.atlasTestFiles.read = globalThis.atlasTestFiles.legacy;
    globalThis.atlasTestFiles.write = globalThis.atlasTestFiles.migrated;
  });
  await fileMenu();
  await window.locator('#nativeOpen').click();
  await status(window, 'Проєкт 0.2 імпортовано');
  await window.locator('#nativeSave').click();
  await status(window, 'Проєкт збережено');
  equal((await decodeProject(await readFile(paths.migrated))).project.sheets.length, 2);
  check('opening a real 0.2 project and saving its migrated copy');

  await window.locator('[data-tool="rect"]').click();
  await canvas.click({ position: { x: 200, y: 180 } });
  await window.clock.fastForward(31000);
  const state = await app.evaluate(({ app }) => app.getPath('userData'));
  for (let i = 0; i < 50; i++) {
    const recovery = path.join(state, 'recovery');
    const folders = await readdir(recovery).catch(() => []);
    if (folders.length && (await readdir(path.join(recovery, folders[0]))).some(f => f.endsWith('.atlas'))) break;
    if (i === 49) throw Error('Recovery file was not written: ' + await window.locator('#status').textContent());
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  await fileMenu();
  await window.locator('#nativeRecover').click();
  await status(window, 'Копію відкрито');
  check('scheduled recovery checkpoint and native restore');

  await window.locator('#addSheet').click();
  await window.locator('[data-pick-module="STRUCTURE"]').click();
  equal(await window.locator('.workspace').evaluate(e=>e.classList.contains('hide-left')),true);
  await canvas.click({button:'right',position:{x:280,y:135}});
  await window.locator('#canvasMenu [data-action="add-block"]').click();
  await window.locator('#canvasLabel').fill('Director');
  await window.locator('#canvasLabel').press('Enter');
  await canvas.locator('[data-kind="shape"]').click({button:'right'});
  await window.locator('#canvasMenu [data-action="subordinate"]').click();
  await window.locator('#canvasLabel').fill('Team');
  await window.locator('#canvasLabel').press('Enter');
  await canvas.locator('[data-kind="connector"]').waitFor();
  equal(await canvas.locator('[data-kind="shape"]').count(),2);
  equal(await window.locator('#ts-relate').isVisible(),false);
  check('context menu creates and names a real hierarchy on the canvas');
  // Exercise the actual route controls rather than only model commands.
  // A perfectly vertical/horizontal SVG path has a zero-size geometry box
  // on one axis, but its stroke still has a real pointer-events hit area.
  // Click a real screen-space point on that stroke and assert its hit target.
  const hit=await canvas.locator('[data-kind="connector"] path[stroke="transparent"]').evaluate(p=>{
    const midpoint=p.getPointAtLength(p.getTotalLength()/2).matrixTransform(p.getScreenCTM());
    return {x:midpoint.x,y:midpoint.y,hit:document.elementFromPoint(midpoint.x,midpoint.y)?.closest('[data-kind="connector"]')===p.closest('[data-kind="connector"]')};
  });
  ok(hit.hit,'Connector midpoint is a real interactive target');
  await window.mouse.click(hit.x,hit.y,{button:'right'});
  await window.locator('#canvasMenu [data-action="route-curve"]').click();
  const routeData=()=>canvas.locator('[data-route-points]').first().getAttribute('data-route-points');
  const initialRoute=await routeData(),bend=canvas.locator('[data-edge-handle="bend:0"]');
  await bend.waitFor({state:'visible'});
  const bp=await bend.boundingBox();
  await window.mouse.move(bp.x+bp.width/2,bp.y+bp.height/2);
  await window.mouse.down();
  await window.mouse.move(bp.x+bp.width/2+35,bp.y+bp.height/2+20,{steps:5});
  await window.mouse.up();
  const changedRoute=await routeData();ok(changedRoute!==initialRoute);
  await window.locator('#undo').click();equal(await routeData(),initialRoute);
  await window.locator('#redo').click();equal(await routeData(),changedRoute);
  check('manual curve handle preserves attachment and supports atomic undo/redo');


  await app.evaluate(({dialog})=>{dialog.showMessageBox=async()=>({response:0});});
  await window.locator('#addSheet').click();
  await window.locator('[data-pick-module="GEO"]').click();
  await window.clock.fastForward(500);
  await window.locator('#osm-status').filter({hasText:'Онлайн-карту не дозволено'}).waitFor({state:'attached'});
  equal(await window.locator('#geo-map-state').textContent(),'Оглядова карта · працює офлайн');
  await window.locator('#canvas [aria-label*="Natural Earth"]').waitFor();
  await window.locator('#workspacePanels').click();
  equal(await window.locator('#geo-map-state').isVisible(),false);
  await window.locator('#geoQuickMap').click();
  equal(await window.locator('#geo-overview').evaluate(button=>button===document.activeElement),true);
  await window.locator('#osm-load').locator('xpath=ancestor::details[1]').locator('summary').first().click();
  await window.locator('#osm-kyiv').click();
  await app.evaluate(({dialog})=>{dialog.showMessageBox=async()=>({response:0});});
  await window.locator('#osm-load').click();
  await window.clock.fastForward(500);
  await window.locator('#osm-status').filter({hasText:'Онлайн-карту не дозволено'}).waitFor();
  equal(await window.locator('#geo-map-state').textContent(),'Оглядова карта · працює офлайн');
  await app.evaluate(({dialog,session},base64)=>{
    dialog.showMessageBox=async()=>({response:1});
    const isolated=session.fromPartition('persist:atlas-osm-cache',{cache:true});
    isolated.fetch=async url=>{
      if(!/^https:\/\/tile\.openstreetmap\.org\/\d+\/\d+\/\d+\.png$/.test(url))throw Error('Unexpected URL: '+url);
      return new Response(Uint8Array.from(Buffer.from(base64,'base64')),{headers:{'content-type':'image/png'}});
    };
  },fixtureTile());
  await window.locator('#osm-load').click();
  await window.clock.fastForward(500);
  await window.locator('#canvas [data-osm-tiles] image').first().waitFor();
  equal(await window.locator('#geo-map-state').textContent(),'OpenStreetMap · онлайн');
  // Exercise the actual native PNG/PDF/SVG path with approved embedded tiles.
  // A black 256px tile fixture lets us distinguish OSM from the pale fallback.
  // The test uses a paused renderer clock, but native tile IPC runs on
  // real time. Advance both until the complete fixture is available.
  const waitForMap=async()=>{
    const limit=Date.now()+45000;
    while(Date.now()<limit){
      await window.clock.fastForward(500);
      if((await window.locator('#osm-status').textContent())==='Онлайн-карта активна')return;
      await new Promise(resolve=>setTimeout(resolve,250));
    }
    throw Error('Incomplete map fixture: '+await window.locator('#osm-status').textContent());
  };
  await waitForMap();
  const outputMenu=window.locator('#outputMenu');
  if(!await outputMenu.evaluate(e=>e.open))await outputMenu.locator('summary').first().click();
  await window.locator('#exportMore').click();
  const exportSettings=window.locator('#ex-save').locator('xpath=ancestor::details[1]');
  if(!await exportSettings.evaluate(e=>e.open))await exportSettings.locator('summary').first().click();
  await window.locator('#ex-format').selectOption('PNG');
  await window.locator('#ex-size').selectOption('custom');
  await window.locator('#ex-width').fill('1200');
  await waitForMap();
  await saveExport();
  const withMap=await readFile(paths.png);
  const blackRatio=await app.evaluate(({nativeImage},bytes)=>{
    const im=nativeImage.createFromBuffer(Buffer.from(bytes,'base64')),bitmap=im.toBitmap();let black=0;
    for(let i=0;i<bitmap.length;i+=4)if(bitmap[i]<30&&bitmap[i+1]<30&&bitmap[i+2]<30)black++;
    return black/(bitmap.length/4);
  },withMap.toString('base64'));
  ok(blackRatio>.4,'PNG must contain tile pixels, not just the overview map');
  await window.locator('#ex-format').selectOption('PDF-вектор');
  await saveExport();
  match((await readFile(paths.pdf)).toString('latin1'),/\/Subtype\s*\/Image/);
  await window.locator('#ex-format').selectOption('SVG');
  await saveExport();
  const mapSvg=await readFile(paths.export,'utf8');
  match(mapSvg,/data:image\/png;base64,/);match(mapSvg,/OpenStreetMap/);
  check('native PNG contains tile pixels; vector PDF and SVG contain the approved OSM imagery');
  await window.locator('#geoOsm').click();
  await window.locator('#osm-hide').click();
  await window.locator('#canvas [aria-label*="Natural Earth"]').waitFor();
  check('offline map, cancelled consent, and approved live OSM viewport through Electron IPC');
  // A saved geographic center is portable between window sizes and independent
  // of online tiles; restoring it must not re-enable network access.
  await window.locator('#osm-center').fill('50.4501, 30.5234');
  await window.locator('#osm-zoom').selectOption('15');
  await window.locator('#osm-goto').click();
  await window.locator('#osm-save-view').click();
  const storedMapView=await canvas.locator('svg').getAttribute('viewBox');
  await window.locator('#osm-center').fill('49.84, 24.03');
  await window.locator('#osm-goto').click();
  ok((await canvas.locator('svg').getAttribute('viewBox'))!==storedMapView);
  await window.locator('#osm-restore-view').click();
  const restoredMapView=(await canvas.locator('svg').getAttribute('viewBox')).split(' ').map(Number);
  const originalMapView=storedMapView.split(' ').map(Number);
  ok(restoredMapView.every((value,i)=>Math.abs(value-originalMapView[i])<.001));
  await window.clock.fastForward(1000);
  equal(await canvas.locator('[data-osm-tiles]').count(),0);
  check('offline map preference and saved geographic view survive navigation');


  await window.locator('#addSheet').click();
  await window.locator('[data-pick-module="INFO"]').click();
  await window.locator('#infoQuickChart').click();
  await window.locator('.chart-picker[open]').waitFor();
  equal(await window.locator('.chart-picker button[data-chart-type]:visible').count(),8);
  for(const [type,pattern] of [['sankey',/12 етапів/],['ishikawa',/Перевтома/]]){
    const badge=window.locator('.chart-picker [data-chart-type="'+type+'"] .atlas-question');
    await badge.hover();
    const note=window.locator('.chart-picker #atlas-context-tip');
    await note.waitFor({state:'visible',timeout:3000});
    match(await note.innerText(),pattern);
    await badge.click();
    ok(await window.locator('.chart-picker').isVisible());
    await window.keyboard.press('Escape');
    equal(await note.count(),0);
    ok(await window.locator('.chart-picker').isVisible());
  }
  await window.keyboard.press('Escape');
  await window.locator('.chart-picker').waitFor({state:'hidden'});
  check('module-specific chart picker opens directly from the canvas');

  const viewMenu=window.locator('.view-settings summary');
  const theme=window.getByRole('combobox',{name:'Тема інтерфейсу'});
  const paper=()=>window.locator('#canvas').evaluate(canvas=>getComputedStyle(canvas).backgroundColor);
  await viewMenu.click();
  await theme.selectOption('brass');
  const brassPaper=await paper();
  for(const id of ['navy','graphite','light','contrast','brass']){
    await theme.selectOption(id);
    const state=await window.evaluate(()=>({
      theme:document.body.dataset.uiTheme,
      persisted:localStorage.getItem('atlas.uiTheme'),
      graph:getComputedStyle(document.querySelector('#graphStats')).color,
      muted:getComputedStyle(document.body).getPropertyValue('--muted').trim()
    }));
    equal(state.theme,id);
    equal(state.persisted,id);
    // Graph output must use the theme's muted foreground, not the old hardcoded dark blue.
    const expected=await window.evaluate(color=>{const e=document.createElement('span');e.style.color=color;document.body.append(e);const rgb=getComputedStyle(e).color;e.remove();return rgb;},state.muted);
    equal(state.graph,expected);
    if(id==='contrast')equal(await paper(),'rgb(255, 255, 255)');
  }
  equal(await paper(),brassPaper);
  await viewMenu.click();
  check('all five workspace themes, graph output contrast and persisted theme preference in Electron');

  await fileMenu();
  await window.locator('#demo').click();
  await window.locator('#tabs button[data-module="GEO"]').click();
  await window.locator('#geoQuickMap').click();
  await window.locator('#geo-overview').click();
  const checkMapLabels=async minimum=>{
    const result=await canvas.evaluate(node=>{
      const bounds=Array.from(node.querySelectorAll('[data-geo-caption]'),label=>label.getBoundingClientRect());
      const controls=Array.from(node.parentElement.querySelectorAll('.canvas-toolbar,.canvas-actions'),el=>el.getBoundingClientRect());
      const overlaps=(a,b)=>a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;
      const source=Array.from(node.querySelectorAll('svg>text')).find(text=>text.textContent.startsWith('WGS 84'));
      return {
        features:node.querySelectorAll('[data-geo-caption="feature"]').length,
        collision:bounds.some((box,i)=>bounds.slice(i+1).some(other=>overlaps(box,other))||controls.some(other=>overlaps(box,other))),
        sourceVisible:source&&!controls.some(box=>overlaps(source.getBoundingClientRect(),box)),
      };
    });
    ok(result.features>=minimum,`Expected ${minimum} visible feature captions, got ${result.features}`);
    equal(result.collision,false);
    equal(result.sourceVisible,true);
  };
  await canvas.locator('[data-geo-caption="feature"]').first().waitFor();
  await checkMapLabels(3);
  const mapView=await canvas.locator('svg').getAttribute('viewBox');
  await window.locator('#zoomIn').click();
  await window.waitForFunction(old=>document.querySelector('#canvas svg').getAttribute('viewBox')!==old,mapView);
  await checkMapLabels(1);
  check('map feature and city captions avoid other labels and canvas controls at two zoom levels');

  if (process.env.ATLAS_TEST_DEMO) {
    const demo = path.join(scratch, 'mayak.atlas');
    await copyFile(path.resolve(process.env.ATLAS_TEST_DEMO), demo);
    await app.evaluate((_electron, file) => { globalThis.atlasTestFiles.read = file; }, demo);
    await fileMenu();
    await window.locator('#nativeOpen').click();
    await status(window, 'Проєкт відкрито');
    equal(await window.locator('#tabs button').count(), 12);
    const visit = name => window.locator('#tabs button').filter({hasText:name}).click();
    await visit('Типи діаграм');
    equal(await canvas.locator('[data-kind="visual"]').count(), 6);
    await visit('План приміщення');
    ok(await canvas.locator('[data-kind="planMark"]').count() >= 18);
    await visit('PNG-підкладка');
    equal(await canvas.locator('image').count(), 1);
    await visit('Зв’язки');
    const pictured = canvas.locator('[data-kind="shape"]').filter({hasText:'Марія Левченко'});
    equal(await pictured.locator('image').count(), 1);
    await window.keyboard.press('Control+f');
    await window.locator('.atlas-search[open] input').fill('Марія Левченко');
    await window.locator('.atlas-search-results button').filter({hasText:'Зв’язки'}).click();
    if(!await window.locator('.panel.right').isVisible())await window.locator('#workspaceProperties').click();
    await window.locator('.atlas-context-action').click();
    const card = window.locator('.object-card-dialog[open]');
    await card.waitFor();
    await card.locator('[data-card=label]').fill('Марія QA');
    await card.locator('[data-card=shape]').selectOption('round');
    await card.locator('[data-card=display]').selectOption('detailed');
    await card.locator('[data-card=summary]').fill('Опис на схемі <QA>');
    await card.locator('[data-card=description]').fill('Private QA notes');
    await card.locator('[data-card=save]').click();
    await card.waitFor({state:'hidden'});
    equal(await window.locator('.atlas-context-title').textContent(), 'Марія QA');
    const detailed=canvas.locator('[data-card-view=detailed]').filter({hasText:'Марія QA'});
    await detailed.waitFor();
    ok((await detailed.textContent()).includes('Опис на схемі <QA>'));
    ok(!(await detailed.textContent()).includes('Private QA notes'));
    equal(await detailed.locator('image').count(),1);
    await window.locator('#nativeSave').click();
    await status(window, 'Проєкт збережено');
    const {project}=await decodeProject(await readFile(demo));
    ok(project.entities.some(e=>e.label==='Марія QA'));
    ok(project.sheets.some(s=>s.elements.some(e=>e.cardDisplay?.summary==='Опис на схемі <QA>')));
    equal(project.sheets.length, 12);
    check('Mayak feature-demo opens, renders media, charts and plan, and saves a card edit');
  }

  await window.locator('#addSheet').click();
  await window.locator('[data-pick-module="LINK"]').click();
  await window.locator('#emptyCanvasAction').click();
  await window.locator('#canvasLabel').fill('Олена');
  await window.locator('#canvasLabel').press('Enter');
  await window.locator('#nodePlus').click();
  await window.locator('#linkCategory').selectOption('Організація');
  await window.locator('#linkName').fill('Студія');
  await window.locator('#linkSuggestions button').first().click();
  await window.locator('#linkRelationSave').click();
  await canvas.locator('[data-kind="connector"]').waitFor({state:'attached'});
  equal(await canvas.locator('[data-card-view="detailed"]').count(),2);
  await window.locator('#undo').click();
  equal(await canvas.locator('[data-kind="connector"]').count(),0);
  equal(await canvas.locator('[data-card-view="detailed"]').count(),1);
  check('first LINK card and atomic creation of its neighbour in packaged Studio');
  await window.locator('#graphToolsToggle').waitFor({state:'visible'});
  await window.locator('#graphToolsToggle').click();
  await window.locator('#linkGraphTools').waitFor({state:'visible'});
  await window.locator('#graphStats').filter({hasText:'1 об’єктів'}).waitFor();
  await window.locator('#graphToolsToggle').click();
  await window.locator('#linkGraphTools').waitFor({state:'hidden'});
  check('graph analytics opens and closes in packaged LINK workspace');

  await window.locator('#redo').click();await window.locator('#fit').click();
  // Three card presentations, real image upload, exact crop, and undo/redo.
  await canvas.locator('[data-card-view="detailed"]').first().click();
  if(!await window.locator('.panel.right').isVisible())await window.locator('#workspaceProperties').click();
  await window.locator('.atlas-context-action').click();
  const portraitDialog=window.locator('.object-card-dialog[open]');
  await portraitDialog.locator('[data-card=file]').setInputFiles({name:'portrait.png',mimeType:'image/png',buffer:Buffer.from(fixtureTile(),'base64')});
  await portraitDialog.locator('[data-card=preview]:not([hidden])').waitFor();
  await portraitDialog.locator('[data-card=summary]').fill('Деталі QA');
  await portraitDialog.locator('[data-card=display]').selectOption('minimal');
  await portraitDialog.locator('[data-card=minimalShape]').selectOption('circle');
  await portraitDialog.locator('[data-card=save]').click();
  const minimal=canvas.locator('[data-card-view="minimal"]');
  await minimal.waitFor({state:'attached'});
  equal(await minimal.locator('image').count(),1);
  ok(!(await minimal.textContent()).includes('Деталі QA'));
  await window.locator('.atlas-context-action').click();
  await portraitDialog.locator('[data-card=minimalShape]').selectOption('square');
  await portraitDialog.locator('[data-card=save]').click();
  const clip=()=>canvas.locator('clipPath[id$="-minimal-photo"]');
  equal(await clip().locator('rect').count(),1);
  await window.locator('#undo').click();equal(await clip().locator('ellipse').count(),1);
  await window.locator('#redo').click();equal(await clip().locator('rect').count(),1);
  await minimal.click();await window.locator('.atlas-context-action').click();
  await portraitDialog.locator('[data-card=display]').selectOption('compact');
  await portraitDialog.locator('[data-card=save]').click();
  equal(await canvas.locator('[data-card-view="compact"] image').count(),1);
  await window.locator('.atlas-context-action').click();
  await portraitDialog.locator('[data-card=display]').selectOption('detailed');
  equal(await portraitDialog.locator('[data-card=summary]').inputValue(),'Деталі QA');
  await portraitDialog.locator('[data-card=save]').click();
  await portraitDialog.waitFor({state:'hidden'});
  equal(await canvas.locator('[data-card-view="detailed"]').count(),2);
  check('minimal circular/square portrait, standard and detailed cards preserve data and undo/redo');
  const cards=canvas.locator('[data-card-view="detailed"]');
  await cards.first().click();
  equal(await portraitDialog.count(),0,'Single selection after card save must not reopen the editor');
  await cards.last().click({modifiers:['Shift']});
  equal(await portraitDialog.count(),0,'Shift-selection must not open a card editor');
  const quickSize=window.locator('#quickSize');
  const titleSizes=()=>cards.evaluateAll(nodes=>nodes.map(n=>n.querySelector('text[data-text-part="title"]')?.getAttribute('font-size')));
  const previousSizes=await titleSizes();
  await window.locator('#textScope').selectOption('title');
  await quickSize.fill('16');await quickSize.press('Enter');
  deepEqual(await titleSizes(),['16','16']);
  await window.keyboard.press('Control+z');
  deepEqual(await titleSizes(),previousSizes);
  check('two titles in one edit and one undo');
  await window.locator('#selectionGroup').click();
  await window.locator('#groupName').fill('Логістика');
  await window.locator('#groupName').press('Enter');
  equal(await canvas.locator('[data-kind="group"]').count(),1);
  await window.locator('#undo').click();equal(await canvas.locator('[data-kind="group"]').count(),0);
  await window.locator('#redo').click();equal(await canvas.locator('[data-kind="group"]').count(),1);
  check('named color group and atomic undo/redo in packaged Studio');

  await window.locator('#addSheet').click();await window.locator('[data-pick-module="TIME"]').click();
  await window.keyboard.press('F1');
  equal(await window.locator('#guideTopics [aria-current=true]').getAttribute('data-lesson'),'TIME');
  await window.keyboard.press('Escape');
  await window.locator('#workspacePanels').click();
  await window.locator('#taskHome [data-task="ts-gapdays"]').click();
  ok(await window.locator('#ts-gapdays').isVisible());
  ok(!await window.locator('#ts-participants').isVisible());
  await window.locator('#taskBack').click();
  await window.locator('#taskHome [data-task="!timeQuickAdd"]').click();
  const eventDialog=window.locator('.time-event-dialog[open]'),ef=k=>eventDialog.locator('[data-event="'+k+'"]');
  await ef('label').fill('Timed QA event');await ef('kind').selectOption('interval');
  await ef('day').fill('2026-12-17');await ef('clock').fill('09:15:30.1');await ef('zone').fill('+02:00');
  await ef('end').fill('2026-12-17');await ef('end-clock').fill('11:45:59.999');await ef('end-zone').fill('+02:00');
  await ef('confidence').selectOption('confirmed');
  await ef('photo').setInputFiles({name:'event.png',mimeType:'image/png',buffer:Buffer.from(fixtureTile(),'base64')});
  await eventDialog.locator('[data-event=preview]:not([hidden])').waitFor();
  equal(await ef('clock').inputValue(),'09:15:30.1');equal(await ef('zone').inputValue(),'+02:00');
  equal(await ef('end-clock').inputValue(),'11:45:59.999');equal(await ef('end-zone').inputValue(),'+02:00');
  await ef('save').click();await eventDialog.waitFor({state:'hidden'});
  const event=canvas.locator('[data-kind="time"]').filter({hasText:'Timed QA event'});
  await event.waitFor({state:'attached'});
  match(await event.textContent(),/09:15:30\.1\+02:00/);
  match(await event.textContent(),/11:45:59\.999\+02:00/);
  equal(await event.locator('image').count(),1);
  await window.locator('#timeRange').click();await window.locator('#timeFilterPrecise').check();
  await window.locator('#timeFrom').fill('2026-12-17T10:00+02:00');await window.locator('#timeTo').fill('2026-12-17T11:00+02:00');
  await window.locator('#timeFilterSave').click();
  for(const mode of ['scale','lanes','cards']){
    await window.locator('#timeViewMenu summary').click();await window.locator('[data-time-view="'+mode+'"]').click();
    equal(await event.locator('image').count(),1);
    if(mode!=='cards'){equal(await canvas.locator('[data-clipped="start"]').count(),1);equal(await canvas.locator('[data-clipped="end"]').count(),1);}
  }
  await window.locator('#timeRange').click();ok(await window.locator('#timeFilterPrecise').isChecked());
  equal(await window.locator('#timeFrom').inputValue(),'2026-12-17T10:00+02:00');await window.locator('#timeFilterCancel').click();
  await event.dblclick();equal(await ef('clock').inputValue(),'09:15:30.1');equal(await ef('end-clock').inputValue(),'11:45:59.999');await ef('cancel').click();
  check('time precision, original UTC offsets, photo across views and clipped exact range');

  await window.locator('#addSheet').click();await window.locator('[data-pick-module="PLAN"]').click();
  await window.locator('#emptyCanvasAction').click();
  await canvas.dragTo(canvas,{sourcePosition:{x:170,y:180},targetPosition:{x:480,y:390}});
  await window.locator('#canvasLabel').press('Enter');
  const room=await canvas.locator('[data-kind="planMark"] polygon').first().boundingBox();
  await window.locator('[data-plan-tool="door"]').click();
  await window.mouse.move(room.x+room.width/2,room.y);
  await window.locator('[data-opening-preview]').waitFor({state:'attached'});
  await window.mouse.click(room.x+room.width/2,room.y);
  equal(await canvas.locator('[data-kind="planMark"]').count(),2);
  await window.locator('#undo').click();equal(await canvas.locator('[data-kind="planMark"]').count(),1);
  check('one-click opening placement and preview in packaged Studio');
  await window.mouse.click(room.x+room.width*.2,room.y+room.height*.2);
  const roomVertex=canvas.locator('[data-plan-vertex="2"]').first();
  await roomVertex.waitFor({state:'visible'});
  const initialVertex=await roomVertex.getAttribute('cx'),vertexBox=await roomVertex.boundingBox();
  await window.mouse.move(vertexBox.x+vertexBox.width/2,vertexBox.y+vertexBox.height/2);
  await window.mouse.down();await window.mouse.move(vertexBox.x+vertexBox.width/2+32,vertexBox.y+vertexBox.height/2+15);await window.mouse.up();
  ok(Number(await roomVertex.getAttribute('cx'))>Number(initialVertex));
  await window.locator('#undo').click();
  equal(await canvas.locator('[data-kind="planMark"] polygon').count(),1);
  check('plan vertex moves and is undoable');


  await window.locator('#addSheet').click();await window.locator('[data-pick-module="FREE"]').click();
  await window.locator('[data-free-tool="pencil"]').click();
  const pencilBox=await canvas.boundingBox();
  await window.mouse.move(pencilBox.x+160,pencilBox.y+210);await window.mouse.down();
  await window.mouse.move(pencilBox.x+290,pencilBox.y+250,{steps:20});
  await window.mouse.move(pencilBox.x+370,pencilBox.y+180,{steps:20});await window.mouse.up();
  equal(await canvas.locator('[data-kind="visual"]').count(),1);
  await window.locator('#undo').click();equal(await canvas.locator('[data-kind="visual"]').count(),0);
  check('mouse pencil creates an editable local vector stroke');
  await window.locator('[data-tool="rect"]').click();
  await canvas.click({position:{x:180,y:140}});
  await window.locator('#canvasLabel').fill('Resize verification');
  await window.locator('#canvasLabel').press('Enter');
  const frame=canvas.locator('[data-kind="shape"] rect').first();
  const dimensions=()=>frame.evaluate(e=>[Number(e.getAttribute('width')),Number(e.getAttribute('height'))]);
  const original=await dimensions(),handle=window.locator('#resizeShape');
  await handle.waitFor({state:'visible'});
  const hb=await handle.boundingBox();
  await window.mouse.move(hb.x+hb.width/2,hb.y+hb.height/2);
  await window.keyboard.down('Shift');
  await window.mouse.down();
  await window.mouse.move(hb.x+hb.width/2+45,hb.y+hb.height/2+30,{steps:6});
  await window.mouse.up();
  await window.keyboard.up('Shift');
  const resized=await dimensions();
  ok(resized[0]>original[0]);
  ok(Math.abs(resized[0]/resized[1]-original[0]/original[1])<0.02);
  await window.locator('#undo').click();deepEqual(await dimensions(),original);
  await window.locator('#redo').click();deepEqual(await dimensions(),resized);
  check('proportional mouse resize is an atomic undoable transaction');
  const tabCount=await window.locator('#tabs button').count();
  const originalSheetId=await window.locator('#tabs button.active').getAttribute('data-sheet-id');
  await window.locator('#sheetOptions').click();
  await window.locator('#workspaceRecordName').fill('Workspace verification');
  await window.locator('#workspaceRecordSave').click();
  equal(await window.locator('#tabs button.active span').textContent(),'Workspace verification');
  await window.locator('#tabs button.active').click({button:'right'});
  await window.locator('#workspaceRecordCopy').click();
  equal(await window.locator('#tabs button').count(),tabCount+1);
  ok((await window.locator('#tabs button.active span').textContent()).includes('копія'));
  equal(await canvas.locator('[data-kind="shape"]').count(),1);
  await window.locator('#sheetOptions').click();
  await window.locator('#workspaceRecordDelete').click();
  equal(await window.locator('#tabs button').count(),tabCount);
  await window.locator('#undo').click();
  equal(await window.locator('#tabs button').count(),tabCount+1);
  await window.locator('#redo').click();
  equal(await window.locator('#tabs button').count(),tabCount);
  await window.locator('#tabs button[data-sheet-id="'+originalSheetId+'"]').click();
  // Access layer management through the existing canvas context menu.
  await canvas.click({button:'right',position:{x:90,y:315}});
  await window.locator('#canvasMenu [data-action="layers"]').click();
  if(!await window.locator('#layerTools').evaluate(e=>e.open))await window.locator('#layerTools summary').click();
  const initialLayers=await window.locator('#layers .layer').count();
  await window.locator('#layerOptions').click();
  await window.locator('#workspaceRecordCopy').click();
  equal(await window.locator('#layers .layer').count(),initialLayers+1);
  equal(await canvas.locator('[data-kind="shape"]').count(),2);
  await window.locator('#layerOptions').click();
  await window.locator('#workspaceRecordDelete').click();
  equal(await window.locator('#layers .layer').count(),initialLayers);
  equal(await canvas.locator('[data-kind="shape"]').count(),2);
  await window.locator('#undo').click();equal(await window.locator('#layers .layer').count(),initialLayers+1);
  check('sheet rename, copy, delete and layer copy/merge survive undo/redo');



  ok(!(await readdir(scratch)).some(name => name.endsWith('.tmp')));
  deepEqual(errors, []);
  deepEqual(requests, []);
  check('no renderer errors, temporary files or network requests observed');
  console.log(passed + ' native Studio scenarios passed on ' + process.platform);
} finally {
  try {
    if (app) {
      await app.evaluate(({ app }) => app.exit(0)).catch(() => {});
      await app.close();
    }
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}
