import { _electron } from 'playwright';
import { createRequire } from 'node:module';
import { mkdtemp, rm, writeFile, stat } from 'node:fs/promises';
import { cpus, release, tmpdir, totalmem } from 'node:os';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { encodeProject } from '../src/core/container.mjs';
import { createProject, makeEntity } from '../src/core/project.mjs';
import { previewLayout } from '../src/core/wizard.mjs';

const require = createRequire(import.meta.url);
const root = await mkdtemp(path.join(tmpdir(), 'atlas-desktop-bench-'));
const dataFile = path.join(root, 'workload.atlas');
const exportFile = path.join(root, 'workload.svg');
const round = n => Math.round(n * 10) / 10;
const scenarios = process.argv.slice(2);
let app;

function makeDiagram(nodes, clustered) {
  const project = createProject('Load fixture', 'FLOW');
  const s = project.sheets[0], layerId = s.layers[0].id;
  for (let i = 0; i < nodes; i++) {
    const x = i % 100 * (clustered ? 10 : 180), y = Math.floor(i / 100) * (clustered ? 7 : 100);
    s.elements.push({id:'n'+i,kind:'shape',layerId,label:'Node '+i,resourceIds:[],geometry:{x,y,w:clustered?8:120,h:clustered?6:64}});
    if (i) s.elements.push({id:'e'+i,kind:'connector',layerId,from:'n'+(i-1),to:'n'+i,resourceIds:[]});
  }
  return project;
}
async function applicationMemory() {
  return app.evaluate(({ app }) => {
    const metrics = app.getAppMetrics();
    return metrics.some(m => !Number.isFinite(m.memory?.workingSetSize)) ? null
      : Math.round(metrics.reduce((sum,m)=>sum+m.memory.workingSetSize,0)/1024);
  });
}
async function runScenario(label, project) {
  let phase = 'encode';
  try {
    const start = performance.now();
    const bytes = await encodeProject(project);
    await writeFile(dataFile,bytes);
    const fixtureWriteMs = round(performance.now()-start);
    phase = 'open';
    const t = performance.now();
    await window.locator('#nativeOptions summary').click();
    await window.locator('#nativeOpen').click();
    await window.locator('#status').filter({hasText:'Проєкт відкрито'}).waitFor({timeout:15000});
    const openMs = round(performance.now()-t);
    phase = 'interaction';
    const result = await window.evaluate(async label => {
      const canvas = document.querySelector('#canvas');
      const bounds=canvas.getBoundingClientRect();
      const options={clientX:bounds.left+bounds.width/2,clientY:bounds.top+bounds.height/2,cancelable:true};
      if (label==='scattered-10000') for(let i=0;i<8;i++)canvas.dispatchEvent(new WheelEvent('wheel',{deltaY:-240,...options}));
      const samples = [];
      for (let i=0;i<12;i++) {
        await new Promise(resolve=>requestAnimationFrame(resolve));
        const start=performance.now();
        canvas.dispatchEvent(new WheelEvent('wheel',{deltaY:i%2?32:-32,...options}));
        await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
        samples.push(performance.now()-start);
      }
      samples.sort((a,b)=>a-b);
      return {nodesPainted:canvas.querySelectorAll('[data-kind="shape"]').length,edgesPainted:canvas.querySelectorAll('[data-kind="connector"]').length,
        medianFrameMs:samples[5],p95FrameMs:samples[Math.ceil(samples.length*.95)-1]};
    }, label);
    const rssMiB = await applicationMemory();
    phase = 'save';
    const saveAt = performance.now();
    await window.locator('#nativeSave').click();
    await window.locator('#status').filter({hasText:'Проєкт збережено'}).waitFor({timeout:20000});
    const saveMs = round(performance.now()-saveAt);
    phase = 'layout';
    const beforeLayout = performance.now();
    let layout;
    try { previewLayout(project,project.sheets[0].id); layout=round(performance.now()-beforeLayout); }
    catch (error) { layout=error.message; }
    phase = 'export';
    const exportAt = performance.now();
    await window.locator('#outputMenu summary').click();
    await window.locator('#export').click();
    await window.locator('#status').filter({hasText:'Експорт завершено'}).waitFor({timeout:20000});
    console.log(JSON.stringify({label,projectBytes:bytes.length,fixtureWriteMs,openMs,rssMiB,...result,saveMs,layout,exportMs:round(performance.now()-exportAt),exportBytes:(await stat(exportFile)).size}));
  } catch (error) {
    console.log(JSON.stringify({label,blockedAt:phase,error:error.message.split('\n')[0],status:await window.locator('#status').textContent()}));
  }
}

let window;
try {
  const t=performance.now();
  app=await _electron.launch({executablePath:require('electron'),args:[
    ...(process.platform==='linux'?['--headless','--ozone-platform=headless','--disable-gpu']:[]),
    '--user-data-dir='+path.join(root,'state'),'.',
  ],timeout:30000});
  window=await app.firstWindow();
  window.setDefaultTimeout(16000);
  await window.locator('#canvas svg').waitFor();
  if(await window.locator('.module-picker[open]').count())await window.locator('[data-pick-module="FLOW"]').click();
  console.log(JSON.stringify({platform:process.platform,os:release(),cpu:cpus()[0]?.model,ramGiB:round(totalmem()/2**30),startMs:round(performance.now()-t),emptyRssMiB:await applicationMemory(),
    viewport:await window.evaluate(()=>({width:innerWidth,height:innerHeight,dpi:devicePixelRatio})),
    sample:'Native Electron, synthetic wheel events, two animation frames; file picker selection automated, no physical Windows or cold OS cache.'}));
  await app.evaluate(({dialog},{dataFile,exportFile})=>{
    dialog.showOpenDialog=async()=>({canceled:false,filePaths:[dataFile]});
    dialog.showSaveDialog=async()=>({canceled:false,filePath:exportFile});
  },{dataFile,exportFile});
  await window.evaluate(()=>{window.confirm=()=>true;});
  if(!scenarios.length||scenarios.includes('diagram')){
    await runScenario('scattered-10000',makeDiagram(10000,false));
    await runScenario('visible-10000',makeDiagram(10000,true));
  }
  if(!scenarios.length||scenarios.includes('facts')){
    const big=createProject('Fact workload','LINK');
    const start=performance.now();
    big.entities=Array.from({length:100000},(_,i)=>({...makeEntity('Entity '+i,'Fixture'),id:'n'+i}));
    big.relations=Array.from({length:500000},(_,i)=>({
      id:'r'+i,from:'n'+(i%100000),to:'n'+((i+1)%100000),type:'fixture',label:'Related',
      direction:'directed',confidence:'confirmed',sourceIds:[],resourceIds:[],
    }));
    console.log(JSON.stringify({label:'fact-generator',elapsedMs:round(performance.now()-start),entities:big.entities.length,relations:big.relations.length}));
    await runScenario('100000 entities / 500000 relations',big);
  }
} finally {
  if(app)await app.close();
  await rm(root,{recursive:true,force:true});
}
