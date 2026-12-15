const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('atlasDesktop', Object.freeze({
  openProject: () => ipcRenderer.invoke('atlas:open'),
  saveProject: (text, name) => ipcRenderer.invoke('atlas:save', text, name),
  exportFile: (data, name) => ipcRenderer.invoke('atlas:export', data, name),
}))
