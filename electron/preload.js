const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('dotuAPI', {
  minimize: () => ipcRenderer.send('window-control', 'minimize'),
  maximize: () => ipcRenderer.send('window-control', 'maximize'),
  close: () => ipcRenderer.send('window-control', 'close'),
  onWindowStateChange: (callback) => ipcRenderer.on('window-state-changed', (_e, state) => callback(state)),
  pickFolder: (defaultPath) => ipcRenderer.invoke('pick-folder', defaultPath),
  pickTxtFile: () => ipcRenderer.invoke('pick-txt-file'),
  saveLog: (content) => ipcRenderer.invoke('save-log', content),
  openFolder: (targetPath) => ipcRenderer.invoke('open-folder', targetPath),
  openExternalUrl: (url) => ipcRenderer.invoke('open-external-url', url),
  getInitialState: () => ipcRenderer.invoke('get-initial-state'),
  saveSettings: (settings) => ipcRenderer.invoke('save-settings', settings),
  clearCache: () => ipcRenderer.invoke('clear-cache'),
  startDownload: (config) => ipcRenderer.invoke('start-download', config),
  cancelDownload: () => ipcRenderer.invoke('cancel-download'),
  onEngineEvent: (callback) => ipcRenderer.on('engine-event', (_e, data) => callback(data))
});
