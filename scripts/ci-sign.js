// CI helper: after `expo prebuild`, make the release build use our own keystore (from env / secrets)
// instead of the debug key, so every APK is signed with the same key and updates install over old versions.
// Usage: node scripts/ci-sign.js mobile/android
const fs = require('fs');
const path = require('path');

const dir = process.argv[2] || 'mobile/android';
// Keep only arm64 native libraries: youtubedl-android ships Python + ffmpeg for every ABI, which makes the APK huge.
{
  const f = path.join(dir, 'app', 'build.gradle');
  let t = fs.readFileSync(f, 'utf8');
  if (!/abiFilters/.test(t)) {
    if (!/defaultConfig\s*\{/.test(t)) throw new Error('defaultConfig block not found');
    t = t.replace(/defaultConfig\s*\{/, 'defaultConfig {\n        ndk { abiFilters "arm64-v8a" }');
    fs.writeFileSync(f, t);
    console.log('ABI filter set to arm64-v8a.');
  }
}

const b64 = process.env.ANDROID_KEYSTORE_B64;
if (!b64) { console.log('No ANDROID_KEYSTORE_B64: leaving the debug signing key in place.'); process.exit(0); }

fs.writeFileSync(path.join(dir, 'app', 'release.keystore'), Buffer.from(b64, 'base64'));
const file = path.join(dir, 'app', 'build.gradle');
let g = fs.readFileSync(file, 'utf8');

if (!/signingConfigs\s*\{/.test(g)) throw new Error('signingConfigs block not found in app/build.gradle');
g = g.replace(/signingConfigs\s*\{/, `signingConfigs {
        release {
            storeFile file('release.keystore')
            storePassword System.getenv('ANDROID_KEYSTORE_PASSWORD')
            keyAlias System.getenv('ANDROID_KEY_ALIAS')
            keyPassword System.getenv('ANDROID_KEY_PASSWORD')
        }`);

const bt = g.indexOf('buildTypes {');
const rel = g.indexOf('release {', bt);
if (bt < 0 || rel < 0) throw new Error('release buildType not found');
const end = g.indexOf('signingConfig signingConfigs.debug', rel);
if (end < 0) throw new Error('release signingConfig line not found');
g = g.slice(0, end) + 'signingConfig signingConfigs.release' + g.slice(end + 'signingConfig signingConfigs.debug'.length);
fs.writeFileSync(file, g);
console.log('Release signing configured.');
