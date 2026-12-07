// Auto-update from GitHub Releases (Heliosqo/QuietMic) using electron-updater.
// Downloads new versions in the background and tells the window, which shows a banner.
const { app } = require('electron');
const { autoUpdater } = require('electron-updater');

const CHECK_EVERY_MS = 4 * 60 * 60 * 1000; // 4 hours

let status = { state: 'idle' };
let notify = () => {};

function set(s) {
  status = s;
  notify(status);
}

function initUpdater(onStatus) {
  notify = onStatus;
  if (!app.isPackaged) return; // no updates while running from source

  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;

  autoUpdater.on('update-available', (i) => set({ state: 'downloading', version: i.version, percent: 0 }));
  autoUpdater.on('download-progress', (p) =>
    set({ ...status, state: 'downloading', percent: Math.round(p.percent) }));
  autoUpdater.on('update-downloaded', (i) => set({ state: 'ready', version: i.version }));
  autoUpdater.on('error', (err) => {
    console.error('updater:', err?.message || err);
    if (status.state === 'downloading') set({ state: 'idle' });
  });

  const check = () => autoUpdater.checkForUpdates().catch(() => {});
  setTimeout(check, 5000);
  setInterval(check, CHECK_EVERY_MS);
}

function installUpdate() {
  if (status.state === 'ready') autoUpdater.quitAndInstall(false, true);
}

module.exports = { initUpdater, installUpdate, getStatus: () => status };
