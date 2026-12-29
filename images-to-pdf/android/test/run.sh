#!/usr/bin/env bash
# يثبت التطبيق على محاكي متصل، ويشارك إليه صورتين، ويقص حوافهما، ويتأكد من ملف PDF المحفوظ. الاستعمال: run.sh <apk> <مجلد الصور والنتائج>
set -euo pipefail
APK=$1; D=$2; PKG=dz.benchetta.img2pdf
ui() { adb exec-out uiautomator dump /dev/tty 2>/dev/null || true; }
fail() { echo "$1"; ui | grep -oE '(text|content-desc)="[^"]+"' | head -40; adb exec-out screencap -p > "$D/fail.png"; adb logcat -d | grep -E "$PKG|chromium|FATAL|ANR in|lowmemorykiller|am_kill" | grep -v uiautomator | tail -60 | cut -c1-250; exit 1; }
wait_for() {
  local x
  for _ in $(seq 1 "${2:-40}"); do
    x=$(ui); grep -q "$1" <<<"$x" && return 0
    # واجهة المحاكي قد تتجمد وتغطي التطبيق، فنعيده إلى الواجهة كما هو. تجمّد التطبيق نفسه يُفحص من السجل في النهاية
    if [ -n "$x" ] && ! grep -q "package=\"$PKG\"" <<<"$x"; then echo 'إعادة التطبيق إلى الواجهة'; adb shell am start -a android.intent.action.MAIN -n $PKG/.MainActivity >/dev/null; fi
    sleep 1
  done; fail "لم يظهر: $1"
}
tap() {
  local b
  for _ in $(seq 1 15); do
    b=$(ui | grep -oE "(text|content-desc)=\"$1\"[^>]*bounds=\"[^\"]*\"" | head -1 | grep -oE '[0-9]+' | tail -4 | tr '\n' ' ' || true)
    if [ -n "$b" ]; then read -r x1 y1 x2 y2 <<<"$b"; adb shell input tap $(((x1 + x2) / 2)) $(((y1 + y2) / 2)); return 0; fi
    sleep 1
  done; fail "لا يوجد زر: $1"
}
share() { # اسم الملف، نوعه
  adb push "$D/$1" "/sdcard/Pictures/$1" >/dev/null
  adb shell content call --uri content://media --method scan_file --arg "/sdcard/Pictures/$1" >/dev/null || adb shell am broadcast -a android.intent.action.MEDIA_SCANNER_SCAN_FILE -d "file:///sdcard/Pictures/$1" >/dev/null
  local id=''
  for _ in $(seq 1 15); do id=$(adb shell "content query --uri content://media/external/images/media --projection _id --where \"_display_name='$1'\"" | grep -oE '_id=[0-9]+' | cut -d= -f2 | tail -1 || true); [ -n "$id" ] && break; sleep 1; done
  [ -n "$id" ] || fail "لم يفهرس المعرض $1"
  local u=content://media/external/images/media/$id
  adb shell am start -W -a android.intent.action.SEND -d "$u" -t "$2" --eu android.intent.extra.STREAM "$u" --grant-read-uri-permission -n $PKG/.MainActivity
}
adb shell settings put global hide_error_dialogs 1
sleep 20 # يهدأ النظام بعد الإقلاع
adb install -r "$APK"; adb logcat -c
share one.jpg image/jpeg; wait_for one.jpg
share two.heic image/heic; wait_for two.heic
ui | grep -q 'Benchetta Oussama Mahdi' || fail 'التوقيع غير ظاهر'; adb exec-out screencap -p > "$D/added.png"
# لا يختفي العنوان خلف شريط الحالة ولا زر التحويل خلف شريط التنقل
bounds() { grep -oE "(text|content-desc)=\"$1\"[^>]*bounds=\"[^\"]*\"" <<<"$2" | tail -1 | grep -oE '[0-9]+' | tail -4 | tr '\n' ' '; }
X=$(ui); read -r _ TOP _ _ <<<"$(bounds 'صور إلى PDF' "$X")"; read -r _ _ _ BOTTOM <<<"$(bounds 'حوّل إلى PDF' "$X")"
echo "أعلى العنوان $TOP، أسفل الزر $BOTTOM"; [ "$TOP" -gt 110 ] && [ "$BOTTOM" -lt 2335 ] || fail 'المحتوى خلف أشرطة النظام'
tap 'اكتشف حواف المستندات'; wait_for 'قُصّت حواف 2'; adb exec-out screencap -p > "$D/cropped.png"
tap 'حدّد حواف المستند 1'; wait_for 'الصورة كاملة'; sleep 1; adb exec-out screencap -p > "$D/editor.png"
adb shell input keyevent KEYCODE_BACK; sleep 1; wait_for 'one.jpg' # زر الرجوع يغلق المحرر ولا يغادر التطبيق
tap 'حوّل إلى PDF'; wait_for 'في مجلد التنزيلات'; adb exec-out screencap -p > "$D/saved.png"
mkdir -p "$D/out"; adb pull /sdcard/Download/. "$D/out"; ls -l "$D/out"
tap 'شارك الملف'; sleep 3; adb exec-out screencap -p > "$D/share.png"
adb shell dumpsys activity activities | grep -qiE 'resolver|chooser' || fail 'لم تفتح نافذة المشاركة'
adb shell input keyevent KEYCODE_BACK; sleep 1
# استخراج النص، والتطبيق نفسه بلا إذن إنترنت
adb shell am force-stop $PKG; share text.png image/png; wait_for text.png
tap 'استخرج النص'; wait_for '48213' 90; wait_for 'راجع النص'; adb exec-out screencap -p > "$D/text-window.png"
ui | grep -oE 'text="[^"]*48213[^"]*"' | head -1; ui | grep -qE '(^|[^0-9])48213([^0-9]|$)' || fail 'الرقم غير مطابق'; ui | grep -q 'الطرف' || fail 'لم يُقرأ النص العربي'
tap 'احفظه ملفًا نصيًا'; wait_for 'حُفظ باسم'; adb shell ls /sdcard/Download | grep -q 'txt' || fail 'لم يُحفظ ملف النص'
if adb logcat -d | grep -E -A15 "Process: $PKG|ANR in $PKG"; then exit 1; fi
python3 - "$D"/out/*.pdf <<'PY'
import re, sys
b = open(sys.argv[1], 'rb').read()
sizes = [(int(w), int(h)) for w, h in re.findall(rb'/Width (\d+)/Height (\d+)', b)]
print('الصور في PDF:', sizes)
assert b.startswith(b'%PDF') and b.rstrip().endswith(b'%%EOF') and len(sizes) == 2
assert all(900 < w < 1050 and 1300 < h < 1700 for w, h in sizes), 'القص غير صحيح'
PY
echo '✓ نجح الاختبار'
