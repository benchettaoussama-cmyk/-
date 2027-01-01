#!/usr/bin/env bash
# يثبت التطبيق على جهاز أو محاكي متصل ويتأكد أنه يفتح ويبحث في الشبكة دون انهيار. الاستعمال: tests/android.sh <ملف apk> <مجلد الصور>
set -euo pipefail
APK=$1 OUT=$2 PKG=dz.benchetta.remote
ui() { adb exec-out uiautomator dump /dev/tty 2>/dev/null || true; }
# الصورة في السجل أيضاً، لمن لا يستطيع تنزيل المرفقات
shot() { adb exec-out screencap -p > "$OUT/$1.png"; echo "IMG $1 $(convert "$OUT/$1.png" -resize 300x -quality 60 jpg:- 2>/dev/null | base64 -w0)"; }
wait_for() {
  local x
  for _ in $(seq 1 "${2:-40}"); do
    x=$(ui); grep -q "$1" <<<"$x" && return 0
    if [ -n "$x" ] && ! grep -q "package=\"$PKG" <<<"$x"; then adb shell am start -n "$PKG/.MainActivity" >/dev/null; fi # غطاه النظام
    sleep 2
  done
  echo "لم يظهر: $1"; grep -oE '(text|content-desc)="[^"]+"' <<<"$x" | head -30; adb logcat -d | grep -E "chromium|FATAL" | grep -v nativeloader | tail -15; shot fail; return 1
}
tap() {
  local a b c d
  for _ in $(seq 1 10); do
    read -r a b c d <<<"$(ui | grep -oE "(text|content-desc)=\"$1\"[^>]*bounds=\"[^\"]*\"" | head -1 | grep -oE '[0-9]+' | tail -4 | tr '\n' ' ')" || true
    if [ -n "${d:-}" ]; then adb shell input tap $(((a + c) / 2)) $(((b + d) / 2)); return 0; fi; sleep 2
  done; echo "لم يُعثر على الزر: $1"; return 1
}
# نوافذ النظام قد تبتلع اللمسة الأولى في محاكي أقلع للتو، فنعيدها؛ زر معطّل فعلاً يفشل في كل المحاولات
go() { for n in 1 2 3; do tap "$1"; wait_for "$2" 6 && return 0; echo "محاولة $n لم تفتح الشاشة"; done; return 1; }
adb shell settings put global hide_error_dialogs 1; sleep 15
adb install -r "$APK"; adb logcat -c; adb shell am start -W -n "$PKG/.MainActivity"
wait_for 'هاتفك الآن'; shot home
go 'ابحث عن جهاز' 'ما الجهاز'; wait_for 'لم يُعثر على جهاز\|انتهى البحث\|غير متصل'; shot search
adb shell input keyevent KEYCODE_BACK; wait_for 'هاتفك الآن'
if adb logcat -d | grep -E -A15 "AndroidRuntime: Process: dz\.benchetta|ANR in dz\.benchetta"; then exit 1; fi
# طريق ADB على أندرويد حقيقي: يطلب الإذن على الشاشة ثم يرسل الأزرار
if [ -n "${ADB_TEST:-}" ]; then
  (cd android && gradle -q compileDebugUnitTestJavaWithJavac) 
  (cd android && ADB_REAL=1 gradle testDebugUnitTest --tests '*adbDrivesRealAndroid' -i) > "$OUT/adb.log" 2>&1 & job=$!
  while kill -0 $job 2>/dev/null; do
    x=$(ui); read -r a b c d <<<"$(grep -oE 'text="(Allow|ALLOW)"[^>]*bounds="[^"]*"' <<<"$x" | head -1 | grep -oE '[0-9]+' | tail -4 | tr '\n' ' ')" || true
    if [ -n "${d:-}" ]; then echo "ظهر طلب الإذن"; adb shell input tap $(((a + c) / 2)) $(((b + d) / 2)); fi; sleep 2
  done
  wait $job || { grep -vE "^(Picked|$)" "$OUT/adb.log" | grep -A12 -iE "FAILED|error" | head -40; exit 1; }
  grep -E "^ *ADB_REAL" "$OUT/adb.log"
fi
echo "✓ التطبيق يعمل على المحاكي"
