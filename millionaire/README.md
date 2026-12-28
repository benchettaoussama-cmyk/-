# المليونير – تحدي المعرفة

لعبة مسابقات ثقافية عربية بأجواء الاستوديو التلفزيوني: **11,312 سؤالاً** في 25 قسماً، عشرة أنماط لعب، أربع مساعدات، ولوحة إدارة.

**تصميم وتطوير: BENCHETTA OUSSAMA MAHDI**

| النسخة | الرابط |
|---|---|
| 📺 التلفاز | https://benchettaoussama-cmyk.github.io/-/tv/ |
| 📱 الهاتف | https://benchettaoussama-cmyk.github.io/-/phone/ |
| 🔐 الإدارة | https://benchettaoussama-cmyk.github.io/-/admin/ |
| ⬇️ APK وEXE | https://github.com/benchettaoussama-cmyk/-/releases |

## تفعيل الروابط (مرة واحدة)
1. في المستودع: **Settings ← Pages ← Source ← GitHub Actions**.
2. ادمج هذا الفرع في `main`.

بعدها ينشر GitHub الموقع وملفات التحميل تلقائياً مع كل تعديل.

## التشغيل على حاسوبك
لا توجد حزم للتثبيت. يلزم Node.js ‏22.13 أو أحدث.

```bash
cd millionaire
ADMIN_PASSWORD="كلمة-مرور-قوية" npm start      # http://localhost:8080
```

لعرضها على تلفاز متصل بالشبكة نفسها افتح في متصفحه `http://عنوان-الحاسوب:8080/tv/`.

| | موقع ثابت (GitHub Pages) | مع الخادم |
|---|---|---|
| اللعب، كل الأنماط، دون إنترنت | ✅ | ✅ |
| قاعدة البيانات | IndexedDB على كل جهاز | SQLite مشتركة + نسخة على الجهاز |
| ترتيب اللاعبين والبطولة الشهرية | لاعبو الجهاز نفسه | كل اللاعبين |
| نشر تعديلات المشرف | تنزيل `overlay.json` ووضعه في `web/data/` | زر «نشر التعديلات» |
| حماية لوحة الإدارة | كلمة مرور لهذا الجهاز | كلمة مرور الخادم وجلسات تنتهي |

لربط الموقع أو التطبيقات بخادم منشور ضع عنوانه في `web/config.json`: ‏`{"api":"https://example.com/api"}`.

## البناء
```bash
npm test                                   # المحرك والخادم
npm i --no-save playwright && npx playwright install chromium && npm run e2e
npm run bank                               # إعادة بناء بنك الأسئلة من مصادره
node tools/pwa.mjs                         # بعد أي تعديل داخل web/

cd android && gradle assembleRelease       # APK للهاتف وآخر للتلفاز (JDK 17، Android SDK 35)
cd desktop && npm install && npm run build # EXE لويندوز: مثبّت ونسخة محمولة
```

**توقيع أندرويد:** بدون مفتاحك الخاص يُوقَّع التطبيق بمفتاح تجربة يتغير مع كل بناء، فيلزم حذف النسخة القديمة قبل التحديث. لتجنب ذلك أنشئ مفتاحاً بـ `keytool` وأضفه في Settings ← Secrets بالأسماء `KEYSTORE_BASE64` و`KEYSTORE_PASSWORD` و`KEY_ALIAS` و`KEY_PASSWORD`.

## وثائق
- [البنية وقاعدة البيانات](docs/architecture.md)
- [خريطة الإنجاز](docs/progress.md)
- [المصادر والرخص](docs/sources.md)
