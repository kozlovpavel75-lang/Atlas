const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('atlasDesktop', Object.freeze({
  openProject: () => ipcRenderer.invoke('atlas:open'),
  saveProject: (text, name) => ipcRenderer.invoke('atlas:save', text, name),
  exportFile: (data, name) => ipcRenderer.invoke('atlas:export', data, name),
}))

contextBridge.exposeInMainWorld('atlasStudio', Object.freeze({
  optimizeLayout: input=>ipcRenderer.invoke('atlas:layout:optimize',input),
  cancelLayout: ()=>ipcRenderer.invoke('atlas:layout:cancel'),
  open: password => ipcRenderer.invoke('atlas:next:open',password),
  save: (request,saveAs) => ipcRenderer.invoke('atlas:next:save',request,saveAs),
  checkpoint: request => ipcRenderer.invoke('atlas:next:checkpoint',request),
  recover: password => ipcRenderer.invoke('atlas:next:recover',password),
  clear: () => ipcRenderer.invoke('atlas:next:clear'),
  renderPlanPage: (data,page) => ipcRenderer.invoke('atlas:plan:page',data,page),
  diagramWords: (data,language) => ipcRenderer.invoke('atlas:diagram:words',data,language),
  importDocument: language => ipcRenderer.invoke('atlas:next:document',language),
  openPage: url => ipcRenderer.invoke('atlas:open-page',url),
  queryGeo: (kind,value) => ipcRenderer.invoke('atlas:geo:query',kind,value),
  viewOsm: tile => ipcRenderer.invoke('atlas:osm:view',tile),
  visibleOsm: tiles => ipcRenderer.invoke('atlas:osm:visible',tiles),
  clearOsmCache: () => ipcRenderer.invoke('atlas:osm:clear-cache'),
  exportVectorPdf: pages => ipcRenderer.invoke('atlas:next:vector-pdf',pages),
  exportSvg: (data,name) => ipcRenderer.invoke('atlas:export',data,name),
}))
