# المتحكّم

تطبيق أندرويد يجعل الهاتف ريموتاً لكل جهاز: يبحث عن إشارة الجهاز وحده، ثم يحفظه.

## كيف يجد الجهاز

الأشعة تحت الحمراء باتجاه واحد: الهاتف يرسل ولا يستقبل رداً. لذلك يرسل إشارات التشغيل بالترتيب، ويعرف الاستجابة بإحدى ثلاث طرق:

| الطريقة | متى |
|---|---|
| يسمع صفارة المكيف بالميكروفون، ثم يعيد الإرسال مرتين للتأكد | المكيفات التي تصفّر |
| يرسل أمر الكتم حتى ينقطع صوت التلفاز، ثم يتأكد أنه يعود وينقطع | تلفاز أو مستقبل فيه صوت |
| يضغط المستخدم «استجاب!»، فيعيد آخر خمس إشارات واحدة واحدة | أي جهاز |

التلفازات الذكية تُكتشف عبر الواي فاي: Android TV / Google TV، Samsung (2016 فما بعد)، LG webOS، Roku، Panasonic، أجهزة Enigma2، وDLNA (الصوت والتشغيل فقط).

**يلزم هاتف فيه باعث أشعة تحت الحمراء** للمكيفات والأجهزة العادية. بدونه يعمل الواي فاي وحده.

## البنية

| المسار | المحتوى |
|---|---|
| `web/` | الواجهة. `core.js` المنطق الخالص (البحث، الأذن، الأوامر الصوتية)، `codec.js` تحويل الأكواد إلى نبضات |
| `web/db.json` | قاعدة الريموتات، يولّدها `tools/db.mjs` |
| `web/ircore.js` | إشارات المكيفات، يبنيها `native/build.sh` من مكتبة IRremoteESP8266 |
| `android/` | الغلاف: الأشعة، المؤقت، وبروتوكولات الشبكة في `net/` |

## التشغيل والاختبار

```sh
node --test tests/*.test.mjs        # الأكواد والبحث، بمفكك إشارات مستقل وغرفة محاكاة
node tests/e2e.mjs                  # الواجهة بهاتف وهمي (يلزم playwright)
cd android && gradle testDebugUnitTest assembleRelease
```

لتحديث البيانات:

```sh
node tools/db.mjs <نسخة من Flipper-IRDB>
native/build.sh <نسخة من IRremoteESP8266 2.9.0>   # يلزم emscripten
```

## ما لم يُتحقق منه

الإشارات اختُبرت بمفكك برمجي، وبروتوكولات الشبكة بخوادم وهمية. لم يُجرَّب أي منهما بعد على أجهزة منزلية حقيقية.

## المصادر

- [Flipper-IRDB](https://github.com/Lucaslhm/Flipper-IRDB) ‏(CC0)، ومنه أجزاء محوّلة من [irdb](https://github.com/probonopd/irdb) لـ Simon Peter والمساهمين
- [IRremoteESP8266](https://github.com/crankyoldgit/IRremoteESP8266) ‏(LGPL 2.1)
- [androidtvremote2](https://github.com/tronikos/androidtvremote2) ‏(Apache 2.0) مرجع بروتوكول Android TV، و[lgtv2](https://github.com/hobbyquaker/lgtv2) ‏(MIT) لملف اقتران LG
- خط IBM Plex Sans Arabic ‏(OFL)
