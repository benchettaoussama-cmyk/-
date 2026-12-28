#!/usr/bin/env bash
# يثبت التطبيقين على جهاز أو محاكي متصل، ويتأكد أن اللعبة تعمل داخلهما. الاستعمال: tests/android.sh <مجلد apk>
set -euo pipefail
DIR=$1
ui() { adb exec-out uiautomator dump /dev/tty 2>/dev/null || true; }
wait_for() { for _ in $(seq 1 45); do ui | grep -q "$1" && return 0; sleep 2; done; echo "لم يظهر: $1"; ui | head -c 3000; return 1; }
tap() { local b; b=$(ui | grep -oE "(text|content-desc)=\"$1[^\"]*\"[^>]*bounds=\"[^\"]*\"" | head -1 | grep -oE '[0-9]+' | tail -4 | tr '\n' ' '); read -r a b c d <<<"$b"; adb shell input tap $(((a + c) / 2)) $(((b + d) / 2)); }
run() { # اسم، حزمة
  adb install -r "$DIR/$1.apk"; adb logcat -c
  adb shell am start -W -n "$2/dz.benchetta.millionaire.MainActivity"
  wait_for 'ادخل الاستوديو' || { adb exec-out screencap -p > "$DIR/$1-fail.png"; return 1; }
  tap 'ادخل الاستوديو'; wait_for 'ابدأ المسابقة'; sleep 2; adb exec-out screencap -p > "$DIR/$1-home.png"
  if [ "$1" = Millionaire-TV ]; then adb shell input keyevent KEYCODE_DPAD_CENTER; else tap 'ابدأ المسابقة'; fi
  wait_for 'انطلق'; sleep 1; if [ "$1" = Millionaire-TV ]; then adb shell input keyevent KEYCODE_DPAD_CENTER; else tap 'انطلق'; fi
  wait_for 'اختر إجابة واحدة'; sleep 2; adb exec-out screencap -p > "$DIR/$1-question.png"
  adb shell input keyevent KEYCODE_BACK; wait_for 'أواصل اللعب' # زر الرجوع يسأل قبل الانسحاب
  ! adb logcat -d -s AndroidRuntime:E | grep -q FATAL
  adb shell am force-stop "$2"; adb shell am start -W -n "$2/dz.benchetta.millionaire.MainActivity"
  wait_for 'ادخل الاستوديو'; tap 'ادخل الاستوديو'; wait_for 'استئناف' # الجولة بقيت محفوظة
  adb shell am force-stop "$2"; echo "✓ $1"
}
run Millionaire-Phone dz.benchetta.millionaire
run Millionaire-TV dz.benchetta.millionaire.tv
