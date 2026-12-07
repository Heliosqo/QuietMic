const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('quietmic', {
  sendState: (s) => ipcRenderer.send('state', s),
  onToggleRequest: (cb) => ipcRenderer.on('toggle-request', (_e, on) => cb(on)),
  minimize: () => ipcRenderer.send('win:minimize'),
  hide: () => ipcRenderer.send('win:hide'),
  getAutoStart: () => ipcRenderer.invoke('autostart:get'),
  setAutoStart: (on) => ipcRenderer.invoke('autostart:set', on),
  openExternal: (url) => ipcRenderer.send('open-external', url),

  getVersion: () => ipcRenderer.invoke('app:version'),
  getUpdateStatus: () => ipcRenderer.invoke('update:status'),
  onUpdateStatus: (cb) => ipcRenderer.on('update-status', (_e, s) => cb(s)),
  installUpdate: () => ipcRenderer.send('update:install'),
  checkForUpdates: () => ipcRenderer.send('update:check'),
  onWindowHidden: (cb) => ipcRenderer.on('window-hidden', () => cb()),

  installCable: () => ipcRenderer.invoke('cable:install'),
  onCableProgress: (cb) => ipcRenderer.on('cable-progress', (_e, p) => cb(p)),
});
