// In-app updates from GitHub Releases (Heliosqo/QuietMic) using electron-updater.
// Flow: check → "New version available" banner → user clicks Update now →
// download with progress → QuietMic closes, installs the new version and restarts.
const { app } = require('electron');
const { autoUpdater } = require('electron-updater');

const CHECK_EVERY_MS = 4 * 60 * 60 * 1000; // 4 hours

// state: idle | checking | none | available | downloading | ready | error | dev
let status = { state: 'idle' };
let notify = () => {};
let manualCheck = false;

function set(s) {
  status = s;
  notify(status);
}

function initUpdater(onStatus) {
  notify = onStatus;
  if (!app.isPackaged) {
    status = { state: 'dev' };
    return;
  }

  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = true;

  autoUpdater.on('checking-for-update', () => { if (manualCheck) set({ state: 'checking' }); });
  autoUpdater.on('update-not-available', () => {
    if (status.state === 'checking' || manualCheck) set({ state: 'none' });
    manualCheck = false;
  });
  autoUpdater.on('update-available', (i) => {
    manualCheck = false;
    if (status.state !== 'downloading' && status.state !== 'ready') {
      set({ state: 'available', version: i.version, notes: plainNotes(i.releaseNotes) });
    }
  });
  autoUpdater.on('download-progress', (p) =>
    set({ ...status, state: 'downloading', percent: Math.round(p.percent) }));
  autoUpdater.on('update-downloaded', (i) => {
    set({ state: 'ready', version: i.version });
    // The user asked for this update, so install it right away.
    setTimeout(() => autoUpdater.quitAndInstall(false, true), 1200);
  });
  autoUpdater.on('error', (err) => {
    console.error('updater:', err?.message || err);
    const wasBusy = ['checking', 'downloading'].includes(status.state) || manualCheck;
    manualCheck = false;
    if (wasBusy) set({ state: 'error', message: friendly(err) });
  });

  const check = () => autoUpdater.checkForUpdates().catch(() => {});
  setTimeout(check, 5000);
  setInterval(check, CHECK_EVERY_MS);
}

function checkNow() {
  if (!app.isPackaged) return set({ state: 'dev' });
  if (['downloading', 'ready'].includes(status.state)) return;
  manualCheck = true;
  set({ state: 'checking' });
  autoUpdater.checkForUpdates().catch(() => {});
}

function downloadAndInstall() {
  if (status.state === 'ready') return autoUpdater.quitAndInstall(false, true);
  if (status.state !== 'available' && status.state !== 'error') return;
  set({ ...status, state: 'downloading', percent: 0 });
  autoUpdater.downloadUpdate().catch(() => {});
}

function friendly(err) {
  const m = String(err?.message || err);
  if (/ENOTFOUND|ETIMEDOUT|ECONNRE|net::/i.test(m)) return 'No internet connection';
  return 'Could not reach the update server';
}

function plainNotes(n) {
  if (!n) return '';
  const s = Array.isArray(n) ? n.map((x) => x.note).join('\n') : String(n);
  return s.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 300);
}

module.exports = { initUpdater, checkNow, downloadAndInstall, getStatus: () => status };
