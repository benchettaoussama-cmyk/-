#!/usr/bin/env bash
# يثبت التطبيق على جهاز أو محاكي متصل ويتأكد أنه يفتح ويبحث في الشبكة دون انهيار. الاستعمال: tests/android.sh <ملف apk> <مجلد الصور>
set -euo pipefail
APK=$1 OUT=$2 PKG=dz.benchetta.remote
ui() { adb exec-out uiautomator dump /dev/tty 2>/dev/null || true; }
wait_for() {
  local x
  for _ in $(seq 1 40); do
    x=$(ui); grep -q "$1" <<<"$x" && return 0
    if [ -n "$x" ] && ! grep -q "package=\"$PKG" <<<"$x"; then adb shell am start -n "$PKG/.MainActivity" >/dev/null; fi # غطاه النظام
    sleep 2
  done
  echo "لم يظهر: $1"; grep -oE '(text|content-desc)="[^"]+"' <<<"$x" | head -30; adb logcat -d | grep -E "chromium|FATAL" | tail -30; adb exec-out screencap -p > "$OUT/fail.png"; return 1
}
tap() {
  local a b c d
  for _ in $(seq 1 10); do
    read -r a b c d <<<"$(ui | grep -oE "(text|content-desc)=\"$1\"[^>]*bounds=\"[^\"]*\"" | head -1 | grep -oE '[0-9]+' | tail -4 | tr '\n' ' ')" || true
    if [ -n "${d:-}" ]; then adb shell input tap $(((a + c) / 2)) $(((b + d) / 2)); return 0; fi; sleep 2
  done; echo "لم يُعثر على الزر: $1"; return 1
}
adb shell settings put global hide_error_dialogs 1; sleep 15
adb install -r "$APK"; adb logcat -c; adb shell am start -W -n "$PKG/.MainActivity"
wait_for 'هاتفك الآن'; adb exec-out screencap -p > "$OUT/home.png"
tap 'ابحث عن جهاز'; wait_for 'على الواي فاي'; wait_for 'لم يُعثر على جهاز\|انتهى البحث\|غير متصل'; adb exec-out screencap -p > "$OUT/search.png"
adb shell input keyevent KEYCODE_BACK; wait_for 'هاتفك الآن'
if adb logcat -d | grep -E -A15 "AndroidRuntime: Process: dz\.benchetta|ANR in dz\.benchetta"; then exit 1; fi
echo "✓ التطبيق يعمل على المحاكي"
