const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('atlasDesktop', Object.freeze({
  openProject: () => ipcRenderer.invoke('atlas:open'),
  saveProject: (text, name) => ipcRenderer.invoke('atlas:save', text, name),
  exportFile: (data, name) => ipcRenderer.invoke('atlas:export', data, name),
}))

contextBridge.exposeInMainWorld('atlasStudio', Object.freeze({
  open: password => ipcRenderer.invoke('atlas:next:open',password),
  save: request => ipcRenderer.invoke('atlas:next:save',request),
  clear: () => ipcRenderer.invoke('atlas:next:clear'),
  exportSvg: (data,name) => ipcRenderer.invoke('atlas:export',data,name),
}))
