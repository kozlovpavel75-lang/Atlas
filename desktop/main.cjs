const { app, BrowserWindow, dialog, ipcMain, net, protocol, session } = require('electron')
const fs = require('node:fs/promises')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { randomUUID } = require('node:crypto')

const origin = 'atlas://studio'
const dist = path.resolve(__dirname, '../dist')
const editorBridge = () => import('../src/core/editor-bridge.mjs')
const exportLimit = 100 * 1024 * 1024
const formats = new Set(['.png', '.svg', '.pdf', '.html', '.geojson'])
let window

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

function launch() {
  window = new BrowserWindow({
    title:'ATLAS', width:1460, height:960, minWidth:840, minHeight:580, backgroundColor:'#151a1d',
    autoHideMenuBar:true,
    webPreferences:{ preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,sandbox:true,nodeIntegration:false,
      webSecurity:true,allowRunningInsecureContent:false,webviewTag:false },
  })
  window.removeMenu()
  window.webContents.setWindowOpenHandler(() => ({action:'deny'}))
  window.webContents.on('will-navigate', (event) => event.preventDefault())
  window.webContents.on('will-attach-webview', (event) => event.preventDefault())
  window.on('closed', () => { window = null })
  void window.loadURL(origin + '/index.html')
}

app.whenReady().then(() => {
  session.defaultSession.setPermissionRequestHandler((_wc,_perm,reply)=>reply(false))
  session.defaultSession.setPermissionCheckHandler(()=>false)
  session.defaultSession.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*','ws://*/*','wss://*/*','ftp://*/*']},
    (_details,reply)=>reply({cancel:true}))
  protocol.handle('atlas', request => {
    try {
      const url = new URL(request.url)
      if (url.hostname !== 'studio' || request.method !== 'GET') return new Response(null,{status:404})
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
