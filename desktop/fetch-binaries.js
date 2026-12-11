// Windows only. Downloads yt-dlp.exe and ffmpeg.exe into ./bin and verifies their SHA-256 against the
// checksums published by the projects themselves. Run once before `npm run dist`:  node fetch-binaries.js
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

const bin = path.join(__dirname, 'bin');
fs.mkdirSync(bin, { recursive: true });

const get = async (url) => { const r = await fetch(url); if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`); return Buffer.from(await r.arrayBuffer()); };
const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

async function checked(url, sumsUrl, name) {
  const [file, sums] = await Promise.all([get(url), get(sumsUrl)]);
  const line = sums.toString('utf8').split(/\r?\n/).find((l) => l.trim().endsWith(name));
  if (!line) throw new Error(`no checksum for ${name}`);
  const want = line.trim().split(/\s+/)[0].toLowerCase();
  if (sha256(file) !== want) throw new Error(`checksum mismatch for ${name}`);
  return file;
}

(async () => {
  console.log('yt-dlp (folder build, starts fast)…');
  const y = 'https://github.com/yt-dlp/yt-dlp/releases/latest/download';
  const yzip = path.join(bin, 'yt-dlp_win.zip');
  fs.writeFileSync(yzip, await checked(`${y}/yt-dlp_win.zip`, `${y}/SHA2-256SUMS`, 'yt-dlp_win.zip'));
  fs.rmSync(path.join(bin, 'yt-dlp'), { recursive: true, force: true });
  execFileSync('powershell', ['-NoProfile', '-Command', `Add-Type -AssemblyName System.IO.Compression.FileSystem; [IO.Compression.ZipFile]::ExtractToDirectory('${yzip}','${path.join(bin, 'yt-dlp')}')`], { stdio: 'inherit' });
  fs.rmSync(yzip);

  console.log('ffmpeg (LGPL build)…');
  const f = 'https://github.com/BtbN/FFmpeg-Builds/releases/download/latest';
  const zipName = 'ffmpeg-master-latest-win64-lgpl.zip';
  const zip = path.join(bin, 'ffmpeg.zip');
  fs.writeFileSync(zip, await checked(`${f}/${zipName}`, `${f}/checksums.sha256`, zipName));
  const exe = path.join(bin, 'ffmpeg.exe');
  const ps = `Add-Type -AssemblyName System.IO.Compression.FileSystem; \$z=[IO.Compression.ZipFile]::OpenRead('${zip}'); try { \$e=\$z.Entries | Where-Object { \$_.FullName -like '*/bin/ffmpeg.exe' } | Select-Object -First 1; [IO.Compression.ZipFileExtensions]::ExtractToFile(\$e,'${exe}',\$true) } finally { \$z.Dispose() }`;
  execFileSync('powershell', ['-NoProfile', '-Command', ps], { stdio: 'inherit' });
  fs.rmSync(zip);
  console.log('done: bin/yt-dlp.exe, bin/ffmpeg.exe');
})().catch((e) => { console.error(e.message); process.exit(1); });
