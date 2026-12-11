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
  console.log('yt-dlp…');
  const y = 'https://github.com/yt-dlp/yt-dlp/releases/latest/download';
  fs.writeFileSync(path.join(bin, 'yt-dlp.exe'), await checked(`${y}/yt-dlp.exe`, `${y}/SHA2-256SUMS`, 'yt-dlp.exe'));

  console.log('ffmpeg (LGPL build)…');
  const f = 'https://github.com/BtbN/FFmpeg-Builds/releases/download/latest';
  const zipName = 'ffmpeg-master-latest-win64-lgpl.zip';
  const zip = path.join(bin, 'ffmpeg.zip');
  fs.writeFileSync(zip, await checked(`${f}/${zipName}`, `${f}/checksums.sha256`, zipName));
  const tmp = path.join(bin, 'ffmpeg-tmp');
  fs.rmSync(tmp, { recursive: true, force: true }); fs.mkdirSync(tmp);
  execFileSync('powershell', ['-NoProfile', '-Command', `Expand-Archive -LiteralPath '${zip}' -DestinationPath '${tmp}' -Force`], { stdio: 'inherit' });
  const exe = fs.readdirSync(tmp).map((d) => path.join(tmp, d, 'bin', 'ffmpeg.exe')).find(fs.existsSync);
  fs.copyFileSync(exe, path.join(bin, 'ffmpeg.exe'));
  fs.rmSync(tmp, { recursive: true, force: true }); fs.rmSync(zip);
  console.log('done: bin/yt-dlp.exe, bin/ffmpeg.exe');
})().catch((e) => { console.error(e.message); process.exit(1); });
