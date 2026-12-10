const { app, BrowserWindow, Tray, Menu, ipcMain, nativeImage, session, globalShortcut, shell, protocol, net } = require('electron');
const path = require('path');
const { pathToFileURL } = require('url');
const { initUpdater, checkNow, downloadAndInstall, getStatus } = require('./updater');
const { installCable } = require('./cable-installer');

// Custom secure scheme so fetch() (for the RNNoise .wasm) and AudioWorklet modules
// load from the app folder — also inside the packaged app.asar.
protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

// Keep audio running at full speed while the window is hidden in the tray.
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');

let win = null;
let tray = null;
let state = { enabled: true, running: false };
let quitting = false;

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => showWindow());
}

function iconImage() {
  return nativeImage.createFromPath(path.join(__dirname, 'assets', 'icon.png'));
}

function trayImage() {
  const file = state.enabled ? 'tray-on.png' : 'tray-off.png';
  return nativeImage.createFromPath(path.join(__dirname, 'assets', file));
}

function createWindow() {
  win = new BrowserWindow({
    width: 400,
    height: 640,
    minWidth: 380,
    minHeight: 560,
    // Native Windows 11 caption buttons (minimize / maximize / close) drawn over our
    // dark title bar: hovering maximize shows Snap Layouts, and Win+Arrow snapping works.
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#0f1012', symbolColor: '#a3a6ad', height: 40 },
    backgroundColor: '#0f1012',
    icon: iconImage(),
    show: !process.argv.includes('--hidden'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  });
  win.loadURL('app://quietmic/src/renderer/index.html');

  // Lets the window stop Mic Test so you never keep hearing yourself from the tray.
  win.on('hide', () => win.webContents.send('window-hidden'));
  win.on('minimize', () => win.webContents.send('window-hidden'));

  win.on('close', (e) => {
    if (!quitting) {
      e.preventDefault();
      win.hide();
    }
  });
}

function showWindow() {
  if (!win) return;
  win.show();
  win.focus();
}

function updateTray() {
  if (!tray) return;
  tray.setImage(trayImage());
  tray.setToolTip(`QuietMic — Noise suppression ${state.enabled ? 'ON' : 'OFF'}`);
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: `Noise Suppression: ${state.enabled ? 'ON' : 'OFF'}`, enabled: false },
      {
        label: state.enabled ? 'Turn Off' : 'Turn On',
        click: () => win.webContents.send('toggle-request', !state.enabled),
      },
      { type: 'separator' },
      ...(['available', 'ready'].includes(getStatus().state)
        ? [{ label: `Update to v${getStatus().version}`, click: () => { showWindow(); updateNow(); } }]
        : [{ label: 'Check for updates', click: () => { showWindow(); checkNow(); } }]),
      { label: 'Open QuietMic', click: showWindow },
      {
        label: 'Start with Windows',
        type: 'checkbox',
        checked: app.getLoginItemSettings().openAtLogin,
        click: (item) => setAutoStart(item.checked),
      },
      { type: 'separator' },
      { label: 'Quit', click: () => { quitting = true; app.quit(); } },
    ])
  );
}

function updateNow() {
  quitting = getStatus().state === 'ready';
  downloadAndInstall();
}

function setAutoStart(on) {
  app.setLoginItemSettings({ openAtLogin: on, args: ['--hidden'] });
  updateTray();
}

app.whenReady().then(() => {
  const root = app.getAppPath();
  protocol.handle('app', (req) => {
    const file = path.normalize(path.join(root, decodeURIComponent(new URL(req.url).pathname)));
    if (!file.startsWith(root)) return new Response('Forbidden', { status: 403 });
    return net.fetch(pathToFileURL(file).toString());
  });

  // Allow microphone access for our own page without a prompt.
  session.defaultSession.setPermissionRequestHandler((_wc, permission, cb) => {
    cb(['media', 'audioCapture', 'speaker-selection'].includes(permission));
  });
  session.defaultSession.setPermissionCheckHandler(() => true);

  createWindow();
  tray = new Tray(trayImage());
  tray.on('click', showWindow);
  updateTray();

  let announced = '';
  initUpdater((s) => {
    win?.webContents.send('update-status', s);
    updateTray();
    if (s.state === 'ready') quitting = true; // installer is about to restart the app
    if (s.state === 'available' && tray && announced !== s.version) {
      announced = s.version;
      tray.displayBalloon({
        title: 'QuietMic update available',
        content: `Version ${s.version} is out. Open QuietMic and click "Update now".`,
        iconType: 'info',
      });
    }
  });

  // Global hotkey to flip suppression from anywhere.
  globalShortcut.register('CommandOrControl+Shift+N', () => {
    win.webContents.send('toggle-request', !state.enabled);
  });
});

ipcMain.on('state', (_e, s) => {
  state = { ...state, ...s };
  updateTray();
});
ipcMain.on('win:minimize', () => win.minimize());
ipcMain.on('win:hide', () => win.hide());
ipcMain.handle('autostart:get', () => app.getLoginItemSettings().openAtLogin);
ipcMain.handle('autostart:set', (_e, on) => { setAutoStart(on); return on; });
ipcMain.handle('app:version', () => app.getVersion());
ipcMain.handle('update:status', () => getStatus());
ipcMain.on('update:install', updateNow);
ipcMain.on('update:check', () => checkNow());

let cableBusy = false;
ipcMain.handle('cable:install', async () => {
  if (cableBusy) return { ok: false, error: 'Already installing' };
  cableBusy = true;
  try {
    return await installCable((p) => win?.webContents.send('cable-progress', p));
  } catch (err) {
    return { ok: false, error: err.message };
  } finally {
    cableBusy = false;
  }
});

ipcMain.on('open-external', (_e, url) => {
  if (/^https:\/\//.test(url)) shell.openExternal(url);
});

app.on('before-quit', () => { quitting = true; });
app.on('will-quit', () => globalShortcut.unregisterAll());
app.on('window-all-closed', (e) => e.preventDefault());
