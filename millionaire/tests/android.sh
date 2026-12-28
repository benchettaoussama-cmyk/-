#!/usr/bin/env bash
# يثبت التطبيقين على جهاز أو محاكي متصل، ويتأكد أن اللعبة تعمل داخلهما. الاستعمال: tests/android.sh <مجلد apk>
set -euo pipefail
DIR=$1
ui() { adb exec-out uiautomator dump /dev/tty 2>/dev/null || true; }
wait_for() {
  local x
  for _ in $(seq 1 45); do
    x=$(ui); grep -q "$1" <<<"$x" && return 0
    # غطى النظام اللعبة: نعيدها إلى الواجهة كما هي (singleTask لا يعيد تشغيلها)
    if [ -n "$x" ] && ! grep -q 'package="dz.benchetta' <<<"$x"; then echo "إعادة اللعبة إلى الواجهة"; adb shell am start -n "$PKG/dz.benchetta.millionaire.MainActivity" >/dev/null; fi
    sleep 2
  done
  echo "لم يظهر: $1"; grep -oE '(text|content-desc)="[^"]+"' <<<"$x" | head -40; adb logcat -d | grep -E "chromium|FATAL|ANR in" | tail -40; return 1
}
box() { grep -oE "(text|content-desc)=\"[^\"]*$1[^\"]*\"[^>]*bounds=\"[^\"]*\"" <<<"$2" | head -1 | grep -oE '[0-9]+' | tail -4 | tr '\n' ' ' || true; }
tap() { # نص الزر، وما فوقه، وما تحته: إن أسقط القارئ الزر المركَّز عليه نلمس ما بين جاريه
  local x a b c d e f g h
  for _ in $(seq 1 10); do
    x=$(ui); read -r a b c d <<<"$(box "$1" "$x")"
    if [ -z "$d" ]; then
      read -r a b c d <<<"$(box "$2" "$x")"; read -r e f g h <<<"$(box "$3" "$x")"
      if [ -n "$d" ] && [ -n "$h" ]; then b=$d; if [ "$2" = "$3" ]; then d=2400; else d=$f; fi; a=0; c=1080; echo "لمس ما بين «$2» و«$3»"; else d=''; fi
    fi
    if [ -n "$d" ]; then adb shell input tap $(((a + c) / 2)) $(((b + d) / 2)); return 0; fi
    sleep 2
  done
  echo "لم يُعثر على الزر: $1"; grep -oE '(text|content-desc)="[^"]+"' <<<"$x"; return 1
}
press_until() { for _ in 1 2 3 4; do adb shell input keyevent KEYCODE_DPAD_CENTER; for _ in 1 2 3; do sleep 2; ui | grep -q "$1" && return 0; done; done; echo "لم يظهر بجهاز التحكم: $1"; return 1; }
go() { if [ "$TV" = 1 ]; then press_until "$2"; else tap "$1" "$3" "$4"; wait_for "$2"; fi; } # زر، ما يجب أن يظهر بعده، ثم جارا الزر
# نافذة أندرويد التعليمية عن ملء الشاشة تغطي التطبيق في أول تشغيل
adb shell settings put secure immersive_mode_confirmations confirmed
adb shell settings put global hide_error_dialogs 1 # نوافذ أعطال برامج المحاكي؛ أعطال اللعبة تُفحص من السجل أدناه
sleep 20 # يهدأ النظام بعد الإقلاع
# نتحقق من نصوص الشاشة لا من الزر المركَّز عليه: قارئ المحاكي يسقطه من قائمته
run() { # اسم، حزمة
  PKG=$2; TV=0; [ "$1" = Millionaire-TV ] && TV=1
  adb install -r "$DIR/$1.apk"; adb logcat -c
  adb shell am start -W -n "$2/dz.benchetta.millionaire.MainActivity"
  wait_for 'سؤال في 25 قسم' || { adb exec-out screencap -p > "$DIR/$1-fail.png"; return 1; }; sleep 2
  go 'ادخل الاستوديو' 'أنماط اللعب' 'سؤال في 25' 'BENCHETTA'; sleep 2; adb exec-out screencap -p > "$DIR/$1-home.png"
  go 'ابدأ المسابقة' 'مستوى الصعوبة' 'اجلس على الكرسي' 'ترتيب اللاعبين'; sleep 1; go 'انطلق' 'اختر إجابة واحدة' 'سؤال متاح' 'سؤال متاح'
  sleep 2; adb exec-out screencap -p > "$DIR/$1-question.png"
  adb shell input keyevent KEYCODE_BACK; wait_for 'ستغادر بهذا الرصيد' # زر الرجوع يسأل قبل الانسحاب
  # انهيار اللعبة وحدها؛ أداة قراءة الشاشة في المحاكي تنهار أحياناً ولا شأن للعبة بها
  if adb logcat -d | grep -E -B1 -A15 'AndroidRuntime: Process: dz\.benchetta|ANR in dz\.benchetta|Force finishing activity dz\.benchetta'; then return 1; fi
  adb shell am force-stop "$2"; adb shell am start -W -n "$2/dz.benchetta.millionaire.MainActivity"
  wait_for 'سؤال في 25 قسم'; sleep 2; go 'ادخل الاستوديو' 'استئناف' 'سؤال في 25' 'BENCHETTA' # الجولة بقيت محفوظة
  adb shell am force-stop "$2"; echo "✓ $1"
}
run Millionaire-Phone dz.benchetta.millionaire
run Millionaire-TV dz.benchetta.millionaire.tv
