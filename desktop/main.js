// Electron shell: runs the Sahhab server in-process and shows the UI.
// Phone pairing ("LAN mode") is OFF by default. Turn it on from the window ("ربط الجوال");
// the choice and a random access token are saved in the user's app-data folder.
// LAN=1 / LAN=0 in the environment overrides the saved choice.
const { app, BrowserWindow, shell } = require('electron');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { start } = (() => { try { return require('./server/server'); } catch { return require('../server/server'); } })();

const cfgFile = () => path.join(app.getPath('userData'), 'config.json');
const readCfg = () => { try { return JSON.parse(fs.readFileSync(cfgFile(), 'utf8')); } catch { return {}; } };
const writeCfg = (c) => { fs.mkdirSync(path.dirname(cfgFile()), { recursive: true }); fs.writeFileSync(cfgFile(), JSON.stringify(c)); };

app.whenReady().then(async () => {
  const cfg = readCfg();
  const lan = process.env.LAN ? process.env.LAN === '1' : !!cfg.lan;
  if (lan && !cfg.token) { cfg.token = crypto.randomBytes(12).toString('hex'); writeCfg(cfg); }
  const token = lan ? cfg.token : '';
  const common = {
    token,
    downloadsDir: path.join(app.getPath('downloads'), 'Sahhab'),
    ytdlp: process.env.YTDLP_PATH || (app.isPackaged ? path.join(process.resourcesPath, 'yt-dlp.exe') : 'yt-dlp'),
    ffmpeg: app.isPackaged ? path.join(process.resourcesPath, 'ffmpeg.exe') : undefined,
    setLan: (enabled) => { writeCfg({ ...readCfg(), lan: enabled }); app.relaunch(); app.exit(0); },
  };
  let s;
  try { s = await start({ ...common, port: lan ? 4580 : 0, host: lan ? '0.0.0.0' : '127.0.0.1' }); }
  catch { s = await start({ ...common, port: 0, host: lan ? '0.0.0.0' : '127.0.0.1' }); } // port 4580 busy
  const win = new BrowserWindow({ width: 980, height: 800, backgroundColor: '#0B1020', title: 'سحّاب', autoHideMenuBar: true, icon: path.join(app.isPackaged ? process.resourcesPath : path.join(__dirname, 'build'), 'icon.png') });
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
  win.loadURL(`http://127.0.0.1:${s.port}/${token ? '?token=' + token : ''}`);
  win.on('page-title-updated', (e) => e.preventDefault());
});
app.on('window-all-closed', () => app.quit());
