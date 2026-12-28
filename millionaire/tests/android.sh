#!/usr/bin/env bash
# يثبت التطبيقين على جهاز أو محاكي متصل، ويتأكد أن اللعبة تعمل داخلهما. الاستعمال: tests/android.sh <مجلد apk>
set -euo pipefail
DIR=$1
ui() { adb exec-out uiautomator dump /dev/tty 2>/dev/null || true; }
wait_for() { for _ in $(seq 1 45); do ui | grep -q "$1" && return 0; sleep 2; done; echo "لم يظهر: $1"; ui | grep -oE '(text|content-desc)="[^"]+"' | head -40; adb logcat -d | grep -E "chromium|FATAL|ANR in" | tail -40; return 1; }
tap() { # قراءة الشاشة ترجع فارغة أحياناً، فنعيد المحاولة
  local b a c d
  for _ in $(seq 1 10); do
    b=$(ui | grep -oE "(text|content-desc)=\"$1[^\"]*\"[^>]*bounds=\"[^\"]*\"" | head -1 | grep -oE '[0-9]+' | tail -4 | tr '\n' ' ') || true
    if [ -n "$b" ]; then read -r a b c d <<<"$b"; adb shell input tap $(((a + c) / 2)) $(((b + d) / 2)); return 0; fi
    sleep 2
  done
  echo "لم يُعثر على الزر: $1"; return 1
}
press_until() { for _ in 1 2 3 4; do adb shell input keyevent KEYCODE_DPAD_CENTER; for _ in 1 2 3; do sleep 2; ui | grep -q "$1" && return 0; done; done; echo "لم يظهر بجهاز التحكم: $1"; return 1; }
go() { if [ "$TV" = 1 ]; then press_until "$2"; else tap "$1"; wait_for "$2"; fi; } # زر، ثم ما يجب أن يظهر بعده
# نافذة أندرويد التعليمية عن ملء الشاشة تغطي التطبيق في أول تشغيل
adb shell settings put secure immersive_mode_confirmations confirmed
adb shell settings put global hide_error_dialogs 1 # نوافذ أعطال برامج المحاكي؛ أعطال اللعبة تُفحص من السجل أدناه
adb shell am force-stop com.google.android.apps.nexuslauncher; sleep 20
# نتحقق من نصوص الشاشة لا من الزر المركَّز عليه: قارئ المحاكي يسقطه من قائمته
run() { # اسم، حزمة
  TV=0; [ "$1" = Millionaire-TV ] && TV=1
  adb install -r "$DIR/$1.apk"; adb logcat -c
  adb shell am start -W -n "$2/dz.benchetta.millionaire.MainActivity"
  wait_for 'سؤال في 25 قسم' || { adb exec-out screencap -p > "$DIR/$1-fail.png"; return 1; }; sleep 2
  go 'ادخل الاستوديو' 'أنماط اللعب'; sleep 2; adb exec-out screencap -p > "$DIR/$1-home.png"
  go 'ابدأ المسابقة' 'مستوى الصعوبة'; sleep 1; go 'انطلق' 'اختر إجابة واحدة'
  sleep 2; adb exec-out screencap -p > "$DIR/$1-question.png"
  adb shell input keyevent KEYCODE_BACK; wait_for 'ستغادر بهذا الرصيد' # زر الرجوع يسأل قبل الانسحاب
  if adb logcat -d | grep -E -A15 'FATAL EXCEPTION|ANR in dz\.benchetta|Force finishing activity dz\.benchetta'; then return 1; fi
  adb shell am force-stop "$2"; adb shell am start -W -n "$2/dz.benchetta.millionaire.MainActivity"
  wait_for 'سؤال في 25 قسم'; sleep 2; go 'ادخل الاستوديو' 'استئناف' # الجولة بقيت محفوظة
  adb shell am force-stop "$2"; echo "✓ $1"
}
run Millionaire-Phone dz.benchetta.millionaire
run Millionaire-TV dz.benchetta.millionaire.tv
