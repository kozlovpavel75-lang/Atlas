const { app, BrowserWindow, dialog, ipcMain, net, protocol, session } = require('electron')
const fs = require('node:fs/promises')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { randomUUID } = require('node:crypto')

const origin = 'atlas://studio'
const dist = path.resolve(__dirname, '../dist')
const editorBridge = () => import('../src/core/editor-bridge.mjs')
const exportLimit = 100 * 1024 * 1024
const formats = new Set(['.png', '.svg', '.pdf', '.html', '.geojson', '.kml', '.gif', '.mp4', '.docx', '.pptx', '.xlsx', '.csv', '.json', '.atlas-template', '.jpg', '.graphml', '.drawio'])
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
const draftRecoveryRoot=()=>path.join(app.getPath('userData'),'draft-recovery')
let studioFiles, fileDialogBusy=false
const {isStudioAsset}=require('./studio-assets.cjs')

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

let activeLayout
ipcMain.handle('atlas:layout:cancel',event=>{
  authorize(event)
  activeLayout?.cancel()
})
ipcMain.handle('atlas:layout:optimize',(event,input)=>{
  authorize(event)
  if(!nextStudio||!input?.sheet||!Array.isArray(input.sheet.elements)||input.sheet.elements.length>6000||
     Buffer.byteLength(JSON.stringify(input))>12*1024*1024)throw Error('Завеликий запит компонування')
  activeLayout?.cancel()
  const {Worker}=require('node:worker_threads')
  const file=app.isPackaged?path.join(process.resourcesPath,'atlas-layout','desktop','optimizer.mjs'):path.join(__dirname,'optimizer.mjs')
  return new Promise((resolve,reject)=>{
    const worker=new Worker(file,{workerData:{atlasLayout:true,input},resourceLimits:{maxOldGenerationSizeMb:640}})
    let done=false
    function finish(error,result){
      if(done)return
      done=true
      clearTimeout(timer)
      if(activeLayout===job)activeLayout=null
      void worker.terminate()
      if(error)reject(new Error(error))
      else resolve(result)
    }
    const job=activeLayout={cancel:()=>finish('Обчислення скасовано')}
    const timer=setTimeout(()=>finish('Забагато зв’язків. Виділіть меншу групу карток.'),90000)
    worker.once('error',err=>finish(err.message))
    worker.once('message',m=>finish(m.error,m.result))
    worker.once('exit',()=>finish('Обчислення зупинено'))
  })
})
app.on('before-quit',()=>activeLayout?.cancel())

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
// Fixed providers only, no cookies, no redirects and no background requests.
ipcMain.handle('atlas:open-page',async(event,value)=>{
  authorizeNext(event);
  if(studioFiles?.protectedProject||typeof value!=='string'||value.length>2048)throw Error('Перехід недоступний');
  const u=new URL(value);
  if(u.protocol!=='https:'||u.username||u.password)throw Error('Дозволено лише HTTPS без логіна й пароля');
  const answer=await dialog.showMessageBox(window,{type:'question',buttons:['Скасувати','Відкрити в браузері'],defaultId:0,cancelId:0,message:'Відкрити '+u.hostname+'?',detail:u.href});
  authorizeNext(event);
  if(answer.response===1&&!studioFiles?.protectedProject)await require('electron').shell.openExternal(u.href);
});
const geoCache=new Map();
let geoRequestBusy=false,lastGeoRequest=0;
ipcMain.handle('atlas:geo:query',async(event,kind,value)=>{
  authorizeNext(event);
  if(studioFiles?.protectedProject)throw Error('Для захищеного проєкту мережеві запити вимкнені');
  if(geoRequestBusy)throw Error('Попередній запит ще виконується');
  let url,summary;
  if(kind==='Nominatim'&&typeof value==='string'&&value.trim().length>=3&&value.length<=240&&!/[\x00-\x1f]/.test(value)){
    url='https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&accept-language=uk&q='+encodeURIComponent(value.trim());
    summary=value.trim();
  }else if(kind==='OSRM'&&Array.isArray(value)&&value.length>=2&&value.length<=12&&value.every(p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)&&Math.abs(p[0])<=180&&Math.abs(p[1])<=85)){
    summary=value.map(p=>p.map(c=>c.toFixed(6)).join(',')).join(';');
    url='https://router.project-osrm.org/route/v1/driving/'+summary+'?overview=simplified&geometries=geojson&steps=false';
  }else throw Error('Перевірте назву або координати');
  if(geoCache.has(url))return geoCache.get(url);
  geoRequestBusy=true;
  try{
    const reply=await dialog.showMessageBox(window,{type:'warning',buttons:['Скасувати','Надіслати один запит'],defaultId:0,cancelId:0,message:'Передати дані до '+new URL(url).hostname+'?',detail:summary+'\nНе передавайте службову або приватну інформацію.'});
    if(reply.response!==1)return null;
    authorizeNext(event);
    if(studioFiles?.protectedProject)throw Error('Захищений проєкт');
    if(Date.now()-lastGeoRequest<1200)throw Error('Зачекайте дві секунди');
    lastGeoRequest=Date.now();
    const response=await fetch(url,{redirect:'error',credentials:'omit',signal:AbortSignal.timeout(15000),headers:{Accept:'application/json','User-Agent':'ATLAS-Engineering/1.0 (+https://github.com/kozlovpavel75-lang/Atlas)'}});
    if(!response.ok)throw Error('Сервіс повернув HTTP '+response.status);
    let size=0;const chunks=[];
    for await(const part of response.body){
      if((size+=part.byteLength)>2000000)throw Error('Відповідь завелика');
      chunks.push(part);
    }
    const text=Buffer.concat(chunks).toString('utf8');
    JSON.parse(text);
    if(geoCache.size>=16)geoCache.delete(geoCache.keys().next().value);
    geoCache.set(url,text);return text;
  }finally{geoRequestBusy=false;}
});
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
  try{geoCache.clear();await getOsmSession().clearCache();return true}finally{osmDialogBusy=false}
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
  if(request?.token&&files.filename&&!saveAs)return files.save(files.filename,request,{draftRoot:draftRecoveryRoot()})
  const name=safeName(String(request?.project?.title??'Atlas')+'.atlas','Atlas.atlas',new Set(['.atlas']))
  const result=await dialog.showSaveDialog(window,{defaultPath:name,filters:[{name:'ATLAS',extensions:['atlas']}]})
  if(result.canceled||!result.filePath)return null
  return files.save(result.filePath,request,{draftRoot:draftRecoveryRoot()})
}))
ipcMain.handle('atlas:plan:page',(event,data,page)=>nativeFileAction(event,async()=>{
  if(!(data instanceof Uint8Array)||data.length>6*1024*1024||!Number.isInteger(page)||page<1||page>500)throw Error('Перевірте PDF та номер сторінки');
  const bytes=Buffer.from(data);
  if(bytes.subarray(0,5).toString()!=='%PDF-')throw Error('Очікується файл PDF');
  const {toolPaths,runLocal}=await import('./document-import.mjs');
  const tools=toolPaths(process.platform,app.isPackaged?path.dirname(process.execPath):path.resolve(__dirname,'..'));
  if(!tools.raster)throw Error('Для PDF потрібен Poppler');
  const n=String(page);
  try{return await runLocal(tools.raster,['-f',n,'-l',n,'-scale-to','2200','-singlefile','-png','-'],bytes,{timeout:30000,maxBytes:6*1024*1024});}
  catch{throw Error('Не вдалося прочитати сторінку. Перевірте Poppler, PDF та номер сторінки.');}
}));
ipcMain.handle('atlas:diagram:words',(event,data,language)=>nativeFileAction(event,async()=>{
  if(!['ukr','eng','rus','ukr+rus+eng'].includes(language)||!(data instanceof Uint8Array)||data.length<33||data.length>18*1024*1024)throw Error('Некоректне зображення');
  const bytes=Buffer.from(data);
  if(bytes.subarray(0,8).toString('hex')!=='89504e470d0a1a0a'||bytes.toString('ascii',12,16)!=='IHDR'||[16,20].some(i=>!bytes.readUInt32BE(i)||bytes.readUInt32BE(i)>2048))throw Error('Потрібен PNG до 2048 × 2048');
  const {toolPaths,runLocal}=await import('./document-import.mjs');
  const tools=toolPaths(process.platform,app.isPackaged?path.dirname(process.execPath):path.resolve(__dirname,'..'));
  if(!tools.ocr)throw Error('Для підписів потрібен локальний Tesseract');
  const args=['stdin','stdout','-l',language,'--psm','11',...(tools.tessdata?['--tessdata-dir',tools.tessdata]:[]),'-c','tessedit_create_tsv=1'];
  const output=await runLocal(tools.ocr,args,bytes,{timeout:30000,maxBytes:2000000});
  return new TextDecoder().decode(output);
}));
ipcMain.handle('atlas:next:document',(event,language)=>nativeFileAction(event,async ()=>{
  if(!['eng','ukr','rus','ukr+rus+eng'].includes(language))throw Error('Invalid OCR language')
  const result=await dialog.showOpenDialog(window,{properties:['openFile'],filters:[{name:'DOCX / PDF / OCR',extensions:['docx','pdf','png','jpg','jpeg']}]})
  if(result.canceled||!result.filePaths.length)return null
  authorizeNext(event)
  const {readDocument,toolPaths}=await import('./document-import.mjs')
  const root=app.isPackaged?path.dirname(process.execPath):path.resolve(__dirname,'..')
  return readDocument(result.filePaths[0],{language,tools:toolPaths(process.platform,root)})
}))
ipcMain.handle('atlas:next:checkpoint',(event,request)=>nativeFileAction(event,files=>request?.token===null?files.checkpoint(draftRecoveryRoot(),request,{allowDraft:true}):files.checkpoint(recoveryRoot(),request)))
ipcMain.handle('atlas:next:recover',(event,password)=>nativeFileAction(event,async files=>{
  const { checkedRecoveryPath,latestRecovery }=await import('./studio-files.mjs')
  const latest=await latestRecovery([recoveryRoot(),draftRecoveryRoot()])
  if(!latest)throw Error('Знімків відновлення ще немає')
  const result=await dialog.showOpenDialog(window,{title:'Відновити проєкт із копії',defaultPath:latest,properties:['openFile'],filters:[{name:'ATLAS',extensions:['atlas']}]})
  if(result.canceled||!result.filePaths.length)return null
  let filename;try{filename=await checkedRecoveryPath(recoveryRoot(),result.filePaths[0])}catch{filename=await checkedRecoveryPath(draftRecoveryRoot(),result.filePaths[0])}
  return files.load(filename,password,{recovery:true})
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
  const save=()=>offerSave(data,name,new Set([path.extname(name).toLowerCase()]))
  return nextStudio?nativeFileAction(event,save):save()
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
    if(pages.some(p=>typeof p?.svg==='string'&&p.svg.includes('data:image/'))){
      await new Promise(resolve=>setTimeout(resolve,150))
    }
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
        if(!isStudioAsset(p))return new Response(null,{status:404})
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

