// Sahhab server: thin HTTP wrapper around yt-dlp. No npm dependencies.
// Used by the desktop app (in-process) and by the mobile app (over the network).
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { spawn, execFile } = require('child_process');

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.mp4': 'video/mp4', '.mp3': 'audio/mpeg', '.webm': 'video/webm', '.mkv': 'video/x-matroska', '.m4a': 'audio/mp4' };

const QUALITIES = {
  '1080': ['-f', 'bv*[height<=1080]+ba/b[height<=1080]/b', '--merge-output-format', 'mp4'],
  '720': ['-f', 'bv*[height<=720]+ba/b[height<=720]/b', '--merge-output-format', 'mp4'],
  '480': ['-f', 'bv*[height<=480]+ba/b[height<=480]/b', '--merge-output-format', 'mp4'],
  'audio': ['-x', '--audio-format', 'mp3'],
};

function start(opts = {}) {
  const port = opts.port ?? Number(process.env.PORT || 4580);
  const host = opts.host ?? process.env.HOST ?? '127.0.0.1';
  const token = opts.token ?? process.env.TOKEN ?? '';
  const ytdlp = opts.ytdlp ?? process.env.YTDLP_PATH ?? 'yt-dlp';
  const ffmpeg = opts.ffmpeg ?? process.env.FFMPEG_PATH ?? '';
  const dir = opts.downloadsDir ?? process.env.DOWNLOADS_DIR ?? path.join(os.homedir(), 'Downloads', 'Sahhab');
  fs.mkdirSync(dir, { recursive: true });
  const jobs = new Map();

  // ---- history: finished downloads are remembered between runs ----
  const dataDir = opts.dataDir ?? process.env.DATA_DIR ?? path.join(os.homedir(), '.video-downloader');
  const histFile = path.join(dataDir, 'history.json');
  try {
    for (const j of JSON.parse(fs.readFileSync(histFile, 'utf8'))) {
      if (j.status === 'running') { j.status = 'error'; j.error = 'توقف التنزيل عند إغلاق التطبيق'; }
      jobs.set(j.id, j);
    }
  } catch { /* first run */ }
  // last folder the user picked (offered first next time)
  const setFile = path.join(dataDir, 'settings.json');
  let lastDir = dir;
  try { const d = JSON.parse(fs.readFileSync(setFile, 'utf8')).lastDir; if (d && fs.existsSync(d)) lastDir = d; } catch {}
  const rememberDir = (d) => { lastDir = d; try { fs.mkdirSync(dataDir, { recursive: true }); fs.writeFileSync(setFile, JSON.stringify({ lastDir: d })); } catch {} };
  let saveTimer;
  const save = () => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      try {
        fs.mkdirSync(dataDir, { recursive: true });
        const list = [...jobs.values()].sort((a, b) => b.created - a.created).slice(0, 500).map(({ proc, ...rest }) => rest);
        fs.writeFileSync(histFile, JSON.stringify(list));
      } catch { /* history is best-effort */ }
    }, 300);
  };
  const SITES = { youtube: 'YouTube', facebook: 'Facebook', instagram: 'Instagram', tiktok: 'TikTok', twitter: 'X (Twitter)', vimeo: 'Vimeo', dailymotion: 'Dailymotion', reddit: 'Reddit', twitch: 'Twitch', soundcloud: 'SoundCloud', pinterest: 'Pinterest', snapchat: 'Snapchat', telegram: 'Telegram', linkedin: 'LinkedIn', bilibili: 'Bilibili', vk: 'VK' };
  const siteName = (key, url) => {
    const k = String(key || '').toLowerCase().replace(/[^a-z]/g, '');
    for (const [id, name] of Object.entries(SITES)) if (k.startsWith(id)) return name;
    if (key) return String(key).replace(/([a-z])([A-Z])/g, '$1 $2');
    try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; }
  };

  const send = (res, code, body) => {
    res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type, Authorization', 'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS' });
    res.end(JSON.stringify(body));
  };
  const readBody = (req) => new Promise((resolve, reject) => {
    let d = ''; req.on('data', (c) => { d += c; if (d.length > 1e5) req.destroy(); });
    req.on('end', () => { try { resolve(d ? JSON.parse(d) : {}); } catch (e) { reject(e); } });
  });
  const validUrl = (u) => { try { const p = new URL(u); return p.protocol === 'http:' || p.protocol === 'https:'; } catch { return false; } };
  const authorized = (req, u) => !token || req.headers.authorization === `Bearer ${token}` || u.searchParams.get('token') === token;

  function info(url) {
    return new Promise((resolve, reject) => {
      execFile(ytdlp, ['-J', '--no-playlist', '--no-warnings', '--', url], { maxBuffer: 64 * 1024 * 1024, timeout: 60000 }, (err, out, errOut) => {
        if (err) return reject(new Error(err.code === 'ENOENT' ? 'yt-dlp غير مثبت. ثبّته أولًا (winget install yt-dlp).' : (errOut || err.message).split('\n').filter(Boolean).pop()));
        const j = JSON.parse(out);
        const heights = [...new Set((j.formats || []).map((f) => f.height).filter(Boolean))].sort((a, b) => b - a);
        resolve({ title: j.title, uploader: j.uploader, duration: j.duration, thumbnail: j.thumbnail, site: siteName(j.extractor_key, url), heights });
      });
    });
  }

  function startJob(url, quality, title, meta = {}) {
    const id = crypto.randomUUID();
    // an absolute folder chosen by the user in the desktop app; otherwise the default downloads folder
    const jobDir = typeof meta.dir === 'string' && path.isAbsolute(meta.dir) ? meta.dir : dir;
    try { fs.mkdirSync(jobDir, { recursive: true }); } catch {}
    if (jobDir !== dir) rememberDir(jobDir);
    const job = { id, url, quality, title: title || url, status: 'running', percent: 0, speed: '', eta: '', file: null, error: null, created: Date.now(), finished: null, size: null, site: String(meta.site || siteName('', url)).slice(0, 60), thumbnail: String(meta.thumbnail || '').slice(0, 600), uploader: String(meta.uploader || '').slice(0, 120), duration: Number(meta.duration) || null };
    jobs.set(id, job);
    const args = ['--encoding', 'utf-8', '--newline', '--no-playlist', '--no-warnings', '--windows-filenames', '--no-simulate',
      '--progress-template', 'download:SAHHAB|%(progress._percent_str)s|%(progress._speed_str)s|%(progress._eta_str)s',
      '--print', 'after_move:filepath', '-P', jobDir, '-o', '%(title).120B [%(id)s].%(ext)s',
      ...(ffmpeg ? ['--ffmpeg-location', ffmpeg] : []), ...(QUALITIES[quality] || QUALITIES['720']), '--', url];
    const p = spawn(ytdlp, args, { env: { ...process.env, PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8' }, windowsHide: true });
    job.proc = p;
    let buf = '', err = '';
    p.stdout.setEncoding('utf8'); p.stderr.setEncoding('utf8');
    p.stdout.on('data', (c) => {
      buf += c; const lines = buf.split(/\r?\n/); buf = lines.pop();
      for (const l of lines) {
        if (l.startsWith('SAHHAB|')) { const [, pc, sp, eta] = l.split('|'); job.percent = parseFloat(pc) || job.percent; job.speed = sp.trim(); job.eta = eta.trim(); }
        else if (l.trim()) job.file = l.trim();
      }
    });
    p.stderr.on('data', (c) => { err += c; });
    p.on('error', (e) => { job.status = 'error'; job.error = e.code === 'ENOENT' ? 'yt-dlp غير مثبت' : e.message; });
    p.on('close', (code) => {
      if (job.status === 'cancelled') return;
      if (code === 0) { job.status = 'done'; job.percent = 100; try { job.size = fs.statSync(job.file).size; } catch {} } else if (job.status !== 'error') { job.status = 'error'; job.error = err.split('\n').filter(Boolean).pop() || `exit ${code}`; }
      job.finished = Date.now(); save();
    });
    return job;
  }

  const pub = (j) => ({ id: j.id, url: j.url, title: j.title, quality: j.quality, status: j.status, percent: j.percent, speed: j.speed, eta: j.eta, error: j.error, filename: j.file ? path.basename(j.file) : null, site: j.site, thumbnail: j.thumbnail, uploader: j.uploader, duration: j.duration, created: j.created, finished: j.finished, size: j.size, exists: !!(j.file && fs.existsSync(j.file)) });

  const server = http.createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x');
    if (req.method === 'OPTIONS') return send(res, 204, {});
    try {
      if (u.pathname.startsWith('/api/')) {
        if (!authorized(req, u)) return send(res, 401, { error: 'unauthorized' });
        if (req.method === 'GET' && u.pathname === '/api/info') {
          const url = u.searchParams.get('url');
          if (!validUrl(url)) return send(res, 400, { error: 'رابط غير صالح' });
          return send(res, 200, await info(url));
        }
        if (req.method === 'POST' && u.pathname === '/api/download') {
          const b = await readBody(req);
          if (!validUrl(b.url)) return send(res, 400, { error: 'رابط غير صالح' });
          return send(res, 200, pub(startJob(b.url, b.quality, b.title, b)));
        }
        if (req.method === 'POST' && u.pathname === '/api/reveal') {
          const b = await readBody(req); const j = jobs.get(b.id);
          if (!j || !j.file || !opts.reveal) return send(res, 404, { error: 'not found' });
          opts.reveal(j.file); return send(res, 200, { ok: true });
        }
        if (req.method === 'POST' && u.pathname === '/api/choose-dir') {
          // desktop: native folder picker, starting at the last folder used. null = user cancelled.
          if (!opts.chooseDir) return send(res, 200, { dir });
          const picked = await opts.chooseDir(lastDir);
          return send(res, 200, { dir: picked || null });
        }
        if (req.method === 'POST' && u.pathname === '/api/open') {
          const b = await readBody(req); const j = jobs.get(b.id);
          if (!j || !j.file || !opts.open || !fs.existsSync(j.file)) return send(res, 404, { error: 'الملف غير موجود' });
          opts.open(j.file); return send(res, 200, { ok: true });
        }
        if (req.method === 'POST' && u.pathname === '/api/history/clear') {
          for (const [id, j] of jobs) if (j.status !== 'running') jobs.delete(id);
          save(); return send(res, 200, { ok: true });
        }
        if (req.method === 'GET' && u.pathname === '/api/update') {
          // newest GitHub release vs. the running version (offline or private repo: just no update)
          const cur = opts.version || '0.0.0'; const repo = opts.repo || 'MohamemdJazar/video-downloader';
          try {
            const r = await fetch('https://api.github.com/repos/' + repo + '/releases/latest', { headers: { Accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(8000) });
            if (!r.ok) return send(res, 200, { available: false, current: cur });
            const j = await r.json(); const tag = String(j.tag_name || '').replace(/^v/i, '');
            const parts = (v) => v.split(/[.-]/).map((x) => parseInt(x, 10) || 0);
            const a = parts(tag), b = parts(cur); let newer = false;
            for (let i = 0; i < Math.max(a.length, b.length); i++) { const x = a[i] || 0, y = b[i] || 0; if (x !== y) { newer = x > y; break; } }
            const exe = (j.assets || []).find((x) => /setup.*\.exe$/i.test(x.name));
            return send(res, 200, { available: newer, current: cur, version: tag, url: exe ? exe.browser_download_url : j.html_url });
          } catch { return send(res, 200, { available: false, current: cur }); }
        }
        if (req.method === 'GET' && u.pathname === '/api/engine') {
          return execFile(ytdlp, ['--version'], { timeout: 15000 }, (e, out) => send(res, 200, { version: e ? null : out.trim() }));
        }
        if (req.method === 'POST' && u.pathname === '/api/engine/update') {
          if ([...jobs.values()].some((j) => j.status === 'running')) return send(res, 409, { error: 'انتظر انتهاء التنزيلات الجارية' });
          return execFile(ytdlp, ['-U'], { timeout: 180000 }, (e, out, errOut) => {
            if (e) return send(res, 500, { error: (errOut || e.message).split('\n').filter(Boolean).pop() });
            execFile(ytdlp, ['--version'], { timeout: 15000 }, (e2, v) => send(res, 200, { version: e2 ? null : v.trim(), output: out.trim().split('\n').pop() }));
          });
        }
        if (req.method === 'GET' && u.pathname === '/api/jobs') return send(res, 200, [...jobs.values()].sort((a, b) => b.created - a.created).map(pub));
        const m = u.pathname.match(/^\/api\/jobs\/([\w-]+)(\/file)?$/);
        if (m) {
          const job = jobs.get(m[1]);
          if (!job) return send(res, 404, { error: 'not found' });
          if (m[2] && req.method === 'GET') {
            if (job.status !== 'done' || !job.file || !fs.existsSync(job.file)) return send(res, 404, { error: 'الملف غير جاهز' });
            res.writeHead(200, { 'Content-Type': MIME[path.extname(job.file)] || 'application/octet-stream', 'Content-Length': fs.statSync(job.file).size, 'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(path.basename(job.file))}`, 'Access-Control-Allow-Origin': '*' });
            return fs.createReadStream(job.file).pipe(res);
          }
          if (req.method === 'DELETE') { if (job.status === 'running') { job.status = 'cancelled'; job.proc.kill(); } if (u.searchParams.get('file') === '1' && job.file) { try { fs.unlinkSync(job.file); } catch {} } jobs.delete(job.id); save(); return send(res, 200, { ok: true }); }
          return send(res, 200, pub(job));
        }
        return send(res, 404, { error: 'not found' });
      }
      // static UI
      const rel = u.pathname === '/' ? 'index.html' : path.normalize(u.pathname).replace(/^(\.\.[/\\])+/, '');
      const f = path.join(__dirname, 'public', rel);
      if (!f.startsWith(path.join(__dirname, 'public')) || !fs.existsSync(f)) { res.writeHead(404); return res.end('Not found'); }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' });
      fs.createReadStream(f).pipe(res);
    } catch (e) { send(res, 500, { error: e.message }); }
  });

  return new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, host, () => resolve({ server, port: server.address().port, host, dir, jobs })); });
}

module.exports = { start };
if (require.main === module) start().then((s) => console.log(`Sahhab server: http://${s.host}:${s.port}  (downloads: ${s.dir})`));
