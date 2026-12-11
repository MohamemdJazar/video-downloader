# تحميل فيديو (Video Downloader)

تطبيقان مستقلان لتحميل الفيديوهات من المواقع والمنصات المدعومة عبر [`yt-dlp`](https://github.com/yt-dlp/yt-dlp):

| المجلد | المحتوى |
|---|---|
| `mobile/` | تطبيق أندرويد مستقل (Expo + وحدة أصلية بـ Kotlin تشغّل yt-dlp داخل التطبيق). يحفظ الفيديو مباشرة في الاستوديو (الأفلام ← «تحميل فيديو»). يتطلب أندرويد 10+. |
| `desktop/` | تطبيق Windows (Electron) |
| `server/` | الخادم المحلي وواجهة الويب التي يعرضها تطبيق سطح المكتب (لا يُفتح على الشبكة) |

حمّل فقط المحتوى الذي تملك حقوقه أو المسموح بتحميله، والتزم بشروط كل منصة. المحتوى المحمي بـ DRM غير مدعوم.

## التنزيل
من صفحة **Releases** في المستودع: ملف `.apk` لأندرويد وملف `Setup.exe` لويندوز.

## إصدار جديد
```powershell
git tag v0.2.1
git push origin v0.2.1
```
يبني GitHub Actions الملفين ويرفعهما إلى Releases. يمكن أيضًا تشغيله يدويًا من تبويب Actions (ينتج Artifacts دون إصدار).

### توقيع تطبيق أندرويد
يجب توقيع كل APK بالمفتاح نفسه ليتحدّث فوق النسخة القديمة. المفتاح محفوظ كأسرار المستودع:
`ANDROID_KEYSTORE_B64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`.
احتفظ بنسخة احتياطية من ملف `release.keystore` وكلمة مروره؛ إن ضاعا لن تستطيع تحديث التطبيق.

## التطوير المحلي
```powershell
cd desktop
npm install
node fetch-binaries.js   # ينزّل yt-dlp و ffmpeg ويتحقق من بصماتهما
npm start
```
أندرويد: `cd mobile; npm install; npx expo prebuild --platform android` ثم ابنِ بـ Gradle (يحتاج JDK 17 وAndroid SDK) أو اترك البناء لـ GitHub Actions.

## الشعار
`python scripts/make_icons.py` (يحتاج Pillow) يعيد توليد الأيقونات.

## التراخيص
المثبّت يتضمن `yt-dlp` (Unlicense) و`ffmpeg` (LGPL، بناء BtbN). تطبيق أندرويد يتضمن youtubedl-android (GPL-3.0 للمكتبة) — راجع رخصتها قبل أي توزيع علني.
