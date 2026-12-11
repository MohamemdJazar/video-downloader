// usage: node set-version.js 0.3.0 <file> [runNumber]  -> writes the release version into app.json / package.json
const fs = require('fs');
const [v, file, run] = process.argv.slice(2);
if (!/^\d+\.\d+\.\d+$/.test(v || '')) throw new Error('bad version ' + v);
const j = JSON.parse(fs.readFileSync(file, 'utf8'));
if (j.expo) { j.expo.version = v; j.expo.android = { ...j.expo.android, versionCode: 100 + Number(run || 0) }; } else j.version = v;
fs.writeFileSync(file, JSON.stringify(j, null, 2) + '\n');
console.log(file, '->', v);
