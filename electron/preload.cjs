// Minimal bridge for the desktop build (quit + fullscreen); the game checks window.voltstrikeDesktop.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('voltstrikeDesktop', {
  quit: () => ipcRenderer.send('vs-quit'),
  isFullscreen: () => ipcRenderer.sendSync('vs-fullscreen-get'),
  setFullscreen: (on) => ipcRenderer.send('vs-fullscreen-set', !!on),
});
