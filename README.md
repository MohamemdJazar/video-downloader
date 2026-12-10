# سحّاب (Sahhab)

تطبيق لتحميل الفيديوهات من المواقع والمنصات المدعومة عبر [`yt-dlp`](https://github.com/yt-dlp/yt-dlp).
حمّل فقط المحتوى الذي تملك حقوقه أو المسموح بتحميله، والتزم بشروط كل منصة. المحتوى المحمي بـ DRM غير مدعوم.

| المجلد | المحتوى |
|---|---|
| `server/` | خادم Node صغير يغلّف `yt-dlp` + واجهة الويب |
| `desktop/` | تطبيق Electron لـ Windows (يشغّل الخادم داخليًا) |
| `mobile/` | تطبيق Expo / React Native لأندرويد (يتصل بتطبيق سطح المكتب) |

## سطح المكتب
```powershell
cd desktop
npm install
node fetch-binaries.js   # ينزّل yt-dlp و ffmpeg ويتحقق من بصماتهما (لا يُرفعان إلى المستودع)
npm start                # تشغيل للتطوير
npm run dist             # ينتج dist/Sahhab Setup x.y.z.exe
```
ملاحظات للبناء على Windows:
- إن كان مسار المجلد طويلًا أو فيه مسافات فقد يفشل NSIS؛ ابنِ من مسار قصير مثل `C:\sahhab`.
- إن ظهر خطأ «Cannot create symbolic link» فعّل «وضع المطوّر» في Windows، أو استخدم `signAndEditExecutable: false` (مفعّل حاليًا) مع `afterPack.js` لدمج الأيقونة.

### ربط الجوال
افتح التطبيق ← قسم «ربط الجوال» ← «تفعيل الربط». يظهر رمز QR؛ امسحه بكاميرا الجوال بعد تثبيت تطبيق الجوال فيُحفظ العنوان والرمز تلقائيًا.
الربط يفتح المنفذ 4580 على الشبكة المحلية ويحميه برمز سري يُحفظ في مجلد بيانات التطبيق. لا تعرّضه للإنترنت.

## الجوال (APK)
البناء السحابي عبر [EAS](https://docs.expo.dev/build/introduction/) (لا يحتاج Android SDK):
```powershell
cd mobile
npm install
npx eas-cli login
npx eas-cli init            # مرة واحدة، يربط المشروع بحسابك
npx eas-cli build -p android --profile apk
```
الـ APK الناتج موقَّع بمفتاح تديره Expo، ومناسب للتثبيت اليدوي.

## تحديث `yt-dlp`
داخل تطبيق سطح المكتب زر «تحديث المحرّك». ولإصدار جديد من المثبّت شغّل `node fetch-binaries.js` ثم `npm run dist`.
