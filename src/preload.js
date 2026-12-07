const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('quietmic', {
  sendState: (s) => ipcRenderer.send('state', s),
  onToggleRequest: (cb) => ipcRenderer.on('toggle-request', (_e, on) => cb(on)),
  minimize: () => ipcRenderer.send('win:minimize'),
  hide: () => ipcRenderer.send('win:hide'),
  getAutoStart: () => ipcRenderer.invoke('autostart:get'),
  setAutoStart: (on) => ipcRenderer.invoke('autostart:set', on),
  openExternal: (url) => ipcRenderer.send('open-external', url),
});
