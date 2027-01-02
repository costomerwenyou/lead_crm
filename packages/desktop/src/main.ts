import { app, BrowserWindow, ipcMain, shell } from 'electron';
import path from 'path';

const DEV_URL = 'http://localhost:5173';
const isDev = !app.isPackaged;

function createWindow(): void {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 960,
    minHeight: 600,
    title: 'College Admission CRM',
    show: false, // prevent white flash; reveal via ready-to-show
    backgroundColor: '#f8fafc', // slate-50 — matches renderer bg, prevents flash
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  win.once('ready-to-show', () => win.show());

  win.webContents.on('will-navigate', (event, url) => {
    if (/^tel:[+\d]+$/i.test(url)) {
      event.preventDefault();
      void shell.openExternal(url);
    }
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^tel:[+\d]+$/i.test(url) || /^https?:\/\//i.test(url)) {
      void shell.openExternal(url);
      return { action: 'deny' };
    }
    return { action: 'allow' };
  });

  if (isDev) {
    win.loadURL(DEV_URL);
    // DevTools open automatically in dev; comment out if distracting
    win.webContents.openDevTools({ mode: 'detach' });
  } else {
    // ponytail: simple relative path; update with electron-builder extraResources in Phase 10
    win.loadFile(path.join(__dirname, '..', 'renderer-dist', 'index.html'));
  }
}

app.whenReady().then(() => {
  // Minimal IPC: app version for display in renderer (Phase 4+ will add auth handlers)
  ipcMain.handle('app:version', () => app.getVersion());

  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
