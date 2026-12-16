const { app, BrowserWindow, dialog, ipcMain, net, protocol, session } = require('electron')
const fs = require('node:fs/promises')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { randomUUID } = require('node:crypto')

const origin = 'atlas://studio'
const dist = path.resolve(__dirname, '../dist')
const editorBridge = () => import('../src/core/editor-bridge.mjs')
const exportLimit = 100 * 1024 * 1024
const formats = new Set(['.png', '.svg', '.pdf', '.html', '.geojson', '.atlas-template', '.jpg', '.graphml', '.drawio'])
let window
const printDocuments=new Map()
// The separately staged engineering package uses the new studio by default.
// Existing legacy packages keep the prior launch path and profile.
const engineering=require('../package.json').atlasEngineering===true
const nextStudio=engineering||process.argv.includes('--studio-next')||(process.defaultApp&&!process.argv.includes('--legacy'))
if(engineering&&app.isPackaged){
  try{require('./profile.cjs').prepareProfile(app)}catch(err){
    dialog.showErrorBox('ATLAS Engineering','Не вдалося підготувати папку профілю: '+err.message)
    app.exit(1)
    return
  }
}
const recoveryRoot=()=>path.join(app.getPath('userData'),'recovery')
let studioFiles, fileDialogBusy=false
const studioModules=new Set(['ids','project','history','commands','arrange','groups','appearance','presentation','render','text-fit','canvas','drag','routing','link','link-layout','geo','geo-render','geo-labels','geo-land','utm','geo-basemap','osm','geo-meta','geo-import','time-structure','time-render','flow-plan','flow-plan-render','info-free','info-free-render','text-parser','smart-paste','wizard','components','review','export-tools','show','show-settings','demo-project','media','object-card'])

protocol.registerSchemesAsPrivileged([{
  scheme: 'atlas',
  privileges: { standard: true, secure: true, supportFetchAPI: true, codeCache: true },
}])

function authorize(event) {
  const sender = event.senderFrame
  if (!window || !sender || event.sender !== window.webContents || sender.parent ||
      new URL(sender.url).hostname !== 'studio' || new URL(sender.url).protocol !== 'atlas:') {
    throw new Error('Invalid ATLAS window')
  }
}

function safeName(name, fallback, allowed) {
  if (typeof name !== 'string') throw new Error('Invalid filename')
  const base = path.win32.basename(name).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').slice(0, 160)
  return allowed.has(path.extname(base).toLowerCase()) ? base : fallback
}

async function atomicWrite(destination, data) {
  const tmp = path.join(path.dirname(destination), '.atlas-' + randomUUID() + '.tmp')
  try {
    const handle = await fs.open(tmp, 'wx')
    try { await handle.writeFile(data); await handle.sync() }
    finally { await handle.close() }
    await fs.rename(tmp, destination)
  } finally { await fs.rm(tmp, { force:true }) }
}

function authorizeNext(event) {
  authorize(event)
  if(!nextStudio || new URL(event.senderFrame.url).pathname!=='/studio/index.html')throw Error('Invalid studio window')
}
let osmService,osmSession,osmDialogBusy=false,osmLiveConsent=false
function getOsmSession(){
  if(osmSession)return osmSession
  osmSession=session.fromPartition('persist:atlas-osm-cache',{cache:true})
  osmSession.setPermissionRequestHandler((_wc,_perm,reply)=>reply(false))
  osmSession.setPermissionCheckHandler(()=>false)
  osmSession.webRequest.onBeforeRequest((details,reply)=>{
    const allowed=/^https:\/\/tile\.openstreetmap\.org\/\d+\/\d+\/\d+\.png$/.test(details.url)&&details.method==='GET'
    reply({cancel:!allowed})
  })
  return osmSession
}
ipcMain.handle('atlas:osm:view',async(event,tile)=>{
  authorizeNext(event)
  if(osmDialogBusy)throw Error('OSM request already in progress')
  osmDialogBusy=true
  try{
    const {validateTile}=await import('../src/core/osm.mjs')
    validateTile(tile)
    const answer=await dialog.showMessageBox(window,{type:'warning',buttons:['Скасувати','Показати OSM'],defaultId:0,cancelId:0,message:'Дозволити один запит карти OpenStreetMap?',detail:'OSM може отримати IP і координати ділянки у вигляді номера тайла. HTTP-кеш карти зберігається окремо на диску та не шифрується паролем проєкту. Не використовуйте для конфіденційних ділянок. Пакетного або офлайн-завантаження немає.'})
    if(answer.response!==1)return null
    authorizeNext(event)
    const {OsmService}=await import('./osm-service.mjs')
    osmService??=new OsmService((url,opts)=>getOsmSession().fetch(url,opts))
    return osmService.view(tile,{consent:true})
  }finally{osmDialogBusy=false}
})
ipcMain.handle('atlas:osm:visible',async(event,tiles)=>{
  authorizeNext(event);
  const {validateTileBatch}=await import('../src/core/osm.mjs');validateTileBatch(tiles);
  if(osmDialogBusy)throw Error('OSM request already in progress');
  osmDialogBusy=true;
  try{
    if(!osmLiveConsent){
      const answer=await dialog.showMessageBox(window,{type:'warning',buttons:['Лише офлайн','Дозволити онлайн-карту'],defaultId:0,cancelId:0,message:'Увімкнути інтерактивну карту OpenStreetMap на цей сеанс?',detail:'Під час панорамування та масштабування OSM отримує IP і номери видимих тайлів. Кеш не шифрується паролем проєкту. Не використовуйте для конфіденційних ділянок. Вимкнути онлайн-карту можна в меню підкладки.'});
      if(answer.response!==1)return null;
      authorizeNext(event);osmLiveConsent=true;
    }
    const {OsmService}=await import('./osm-service.mjs');
    osmService??=new OsmService((url,opts)=>getOsmSession().fetch(url,opts));
    return await osmService.visible(tiles,{consent:true});
  }finally{osmDialogBusy=false;}
})
ipcMain.handle('atlas:osm:clear-cache',async event=>{
  authorizeNext(event)
  if(osmDialogBusy)throw Error('OSM request already in progress')
  osmDialogBusy=true
  try{await getOsmSession().clearCache();return true}finally{osmDialogBusy=false}
})
async function nativeFileAction(event,action) {
  authorizeNext(event)
  if(fileDialogBusy)throw Error('File operation already in progress')
  fileDialogBusy=true
  try {
    const { StudioFiles }=await import('../desktop/studio-files.mjs')
    studioFiles??=new StudioFiles()
    return await action(studioFiles)
  }finally{fileDialogBusy=false}
}
ipcMain.handle('atlas:next:open',(event,password)=>nativeFileAction(event,async files=>{
  const result=await dialog.showOpenDialog(window,{properties:['openFile'],filters:[{name:'ATLAS',extensions:['atlas']}]})
  if(result.canceled||!result.filePaths.length)return null
  return files.load(result.filePaths[0],password)
}))
ipcMain.handle('atlas:next:save',(event,request,saveAs)=>nativeFileAction(event,async files=>{
  if(saveAs!==undefined&&typeof saveAs!=='boolean')throw Error('Invalid save mode')
  if(request?.token&&files.filename&&!saveAs)return files.save(files.filename,request)
  const name=safeName(String(request?.project?.title??'Atlas')+'.atlas','Atlas.atlas',new Set(['.atlas']))
  const result=await dialog.showSaveDialog(window,{defaultPath:name,filters:[{name:'ATLAS',extensions:['atlas']}]})
  if(result.canceled||!result.filePath)return null
  return files.save(result.filePath,request)
}))
ipcMain.handle('atlas:next:document',(event,language)=>nativeFileAction(event,async ()=>{
  if(!['eng','ukr','rus','ukr+rus+eng'].includes(language))throw Error('Invalid OCR language')
  const result=await dialog.showOpenDialog(window,{properties:['openFile'],filters:[{name:'DOCX / PDF / OCR',extensions:['docx','pdf','png','jpg','jpeg']}]})
  if(result.canceled||!result.filePaths.length)return null
  authorizeNext(event)
  const {readDocument,toolPaths}=await import('./document-import.mjs')
  const root=app.isPackaged?path.dirname(process.execPath):path.resolve(__dirname,'..')
  return readDocument(result.filePaths[0],{language,tools:toolPaths(process.platform,root)})
}))
ipcMain.handle('atlas:next:checkpoint',(event,request)=>nativeFileAction(event,files=>files.checkpoint(recoveryRoot(),request)))
ipcMain.handle('atlas:next:recover',(event,password)=>nativeFileAction(event,async files=>{
  const { checkedRecoveryPath,findRecovery }=await import('./studio-files.mjs')
  const latest=await findRecovery(recoveryRoot())
  if(!latest)throw Error('Знімків відновлення ще немає')
  const result=await dialog.showOpenDialog(window,{title:'Відновити проєкт із копії',defaultPath:latest,properties:['openFile'],filters:[{name:'ATLAS',extensions:['atlas']}]})
  if(result.canceled||!result.filePaths.length)return null
  return files.load(await checkedRecoveryPath(recoveryRoot(),result.filePaths[0]),password,{recovery:true})
}))
ipcMain.handle('atlas:next:clear',(event)=>nativeFileAction(event,files=>{files.clear();return true}))
async function offerSave(data, name, allowed, verifyDestination) {
  const extension = path.extname(name).slice(1)
  const result = await dialog.showSaveDialog(window, {
    defaultPath:name, filters:[{name:extension.toUpperCase(),extensions:[extension]}],
  })
  if (result.canceled || !result.filePath) return false
  if (!allowed.has(path.extname(result.filePath).toLowerCase())) throw new Error('Розширення файлу не відповідає формату')
  if (verifyDestination) await verifyDestination(result.filePath)
  await atomicWrite(result.filePath,data)
  return true
}

ipcMain.handle('atlas:open', async event => {
  authorize(event)
  if(nextStudio)throw Error('Legacy file API disabled in new studio')
  const result = await dialog.showOpenDialog(window,{
    properties:['openFile'],filters:[{name:'ATLAS',extensions:['atlas']}],
  })
  if (result.canceled || !result.filePaths.length) return null
  const filename = result.filePaths[0]
  const { readEditorDocument } = await editorBridge()
  return { name:path.basename(filename), text:await readEditorDocument(filename) }
})

ipcMain.handle('atlas:save', async (event, text, label) => {
  authorize(event)
  if(nextStudio)throw Error('Legacy file API disabled in new studio')
  const { encodeEditorDocument, assertEditorOverwrite } = await editorBridge()
  const bytes = await encodeEditorDocument(text)
  const allowed = new Set(['.atlas'])
  return offerSave(bytes,safeName(label,'Atlas.atlas',allowed),allowed,assertEditorOverwrite)
})

ipcMain.handle('atlas:export', (event, data, label) => {
  authorize(event)
  if (!(data instanceof Uint8Array) || data.byteLength > exportLimit) throw new Error('Результат перевищує 100 МБ')
  const name = safeName(label,'',formats)
  if (!name) throw new Error('Формат експорту не підтримується')
  return offerSave(data,name,new Set([path.extname(name).toLowerCase()]))
})

ipcMain.handle('atlas:next:vector-pdf',(event,pages)=>nativeFileAction(event,async ()=>{
  const {printDocument}=await import('./vector-pdf.mjs')
  const html=printDocument(pages)
  const route='/print/'+randomUUID()
  const printer=new BrowserWindow({show:false,webPreferences:{
    contextIsolation:true,sandbox:true,nodeIntegration:false,javascript:false,webSecurity:true,
  }})
  printer.webContents.setWindowOpenHandler(()=>({action:'deny'}))
  printer.webContents.on('will-navigate',event=>event.preventDefault())
  printDocuments.set(route,html)
  let data
  try {
    await printer.loadURL(origin+route)
    data=await printer.webContents.printToPDF({preferCSSPageSize:true,printBackground:true})
  } finally {
    printDocuments.delete(route)
    printer.destroy()
  }
  if(data.byteLength>exportLimit)throw Error('Результат перевищує 100 МБ')
  return offerSave(data,'atlas-vector.pdf',new Set(['.pdf']))
}))

function launch() {
  window = new BrowserWindow({
    title:'ATLAS', width:1460, height:960, minWidth:840, minHeight:580, backgroundColor:'#111318',
    autoHideMenuBar:true,
    webPreferences:{ preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,sandbox:true,nodeIntegration:false,
      webSecurity:true,allowRunningInsecureContent:false,webviewTag:false },
  })
  window.removeMenu()
  window.webContents.setWindowOpenHandler(() => ({action:'deny'}))
  window.webContents.on('will-navigate', (event) => event.preventDefault())
  window.webContents.on('will-attach-webview', (event) => event.preventDefault())
  if(nextStudio)window.webContents.on('will-prevent-unload',event=>{
    if(fileDialogBusy)return
    const choice=dialog.showMessageBoxSync(window,{
      type:'warning',buttons:['Повернутися','Закрити'],defaultId:0,cancelId:0,
      message:'Є незбережені зміни. Закрити ATLAS?',
    })
    if(choice===1)event.preventDefault()
  })
  window.on('closed', () => { window = null; studioFiles=undefined })
  void window.loadURL(origin + (nextStudio?'/studio/index.html':'/index.html'))
}

app.whenReady().then(() => {
  session.defaultSession.setPermissionRequestHandler((_wc,_perm,reply)=>reply(false))
  session.defaultSession.setPermissionCheckHandler(()=>false)
  session.defaultSession.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*','ws://*/*','wss://*/*','ftp://*/*']},
    (_details,reply)=>reply({cancel:true}))
  protocol.handle('atlas', async request => {
    try {
      const url = new URL(request.url)
      if (url.hostname !== 'studio' || request.method !== 'GET') return new Response(null,{status:404})
      if(nextStudio){
        const p=url.pathname
        if(printDocuments.has(p))return new Response(printDocuments.get(p),{headers:{'Content-Type':'text/html; charset=utf-8','X-Content-Type-Options':'nosniff'}})
        const allowed=p==='/studio/index.html'||p==='/studio/studio.mjs'||p==='/studio/link-panel.mjs'||p==='/studio/geo-panel.mjs'||p==='/studio/geo-live.mjs'||p==='/studio/time-structure-panel.mjs'||p==='/studio/flow-plan-panel.mjs'||p==='/studio/info-free-panel.mjs'||p==='/studio/text-parser-panel.mjs'||p==='/studio/wizard-panel.mjs'||p==='/studio/components-panel.mjs'||p==='/studio/review-panel.mjs'||p==='/studio/export-panel.mjs'||p==='/studio/show-panel.mjs'||p==='/studio/canvas-menu.mjs'||p==='/studio/workspace.mjs'||p==='/studio/media-panel.mjs'||p==='/studio/object-card.mjs'||(p.startsWith('/core/')&&p.endsWith('.mjs')&&studioModules.has(p.slice(6,-4)))
        if(!allowed)return new Response(null,{status:404})
        const file=path.resolve(__dirname,'../src',p.slice(1))
        return new Response(await fs.readFile(file),{headers:{'Content-Type':p.endsWith('.html')?'text/html; charset=utf-8':'text/javascript; charset=utf-8','X-Content-Type-Options':'nosniff',...(p.endsWith('.html')?{'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; img-src data: blob:; frame-ancestors 'none'; base-uri 'none'"}:{})}})
      }
      const full = path.resolve(dist, '.' + decodeURIComponent(url.pathname))
      const relative = path.relative(dist,full)
      if (relative !== 'index.html' && !/^assets[\\/][A-Za-z0-9_.-]+$/.test(relative)) {
        return new Response(null,{status:404})
      }
      return net.fetch(pathToFileURL(full).href,{bypassCustomProtocolHandlers:true})
    } catch { return new Response(null,{status:400}) }
  })
  launch()
  app.on('activate',()=>{if(!window)launch()})
})
app.on('window-all-closed',()=>{if(process.platform!=='darwin')app.quit()})
