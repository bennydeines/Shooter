// VoltStrike desktop shell: a Chromium window that loads the single-file game build.
// GPU switches make laptops with hybrid graphics use the dedicated GPU and ignore the
// driver blocklist (WebGL2 then runs hardware accelerated on older drivers as well).
const { app, BrowserWindow, Menu, ipcMain, shell, session } = require('electron');
const path = require('path');

app.commandLine.appendSwitch('ignore-gpu-blocklist');
app.commandLine.appendSwitch('force_high_performance_gpu');
app.commandLine.appendSwitch('enable-gpu-rasterization');
app.commandLine.appendSwitch('enable-zero-copy');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('disable-component-update');

Menu.setApplicationMenu(null);

let win = null;

function createWindow() {
  win = new BrowserWindow({
    width: 1600,
    height: 900,
    minWidth: 960,
    minHeight: 540,
    title: 'VoltStrike',
    backgroundColor: '#05070c',
    show: false,
    fullscreen: true,
    autoHideMenuBar: true,
    icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
      spellcheck: false,
    },
  });
  win.once('ready-to-show', () => win.show());
  win.loadFile(path.join(__dirname, 'app', 'index.html'));
  // F11 / Alt+Enter: toggle fullscreen
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F11' || (input.key === 'Enter' && input.alt)) {
      win.setFullScreen(!win.isFullScreen());
      e.preventDefault();
    }
  });
  // links open in the normal browser, never inside the game window
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.on('closed', () => (win = null));
}

ipcMain.on('vs-quit', () => app.quit());
ipcMain.on('vs-fullscreen-get', (e) => (e.returnValue = !!win && win.isFullScreen()));
ipcMain.on('vs-fullscreen-set', (e, on) => win && win.setFullScreen(!!on));

const single = app.requestSingleInstanceLock();
if (!single) app.quit();
else {
  app.on('second-instance', () => {
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });
  app.whenReady().then(() => {
    // no spell-check dictionaries (avoids a network download on first start)
    session.defaultSession.setSpellCheckerEnabled(false);
    createWindow();
  });
  app.on('window-all-closed', () => app.quit());
}
