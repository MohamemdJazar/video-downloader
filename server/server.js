// Sahhab server: thin HTTP wrapper around yt-dlp. No npm dependencies.
// Used by the desktop app (in-process) and by the mobile app (over the network).
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { spawn, execFile } = require('child_process');
let QR = null; try { QR = require('qrcode'); } catch {}

function lanAddresses() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) for (const i of list || []) if (i.family === 'IPv4' && !i.internal) out.push(i.address);
  const rank = (a) => (/^192\.168\./.test(a) ? 0 : /^10\./.test(a) ? 1 : /^172\.(1[6-9]|2\d|3[01])\./.test(a) ? 2 : 3);
  return out.sort((a, b) => rank(a) - rank(b));
}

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
        resolve({ title: j.title, uploader: j.uploader, duration: j.duration, thumbnail: j.thumbnail, site: j.extractor_key, heights });
      });
    });
  }

  function startJob(url, quality, title) {
    const id = crypto.randomUUID();
    const job = { id, url, quality, title: title || url, status: 'running', percent: 0, speed: '', eta: '', file: null, error: null, created: Date.now() };
    jobs.set(id, job);
    const args = ['--newline', '--no-playlist', '--no-warnings', '--windows-filenames', '--no-simulate',
      '--progress-template', 'download:SAHHAB|%(progress._percent_str)s|%(progress._speed_str)s|%(progress._eta_str)s',
      '--print', 'after_move:filepath', '-P', dir, '-o', '%(title).120B [%(id)s].%(ext)s',
      ...(ffmpeg ? ['--ffmpeg-location', ffmpeg] : []), ...(QUALITIES[quality] || QUALITIES['720']), '--', url];
    const p = spawn(ytdlp, args);
    job.proc = p;
    let buf = '', err = '';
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
      if (code === 0) { job.status = 'done'; job.percent = 100; } else if (job.status !== 'error') { job.status = 'error'; job.error = err.split('\n').filter(Boolean).pop() || `exit ${code}`; }
    });
    return job;
  }

  const pub = (j) => ({ id: j.id, url: j.url, title: j.title, quality: j.quality, status: j.status, percent: j.percent, speed: j.speed, eta: j.eta, error: j.error, filename: j.file ? path.basename(j.file) : null });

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
          return send(res, 200, pub(startJob(b.url, b.quality, b.title)));
        }
        if (req.method === 'GET' && u.pathname === '/api/pair') {
          if (!token) return send(res, 200, { lan: false });
          const port = server.address().port, ips = lanAddresses();
          const urls = ips.map((ip) => `http://${ip}:${port}`);
          const link = urls.length ? `sahhab://pair?u=${encodeURIComponent(urls[0])}&t=${token}` : null;
          const qr = link && QR ? await QR.toString(link, { type: 'svg', margin: 1, width: 240 }) : null;
          return send(res, 200, { lan: true, urls, token, link, qr });
        }
        if (req.method === 'POST' && u.pathname === '/api/lan') {
          const local = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress);
          if (!local || !opts.setLan) return send(res, 403, { error: 'forbidden' });
          const b = await readBody(req); send(res, 200, { ok: true }); return setTimeout(() => opts.setLan(!!b.enabled), 200);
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
          if (req.method === 'DELETE') { if (job.status === 'running') { job.status = 'cancelled'; job.proc.kill(); } jobs.delete(job.id); return send(res, 200, { ok: true }); }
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
