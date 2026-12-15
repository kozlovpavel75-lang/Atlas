import { _electron } from 'playwright'
import { createRequire } from 'node:module'
import { deepEqual, equal, ok } from 'node:assert/strict'
import { copyFile, mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { decodeEditorDocument } from '../src/core/editor-bridge.mjs'

const require = createRequire(import.meta.url)
const scratch = await mkdtemp(path.join(tmpdir(),'atlas-desktop-smoke-'))
const nativeSave = path.join(scratch,'demo.atlas')
const nativeExport = path.join(scratch,'demo.svg')
let app
try {
  const headless = process.platform === 'linux' ? ['--headless','--ozone-platform=headless'] : []
  app = await _electron.launch({executablePath:require('electron'),args:[...headless,'--user-data-dir='+path.join(scratch,'state'),'--legacy','.'],timeout:24000})
  await app.evaluate(({dialog},paths)=>{
    dialog.showSaveDialog = async (_win,options) => ({
      canceled:false, filePath:options.defaultPath.endsWith('.atlas') ? paths.save : paths.export,
    })
    dialog.showOpenDialog = async () => ({canceled:false,filePaths:[paths.save]})
  },{save:nativeSave,export:nativeExport})
  const window = await app.firstWindow({timeout:12000})
  const failures = []
  window.on('pageerror', error => failures.push(error.message))
  const demo = window.getByRole('button',{name:'Демо-проєкт',exact:true})
  await demo.click()
  equal(window.url(),'atlas://studio/index.html')
  const isolation = await window.evaluate(()=>({
    open:typeof globalThis.atlasDesktop?.openProject, electron:typeof globalThis.require,
    process:typeof globalThis.process,
  }))
  deepEqual(isolation,{open:'function',electron:'undefined',process:'undefined'})
  await window.getByRole('button',{name:'Зберегти проєкт',exact:true}).click()
  await window.getByRole('status').filter({hasText:'Проєкт збережено'}).waitFor()
  const bytes = await readFile(nativeSave)
  equal(bytes.subarray(0,8).toString(),'ATLAS2\r\n')
  const data = JSON.parse(await decodeEditorDocument(bytes))
  equal(data.sheets.length,2)
  equal(data.sheets[0].nodes.length,6)
  ok(!(await readdir(scratch)).some(name=>name.endsWith('.tmp')))
  await window.getByRole('button',{name:'Експорт',exact:true}).click()
  await window.getByLabel('Формат',{exact:true}).selectOption('svg')
  await window.getByRole('button',{name:'Зберегти аркуш',exact:true}).click()
  await window.getByRole('status').filter({hasText:'Експорт завершено'}).waitFor()
  ok((await readFile(nativeExport,'utf8')).includes('Зафіксувати джерело'))
  await window.getByRole('button',{name:'Відкрити проєкт',exact:true}).click()
  await window.getByRole('status').filter({hasText:'Проєкт відкрито'}).waitFor()
  await window.getByRole('tab',{name:'Огляд території',exact:true}).click()
  await window.getByLabel('Інтерактивна карта',{exact:true}).waitFor()
  deepEqual(failures,[])
  if(process.env.ATLAS_WRITE_DEMO) await copyFile(nativeSave,process.env.ATLAS_WRITE_DEMO)
  console.log('Desktop smoke passed: secure local protocol, isolation, native-dialog IPC, project bytes, SVG, reopen and GEO.')
} finally {
  if (app) await app.close()
  await rm(scratch,{recursive:true,force:true})
}
