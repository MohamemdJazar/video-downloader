// Electron shell: runs the downloader server in-process (loopback only, never exposed to the network)
// and shows the UI in a window.
const { app, BrowserWindow, shell, dialog } = require('electron');
const path = require('path');
const { start } = (() => { try { return require('./server/server'); } catch { return require('../server/server'); } })();

app.whenReady().then(async () => {
  const s = await start({
    port: 0,
    version: app.getVersion(),
    dataDir: app.getPath('userData'),
    open: (file) => shell.openPath(file),
    chooseDir: async (def) => {
      const r = await dialog.showOpenDialog(BrowserWindow.getFocusedWindow() || undefined, { title: 'اختر مجلد حفظ الفيديو', buttonLabel: 'حفظ هنا', defaultPath: def, properties: ['openDirectory', 'createDirectory'] });
      return r.canceled ? null : r.filePaths[0];
    },
    host: '127.0.0.1',
    downloadsDir: path.join(app.getPath('downloads'), 'تحميل فيديو'),
    ytdlp: process.env.YTDLP_PATH || (app.isPackaged ? path.join(process.resourcesPath, 'yt-dlp', 'yt-dlp.exe') : 'yt-dlp'),
    ffmpeg: app.isPackaged ? path.join(process.resourcesPath, 'ffmpeg', 'ffmpeg.exe') : undefined,
    reveal: (file) => { if (file && require('fs').existsSync(file)) shell.showItemInFolder(file); else shell.openPath(path.join(app.getPath('downloads'), 'تحميل فيديو')); },
  });
  const win = new BrowserWindow({
    width: 980, height: 800, backgroundColor: '#0F0B1E', title: 'تحميل فيديو', autoHideMenuBar: true,
    icon: path.join(app.isPackaged ? process.resourcesPath : path.join(__dirname, 'build'), 'icon.png'),
  });
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
  win.loadURL(`http://127.0.0.1:${s.port}/`);
  win.on('page-title-updated', (e) => e.preventDefault());
});
app.on('window-all-closed', () => app.quit());
